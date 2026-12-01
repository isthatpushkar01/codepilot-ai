import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { AnimatedSelect } from '../components/common/AnimatedSelect';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';

type ViewMode = 'grid' | 'empty';

export function RepositoriesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { repos, activeRepo, setActiveRepo } = useWorkspace();

  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [langFilter, setLangFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'score' | 'issues' | 'nodes'>('score');

  const filteredRepos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return repos
      .filter((r) => (langFilter === 'All' ? true : r.language === langFilter))
      .filter(
        (r) =>
          !q ||
          r.fullName.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.branch.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        if (sortBy === 'score') return b.qualityScore - a.qualityScore;
        if (sortBy === 'issues') return b.issuesCount - a.issuesCount;
        return b.astNodes - a.astNodes;
      });
  }, [repos, langFilter, searchQuery, sortBy]);

  const totalAst = repos.reduce((acc, r) => acc + r.astNodes, 0);
  const meanQuality = repos.length
    ? (repos.reduce((acc, r) => acc + r.qualityScore, 0) / repos.length).toFixed(1)
    : '0.0';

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
            Connect GitHub repositories, inspect real ZIP archives, and browse AST-indexed workspace files.
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-surface-container-low border border-outline-variant/40 self-start">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono-code transition-colors ${
              viewMode === 'grid'
                ? 'bg-primary text-on-primary font-semibold shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Repository Grid
          </button>
          <button
            type="button"
            onClick={() => navigate('/repositories/explorer')}
            className="px-3 py-1.5 rounded-lg text-xs font-mono-code text-on-surface-variant hover:text-on-surface transition-colors"
          >
            File Explorer →
          </button>
          <button
            type="button"
            onClick={() => setViewMode('empty')}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono-code transition-colors ${
              viewMode === 'empty'
                ? 'bg-primary text-on-primary font-semibold shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Empty Preview
          </button>
        </div>
      </div>

      {/* 4 Instrument Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'CONNECTED REPOS', value: String(repos.length), sub: 'GitHub + ZIP + Sample', icon: 'deployed_code', color: 'text-primary' },
          { label: 'TOTAL AST NODES', value: totalAst.toLocaleString(), sub: 'TS Compiler + Python AST', icon: 'account_tree', color: 'text-secondary' },
          { label: 'MEAN QUALITY', value: meanQuality, sub: 'Maintainability Index', icon: 'verified', color: 'text-tertiary' },
          { label: 'ACTIVE TARGET', value: activeRepo?.name || 'None', sub: activeRepo?.branch || 'Select repo', icon: 'bolt', color: 'text-warning' },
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

      {/* Dual Onboarding Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <Icon name="hub" className="text-[22px]" />
            </div>
            <div>
              <h2 className="font-geist text-base font-semibold text-on-surface">
                Connect GitHub Repository
              </h2>
              <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                Fetch real repository file trees from GitHub API and run immediate AST &amp; CWE analysis across branches.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/repositories/github')}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
          >
            Connect GitHub →
          </button>
        </div>

        <div className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-dashed border-outline-variant/80 hover:border-secondary transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-secondary/15 text-secondary flex items-center justify-center shrink-0">
              <Icon name="upload_file" className="text-[22px]" />
            </div>
            <div>
              <h2 className="font-geist text-base font-semibold text-on-surface">
                Upload ZIP Archive
              </h2>
              <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                Extract real source files from local .zip bundles with path-traversal protection and instant AST metrics.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/repositories/upload')}
            className="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/50 text-xs font-semibold text-on-surface whitespace-nowrap shrink-0"
          >
            Upload .ZIP →
          </button>
        </div>
      </div>

      {viewMode === 'grid' && repos.length > 0 ? (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {Array.from(
                new Set(['All', 'TypeScript', 'JavaScript', 'Python', 'Java', 'Go', 'Rust', ...repos.map((r) => r.language)])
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
              <div className="flex-1 sm:w-64">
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
                onChange={(e) => setSortBy(e.target.value as 'score' | 'issues' | 'nodes')}
              >
                <option value="score">Sort: Quality Score</option>
                <option value="nodes">Sort: AST Nodes</option>
                <option value="issues">Sort: Open Issues</option>
              </AnimatedSelect>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredRepos.map((repo) => (
              <div
                key={repo.id}
                className={`p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border transition-all flex flex-col justify-between gap-4 ${
                  activeRepo?.id === repo.id
                    ? 'border-primary ring-1 ring-primary/25'
                    : 'border-outline-variant/45 hover:border-primary/45'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono-code text-on-surface-variant">
                        {repo.owner} · {repo.lastAnalyzed}
                      </div>
                      <h3 className="font-geist text-base font-semibold text-on-surface truncate mt-0.5">
                        {repo.name}
                      </h3>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-surface-container-high font-mono-code text-[11px] font-bold text-on-surface shrink-0">
                      {repo.langBadge}
                    </span>
                  </div>

                  <p className="text-xs text-on-surface-variant mt-2.5 leading-relaxed line-clamp-2">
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

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono-code text-on-surface-variant">
                      <Icon name="fork_right" className="text-[14px] text-secondary" />
                      {repo.branch}
                    </span>
                    <div className="flex items-center gap-1.5">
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
                          navigate('/ast-explorer/graph');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-mono-code text-on-surface transition-colors"
                      >
                        AST Graph
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveRepo(repo);
                          navigate('/refactoring-studio');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-primary/15 hover:bg-primary/25 text-xs font-mono-code font-semibold text-primary transition-colors"
                      >
                        Refactor
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="py-16 px-6 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-dashed border-outline-variant/70 text-center max-w-2xl mx-auto">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-primary/15 text-primary flex items-center justify-center mb-4">
            <Icon name="folder_off" className="text-[28px]" />
          </div>
          <h3 className="font-geist text-xl font-semibold text-on-surface">
            Connect or Upload a Repository
          </h3>
          <p className="text-sm text-on-surface-variant mt-2 max-w-md mx-auto">
            Import a GitHub repository or upload a local .zip archive to initialize AST indexing and multi-agent verification.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/repositories/github')}
              className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
            >
              Connect GitHub Repo
            </button>
            <button
              type="button"
              onClick={() => navigate('/repositories/upload')}
              className="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold"
            >
              Upload ZIP Archive
            </button>
            {repos.length > 0 && (
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className="px-4 py-2 rounded-lg border border-outline-variant/50 text-xs font-semibold text-on-surface-variant"
              >
                Back to Connected Repos
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
