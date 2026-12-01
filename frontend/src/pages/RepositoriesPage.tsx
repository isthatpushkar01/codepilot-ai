import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { AnimatedSelect } from '../components/common/AnimatedSelect';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { useAuth } from '../context/AuthContext';
import { useWorkspace, type WorkspaceRepo } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';
import { apiUrl } from '../lib/apiClient';

interface ShareItem {
  id: string;
  role: string;
  userId: string;
  name: string;
  email: string;
}

function formatBytes(bytes = 0): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function RepositoriesPage() {
  const navigate = useNavigate();
  const { user, token, hasPermission, storageStatus } = useAuth();
  const { repos, activeRepo, setActiveRepo, refreshWorkspace } = useWorkspace();
  const { addToast } = useToast();

  const [langFilter, setLangFilter] = useState<string>('All');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'updated' | 'score' | 'issues' | 'nodes'>('updated');
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);

  // Rename / Edit Metadata modal
  const [editRepo, setEditRepo] = useState<WorkspaceRepo | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceRepo | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Share Access modal
  const [shareTarget, setShareTarget] = useState<WorkspaceRepo | null>(null);
  const [shares, setShares] = useState<ShareItem[]>([]);
  const [loadingShares, setLoadingShares] = useState(false);
  const [shareEmail, setShareEmail] = useState('');
  const [shareRole, setShareRole] = useState<'VIEWER' | 'REVIEWER' | 'DEVELOPER'>('VIEWER');
  const [sharing, setSharing] = useState(false);

  const filteredRepos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return repos
      .filter((r) => (langFilter === 'All' ? true : r.language === langFilter))
      .filter((r) => (sourceFilter === 'ALL' ? true : r.sourceType.toUpperCase() === sourceFilter))
      .filter(
        (r) =>
          !q ||
          r.fullName.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.language.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        if (sortBy === 'score') return b.qualityScore - a.qualityScore;
        if (sortBy === 'issues') return b.issuesCount - a.issuesCount;
        if (sortBy === 'nodes') return b.astNodes - a.astNodes;
        return (
          new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
        );
      });
  }, [repos, langFilter, sourceFilter, searchQuery, sortBy]);

  const totalAst = repos.reduce((acc, r) => acc + r.astNodes, 0);
  const totalBytes = repos.reduce((acc, r) => acc + (r.totalSizeBytes || 0), 0);
  const meanQuality = repos.length
    ? (repos.reduce((acc, r) => acc + r.qualityScore, 0) / repos.length).toFixed(1)
    : '0.0';

  const authHeaders = (): Record<string, string> => ({
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });

  const handleAnalyzeRepo = async (repo: WorkspaceRepo) => {
    setAnalyzingId(repo.id);
    try {
      const res = await fetch(apiUrl(`/api/repos/${encodeURIComponent(repo.id)}/analyze`), {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast({ title: data.error || 'Analysis failed', variant: 'error' });
        return;
      }
      await refreshWorkspace();
      addToast({
        title: `Analyzed ${repo.name}`,
        description: `Quality ${data.repo?.qualityScore ?? repo.qualityScore}/100 · ${data.repo?.issuesCount ?? repo.issuesCount} finding(s)`,
        variant: 'success',
      });
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRepo) return;
    setSavingMeta(true);
    try {
      const res = await fetch(apiUrl(`/api/repos/${encodeURIComponent(editRepo.id)}`), {
        method: 'PATCH',
        credentials: 'include',
        headers: authHeaders(),
        body: JSON.stringify({ name: editName.trim(), description: editDesc.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast({ title: data.error || 'Update failed', variant: 'error' });
        return;
      }
      await refreshWorkspace();
      setEditRepo(null);
      addToast({ title: 'Repository updated', variant: 'success' });
    } finally {
      setSavingMeta(false);
    }
  };

  const handleDeleteRepo = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(apiUrl(`/api/repos/${encodeURIComponent(deleteTarget.id)}`), {
        method: 'DELETE',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) {
        addToast({ title: data.error || 'Delete failed', variant: 'error' });
        return;
      }
      await refreshWorkspace();
      setDeleteTarget(null);
      addToast({ title: `Deleted ${deleteTarget.name}`, variant: 'info' });
    } finally {
      setDeleting(false);
    }
  };

  const openShareModal = async (repo: WorkspaceRepo) => {
    setShareTarget(repo);
    setShares([]);
    setLoadingShares(true);
    try {
      const res = await fetch(apiUrl(`/api/repos/${encodeURIComponent(repo.id)}`), {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setShares(data.repo?.shares || []);
      }
    } finally {
      setLoadingShares(false);
    }
  };

  const handleAddShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareTarget || !shareEmail.trim()) return;
    setSharing(true);
    try {
      const res = await fetch(apiUrl(`/api/repos/${encodeURIComponent(shareTarget.id)}/share`), {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(),
        body: JSON.stringify({ email: shareEmail.trim(), role: shareRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast({ title: data.error || 'Unable to share repository', variant: 'error' });
        return;
      }
      setShareEmail('');
      await openShareModal(shareTarget);
      await refreshWorkspace();
      addToast({ title: 'Collaborator granted access', variant: 'success' });
    } finally {
      setSharing(false);
    }
  };

  const handleRevokeShare = async (shareId: string) => {
    if (!shareTarget) return;
    const res = await fetch(
      apiUrl(`/api/repos/${encodeURIComponent(shareTarget.id)}/share/${encodeURIComponent(shareId)}`),
      {
        method: 'DELETE',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );
    if (res.ok) {
      setShares((prev) => prev.filter((s) => s.id !== shareId));
      await refreshWorkspace();
      addToast({ title: 'Collaborator access revoked', variant: 'info' });
    }
  };

  const canManageRepo = (repo: WorkspaceRepo) =>
    hasPermission('repo:delete') ||
    repo.accessRole === 'OWNER' ||
    user?.systemRole === 'PLATFORM_ADMIN' ||
    user?.systemRole === 'ORG_ADMIN';

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono-code text-on-surface-variant mb-1">
            <span>Workspaces</span>
            <span>/</span>
            <span className="text-primary font-semibold">{user?.organization || 'workspace'}</span>
            <span>/</span>
            <span>Repository Management</span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            Repository Management
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Upload ZIP archives, multi-file bundles, or project folders, then explore files, run AST analysis, and manage collaborator RBAC access.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => navigate('/repositories/explorer')}
            className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface hover:border-primary/50"
          >
            File Explorer →
          </button>
          {hasPermission('repo:create') && (
            <button
              type="button"
              onClick={() => navigate('/repositories/upload')}
              className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold shadow-sm hover:opacity-95 flex items-center gap-1.5"
            >
              <Icon name="upload_file" className="text-[16px]" />
              <span>Upload Repository</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Instrument Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'WORKSPACES',
            value: String(repos.length),
            sub: `${formatBytes(totalBytes)} indexed`,
            icon: 'deployed_code',
            color: 'text-primary',
          },
          {
            label: 'TOTAL AST NODES',
            value: totalAst.toLocaleString(),
            sub: 'TS Compiler + Python AST',
            icon: 'account_tree',
            color: 'text-secondary',
          },
          {
            label: 'MEAN QUALITY',
            value: meanQuality,
            sub: 'Maintainability Index',
            icon: 'verified',
            color: 'text-tertiary',
          },
          {
            label: 'OBJECT STORAGE',
            value: storageStatus.permanentStorageConfigured ? 'S3 / R2' : 'Local Disk',
            sub: storageStatus.bucket,
            icon: 'cloud_queue',
            color: storageStatus.permanentStorageConfigured ? 'text-tertiary' : 'text-warning',
          },
        ].map((m) => (
          <div
            key={m.label}
            className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45"
          >
            <div className="flex items-center justify-between text-[11px] font-mono-code text-on-surface-variant">
              <span>{m.label}</span>
              <Icon name={m.icon} className={`text-[18px] ${m.color}`} />
            </div>
            <div className="mt-2 font-geist text-2xl font-semibold text-on-surface tabular-nums truncate">
              {m.value}
            </div>
            <div className="mt-1 text-xs text-on-surface-variant truncate">{m.sub}</div>
          </div>
        ))}
      </div>

      {/* Upload Modes Banner */}
      <div className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-dashed border-outline-variant/80 hover:border-secondary transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-secondary/15 text-secondary flex items-center justify-center shrink-0">
            <Icon name="drive_folder_upload" className="text-[22px]" />
          </div>
          <div>
            <h2 className="font-geist text-base font-semibold text-on-surface">
              Upload ZIP Archive, Multiple Files, or Project Folder
            </h2>
            <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
              Validates filenames, blocks executables and Zip-Slip traversal, stores file blobs cleanly outside PostgreSQL, and runs immediate AST &amp; CWE scans.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/repositories/upload')}
          className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:opacity-95 whitespace-nowrap shrink-0"
        >
          Open Upload Studio →
        </button>
      </div>

      {repos.length > 0 ? (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {Array.from(
                new Set(['All', 'TypeScript', 'JavaScript', 'Python', 'Go', 'Rust', ...repos.map((r) => r.language)])
              ).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLangFilter(lang)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono-code transition-colors ${
                    langFilter === lang
                      ? 'bg-primary text-on-primary font-semibold'
                      : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="w-36">
                <AnimatedSelect
                  compact
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                >
                  <option value="ALL">All Uploads</option>
                  <option value="ZIP">ZIP Archive</option>
                  <option value="MULTI_FILE">Multiple Files</option>
                  <option value="FOLDER">Folder Upload</option>
                  <option value="SAMPLE">Starter Sample</option>
                </AnimatedSelect>
              </div>
              <div className="flex-1 sm:w-56">
                <AnimatedInput
                  compact
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter repositories..."
                  leftIcon={<Icon name="search" className="text-[16px]" />}
                />
              </div>
              <AnimatedSelect
                compact
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              >
                <option value="updated">Sort: Recently Updated</option>
                <option value="score">Sort: Quality Score</option>
                <option value="nodes">Sort: AST Nodes</option>
                <option value="issues">Sort: Open Issues</option>
              </AnimatedSelect>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredRepos.map((repo) => {
              const manageable = canManageRepo(repo);
              const isBusy = analyzingId === repo.id;
              return (
                <div
                  key={repo.id}
                  className={`p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border transition-all flex flex-col justify-between gap-4 ${
                    activeRepo?.id === repo.id
                      ? 'border-primary ring-1 ring-primary/25'
                      : 'border-outline-variant/45 hover:border-primary/45'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono-code text-on-surface-variant">
                          <span className="px-1.5 py-0.5 rounded bg-secondary/15 text-secondary font-bold uppercase">
                            {repo.sourceType}
                          </span>
                          <span>{repo.filesCount} files</span>
                          {typeof repo.totalFolders === 'number' && (
                            <span>· {repo.totalFolders} folders</span>
                          )}
                          <span>· {formatBytes(repo.totalSizeBytes || 0)}</span>
                        </div>
                        <h3 className="font-geist text-base font-semibold text-on-surface truncate mt-1">
                          {repo.name}
                        </h3>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-surface-container-high font-mono-code text-[11px] font-bold text-on-surface shrink-0">
                        {repo.langBadge}
                      </span>
                    </div>

                    <p className="text-xs text-on-surface-variant mt-2 leading-relaxed line-clamp-2">
                      {repo.description}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-surface-container-low text-center font-mono-code">
                      <div>
                        <div className="text-[10px] text-on-surface-variant">QUALITY</div>
                        <div className="text-xs font-semibold text-tertiary tabular-nums">
                          {repo.qualityScore}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-on-surface-variant">AST NODES</div>
                        <div className="text-xs font-semibold text-on-surface tabular-nums">
                          {repo.astNodes.toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-on-surface-variant">ISSUES</div>
                        <div
                          className={`text-xs font-semibold tabular-nums ${
                            repo.issuesCount > 5
                              ? 'text-error'
                              : repo.issuesCount > 0
                              ? 'text-warning'
                              : 'text-tertiary'
                          }`}
                        >
                          {repo.issuesCount}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-1">
                        {manageable && (
                          <>
                            <button
                              type="button"
                              title="Rename / Edit Description"
                              onClick={() => {
                                setEditRepo(repo);
                                setEditName(repo.name);
                                setEditDesc(repo.description);
                              }}
                              className="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface"
                            >
                              <Icon name="edit" className="text-[15px]" />
                            </button>
                            <button
                              type="button"
                              title="Share Repository Access"
                              onClick={() => void openShareModal(repo)}
                              className="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-secondary"
                            >
                              <Icon name="group_add" className="text-[15px]" />
                            </button>
                            <button
                              type="button"
                              title="Delete Repository"
                              onClick={() => setDeleteTarget(repo)}
                              className="p-1.5 rounded-lg bg-surface-container hover:bg-error/15 text-on-surface-variant hover:text-error"
                            >
                              <Icon name="delete" className="text-[15px]" />
                            </button>
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAnalyzeRepo(repo)}
                          className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-mono-code text-on-surface transition-colors disabled:opacity-50"
                        >
                          {isBusy ? '...' : 'Analyze'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRepo(repo);
                            navigate('/repositories/explorer');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-mono-code text-on-surface transition-colors"
                        >
                          Explore
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRepo(repo);
                            navigate('/refactoring-studio');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-primary/15 hover:bg-primary/25 text-xs font-mono-code font-semibold text-primary transition-colors"
                        >
                          Studio
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="py-16 px-6 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-dashed border-outline-variant/70 text-center max-w-2xl mx-auto">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-primary/15 text-primary flex items-center justify-center mb-4">
            <Icon name="folder_off" className="text-[28px]" />
          </div>
          <h3 className="font-geist text-xl font-semibold text-on-surface">
            Upload Your First Repository
          </h3>
          <p className="text-sm text-on-surface-variant mt-2 max-w-md mx-auto">
            Upload a local .zip archive, select multiple files, or upload an entire project folder to start AST analysis and refactoring.
          </p>
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={() => navigate('/repositories/upload')}
              className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
            >
              Open Repository Upload Studio
            </button>
          </div>
        </div>
      )}

      {/* Edit Metadata Modal */}
      {editRepo && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setEditRepo(null)}
        >
          <form
            onSubmit={handleSaveMetadata}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-geist text-lg font-semibold text-on-surface">
              Edit Repository Details
            </h3>
            <AnimatedInput
              compact
              label="Repository Name"
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              required
            />
            <AnimatedInput
              compact
              label="Description"
              type="text"
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditRepo(null)}
                className="px-4 py-2 rounded-lg bg-surface-container text-xs font-semibold text-on-surface"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMeta}
                className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5"
              >
                {savingMeta ? <GlobalLoader variant="inline" message="Saving..." /> : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Share Repository Modal */}
      {shareTarget && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setShareTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-geist text-lg font-semibold text-on-surface">
                  Share &quot;{shareTarget.name}&quot;
                </h3>
                <p className="text-xs text-on-surface-variant">
                  Grant verified collaborators RBAC access to inspect ASTs or propose/approve refactors.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareTarget(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            </div>

            <form onSubmit={handleAddShare} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs">
              <div className="sm:col-span-6">
                <AnimatedInput
                  compact
                  label="Collaborator Email"
                  type="email"
                  value={shareEmail}
                  onChange={(e) => setShareEmail(e.target.value)}
                  placeholder="teammate@company.dev"
                  required
                />
              </div>
              <div className="sm:col-span-3">
                <AnimatedSelect
                  compact
                  label="Role"
                  value={shareRole}
                  onChange={(e) => setShareRole(e.target.value as typeof shareRole)}
                >
                  <option value="VIEWER">Viewer</option>
                  <option value="REVIEWER">Reviewer</option>
                  <option value="DEVELOPER">Developer</option>
                </AnimatedSelect>
              </div>
              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={sharing}
                  className="w-full h-9 rounded-lg bg-primary text-on-primary font-semibold hover:opacity-95"
                >
                  {sharing ? '...' : 'Share'}
                </button>
              </div>
            </form>

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {loadingShares ? (
                <GlobalLoader variant="inline" message="Loading collaborators..." />
              ) : shares.length === 0 ? (
                <div className="p-4 rounded-xl bg-surface-container-low text-xs text-on-surface-variant text-center">
                  Only you (and your organization admins if enabled) can access this repository.
                </div>
              ) : (
                shares.map((s) => (
                  <div
                    key={s.id}
                    className="p-2.5 rounded-xl bg-surface-container-low border border-outline-variant/35 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-on-surface truncate">{s.name}</div>
                      <div className="font-mono-code text-[11px] text-on-surface-variant truncate">
                        {s.email}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-mono-code text-[10px] font-bold">
                        {s.role}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleRevokeShare(s.id)}
                        className="text-on-surface-variant hover:text-error"
                      >
                        <Icon name="person_remove" className="text-[16px]" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-error/15 text-error flex items-center justify-center">
                <Icon name="delete_forever" className="text-[20px]" />
              </div>
              <h3 className="font-geist text-base font-semibold text-on-surface">
                Delete Repository?
              </h3>
            </div>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              Permanently remove <strong>{deleteTarget.name}</strong>, all {deleteTarget.filesCount} file records, AST snapshots, and stored object artifacts? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg bg-surface-container text-xs font-semibold text-on-surface"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteRepo()}
                className="px-4 py-2 rounded-lg bg-error text-on-error text-xs font-semibold flex items-center gap-1.5"
              >
                {deleting ? <GlobalLoader variant="inline" message="Deleting..." /> : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
