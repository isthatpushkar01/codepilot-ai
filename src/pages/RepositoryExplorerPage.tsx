import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import '../lib/monacoSetup';
import { getMonacoLanguageId } from '../lib/languageUtils';
import { Icon } from '../components/ui/Icon';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { PageSkeleton } from '../components/ui/Skeleton';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { AnimatedSelect } from '../components/common/AnimatedSelect';

interface RepoFileRecord {
  path: string;
  language: string;
  content: string;
  analysis?: {
    capabilityTier?: string;
    capabilityLabel?: string;
    loc: number;
    astNodesCount: number;
    avgComplexity: number;
    maintainabilityIndex: number;
    findings: {
      id: string;
      title: string;
      severity: string;
      line: number;
      category: string;
    }[];
  };
}

interface RemoteTreeItem {
  path: string;
  type: 'blob' | 'tree';
  size?: number;
}

export function RepositoryExplorerPage() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const { activeRepo, refreshWorkspace } = useWorkspace();
  const { theme } = useTheme();
  const { addToast } = useToast();

  const [files, setFiles] = useState<RepoFileRecord[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);

  // Remote GitHub tree / branch browsing for connected GitHub repos
  const [remoteBranches, setRemoteBranches] = useState<string[]>([]);
  const [activeBranch, setActiveBranch] = useState<string>('');
  const [remotePaths, setRemotePaths] = useState<RemoteTreeItem[]>([]);
  const [fetchingRemoteFile, setFetchingRemoteFile] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      if (!activeRepo || !token) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setActiveBranch(activeRepo.branch);
      try {
        const res = await fetch(`/api/repos/${encodeURIComponent(activeRepo.id)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && mounted) {
          const data = await res.json();
          const loadedFiles: RepoFileRecord[] = data.repo?.files || [];
          setFiles(loadedFiles);
          if (loadedFiles.length > 0) {
            setSelectedPath(loadedFiles[0].path);
          }

          if (data.repo?.sourceType === 'github' && data.repo.owner && data.repo.name) {
            const [brRes, treeRes] = await Promise.all([
              fetch(
                `/api/github/repos/${encodeURIComponent(data.repo.owner)}/${encodeURIComponent(data.repo.name)}/branches`,
                { headers: { Authorization: `Bearer ${token}` } }
              ).catch(() => null),
              fetch(
                `/api/github/repos/${encodeURIComponent(data.repo.owner)}/${encodeURIComponent(data.repo.name)}/tree?branch=${encodeURIComponent(data.repo.branch)}`,
                { headers: { Authorization: `Bearer ${token}` } }
              ).catch(() => null),
            ]);
            if (mounted && brRes?.ok) {
              const bd = await brRes.json();
              setRemoteBranches((bd.branches || []).map((b: { name: string }) => b.name));
            }
            if (mounted && treeRes?.ok) {
              const td = await treeRes.json();
              setRemotePaths((td.entries || []).filter((e: RemoteTreeItem) => e.type === 'blob'));
            }
          } else {
            setRemoteBranches([]);
            setRemotePaths([]);
          }
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, [activeRepo, token]);

  const handleLoadRemoteFile = async (filePath: string) => {
    if (!activeRepo || !token) return;
    setFetchingRemoteFile(filePath);
    try {
      const res = await fetch(
        `/api/github/repos/${encodeURIComponent(activeRepo.owner)}/${encodeURIComponent(activeRepo.name)}/file?path=${encodeURIComponent(filePath)}&branch=${encodeURIComponent(activeBranch || activeRepo.branch)}&repoId=${encodeURIComponent(activeRepo.id)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const data = await res.json();
      if (!res.ok || !data.file) {
        addToast({ title: data.error || 'Could not load remote file', variant: 'error' });
        return;
      }
      setFiles((prev) => {
        const exists = prev.some((f) => f.path === data.file.path);
        return exists
          ? prev.map((f) => (f.path === data.file.path ? data.file : f))
          : [...prev, data.file];
      });
      setSelectedPath(data.file.path);
      void refreshWorkspace();
    } finally {
      setFetchingRemoteFile(null);
    }
  };

  const handleSwitchBranch = async (nextBranch: string) => {
    if (!activeRepo || !token) return;
    setActiveBranch(nextBranch);
    const treeRes = await fetch(
      `/api/github/repos/${encodeURIComponent(activeRepo.owner)}/${encodeURIComponent(activeRepo.name)}/tree?branch=${encodeURIComponent(nextBranch)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (treeRes.ok) {
      const td = await treeRes.json();
      setRemotePaths((td.entries || []).filter((e: RemoteTreeItem) => e.type === 'blob'));
      addToast({ title: `Switched tree to branch ${nextBranch}`, variant: 'info' });
    }
  };

  const mergedTreeList = useMemo(() => {
    const cachedMap = new Map(files.map((f) => [f.path, f]));
    const allPaths = new Set<string>([...files.map((f) => f.path), ...remotePaths.map((r) => r.path)]);
    const q = filter.trim().toLowerCase();
    return Array.from(allPaths)
      .filter((p) => !q || p.toLowerCase().includes(q) || (cachedMap.get(p)?.language || '').toLowerCase().includes(q))
      .slice(0, 200)
      .map((p) => ({
        path: p,
        cached: cachedMap.get(p),
      }));
  }, [files, remotePaths, filter]);

  const activeFile = files.find((f) => f.path === selectedPath) || files[0] || null;

  if (loading) return <PageSkeleton message="Loading repository file tree..." />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono-code text-on-surface-variant mb-1">
            <Link to="/repositories" className="hover:text-primary">
              Repositories
            </Link>
            <span>/</span>
            <span className="text-primary font-semibold">{activeRepo?.fullName || 'Explorer'}</span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold text-on-surface">
            Repository File Explorer
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {remoteBranches.length > 0 && (
            <div className="w-44">
              <AnimatedSelect
                compact
                value={activeBranch}
                onChange={(e) => void handleSwitchBranch(e.target.value)}
              >
                {remoteBranches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </AnimatedSelect>
            </div>
          )}
          <button
            type="button"
            onClick={() => navigate('/ast-explorer')}
            className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface"
          >
            Inspect AST Tree
          </button>
          <button
            type="button"
            onClick={() => navigate('/ast-explorer/graph')}
            className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface"
          >
            AST Graph View
          </button>
          <button
            type="button"
            onClick={() => navigate('/refactoring-studio')}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold shadow-sm"
          >
            Open in Code Studio
          </button>
        </div>
      </div>

      {!activeFile ? (
        <div className="p-12 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-center space-y-3">
          <Icon name="folder_off" className="text-[36px] text-on-surface-variant" />
          <div className="font-geist text-lg font-semibold text-on-surface">No source files loaded</div>
          <p className="text-xs text-on-surface-variant">
            Connect GitHub App or upload a ZIP archive to browse its live file tree.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* File Tree (Cached + On-demand remote files) */}
          <aside className="lg:col-span-3 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 p-4 space-y-3">
            <AnimatedInput
              compact
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter file tree..."
              leftIcon={<Icon name="search" className="text-[16px]" />}
            />

            <div className="space-y-1 max-h-[540px] overflow-y-auto codepilot-scrollbar font-mono-code text-xs">
              {mergedTreeList.map((entry) => {
                const isSelected = entry.path === activeFile.path;
                const isRemoteOnly = !entry.cached;
                return (
                  <button
                    key={entry.path}
                    type="button"
                    onClick={() => {
                      if (entry.cached) setSelectedPath(entry.path);
                      else void handleLoadRemoteFile(entry.path);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors ${
                      isSelected
                        ? 'bg-primary text-on-primary font-semibold'
                        : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                    }`}
                  >
                    <span className="truncate">{entry.path}</span>
                    <span className="text-[10px] opacity-80 shrink-0">
                      {fetchingRemoteFile === entry.path
                        ? '...'
                        : isRemoteOnly
                        ? 'fetch'
                        : `${entry.cached?.analysis?.loc || 0}L`}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Monaco Source Viewer + File Findings */}
          <section className="lg:col-span-9 space-y-4">
            <div className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-outline-variant/35 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-code">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-on-surface">{activeFile.path}</span>
                  <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-semibold">
                    {activeFile.language}
                  </span>
                  {activeFile.analysis?.capabilityLabel && (
                    <span className="px-2 py-0.5 rounded bg-surface-container-high text-on-surface-variant text-[10px]">
                      {activeFile.analysis.capabilityLabel}
                    </span>
                  )}
                </div>
                {activeFile.analysis && (
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-on-surface-variant">
                    <span>{activeFile.analysis.astNodesCount} AST nodes</span>
                    <span>CC avg {activeFile.analysis.avgComplexity}</span>
                    <span className="text-tertiary font-semibold">
                      Maintainability {activeFile.analysis.maintainabilityIndex}/100
                    </span>
                  </div>
                )}
              </div>

              <div className="h-[460px] w-full">
                <Editor
                  height="100%"
                  language={getMonacoLanguageId(activeFile.language || activeFile.path)}
                  value={activeFile.content}
                  theme={theme === 'dark' ? 'vs-dark' : 'light'}
                  loading={
                    <GlobalLoader
                      variant="section"
                      contained={false}
                      minHeight="420px"
                      message="Loading Monaco Editor..."
                    />
                  }
                  options={{
                    readOnly: true,
                    minimap: { enabled: false },
                    fontSize: 13,
                    scrollBeyondLastLine: false,
                  }}
                />
              </div>
            </div>

            {activeFile.analysis && activeFile.analysis.findings.length > 0 && (
              <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 space-y-2">
                <div className="text-xs font-mono-code font-semibold uppercase text-on-surface-variant">
                  Static Findings in {activeFile.path} ({activeFile.analysis.findings.length})
                </div>
                <div className="space-y-1.5">
                  {activeFile.analysis.findings.map((f) => (
                    <div
                      key={f.id}
                      className="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/35 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono-code font-semibold text-warning mr-2">
                          L{f.line} · {f.severity}
                        </span>
                        <span className="text-on-surface font-medium">{f.title}</span>
                      </div>
                      <span className="font-mono-code text-[11px] text-on-surface-variant shrink-0">
                        {f.category}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
