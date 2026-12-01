import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DiffEditor, Editor, type Monaco } from '@monaco-editor/react';
import type * as monacoEditor from 'monaco-editor';
import '../lib/monacoSetup';
import { detectLanguageFromPath, getMonacoLanguageId } from '../lib/languageUtils';
import { Icon } from '../components/ui/Icon';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { PageSkeleton } from '../components/ui/Skeleton';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { PatchApprovalModal } from '../components/studio/PatchApprovalModal';
import { VersionHistoryPanel } from '../components/studio/VersionHistoryPanel';
import { AssistantDrawer } from '../components/studio/AssistantDrawer';
import { GitHubWorkflowModal } from '../components/studio/GitHubWorkflowModal';
import type {
  AssistantChatMessage,
  StagedPatchProposal,
  StudioDiagnostic,
  StudioFile,
  VersionSnapshot,
} from '../components/studio/studioTypes';

const DRAFT_STORAGE_PREFIX = 'codepilot-draft::';

export function RefactoringStudioPage() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const { activeRepo, refreshWorkspace } = useWorkspace();
  const { theme } = useTheme();
  const { addToast } = useToast();

  const editorRef = useRef<monacoEditor.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<Monaco | null>(null);

  const [files, setFiles] = useState<StudioFile[]>([]);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [draftBuffers, setDraftBuffers] = useState<Record<string, string>>({});
  const [recoverableDraftPath, setRecoverableDraftPath] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'edit' | 'diff'>('edit');
  const [readOnly, setReadOnly] = useState(false);
  const [splitDiff, setSplitDiff] = useState(true);
  const [rightTab, setRightTab] = useState<'diagnostics' | 'assistant' | 'versions'>('diagnostics');
  const [bottomTab, setBottomTab] = useState<'validation' | 'tests' | 'findings'>('validation');

  const [loading, setLoading] = useState(true);
  const [savingFile, setSavingFile] = useState(false);
  const [runningTests, setRunningTests] = useState(false);
  const [aiActionBusy, setAiActionBusy] = useState<string | null>(null);
  const [selectedErrorLines, setSelectedErrorLines] = useState<Set<number>>(new Set());
  const [liveAnalysis, setLiveAnalysis] = useState<StudioFile['analysis'] | null>(null);
  const [aiExplanation, setAiExplanation] = useState<string>('');
  const [generatedTestCode, setGeneratedTestCode] = useState<string>('');
  const [testRunOutput, setTestRunOutput] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState('');

  // New file modal
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newFilePath, setNewFilePath] = useState('src/utils/helper.ts');

  // Version History, Staged Patches, Assistant & GitHub
  const [versions, setVersions] = useState<VersionSnapshot[]>([]);
  const [restoringVersion, setRestoringVersion] = useState(false);
  const [stagedPatches, setStagedPatches] = useState<StagedPatchProposal[]>([]);
  const [activePatchModal, setActivePatchModal] = useState<StagedPatchProposal | null>(null);
  const [decidingPatch, setDecidingPatch] = useState(false);

  const [assistantMessages, setAssistantMessages] = useState<AssistantChatMessage[]>([]);
  const [sendingAssistant, setSendingAssistant] = useState(false);
  const [githubModalOpen, setGithubModalOpen] = useState(false);

  const loadWorkspaceArtifacts = useCallback(
    async (repoId: string) => {
      if (!token) return;
      const [verRes, patchRes, chatRes] = await Promise.all([
        fetch(`/api/repos/${encodeURIComponent(repoId)}/versions`, {
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => null),
        fetch(`/api/patches?repoId=${encodeURIComponent(repoId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => null),
        fetch(`/api/assistant/history/${encodeURIComponent(repoId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => null),
      ]);
      if (verRes?.ok) {
        const vd = await verRes.json();
        setVersions(vd.versions || []);
      }
      if (patchRes?.ok) {
        const pd = await patchRes.json();
        setStagedPatches(pd.patches || []);
      }
      if (chatRes?.ok) {
        const cd = await chatRes.json();
        setAssistantMessages(cd.messages || []);
      }
    },
    [token]
  );

  useEffect(() => {
    let active = true;
    const loadRepo = async () => {
      if (!activeRepo || !token) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(`/api/repos/${encodeURIComponent(activeRepo.id)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && active) {
          const data = await res.json();
          const list: StudioFile[] = data.repo?.files || [];
          setFiles(list);
          if (list.length > 0) {
            const firstPath = list[0].path;
            setOpenTabs(list.slice(0, 4).map((f) => f.path));
            setSelectedPath(firstPath);
            setLiveAnalysis(list[0].analysis || null);

            const savedDraft = localStorage.getItem(`${DRAFT_STORAGE_PREFIX}${activeRepo.id}::${firstPath}`);
            if (savedDraft && savedDraft !== list[0].content) {
              setRecoverableDraftPath(firstPath);
            }
          }
          await loadWorkspaceArtifacts(activeRepo.id);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadRepo();
    return () => {
      active = false;
    };
  }, [activeRepo, token, loadWorkspaceArtifacts]);

  const activeFile = useMemo(
    () => files.find((f) => f.path === selectedPath) || files[0] || null,
    [files, selectedPath]
  );

  const originalContent = activeFile?.content || '';
  const currentContent =
    activeFile && draftBuffers[activeFile.path] !== undefined
      ? draftBuffers[activeFile.path]
      : originalContent;
  const isDirty = Boolean(activeFile && currentContent !== originalContent);
  const langSpec = detectLanguageFromPath(activeFile?.path || 'module.ts');
  const pendingPatches = useMemo(
    () => stagedPatches.filter((p) => p.status === 'pending'),
    [stagedPatches]
  );

  const applyDiagnosticsMarkers = useCallback(
    (analysis: StudioFile['analysis'] | null) => {
      const editor = editorRef.current;
      const monaco = monacoRef.current;
      if (!editor || !monaco) return;
      const model = editor.getModel();
      if (!model) return;

      const markers: monacoEditor.editor.IMarkerData[] = [];
      for (const se of analysis?.syntaxErrors || []) {
        markers.push({
          severity: monaco.MarkerSeverity.Error,
          startLineNumber: Math.max(1, se.line),
          startColumn: 1,
          endLineNumber: Math.max(1, se.line),
          endColumn: 120,
          message: se.message,
          source: 'CodePilot Parser',
        });
      }
      for (const diag of analysis?.diagnostics || []) {
        markers.push({
          severity:
            diag.severity === 'error'
              ? monaco.MarkerSeverity.Error
              : monaco.MarkerSeverity.Warning,
          startLineNumber: Math.max(1, diag.line),
          startColumn: diag.column || 1,
          endLineNumber: Math.max(1, diag.line),
          endColumn: 120,
          message: `[${diag.ruleId}] ${diag.message}`,
          source: 'CodePilot Linter',
        });
      }
      monaco.editor.setModelMarkers(model, 'codepilot-diagnostics', markers);
    },
    []
  );

  // Live debounced syntax & diagnostics check as user types
  useEffect(() => {
    if (!activeFile || !token) return;
    const handle = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/analyze/code', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ filePath: activeFile.path, code: currentContent }),
        });
        if (res.ok) {
          const data = await res.json();
          setLiveAnalysis(data.analysis);
          applyDiagnosticsMarkers(data.analysis);
        }
      } catch {
        // ignore transient errors while typing
      }
    }, 650);
    return () => window.clearTimeout(handle);
  }, [activeFile, currentContent, token, applyDiagnosticsMarkers]);

  const handleSelectFile = (filePath: string) => {
    setSelectedPath(filePath);
    setOpenTabs((prev) => (prev.includes(filePath) ? prev : [...prev, filePath]));
    const target = files.find((f) => f.path === filePath);
    setLiveAnalysis(target?.analysis || null);
    setSelectedErrorLines(new Set());
    setErrorMsg('');
    if (activeRepo && target) {
      const savedDraft = localStorage.getItem(`${DRAFT_STORAGE_PREFIX}${activeRepo.id}::${filePath}`);
      setRecoverableDraftPath(
        savedDraft && savedDraft !== target.content && draftBuffers[filePath] === undefined
          ? filePath
          : null
      );
    }
  };

  const handleCloseTab = (filePath: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextTabs = openTabs.filter((t) => t !== filePath);
    setOpenTabs(nextTabs);
    if (selectedPath === filePath && nextTabs.length > 0) {
      handleSelectFile(nextTabs[nextTabs.length - 1]);
    }
  };

  const handleEditorChange = (nextVal: string | undefined) => {
    if (!activeFile || readOnly) return;
    const val = nextVal ?? '';
    setDraftBuffers((prev) => ({ ...prev, [activeFile.path]: val }));
    if (activeRepo) {
      if (val !== activeFile.content) {
        localStorage.setItem(`${DRAFT_STORAGE_PREFIX}${activeRepo.id}::${activeFile.path}`, val);
      } else {
        localStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${activeRepo.id}::${activeFile.path}`);
      }
    }
  };

  const handleSaveFile = useCallback(async () => {
    if (!activeRepo || !activeFile || !token) return;
    setSavingFile(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/repos/${encodeURIComponent(activeRepo.id)}/file`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          filePath: activeFile.path,
          content: currentContent,
          summary: 'Manual save from CodePilot Monaco Studio',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not save file.');
        return;
      }
      setFiles(data.repo.files || []);
      setDraftBuffers((prev) => {
        const next = { ...prev };
        delete next[activeFile.path];
        return next;
      });
      localStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${activeRepo.id}::${activeFile.path}`);
      setRecoverableDraftPath(null);
      await loadWorkspaceArtifacts(activeRepo.id);
      await refreshWorkspace();
      addToast({
        title: `Saved ${activeFile.path}`,
        description: 'Version snapshot recorded and AST metrics refreshed.',
        variant: 'success',
      });
    } finally {
      setSavingFile(false);
    }
  }, [activeRepo, activeFile, token, currentContent, loadWorkspaceArtifacts, refreshWorkspace, addToast]);

  // Keyboard shortcut Ctrl/Cmd + S
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (isDirty) void handleSaveFile();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isDirty, handleSaveFile]);

  const handleCreateNewFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRepo || !token || !newFilePath.trim()) return;
    const cleanPath = newFilePath.trim().replace(/^\/+/, '');
    const starter = `// ${cleanPath}\n`;
    const res = await fetch(`/api/repos/${encodeURIComponent(activeRepo.id)}/file`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ filePath: cleanPath, content: starter, summary: `Created ${cleanPath}` }),
    });
    if (res.ok) {
      const data = await res.json();
      setFiles(data.repo.files || []);
      setNewFileOpen(false);
      handleSelectFile(cleanPath);
      await loadWorkspaceArtifacts(activeRepo.id);
      void refreshWorkspace();
    }
  };

  const runEditorAiAction = async (
    action:
      | 'explain_error'
      | 'fix_error'
      | 'fix_selected_errors'
      | 'rewrite'
      | 'optimize'
      | 'generate_missing'
      | 'add_comments'
      | 'generate_tests',
    linesOverride?: number[]
  ) => {
    if (!activeFile || !token) return;
    setAiActionBusy(action);
    setErrorMsg('');
    try {
      const res = await fetch('/api/editor/ai-action', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          repoId: activeRepo?.id,
          filePath: activeFile.path,
          sourceCode: currentContent,
          action,
          selectedLines: linesOverride || Array.from(selectedErrorLines),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'AI editor action failed.');
        addToast({ title: 'AI Action Failed', description: data.error, variant: 'error' });
        return;
      }

      setAiExplanation(data.result?.explanation || '');
      if (data.result?.unitTestsCode) {
        setGeneratedTestCode(data.result.unitTestsCode);
        setBottomTab('tests');
      }
      if (data.patchProposal) {
        setStagedPatches((prev) => [data.patchProposal, ...prev]);
        setActivePatchModal(data.patchProposal);
        addToast({
          title: 'AI Patch Staged for Review',
          description: `Inspect side-by-side diff and click Accept Changes to apply (${data.result.validation.qaStatus}).`,
          variant: 'info',
        });
      } else {
        addToast({
          title: action === 'explain_error' ? 'Error Explanation Ready' : 'AI Action Completed',
          variant: 'success',
        });
      }
    } finally {
      setAiActionBusy(null);
    }
  };

  const handlePatchDecision = async (
    patchId: string,
    decision: 'accept' | 'accept_selected' | 'reject',
    selectedFiles?: string[]
  ) => {
    if (!token || !activeRepo) return;
    setDecidingPatch(true);
    try {
      const res = await fetch(`/api/patches/${encodeURIComponent(patchId)}/decision`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ decision, selectedFiles }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast({ title: 'Decision Failed', description: data.error, variant: 'error' });
        return;
      }

      if (data.repo?.files) {
        setFiles(data.repo.files);
        const appliedSet = new Set<string>(data.appliedFiles || []);
        setDraftBuffers((prev) => {
          const next = { ...prev };
          for (const ap of appliedSet) {
            delete next[ap];
            localStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${activeRepo.id}::${ap}`);
          }
          return next;
        });
      }
      setActivePatchModal(null);
      await loadWorkspaceArtifacts(activeRepo.id);
      await refreshWorkspace();
      addToast({
        title: decision === 'reject' ? 'Changes Rejected' : 'Changes Approved & Saved',
        description:
          decision === 'reject'
            ? 'Original codebase remained untouched.'
            : `Updated ${(data.appliedFiles || []).length} file(s) with recoverable snapshot.`,
        variant: decision === 'reject' ? 'info' : 'success',
      });
    } finally {
      setDecidingPatch(false);
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    if (!token || !activeRepo) return;
    setRestoringVersion(true);
    try {
      const res = await fetch(`/api/repos/${encodeURIComponent(activeRepo.id)}/versions/restore`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ versionId }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast({ title: 'Restore Failed', description: data.error, variant: 'error' });
        return;
      }
      setFiles(data.repo.files || []);
      setSelectedPath(data.restoredFilePath);
      setDraftBuffers((prev) => {
        const next = { ...prev };
        delete next[data.restoredFilePath];
        return next;
      });
      setLiveAnalysis(data.analysis || null);
      await loadWorkspaceArtifacts(activeRepo.id);
      await refreshWorkspace();
      addToast({
        title: `Restored ${data.restoredFilePath}`,
        description: 'Previous version validated with AST analyzer.',
        variant: 'success',
      });
    } finally {
      setRestoringVersion(false);
    }
  };

  const handleSendAssistant = async (prompt: string) => {
    if (!token || !activeRepo || !activeFile) return;
    setSendingAssistant(true);
    try {
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          repoId: activeRepo.id,
          activeFilePath: activeFile.path,
          activeFileContent: currentContent,
          prompt,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast({ title: 'Assistant Error', description: data.error, variant: 'error' });
        return;
      }
      setAssistantMessages(data.messages || []);
      if (data.unitTestsCode) {
        setGeneratedTestCode(data.unitTestsCode);
      }
      if (data.patchProposal) {
        setStagedPatches((prev) => [data.patchProposal, ...prev]);
        setActivePatchModal(data.patchProposal);
      }
    } finally {
      setSendingAssistant(false);
    }
  };

  const handleRunVerification = async () => {
    if (!activeFile || !token) return;
    setRunningTests(true);
    setBottomTab('tests');
    try {
      const res = await fetch('/api/testing/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          filePath: activeFile.path,
          language: activeFile.language,
          sourceCode: currentContent,
          testCode: generatedTestCode || undefined,
        }),
      });
      const data = await res.json();
      setTestRunOutput(
        `Engine: ${data.engine}\nPassed: ${data.passed} (${data.total} ran, ${data.failed} failed) in ${data.durationMs}ms\n\n${data.output}`
      );
      addToast({
        title: data.passed ? 'Verification Passed' : 'Verification Caught Issues',
        description: `Executed via ${data.engine}`,
        variant: data.passed ? 'success' : 'warning',
      });
    } finally {
      setRunningTests(false);
    }
  };

  const jumpToLine = (line: number) => {
    setViewMode('edit');
    window.setTimeout(() => {
      editorRef.current?.revealLineInCenter(line);
      editorRef.current?.setPosition({ lineNumber: line, column: 1 });
      editorRef.current?.focus();
    }, 50);
  };

  const consolidatedDiagnostics: StudioDiagnostic[] = useMemo(() => {
    const base = liveAnalysis || activeFile?.analysis;
    if (!base) return [];
    const list: StudioDiagnostic[] = [...(base.diagnostics || [])];
    for (const f of base.findings || []) {
      if (!list.some((d) => d.line === f.line && d.message.includes(f.title))) {
        list.push({
          line: f.line,
          severity: f.severity === 'Critical' || f.severity === 'High' ? 'error' : 'warning',
          ruleId: f.cwe || f.category,
          message: `${f.title} — ${f.explanation}`,
        });
      }
    }
    return list.sort((a, b) => a.line - b.line);
  }, [liveAnalysis, activeFile]);

  if (loading) return <PageSkeleton message="Initializing Monaco Studio & Version Ledger..." />;

  return (
    <div className="space-y-4 pb-10">
      {/* Studio Command Toolbar */}
      <div className="p-3.5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-code">
          <Icon name="deployed_code" className="text-[17px] text-primary" />
          <span className="font-semibold text-on-surface">{activeRepo?.fullName || 'Workspace'}</span>
          <span className="px-2 py-0.5 rounded bg-secondary/15 text-secondary font-semibold text-[11px]">
            {langSpec.label}
          </span>
          <span className="px-2 py-0.5 rounded bg-surface-container-high text-on-surface-variant text-[10px]">
            {liveAnalysis?.capabilityLabel || langSpec.capabilityLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {pendingPatches.length > 0 && (
            <button
              type="button"
              onClick={() => setActivePatchModal(pendingPatches[0])}
              className="px-3 py-1.5 rounded-lg bg-warning/20 border border-warning/50 text-warning text-xs font-semibold flex items-center gap-1.5"
            >
              <Icon name="difference" className="text-[15px]" />
              <span>{pendingPatches.length} Pending Diff(s)</span>
            </button>
          )}

          {activeRepo?.sourceType === 'github' && (
            <button
              type="button"
              onClick={() => setGithubModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/50 text-xs font-semibold text-on-surface flex items-center gap-1.5"
            >
              <Icon name="merge" className="text-[15px] text-primary" />
              <span>Branches &amp; PR</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => editorRef.current?.trigger('toolbar', 'undo', null)}
            title="Undo"
            className="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/45 text-on-surface"
          >
            <Icon name="undo" className="text-[16px]" />
          </button>
          <button
            type="button"
            onClick={() => editorRef.current?.trigger('toolbar', 'redo', null)}
            title="Redo"
            className="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/45 text-on-surface"
          >
            <Icon name="redo" className="text-[16px]" />
          </button>
          <button
            type="button"
            onClick={() => void editorRef.current?.getAction('editor.action.formatDocument')?.run()}
            title="Format Code"
            className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/45 text-xs font-mono-code text-on-surface"
          >
            Format
          </button>
          <button
            type="button"
            onClick={() => editorRef.current?.trigger('toolbar', 'actions.find', null)}
            title="Find & Replace"
            className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/45 text-xs font-mono-code text-on-surface"
          >
            Find
          </button>
          <button
            type="button"
            onClick={() => setReadOnly((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono-code ${
              readOnly
                ? 'bg-warning/15 border-warning/40 text-warning font-semibold'
                : 'bg-surface-container border-outline-variant/45 text-on-surface'
            }`}
          >
            {readOnly ? 'Read-Only' : 'Editable'}
          </button>

          <button
            type="button"
            onClick={handleRunVerification}
            disabled={runningTests || !activeFile}
            className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/45 text-xs font-semibold text-on-surface flex items-center gap-1.5 disabled:opacity-60"
          >
            {runningTests ? <GlobalLoader variant="inline" message="Checking..." /> : 'Verify & Test'}
          </button>

          <button
            type="button"
            onClick={handleSaveFile}
            disabled={!activeFile || !isDirty || savingFile}
            className="px-3.5 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
          >
            <Icon name="save" className="text-[15px]" />
            <span>{savingFile ? 'Saving...' : 'Save Snapshot (⌘S)'}</span>
          </button>
        </div>
      </div>

      {/* Draft Recovery Banner */}
      {recoverableDraftPath === activeFile?.path && activeRepo && (
        <div className="p-3 rounded-xl bg-warning/15 border border-warning/40 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-on-surface">
            <Icon name="restore" className="text-[17px] text-warning" />
            <span>Unsaved local draft detected for <strong>{recoverableDraftPath}</strong>. Restore it?</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                const draft = localStorage.getItem(`${DRAFT_STORAGE_PREFIX}${activeRepo.id}::${recoverableDraftPath}`);
                if (draft !== null) {
                  setDraftBuffers((p) => ({ ...p, [recoverableDraftPath]: draft }));
                }
                setRecoverableDraftPath(null);
              }}
              className="px-3 py-1 rounded-lg bg-primary text-on-primary font-semibold"
            >
              Restore Draft
            </button>
            <button
              type="button"
              onClick={() => {
                localStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${activeRepo.id}::${recoverableDraftPath}`);
                setRecoverableDraftPath(null);
              }}
              className="px-3 py-1 rounded-lg bg-surface-container text-on-surface"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-error/15 border border-error/40 text-xs text-error flex items-center gap-2">
          <Icon name="error" className="text-[17px] shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main 3-Column IDE Workspace */}
      <div className="grid grid-cols-12 gap-4 items-start">
        {/* File Explorer */}
        <aside className="col-span-12 lg:col-span-2 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 p-3 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-mono-code">
            <span className="uppercase font-bold text-on-surface-variant">Files ({files.length})</span>
            <button
              type="button"
              onClick={() => setNewFileOpen((v) => !v)}
              className="text-primary hover:underline font-semibold"
            >
              + New
            </button>
          </div>

          {newFileOpen && (
            <form onSubmit={handleCreateNewFile} className="space-y-1.5">
              <AnimatedInput
                compact
                type="text"
                value={newFilePath}
                onChange={(e) => setNewFilePath(e.target.value)}
                placeholder="src/file.py"
                className="font-mono-code"
              />
              <button
                type="submit"
                className="w-full py-1 rounded bg-primary text-on-primary text-[11px] font-semibold"
              >
                Create File
              </button>
            </form>
          )}

          <div className="space-y-1 font-mono-code text-xs max-h-[500px] overflow-y-auto codepilot-scrollbar">
            {files.map((file) => {
              const active = file.path === activeFile?.path;
              const dirty = draftBuffers[file.path] !== undefined && draftBuffers[file.path] !== file.content;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => handleSelectFile(file.path)}
                  className={`w-full p-2 rounded-lg border text-left transition-all ${
                    active
                      ? 'bg-primary/15 border-primary/50 text-on-surface'
                      : 'bg-surface-container-low border-outline-variant/30 text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-semibold text-on-surface">{file.path}</span>
                    {dirty && <span className="w-2 h-2 rounded-full bg-warning shrink-0" title="Unsaved changes" />}
                  </div>
                  <div className="text-[10px] text-tertiary mt-0.5">
                    {file.language} · MI {file.analysis?.maintainabilityIndex ?? 0}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Center: Multi-tab Monaco Editor + AI Action Bar */}
        <section className="col-span-12 lg:col-span-6 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden flex flex-col">
          {/* Open File Tabs */}
          <div className="px-2 pt-2 bg-surface-container-low border-b border-outline-variant/35 flex items-center justify-between gap-2 overflow-x-auto codepilot-scrollbar">
            <div className="flex items-center gap-1 min-w-0">
              {openTabs.map((tabPath) => {
                const active = tabPath === activeFile?.path;
                const tabFile = files.find((f) => f.path === tabPath);
                const tabDirty = tabFile && draftBuffers[tabPath] !== undefined && draftBuffers[tabPath] !== tabFile.content;
                return (
                  <div
                    key={tabPath}
                    onClick={() => handleSelectFile(tabPath)}
                    className={`group flex items-center gap-2 px-3 py-1.5 rounded-t-lg text-xs font-mono-code cursor-pointer border-t border-x ${
                      active
                        ? 'bg-surface-container-lowest dark:bg-surface-container border-outline-variant/45 text-on-surface font-semibold'
                        : 'bg-transparent border-transparent text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <span className="truncate max-w-[140px]">{tabPath.split('/').pop()}</span>
                    {tabDirty && <span className="w-1.5 h-1.5 rounded-full bg-warning" />}
                    {openTabs.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => handleCloseTab(tabPath, e)}
                        className="opacity-60 hover:opacity-100"
                        aria-label={`Close ${tabPath}`}
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-1 pb-1 shrink-0">
              {viewMode === 'diff' && (
                <button
                  type="button"
                  onClick={() => setSplitDiff((v) => !v)}
                  className="px-2 py-0.5 rounded bg-surface-container text-[10px] font-mono-code text-on-surface"
                >
                  {splitDiff ? 'Split' : 'Unified'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                className={`px-2 py-0.5 rounded text-[10px] font-mono-code ${
                  viewMode === 'edit' ? 'bg-primary text-on-primary font-semibold' : 'text-on-surface-variant'
                }`}
              >
                Editor
              </button>
              <button
                type="button"
                onClick={() => setViewMode('diff')}
                className={`px-2 py-0.5 rounded text-[10px] font-mono-code ${
                  viewMode === 'diff' ? 'bg-primary text-on-primary font-semibold' : 'text-on-surface-variant'
                }`}
              >
                Diff
              </button>
              <button
                type="button"
                onClick={() =>
                  navigate('/refactoring-studio/diff', {
                    state: {
                      filePath: activeFile?.path,
                      original: originalContent,
                      modified: currentContent,
                      language: activeFile?.language,
                    },
                  })
                }
                className="px-2 py-0.5 rounded bg-surface-container text-[10px] font-mono-code text-on-surface"
              >
                Expand
              </button>
            </div>
          </div>

          {/* Monaco Surface */}
          <div className="h-[460px] w-full">
            {viewMode === 'edit' ? (
              <Editor
                height="100%"
                language={getMonacoLanguageId(activeFile?.language || activeFile?.path || 'typescript')}
                value={currentContent}
                onChange={handleEditorChange}
                onMount={(editor, monaco) => {
                  editorRef.current = editor;
                  monacoRef.current = monaco;
                  applyDiagnosticsMarkers(liveAnalysis);
                }}
                theme={theme === 'dark' ? 'vs-dark' : 'light'}
                loading={
                  <GlobalLoader
                    variant="section"
                    contained={false}
                    minHeight="420px"
                    message="Loading Monaco Workspace..."
                  />
                }
                options={{
                  readOnly,
                  minimap: { enabled: false },
                  fontSize: 13,
                  automaticLayout: true,
                  scrollBeyondLastLine: false,
                }}
              />
            ) : (
              <DiffEditor
                height="100%"
                language={getMonacoLanguageId(activeFile?.language || activeFile?.path || 'typescript')}
                original={originalContent}
                modified={currentContent}
                keepCurrentOriginalModel
                keepCurrentModifiedModel
                theme={theme === 'dark' ? 'vs-dark' : 'light'}
                loading={
                  <GlobalLoader
                    variant="section"
                    contained={false}
                    minHeight="420px"
                    message="Rendering Monaco Diff..."
                  />
                }
                options={{
                  renderSideBySide: splitDiff,
                  readOnly: true,
                  minimap: { enabled: false },
                  fontSize: 12.5,
                }}
              />
            )}
          </div>

          {/* Intelligent Code Actions Bar */}
          <div className="p-2.5 border-t border-outline-variant/35 bg-surface-container-low flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'rewrite', label: 'Rewrite Code', icon: 'auto_fix_high' },
                { id: 'optimize', label: 'Optimize Code', icon: 'bolt' },
                { id: 'generate_missing', label: 'Generate Missing Code', icon: 'build' },
                { id: 'add_comments', label: 'Add Comments', icon: 'add_comment' },
                { id: 'generate_tests', label: 'Generate Tests', icon: 'science' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                disabled={Boolean(aiActionBusy) || !activeFile}
                onClick={() => void runEditorAiAction(btn.id)}
                className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/50 text-[11px] font-semibold text-on-surface flex items-center gap-1 disabled:opacity-60"
              >
                <Icon name={btn.icon} className="text-[14px] text-secondary" />
                <span>{aiActionBusy === btn.id ? 'Working...' : btn.label}</span>
              </button>
            ))}

            <button
              type="button"
              onClick={() => setRightTab('versions')}
              className="px-2.5 py-1.5 rounded-lg bg-primary/15 hover:bg-primary/25 text-[11px] font-semibold text-primary flex items-center gap-1 ml-auto"
            >
              <Icon name="restore" className="text-[14px]" />
              <span>Restore Previous Version</span>
            </button>
          </div>
        </section>

        {/* Right Panel: Diagnostics / Multilingual Assistant / Version History */}
        <aside className="col-span-12 lg:col-span-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden flex flex-col">
          <div className="px-3 pt-2.5 border-b border-outline-variant/35 flex gap-1.5 bg-surface-container-low/60">
            {[
              { id: 'diagnostics', label: `Errors (${consolidatedDiagnostics.length})` },
              { id: 'assistant', label: 'AI Assistant' },
              { id: 'versions', label: `Versions (${versions.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRightTab(t.id as typeof rightTab)}
                className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
                  rightTab === t.id
                    ? 'border-primary text-primary'
                    : 'border-transparent text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="p-4 flex-1 min-h-[460px] max-h-[520px] overflow-y-auto codepilot-scrollbar">
            {rightTab === 'diagnostics' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-mono-code font-semibold text-on-surface">
                    Detected Issues ({consolidatedDiagnostics.length})
                  </span>
                  {selectedErrorLines.size > 0 && (
                    <button
                      type="button"
                      disabled={Boolean(aiActionBusy)}
                      onClick={() => void runEditorAiAction('fix_selected_errors')}
                      className="px-2.5 py-1 rounded-lg bg-secondary text-on-secondary text-[11px] font-semibold"
                    >
                      {aiActionBusy === 'fix_selected_errors'
                        ? 'Fixing...'
                        : `Fix All Selected Errors (${selectedErrorLines.size})`}
                    </button>
                  )}
                </div>

                {aiExplanation && (
                  <div className="p-3 rounded-xl bg-secondary/10 border border-secondary/35 text-xs text-on-surface space-y-1">
                    <div className="flex items-center justify-between font-semibold text-secondary">
                      <span>AI Explanation &amp; Summary</span>
                      <button
                        type="button"
                        onClick={() => setAiExplanation('')}
                        className="text-[11px] hover:underline"
                      >
                        Dismiss
                      </button>
                    </div>
                    <p className="whitespace-pre-line leading-relaxed">{aiExplanation}</p>
                  </div>
                )}

                {consolidatedDiagnostics.length === 0 ? (
                  <div className="p-6 rounded-xl bg-tertiary/10 border border-tertiary/30 text-xs text-tertiary text-center">
                    No syntax errors, security vulnerabilities, or lint issues detected in {activeFile?.path}.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {consolidatedDiagnostics.map((d, idx) => {
                      const checked = selectedErrorLines.has(d.line);
                      return (
                        <div
                          key={`${d.line}-${d.ruleId}-${idx}`}
                          className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40 space-y-2 text-xs"
                        >
                          <div className="flex items-start gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedErrorLines((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(d.line)) next.delete(d.line);
                                  else next.add(d.line);
                                  return next;
                                })
                              }
                              className="mt-0.5 accent-primary"
                            />
                            <div className="flex-1 min-w-0">
                              <button
                                type="button"
                                onClick={() => jumpToLine(d.line)}
                                className="font-mono-code text-[11px] font-semibold text-warning hover:underline"
                              >
                                Line {d.line} · {d.severity.toUpperCase()} · {d.ruleId}
                              </button>
                              <p className="text-on-surface mt-0.5 leading-snug">{d.message}</p>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-1.5 pl-5">
                            <button
                              type="button"
                              disabled={Boolean(aiActionBusy)}
                              onClick={() => void runEditorAiAction('explain_error', [d.line])}
                              className="px-2 py-1 rounded bg-surface-container hover:bg-surface-container-high border border-outline-variant/45 text-[11px] font-semibold text-on-surface"
                            >
                              Explain Error
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(aiActionBusy)}
                              onClick={() => void runEditorAiAction('fix_error', [d.line])}
                              className="px-2 py-1 rounded bg-primary/15 hover:bg-primary/25 text-[11px] font-semibold text-primary"
                            >
                              Fix This Error
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {rightTab === 'assistant' && activeRepo && activeFile && (
              <AssistantDrawer
                messages={assistantMessages}
                sending={sendingAssistant}
                repoName={activeRepo.fullName}
                activeFilePath={activeFile.path}
                onSend={handleSendAssistant}
                stagedPatches={stagedPatches}
                onOpenPatch={(pid) => {
                  const found = stagedPatches.find((p) => p.id === pid);
                  if (found) setActivePatchModal(found);
                }}
              />
            )}

            {rightTab === 'versions' && (
              <VersionHistoryPanel
                versions={versions}
                activeFilePath={activeFile?.path || ''}
                currentContent={currentContent}
                theme={theme}
                restoring={restoringVersion}
                onRestore={handleRestoreVersion}
              />
            )}
          </div>
        </aside>
      </div>

      {/* Bottom Validation, Unit Tests & Findings Console */}
      <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-outline-variant/35 flex flex-wrap items-center gap-2">
          {[
            { id: 'validation', label: 'Parser & Linter Status' },
            { id: 'tests', label: 'Test Runner & Generated Tests' },
            { id: 'findings', label: `Static Findings (${liveAnalysis?.findings.length || 0})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setBottomTab(tab.id as typeof bottomTab)}
              className={`px-3 py-1 rounded-lg text-xs font-mono-code transition-colors ${
                bottomTab === tab.id
                  ? 'bg-primary/15 text-primary font-semibold'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-4 bg-[#0B0D14] text-white font-mono-code text-xs space-y-2 max-h-56 overflow-y-auto">
          {bottomTab === 'validation' && (
            <div className="space-y-1">
              <div className="text-[#4EDEA3]">
                Engine: {liveAnalysis?.capabilityLabel || langSpec.capabilityLabel} · AST Nodes:{' '}
                {liveAnalysis?.astNodesCount || 0} · Maintainability:{' '}
                {liveAnalysis?.maintainabilityIndex ?? 0}/100
              </div>
              {(liveAnalysis?.syntaxErrors || []).map((se, i) => (
                <div key={i} className="text-[#FF8A80]">
                  SyntaxError L{se.line}: {se.message}
                </div>
              ))}
            </div>
          )}
          {bottomTab === 'tests' && (
            <div className="space-y-2">
              {testRunOutput && <pre className="whitespace-pre-wrap text-[#35C6E8]">{testRunOutput}</pre>}
              {generatedTestCode ? (
                <pre className="whitespace-pre-wrap text-[#CBD5E1] border-t border-white/10 pt-2">
                  {generatedTestCode}
                </pre>
              ) : (
                !testRunOutput && (
                  <div className="text-[#94A3B8]">
                    Click &quot;Generate Tests&quot; or &quot;Verify &amp; Test&quot; to run compiler &amp; Python unittest verification.
                  </div>
                )
              )}
            </div>
          )}
          {bottomTab === 'findings' && (
            <div className="space-y-1">
              {(liveAnalysis?.findings || []).length === 0 ? (
                <div className="text-[#4EDEA3]">No static findings detected.</div>
              ) : (
                liveAnalysis?.findings.map((f) => (
                  <div key={f.id}>
                    <span className="text-[#FFD043]">[L{f.line} {f.severity}]</span> {f.title}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </section>

      {/* Staged Diff Approval Modal — Mandatory User Confirmation */}
      <PatchApprovalModal
        patch={activePatchModal}
        theme={theme}
        deciding={decidingPatch}
        onClose={() => setActivePatchModal(null)}
        onDecision={(pid, dec, sel) => void handlePatchDecision(pid, dec, sel)}
      />

      {/* GitHub Branches, Commits & Pull Requests Modal */}
      {activeRepo && activeRepo.sourceType === 'github' && (
        <GitHubWorkflowModal
          open={githubModalOpen}
          onClose={() => setGithubModalOpen(false)}
          token={token}
          owner={activeRepo.owner}
          repoName={activeRepo.name}
          defaultBranch={activeRepo.branch}
          files={files}
        />
      )}
    </div>
  );
}
