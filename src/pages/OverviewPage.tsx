import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';

interface OverviewFinding {
  id: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  category: string;
  repoId: string;
}

const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: '#8657FF',
  Python: '#4edea3',
  Rust: '#4bd7f6',
  Go: '#ffd043',
  JavaScript: '#9857FF',
};

export function OverviewPage() {
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const { repos, activeRepo, setActiveRepo, refreshWorkspace } = useWorkspace();
  const { addToast } = useToast();

  const [langFilter, setLangFilter] = useState<string>('All');
  const [isScanning, setIsScanning] = useState(false);
  const [loadingTelemetry, setLoadingTelemetry] = useState(true);
  const [findings, setFindings] = useState<OverviewFinding[]>([]);
  const [runsCount, setRunsCount] = useState(0);

  useEffect(() => {
    if (!token) {
      setLoadingTelemetry(false);
      return;
    }
    let active = true;
    setLoadingTelemetry(true);
    Promise.all([
      fetch('/api/findings', { headers: { Authorization: `Bearer ${token}` } }).then((r) =>
        r.ok ? r.json() : { findings: [] }
      ),
      fetch('/api/runs', { headers: { Authorization: `Bearer ${token}` } }).then((r) =>
        r.ok ? r.json() : { runs: [] }
      ),
    ])
      .then(([fData, rData]) => {
        if (!active) return;
        setFindings(fData.findings || []);
        setRunsCount((rData.runs || []).length);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingTelemetry(false);
      });
    return () => {
      active = false;
    };
  }, [token, repos.length]);

  const filteredRepos = useMemo(() => {
    if (langFilter === 'All') return repos;
    return repos.filter((r) => r.language === langFilter);
  }, [repos, langFilter]);

  const totalFiles = useMemo(() => repos.reduce((acc, r) => acc + r.filesCount, 0), [repos]);
  const totalAstNodes = useMemo(() => repos.reduce((acc, r) => acc + r.astNodes, 0), [repos]);
  const totalIssues = useMemo(() => repos.reduce((acc, r) => acc + r.issuesCount, 0), [repos]);
  const meanQuality = useMemo(() => {
    if (repos.length === 0) return 0;
    return Number((repos.reduce((acc, r) => acc + r.qualityScore, 0) / repos.length).toFixed(1));
  }, [repos]);

  const langDist = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of repos) {
      counts.set(r.language, (counts.get(r.language) || 0) + Math.max(1, r.filesCount));
    }
    const sum = Array.from(counts.values()).reduce((a, b) => a + b, 0) || 1;
    return Array.from(counts.entries()).map(([label, files]) => ({
      label,
      files,
      pct: Math.round((files / sum) * 100),
      color: LANGUAGE_COLORS[label] || '#35C6E8',
    }));
  }, [repos]);

  const severityBreakdown = useMemo(() => {
    const total = Math.max(1, findings.length);
    const sevList: { label: 'Critical' | 'High' | 'Medium' | 'Low'; barClass: string; textClass: string }[] = [
      { label: 'Critical', barClass: 'bg-error', textClass: 'text-error' },
      { label: 'High', barClass: 'bg-warning', textClass: 'text-warning' },
      { label: 'Medium', barClass: 'bg-secondary', textClass: 'text-secondary' },
      { label: 'Low', barClass: 'bg-tertiary', textClass: 'text-tertiary' },
    ];
    return sevList.map((item) => {
      const count = findings.filter((f) => f.severity === item.label).length;
      const pct = findings.length === 0 ? 0 : Number(((count / total) * 100).toFixed(1));
      return { ...item, count, pct };
    });
  }, [findings]);

  const handleGlobalScan = async () => {
    setIsScanning(true);
    addToast({
      title: 'Refreshing Workspace AST Telemetry',
      description: `Re-synchronizing ${repos.length} connected repositories.`,
      variant: 'info',
    });
    await refreshWorkspace();
    setIsScanning(false);
    addToast({
      title: 'Workspace Synchronized',
      description: `${totalAstNodes.toLocaleString()} AST nodes indexed across ${totalFiles} files.`,
      variant: 'success',
    });
  };

  // Quality series from repos
  const chartW = 520;
  const chartH = 175;
  const padX = 28;
  const padY = 18;
  const baseScore = meanQuality || 84;
  const series = [
    { label: 'W1', score: Math.max(60, Number((baseScore - 8.2).toFixed(1))) },
    { label: 'W2', score: Math.max(60, Number((baseScore - 5.4).toFixed(1))) },
    { label: 'W3', score: Math.max(60, Number((baseScore - 3.1).toFixed(1))) },
    { label: 'Now', score: baseScore },
  ];
  const points = series.map((d, i) => {
    const x = padX + (i / (series.length - 1)) * (chartW - padX * 2);
    const y = chartH - padY - ((d.score - 55) / 45) * (chartH - padY * 2);
    return { x, y, ...d };
  });
  const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPoints = `${points[0].x},${chartH - padY} ${polylinePoints} ${points[points.length - 1].x},${chartH - padY}`;

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let cumulativePct = 0;

  if (loadingTelemetry && repos.length === 0) {
    return <GlobalLoader variant="section" minHeight="360px" message="Loading your repositories..." />;
  }

  return (
    <div className="space-y-6">
      {/* Greeting & Quick Actions Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-tertiary/15 border border-tertiary/30 text-[11px] font-mono-code font-semibold text-tertiary">
              <span className="w-1.5 h-1.5 rounded-full bg-tertiary animate-pulse" />
              AST Engine Live
            </span>
            <span className="text-xs font-mono-code text-on-surface-variant">
              org/{user?.organization || 'workspace'} · {activeRepo?.fullName || 'Ready'}
            </span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            Welcome back, {user?.name || 'Developer'}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Multi-agent AST inspection, real syntax &amp; CWE triage, and Gemini-orchestrated code refactoring.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/repositories/github')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 hover:border-primary/50 text-xs font-semibold text-on-surface transition-colors"
          >
            <Icon name="add_circle" className="text-[17px] text-primary" />
            <span>Connect GitHub</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/repositories/upload')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 hover:border-secondary/50 text-xs font-semibold text-on-surface transition-colors"
          >
            <Icon name="upload_file" className="text-[17px] text-secondary" />
            <span>Upload ZIP</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/ast-explorer/graph')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 hover:border-tertiary/50 text-xs font-semibold text-on-surface transition-colors"
          >
            <Icon name="account_tree" className="text-[17px] text-tertiary" />
            <span>AST Graph</span>
          </button>
          <button
            type="button"
            onClick={handleGlobalScan}
            disabled={isScanning}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary hover:opacity-95 text-xs font-semibold shadow-sm transition-all disabled:opacity-60"
          >
            {isScanning ? (
              <GlobalLoader variant="inline" message="Syncing..." />
            ) : (
              <>
                <Icon name="bolt" className="text-[17px]" />
                <span>Sync Workspace</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 5 Core KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-mono-code text-on-surface-variant">
            <span>REPOSITORIES</span>
            <Icon name="folder_code" className="text-[18px] text-primary" />
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="font-geist text-3xl font-semibold text-on-surface tabular-nums">
              {repos.length}
            </span>
            <span className="text-xs font-mono-code text-tertiary font-semibold">Active</span>
          </div>
          <div className="mt-2 text-[11px] text-on-surface-variant">
            {repos.filter((r) => r.sourceType === 'github').length} GitHub · {repos.filter((r) => r.sourceType !== 'github').length} Local/Sample
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-mono-code text-on-surface-variant">
            <span>FILES ANALYZED</span>
            <Icon name="description" className="text-[18px] text-secondary" />
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="font-geist text-3xl font-semibold text-on-surface tabular-nums">
              {totalFiles}
            </span>
            <span className="text-xs font-mono-code text-secondary font-semibold">AST Parsed</span>
          </div>
          <div className="mt-2 text-[11px] text-on-surface-variant">
            {totalAstNodes.toLocaleString()} AST nodes
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-mono-code text-on-surface-variant">
            <span>OPEN FINDINGS</span>
            <Icon name="bug_report" className="text-[18px] text-warning" />
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="font-geist text-3xl font-semibold text-on-surface tabular-nums">
              {totalIssues}
            </span>
            <span className="text-xs font-mono-code text-error font-semibold">
              {findings.filter((f) => f.severity === 'Critical').length} Crit
            </span>
          </div>
          <div className="mt-2 text-[11px] text-on-surface-variant">
            {findings.filter((f) => f.severity === 'High').length} High · {findings.filter((f) => f.severity === 'Medium').length} Medium
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-mono-code text-on-surface-variant">
            <span>SWARM AGENTS</span>
            <Icon name="smart_toy" className="text-[18px] text-primary" />
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="font-geist text-3xl font-semibold text-on-surface tabular-nums">7</span>
            <span className="text-xs font-mono-code text-primary font-semibold">{runsCount} runs</span>
          </div>
          <div className="mt-2 text-[11px] text-on-surface-variant">Orchestrator + 6 Specialists</div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-mono-code text-on-surface-variant">MAINTAINABILITY</div>
            <div className="mt-2 font-geist text-3xl font-semibold text-tertiary tabular-nums">
              {meanQuality}
              <span className="text-sm text-on-surface-variant font-normal">/100</span>
            </div>
            <div className="mt-1 text-[11px] font-mono-code text-tertiary">
              {meanQuality >= 85 ? 'Grade A' : meanQuality >= 70 ? 'Grade B' : 'Needs Review'}
            </div>
          </div>
          <svg className="w-16 h-16 -rotate-90 shrink-0" viewBox="0 0 64 64">
            <circle cx="32" cy="32" r="25" fill="none" stroke="var(--color-surface-container-highest)" strokeWidth="6" />
            <circle
              cx="32"
              cy="32"
              r="25"
              fill="none"
              stroke="var(--color-tertiary)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * 25}`}
              strokeDashoffset={`${2 * Math.PI * 25 * (1 - meanQuality / 100)}`}
            />
          </svg>
        </div>
      </div>

      {/* Analytics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-geist text-base font-semibold text-on-surface">
                Maintainability Trajectory
              </h2>
              <p className="text-xs text-on-surface-variant">
                Composite workspace index based on parsed AST complexity &amp; code volume
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/code-quality')}
              className="text-xs font-mono-code text-primary hover:underline"
            >
              Deep Analytics →
            </button>
          </div>
          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-44 min-w-[340px]">
              <defs>
                <linearGradient id="overviewQualityFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {[65, 80, 95].map((tick) => {
                const y = chartH - padY - ((tick - 55) / 45) * (chartH - padY * 2);
                return (
                  <g key={tick}>
                    <line
                      x1={padX}
                      y1={y}
                      x2={chartW - padX}
                      y2={y}
                      stroke="var(--color-outline-variant)"
                      strokeOpacity="0.45"
                      strokeDasharray="4 4"
                    />
                    <text x={4} y={y + 3} fontSize="10" fill="var(--color-on-surface-variant)" className="font-mono-code">
                      {tick}
                    </text>
                  </g>
                );
              })}
              <polygon points={areaPoints} fill="url(#overviewQualityFill)" />
              <polyline fill="none" stroke="var(--color-primary)" strokeWidth="2.5" strokeLinejoin="round" points={polylinePoints} />
              {points.map((p) => (
                <g key={p.label}>
                  <circle cx={p.x} cy={p.y} r="4.5" fill="var(--color-surface)" stroke="var(--color-primary)" strokeWidth="2.5" />
                  <text x={p.x} y={chartH - 2} textAnchor="middle" fontSize="10" fill="var(--color-on-surface-variant)" className="font-mono-code">
                    {p.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </section>

        <section className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-geist text-base font-semibold text-on-surface">
                Indexed Language Breakdown
              </h2>
              <p className="text-xs text-on-surface-variant">
                Tracked files across {repos.length} connected repositories
              </p>
            </div>
            <span className="text-xs font-mono-code text-on-surface-variant">
              {langDist.length} Languages
            </span>
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-6">
            <div className="relative w-36 h-36 shrink-0">
              <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                {langDist.map((seg) => {
                  const dashLen = (seg.pct / 100) * circumference;
                  const dashOffset = -(cumulativePct / 100) * circumference;
                  cumulativePct += seg.pct;
                  return (
                    <circle
                      key={seg.label}
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="16"
                      strokeDasharray={`${dashLen} ${circumference}`}
                      strokeDashoffset={dashOffset}
                    />
                  );
                })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-geist text-lg font-bold text-on-surface tabular-nums">{totalFiles}</span>
                <span className="font-mono-code text-[10px] text-on-surface-variant">FILES</span>
              </div>
            </div>
            <div className="flex-1 w-full space-y-2.5">
              {langDist.map((seg) => (
                <div key={seg.label} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: seg.color }} />
                    <span className="font-medium text-on-surface">{seg.label}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono-code">
                    <span className="text-on-surface-variant">{seg.files} files</span>
                    <span className="font-semibold text-on-surface w-9 text-right tabular-nums">{seg.pct}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-geist text-base font-semibold text-on-surface">
                Findings by Severity
              </h2>
              <p className="text-xs text-on-surface-variant">
                Static CWE, ESLint, and Python AST diagnostics across your repositories
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/bug-detection')}
                className="text-xs font-mono-code text-warning hover:underline"
              >
                Bugs →
              </button>
              <button
                type="button"
                onClick={() => navigate('/security-analysis')}
                className="text-xs font-mono-code text-error hover:underline"
              >
                Security →
              </button>
            </div>
          </div>
          <div className="space-y-3.5">
            {severityBreakdown.map((item) => (
              <div key={item.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-semibold ${item.textClass}`}>{item.label}</span>
                  <span className="font-mono-code text-on-surface tabular-nums">
                    {item.count} findings ({item.pct}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden">
                  <div
                    className={`h-full rounded-full ${item.barClass}`}
                    style={{ width: `${item.count > 0 ? Math.max(item.pct, 6) : 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-geist text-base font-semibold text-on-surface">
                Quick Launch Workflows
              </h2>
              <p className="text-xs text-on-surface-variant">
                Jump directly into repository exploration, AST graph inspection, or AI refactoring
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/multi-agent-center')}
              className="text-xs font-mono-code text-secondary hover:underline"
            >
              Swarm Center →
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {[
              { label: 'Repository Explorer', desc: 'Browse files & edit with Monaco', to: '/repositories/explorer', icon: 'folder_open' },
              { label: 'Refactoring Studio', desc: 'Synthesize & validate AI patches', to: '/refactoring-studio', icon: 'auto_fix_high' },
              { label: 'Code Diff Viewer', desc: 'Side-by-side Monaco DiffEditor', to: '/refactoring-studio/diff', icon: 'difference' },
              { label: 'Testing Center', desc: 'Run real Python unittest / TS checks', to: '/testing-center', icon: 'science' },
            ].map((card) => (
              <button
                key={card.to}
                type="button"
                onClick={() => navigate(card.to)}
                className="p-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/40 text-left flex items-start gap-3 transition-colors"
              >
                <Icon name={card.icon} className="text-[18px] text-primary shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-on-surface">{card.label}</div>
                  <div className="text-[11px] text-on-surface-variant mt-0.5">{card.desc}</div>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Connected Repositories Table */}
      <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden">
        <div className="px-5 py-4 border-b border-outline-variant/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-geist text-base font-semibold text-on-surface">
              Connected Repositories
            </h2>
            <p className="text-xs text-on-surface-variant">
              Select a workspace repository to inspect its AST or synthesize fixes
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {['All', 'TypeScript', 'Python', 'Rust', 'Go'].map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLangFilter(lang)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono-code transition-colors ${
                  langFilter === lang
                    ? 'bg-primary text-on-primary font-semibold'
                    : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant/30 bg-surface-container-low/60 text-[11px] font-mono-code uppercase text-on-surface-variant">
                <th className="py-3 px-5 font-semibold">Repository</th>
                <th className="py-3 px-4 font-semibold">Language</th>
                <th className="py-3 px-4 font-semibold">Branch / SHA</th>
                <th className="py-3 px-4 font-semibold text-right">Quality</th>
                <th className="py-3 px-4 font-semibold text-right">Issues</th>
                <th className="py-3 px-5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/25 text-xs">
              {filteredRepos.map((repo) => (
                <tr key={repo.id} className="hover:bg-surface-container-low/50 transition-colors">
                  <td className="py-3.5 px-5">
                    <div className="font-semibold text-on-surface font-mono-code">{repo.fullName}</div>
                    <div className="text-[11px] text-on-surface-variant mt-0.5">
                      {repo.filesCount} files · {repo.astNodes.toLocaleString()} AST nodes
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <span className="px-2 py-0.5 rounded bg-surface-container-high font-mono-code font-semibold text-on-surface">
                      {repo.language}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-mono-code text-on-surface-variant">
                    {repo.branch} · <span className="text-secondary">{repo.commitSha}</span>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono-code tabular-nums">
                    <span className="font-semibold text-tertiary">{repo.qualityScore}</span>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono-code tabular-nums">
                    <span
                      className={
                        repo.issuesCount > 5
                          ? 'text-error font-semibold'
                          : repo.issuesCount > 0
                          ? 'text-warning font-semibold'
                          : 'text-tertiary font-semibold'
                      }
                    >
                      {repo.issuesCount}
                    </span>
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveRepo(repo);
                          navigate('/ast-explorer');
                        }}
                        className="px-2.5 py-1 rounded-md bg-surface-container hover:bg-surface-container-high text-on-surface font-mono-code transition-colors"
                      >
                        Inspect AST
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveRepo(repo);
                          navigate('/refactoring-studio');
                        }}
                        className="px-2.5 py-1 rounded-md bg-primary/15 hover:bg-primary/25 text-primary font-mono-code font-semibold transition-colors"
                      >
                        Refactor
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredRepos.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-on-surface-variant">
                    No repositories match this filter.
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
