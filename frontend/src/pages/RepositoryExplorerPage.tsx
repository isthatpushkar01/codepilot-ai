import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import '../lib/monacoSetup';
import { getMonacoLanguageId } from '../lib/languageUtils';
import { Icon } from '../components/ui/Icon';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useTheme } from '../context/ThemeContext';
import { PageSkeleton } from '../components/ui/Skeleton';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { apiUrl } from '../lib/apiClient';

interface RepoFileRecord {
  path: string;
  language: string;
  content: string;
  sizeBytes?: number;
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

interface TreeNode {
  name: string;
  path: string;
  type: 'folder' | 'file';
  children: TreeNode[];
  file?: RepoFileRecord;
}

function buildHierarchyTree(files: RepoFileRecord[]): TreeNode[] {
  const root: TreeNode = { name: '', path: '', type: 'folder', children: [] };

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean);
    let current = root;
    let accum = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      accum = accum ? `${accum}/${part}` : part;
      const isLast = i === parts.length - 1;

      let child = current.children.find(
        (c) => c.name === part && c.type === (isLast ? 'file' : 'folder')
      );
      if (!child) {
        child = {
          name: part,
          path: accum,
          type: isLast ? 'file' : 'folder',
          children: [],
          ...(isLast ? { file } : {}),
        };
        current.children.push(child);
      }
      current = child;
    }
  }

  const sortNodes = (nodes: TreeNode[]): TreeNode[] => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      if (n.type === 'folder') sortNodes(n.children);
    }
    return nodes;
  };

  return sortNodes(root.children);
}

function formatBytes(bytes = 0): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function RepositoryExplorerPage() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const { activeRepo } = useWorkspace();
  const { theme } = useTheme();

  const [files, setFiles] = useState<RepoFileRecord[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [filter, setFilter] = useState('');
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      if (!activeRepo) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(apiUrl(`/api/repos/${encodeURIComponent(activeRepo.id)}`), {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok && mounted) {
          const data = await res.json();
          const loadedFiles: RepoFileRecord[] = data.repo?.files || [];
          setFiles(loadedFiles);
          if (loadedFiles.length > 0) {
            setSelectedPath(loadedFiles[0].path);
          }
          setCollapsedFolders(new Set());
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

  const filteredFiles = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) => f.path.toLowerCase().includes(q) || f.language.toLowerCase().includes(q)
    );
  }, [files, filter]);

  const treeNodes = useMemo(() => buildHierarchyTree(filteredFiles), [filteredFiles]);

  const activeFile = files.find((f) => f.path === selectedPath) || files[0] || null;

  const toggleFolder = (folderPath: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) next.delete(folderPath);
      else next.add(folderPath);
      return next;
    });
  };

  const handleDownloadFile = async () => {
    if (!activeRepo || !activeFile) return;
    const url = apiUrl(
      `/api/repos/${encodeURIComponent(activeRepo.id)}/files/download?path=${encodeURIComponent(
        activeFile.path
      )}`
    );
    const res = await fetch(url, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = activeFile.path.split('/').pop() || 'file.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objUrl);
  };

  const renderTree = (nodes: TreeNode[], depth = 0): React.ReactNode =>
    nodes.map((node) => {
      if (node.type === 'folder') {
        const isCollapsed = collapsedFolders.has(node.path) && !filter.trim();
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => toggleFolder(node.path)}
              style={{ paddingLeft: `${8 + depth * 14}px` }}
              className="w-full flex items-center gap-1.5 py-1.5 pr-2 rounded-lg text-left text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface transition-colors"
            >
              <Icon
                name={isCollapsed ? 'chevron_right' : 'expand_more'}
                className="text-[14px] shrink-0"
              />
              <Icon
                name={isCollapsed ? 'folder' : 'folder_open'}
                className="text-[15px] text-secondary shrink-0"
              />
              <span className="truncate font-semibold text-on-surface">{node.name}</span>
            </button>
            {!isCollapsed && <div>{renderTree(node.children, depth + 1)}</div>}
          </div>
        );
      }

      const file = node.file!;
      const isSelected = file.path === activeFile?.path;
      return (
        <button
          key={file.path}
          type="button"
          onClick={() => setSelectedPath(file.path)}
          style={{ paddingLeft: `${22 + depth * 14}px` }}
          className={`w-full flex items-center justify-between gap-2 py-1.5 pr-2.5 rounded-lg text-left transition-colors ${
            isSelected
              ? 'bg-primary text-on-primary font-semibold'
              : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <Icon name="description" className="text-[14px] shrink-0 opacity-85" />
            <span className="truncate">{node.name}</span>
          </span>
          <span className="text-[10px] opacity-80 shrink-0">
            {file.analysis?.loc || 0}L
          </span>
        </button>
      );
    });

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
            {activeRepo && (
              <span className="px-1.5 py-0.5 rounded bg-secondary/15 text-secondary text-[10px] font-bold uppercase">
                {activeRepo.sourceType}
              </span>
            )}
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold text-on-surface">
            Repository File Explorer
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/repositories/upload')}
            className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface"
          >
            Upload New Repo
          </button>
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
            Upload a ZIP archive, multi-file bundle, or project folder to browse its nested directory tree.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Collapsible Hierarchical Folder/File Tree */}
          <aside className="lg:col-span-3 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 p-4 space-y-3">
            <AnimatedInput
              compact
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter files..."
              leftIcon={<Icon name="search" className="text-[16px]" />}
            />

            <div className="flex items-center justify-between text-[11px] font-mono-code text-on-surface-variant px-1">
              <span>{filteredFiles.length} file(s)</span>
              <button
                type="button"
                onClick={() => setCollapsedFolders(new Set())}
                className="text-primary hover:underline"
              >
                Expand All
              </button>
            </div>

            <div className="space-y-0.5 max-h-[520px] overflow-y-auto codepilot-scrollbar font-mono-code text-xs">
              {renderTree(treeNodes)}
            </div>
          </aside>

          {/* Monaco Source Viewer + File Findings */}
          <section className="lg:col-span-9 space-y-4">
            <div className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-outline-variant/35 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-code">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-on-surface">{activeFile.path}</span>
                  <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-semibold">
                    {activeFile.language}
                  </span>
                  {typeof activeFile.sizeBytes === 'number' && (
                    <span className="px-2 py-0.5 rounded bg-surface-container-high text-on-surface-variant text-[10px]">
                      {formatBytes(activeFile.sizeBytes)}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-on-surface-variant">
                  {activeFile.analysis && (
                    <>
                      <span>{activeFile.analysis.astNodesCount} AST nodes</span>
                      <span>CC avg {activeFile.analysis.avgComplexity}</span>
                      <span className="text-tertiary font-semibold">
                        Maintainability {activeFile.analysis.maintainabilityIndex}/100
                      </span>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDownloadFile()}
                    className="px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface flex items-center gap-1"
                  >
                    <Icon name="download" className="text-[14px]" />
                    <span>Download</span>
                  </button>
                </div>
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
