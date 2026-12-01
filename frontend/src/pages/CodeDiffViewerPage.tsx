import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { DiffEditor } from '@monaco-editor/react';
import '../lib/monacoSetup';
import { getMonacoLanguageId } from '../lib/languageUtils';
import { Icon } from '../components/ui/Icon';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { AnimatedSelect } from '../components/common/AnimatedSelect';
import { apiUrl } from '../lib/apiClient';

interface RepoFileItem {
  path: string;
  language: string;
  content: string;
}

export function CodeDiffViewerPage() {
  const location = useLocation();
  const state = (location.state as { filePath?: string; original?: string; modified?: string; language?: string } | null) ?? {};

  const { user, token } = useAuth();
  const { activeRepo, refreshWorkspace } = useWorkspace();
  const { theme } = useTheme();
  const { addToast } = useToast();

  const [files, setFiles] = useState<RepoFileItem[]>([]);
  const [filePath, setFilePath] = useState(state.filePath || '');
  const [original, setOriginal] = useState(state.original || '');
  const [modified, setModified] = useState(state.modified || '');
  const [renderSideBySide, setRenderSideBySide] = useState(true);
  const [loadingRepo, setLoadingRepo] = useState(false);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (state.original && state.modified) return;
    let active = true;
    const loadRepo = async () => {
      if (!activeRepo || !user) return;
      setLoadingRepo(true);
      try {
        const res = await fetch(apiUrl(`/api/repos/${encodeURIComponent(activeRepo.id)}`), {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok && active) {
          const data = await res.json();
          const list: RepoFileItem[] = data.repo?.files || [];
          setFiles(list);
          if (list.length > 0) {
            const target = list.find((f) => f.path === state.filePath) || list[0];
            setFilePath(target.path);
            setOriginal(target.content);
            setModified(target.content);
          }
        }
      } finally {
        if (active) setLoadingRepo(false);
      }
    };
    void loadRepo();
    return () => {
      active = false;
    };
  }, [activeRepo, user, token, state.filePath, state.modified, state.original]);

  const handleAiSynthesize = async () => {
    if (!original || !user) return;
    setGenerating(true);
    try {
      const res = await fetch(apiUrl('/api/refactor/generate'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          filePath: filePath || 'module.ts',
          sourceCode: original,
          mode: 'Complexity & Security Remediation',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast({ title: 'AI Diff Generation Failed', description: data.error, variant: 'error' });
        return;
      }
      setModified(data.result.refactoredCode);
      addToast({
        title: `Patch Synthesized (${data.result.validation.qaStatus})`,
        description: data.result.optimizationSummary,
        variant: data.result.validation.syntaxValid ? 'success' : 'warning',
      });
    } catch (err) {
      addToast({
        title: 'AI Diff Error',
        description: err instanceof Error ? err.message : 'Unable to generate diff.',
        variant: 'error',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadModified = () => {
    const blob = new Blob([modified], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = (filePath || 'refactored_file.ts').split('/').pop() || 'refactored.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveToWorkspace = async () => {
    if (!activeRepo || !user || !filePath) return;
    try {
      const res = await fetch(apiUrl(`/api/repos/${encodeURIComponent(activeRepo.id)}/file`), {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ filePath, content: modified }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        addToast({
          title: 'Workspace Save Failed',
          description: err.error || `HTTP ${res.status}`,
          variant: 'error',
        });
        return;
      }
      setOriginal(modified);
      await refreshWorkspace();
      addToast({ title: 'Saved to Workspace Copy', description: filePath, variant: 'success' });
    } catch (err) {
      addToast({
        title: 'Save Error',
        description: err instanceof Error ? err.message : 'Unable to save file to workspace.',
        variant: 'error',
      });
    }
  };

  const monacoLang = getMonacoLanguageId(state.language || filePath);

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono-code text-on-surface-variant mb-1">
            <Link to="/refactoring-studio" className="hover:text-primary">
              Refactoring Studio
            </Link>
            <span>/</span>
            <span className="text-primary font-semibold">Code Diff Viewer</span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold text-on-surface">
            Monaco Diff Inspector
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {files.length > 0 && (
            <AnimatedSelect
              compact
              value={filePath}
              onChange={(e) => {
                const chosen = files.find((f) => f.path === e.target.value);
                if (chosen) {
                  setFilePath(chosen.path);
                  setOriginal(chosen.content);
                  setModified(chosen.content);
                }
              }}
            >
              {files.map((f) => (
                <option key={f.path} value={f.path}>
                  {f.path}
                </option>
              ))}
            </AnimatedSelect>
          )}

          <button
            type="button"
            onClick={() => setRenderSideBySide((v) => !v)}
            className="px-3 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface"
          >
            {renderSideBySide ? 'Inline Diff' : 'Split Diff'}
          </button>

          <button
            type="button"
            onClick={handleAiSynthesize}
            disabled={generating || !original}
            className="px-3.5 py-2 rounded-lg bg-secondary text-on-secondary text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
          >
            {generating ? (
              <GlobalLoader variant="inline" message="Refactoring your code..." />
            ) : (
              <>
                <Icon name="auto_fix_high" className="text-[15px]" />
                <span>Generate AI Refactor</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadModified}
            disabled={!modified}
            className="px-3 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface"
          >
            Download Modified
          </button>

          <button
            type="button"
            onClick={handleSaveToWorkspace}
            disabled={!activeRepo || original === modified}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold disabled:opacity-50"
          >
            Apply to Workspace
          </button>
        </div>
      </div>

      <div className="h-[600px] rounded-2xl overflow-hidden border border-outline-variant/50 bg-surface-container-lowest dark:bg-[#0B0D14]">
        {loadingRepo ? (
          <GlobalLoader variant="section" contained={false} minHeight="580px" message="Loading repository files for diff..." />
        ) : (
          <DiffEditor
            height="100%"
            language={monacoLang}
            original={original}
            modified={modified}
            keepCurrentOriginalModel
            keepCurrentModifiedModel
            theme={theme === 'dark' ? 'vs-dark' : 'light'}
            loading={<GlobalLoader variant="section" contained={false} minHeight="580px" message="Loading Monaco Diff Inspector..." />}
            options={{
              renderSideBySide,
              readOnly: false,
              minimap: { enabled: false },
              fontSize: 13,
            }}
          />
        )}
      </div>
    </div>
  );
}
