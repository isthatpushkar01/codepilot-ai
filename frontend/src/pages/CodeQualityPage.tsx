import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { PageSkeleton } from '../components/ui/Skeleton';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { AnimatedSelect } from '../components/common/AnimatedSelect';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';
import { apiUrl } from '../lib/apiClient';

interface FileMetric {
  path: string;
  language: string;
  analysis?: {
    loc: number;
    avgComplexity: number;
    maxComplexity: number;
    maintainabilityIndex: number;
    duplicationPct: number;
    findings: {
      id: string;
      title: string;
      severity: 'Critical' | 'High' | 'Medium' | 'Low';
      category: string;
      file: string;
      line: number;
      language: string;
      explanation: string;
      suggestedFix: string;
      status: 'Open' | 'Fixed';
    }[];
  };
}

export function CodeQualityPage() {
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const { activeRepo, refreshWorkspace } = useWorkspace();
  const { addToast } = useToast();

  const [files, setFiles] = useState<FileMetric[]>([]);
  const [loading, setLoading] = useState(true);
  const [langFilter, setLangFilter] = useState<string>('All');
  const [severityFilter, setSeverityFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [auditing, setAuditing] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    const loadRepo = async () => {
      if (!activeRepo || !user) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(apiUrl(`/api/repos/${encodeURIComponent(activeRepo.id)}`), {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok && active) {
          const data = await res.json();
          setFiles(data.repo?.files || []);
        }
      } catch {
        if (active) addToast({ title: 'Unable to load repository quality metrics', variant: 'error' });
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadRepo();
    return () => {
      active = false;
    };
  }, [activeRepo, user, token]);

  const allIssues = useMemo(() => {
    return files.flatMap((f) => f.analysis?.findings || []);
  }, [files]);

  const filteredIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allIssues.filter((item) => {
      if (langFilter !== 'All' && item.language !== langFilter) return false;
      if (severityFilter !== 'All' && item.severity !== severityFilter) return false;
      if (q && !item.title.toLowerCase().includes(q) && !item.file.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allIssues, langFilter, severityFilter, searchQuery]);

  const metrics = useMemo(() => {
    const count = Math.max(1, files.length);
    const maintainability = (
      files.reduce((acc, f) => acc + (f.analysis?.maintainabilityIndex || 80), 0) / count
    ).toFixed(1);
    const avgCC = (
      files.reduce((acc, f) => acc + (f.analysis?.avgComplexity || 1), 0) / count
    ).toFixed(1);
    const dupPct = (
      files.reduce((acc, f) => acc + (f.analysis?.duplicationPct || 0), 0) / count
    ).toFixed(1);
    const maxCC = files.reduce((acc, f) => Math.max(acc, f.analysis?.maxComplexity || 1), 1);
    return { maintainability, avgCC, dupPct, maxCC };
  }, [files]);

  const handleRunAudit = async () => {
    setAuditing(true);
    await refreshWorkspace();
    setAuditing(false);
    addToast({
      title: `Audit Refreshed · Score ${metrics.maintainability}/100`,
      description: `Evaluated ${files.length} source files in ${activeRepo?.name || 'workspace'}.`,
      variant: 'success',
    });
  };

  if (loading) return <PageSkeleton message="Analyzing codebase quality metrics..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-mono-code text-on-surface-variant mb-1">
            AST Complexity &amp; Maintainability Telemetry · {activeRepo?.fullName || 'Workspace'}
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            Code Quality Analytics
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Real maintainability scores, cyclomatic complexity hotspots, and duplicated block detection computed from parsed ASTs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/reports')}
            className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface hover:border-primary/50"
          >
            Generate Report
          </button>

          <button
            type="button"
            onClick={handleRunAudit}
            disabled={auditing}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold shadow-sm hover:opacity-95 disabled:opacity-60 inline-flex items-center gap-2"
          >
            {auditing ? <GlobalLoader variant="inline" message="Auditing..." /> : 'Refresh Codebase Audit'}
          </button>
        </div>
      </div>

      {/* Real KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {[
          { label: 'MAINTAINABILITY', value: metrics.maintainability, delta: 'ISO Index', tone: 'text-tertiary' },
          { label: 'AVG COMPLEXITY', value: `${metrics.avgCC} CC`, delta: 'Per function', tone: 'text-secondary' },
          { label: 'PEAK COMPLEXITY', value: `${metrics.maxCC} CC`, delta: 'Hotspot max', tone: metrics.maxCC > 10 ? 'text-error' : 'text-warning' },
          { label: 'DUPLICATION', value: `${metrics.dupPct}%`, delta: '3-line windows', tone: 'text-primary' },
          { label: 'FILES INDEXED', value: String(files.length), delta: activeRepo?.language || 'Mixed', tone: 'text-on-surface' },
          { label: 'OPEN FINDINGS', value: String(allIssues.length), delta: 'Live AST/Lint', tone: 'text-warning' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45"
          >
            <div className="text-[10px] font-mono-code text-on-surface-variant">{kpi.label}</div>
            <div className="font-geist text-2xl font-semibold text-on-surface mt-1.5 tabular-nums">
              {kpi.value}
            </div>
            <div className={`text-xs font-mono-code font-semibold mt-1 ${kpi.tone}`}>{kpi.delta}</div>
          </div>
        ))}
      </div>

      {/* File Hotspot Treemap */}
      <section className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 space-y-3">
        <div>
          <h2 className="font-geist text-base font-semibold text-on-surface">
            Module Maintainability &amp; Complexity Hotspots
          </h2>
          <p className="text-xs text-on-surface-variant">Click a module tile to inspect its AST nodes</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {files.map((file) => {
            const score = file.analysis?.maintainabilityIndex ?? 80;
            const cc = file.analysis?.maxComplexity ?? 1;
            const tone =
              score >= 85
                ? 'bg-tertiary/15 border-tertiary/40 text-tertiary'
                : score >= 70
                ? 'bg-warning/15 border-warning/40 text-warning'
                : 'bg-error/15 border-error/40 text-error';
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => navigate('/ast-explorer')}
                className={`p-3.5 rounded-xl border text-left transition-transform hover:scale-[1.01] ${tone}`}
              >
                <div className="font-mono-code text-xs font-semibold truncate">{file.path}</div>
                <div className="flex items-center justify-between text-[11px] font-mono-code mt-2 opacity-90">
                  <span>Score {score}/100</span>
                  <span>
                    Max CC {cc} · {file.analysis?.loc || 0} LOC
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Flagged Findings Table */}
      <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden">
        <div className="p-4 border-b border-outline-variant/35 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-56">
              <AnimatedInput
                compact
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter quality findings..."
                leftIcon={<Icon name="search" className="text-[16px]" />}
              />
            </div>

            <AnimatedSelect
              compact
              value={langFilter}
              onChange={(e) => setLangFilter(e.target.value)}
            >
              <option value="All">All Languages</option>
              <option value="TypeScript">TypeScript</option>
              <option value="Python">Python</option>
              <option value="JavaScript">JavaScript</option>
              <option value="Go">Go</option>
              <option value="Rust">Rust</option>
            </AnimatedSelect>

            <AnimatedSelect
              compact
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
            >
              <option value="All">All Severities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </AnimatedSelect>
          </div>

          <button
            type="button"
            onClick={() => navigate('/refactoring-studio')}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5 self-start lg:self-auto"
          >
            <Icon name="auto_fix_high" className="text-[16px]" />
            <span>Open Refactoring Studio</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant/30 bg-surface-container-low/60 text-[11px] font-mono-code uppercase text-on-surface-variant">
                <th className="py-3 px-4 font-semibold">Finding &amp; Location</th>
                <th className="py-3 px-4 font-semibold">Category</th>
                <th className="py-3 px-4 font-semibold">Severity</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/25 text-xs">
              {filteredIssues.map((issue) => (
                <tr key={issue.id} className="hover:bg-surface-container-low/50">
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-on-surface">{issue.title}</div>
                    <div className="font-mono-code text-[11px] text-on-surface-variant mt-0.5">
                      {issue.file}:{issue.line} · {issue.language}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 font-mono-code uppercase text-[11px] text-secondary">
                    {issue.category}
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`px-2 py-0.5 rounded font-mono-code text-[11px] font-semibold ${
                        issue.severity === 'Critical'
                          ? 'bg-error/15 text-error'
                          : issue.severity === 'High'
                          ? 'bg-warning/15 text-warning'
                          : 'bg-secondary/15 text-secondary'
                      }`}
                    >
                      {issue.severity}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => navigate('/refactoring-studio')}
                      className="px-2.5 py-1 rounded bg-primary/15 text-primary font-mono-code font-semibold hover:bg-primary/25"
                    >
                      Refactor
                    </button>
                  </td>
                </tr>
              ))}
              {filteredIssues.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-xs text-on-surface-variant">
                    No findings match current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
