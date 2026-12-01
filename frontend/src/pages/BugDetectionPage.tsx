import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { PageSkeleton } from '../components/ui/Skeleton';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { AnimatedSelect } from '../components/common/AnimatedSelect';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';
import { apiUrl } from '../lib/apiClient';

interface FindingRecord {
  id: string;
  title: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  category: 'security' | 'bug' | 'smell' | 'duplication' | 'unused-import';
  cwe?: string;
  file: string;
  line: number;
  language: string;
  explanation: string;
  suggestedFix: string;
  status: 'Open' | 'Fixed' | 'Triaged';
  triaged?: boolean;
  repoId: string;
  repoName: string;
}

export function BugDetectionPage() {
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const { activeRepo } = useWorkspace();
  const { addToast } = useToast();

  const [findings, setFindings] = useState<FindingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>('');
  const [severityFilter, setSeverityFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [resolvedIds, setResolvedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    const loadFindings = async () => {
      if (!user) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(apiUrl('/api/findings'), {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok && active) {
          const data = await res.json();
          const all: FindingRecord[] = data.findings || [];
          const bugOnly = all.filter((f) => f.category !== 'security');
          setFindings(bugOnly);
          const initialTriaged: Record<string, boolean> = {};
          for (const item of bugOnly) {
            if (item.triaged || item.status === 'Triaged') initialTriaged[item.id] = true;
          }
          setResolvedIds(initialTriaged);
          if (bugOnly.length > 0) setSelectedId(bugOnly[0].id);
        }
      } catch {
        if (active) {
          addToast({ title: 'Unable to load findings', variant: 'error' });
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadFindings();
    return () => {
      active = false;
    };
  }, [user, token, activeRepo?.id]);

  const scopedFindings = useMemo(() => {
    if (!activeRepo) return findings;
    const repoScoped = findings.filter((f) => f.repoId === activeRepo.id);
    return repoScoped.length > 0 ? repoScoped : findings;
  }, [findings, activeRepo]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedFindings.filter((f) => {
      if (severityFilter !== 'All' && f.severity !== severityFilter) return false;
      if (categoryFilter !== 'All' && f.category !== categoryFilter) return false;
      if (
        q &&
        !f.title.toLowerCase().includes(q) &&
        !f.file.toLowerCase().includes(q) &&
        !f.explanation.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [scopedFindings, severityFilter, categoryFilter, searchQuery]);

  const activeFinding = filtered.find((f) => f.id === selectedId) || filtered[0] || null;

  const counts = useMemo(() => {
    return {
      bugs: scopedFindings.filter((f) => f.category === 'bug').length,
      smells: scopedFindings.filter((f) => f.category === 'smell').length,
      duplication: scopedFindings.filter((f) => f.category === 'duplication').length,
      unused: scopedFindings.filter((f) => f.category === 'unused-import').length,
    };
  }, [scopedFindings]);

  const handleTriage = async (finding: FindingRecord) => {
    if (!user) return;
    try {
      const res = await fetch(apiUrl('/api/findings/triage'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ findingId: finding.id, triaged: true }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        addToast({
          title: 'Failed to persist triage status',
          description: err.error || `HTTP ${res.status}`,
          variant: 'error',
        });
        return;
      }
      setResolvedIds((prev) => ({ ...prev, [finding.id]: true }));
      addToast({
        title: 'Finding Staged for Remediation',
        description: `Open ${finding.file} in Refactoring Studio to apply AST fix.`,
        variant: 'success',
      });
    } catch (err) {
      addToast({
        title: 'Network Error',
        description: err instanceof Error ? err.message : 'Unable to save triage status.',
        variant: 'error',
      });
    }
  };

  if (loading) return <PageSkeleton message="Scanning AST for bugs & anomalies..." />;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono-code text-on-surface-variant mb-1">
            <Icon name="bug_report" className="text-[16px] text-warning" />
            <span>AST Structural &amp; Static Defect Detection</span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            Bug Detection &amp; Code Smells
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Live TypeScript Compiler, ESLint, and Python AST findings for logic bugs, complexity hotspots, duplication, and unused imports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/security-analysis')}
            className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface hover:border-primary/50"
          >
            Security Analysis →
          </button>
          <button
            type="button"
            onClick={() => navigate('/refactoring-studio')}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold shadow-sm hover:opacity-95"
          >
            Fix in Refactoring Studio
          </button>
        </div>
      </div>

      {/* Category Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'LOGIC BUGS', count: counts.bugs, tone: 'text-error', desc: 'Runtime & exception defects' },
          { label: 'COMPLEXITY SMELLS', count: counts.smells, tone: 'text-warning', desc: 'High CC & nested blocks' },
          { label: 'DUPLICATED BLOCKS', count: counts.duplication, tone: 'text-secondary', desc: 'Repeated 3+ line spans' },
          { label: 'UNUSED IMPORTS', count: counts.unused, tone: 'text-primary', desc: 'Dead symbol bindings' },
        ].map((card) => (
          <div
            key={card.label}
            className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45"
          >
            <div className="text-[10px] font-mono-code text-on-surface-variant uppercase">{card.label}</div>
            <div className={`font-geist text-2xl font-semibold mt-2 tabular-nums ${card.tone}`}>
              {card.count}
            </div>
            <div className="text-xs text-on-surface-variant mt-1">{card.desc}</div>
          </div>
        ))}
      </div>

      {activeFinding ? (
        <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-outline-variant/35">
            <div>
              <div className="flex flex-wrap items-center gap-2 font-mono-code text-xs">
                <span
                  className={`px-2 py-0.5 rounded font-bold ${
                    activeFinding.severity === 'Critical'
                      ? 'bg-error/15 text-error'
                      : activeFinding.severity === 'High'
                      ? 'bg-warning/15 text-warning'
                      : 'bg-secondary/15 text-secondary'
                  }`}
                >
                  {activeFinding.severity}
                </span>
                <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-semibold uppercase">
                  {activeFinding.category}
                </span>
                {activeFinding.cwe && (
                  <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface">
                    {activeFinding.cwe}
                  </span>
                )}
                <span className="text-on-surface-variant">
                  {activeFinding.repoName} · {activeFinding.file}:{activeFinding.line}
                </span>
              </div>
              <h2 className="font-geist text-lg font-semibold text-on-surface mt-1.5">
                {activeFinding.title}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleTriage(activeFinding)}
                disabled={Boolean(resolvedIds[activeFinding.id])}
                className="px-3.5 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/45 text-xs font-semibold text-on-surface disabled:opacity-60"
              >
                {resolvedIds[activeFinding.id] ? 'Triaged ✓' : 'Mark Triaged'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/refactoring-studio')}
                className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold shadow-sm"
              >
                Refactor File →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/40 space-y-1.5">
              <div className="font-mono-code text-[10px] font-bold uppercase text-warning">
                Diagnostic Root Cause
              </div>
              <p className="text-on-surface leading-relaxed">{activeFinding.explanation}</p>
            </div>
            <div className="p-4 rounded-xl bg-tertiary/10 border border-tertiary/30 space-y-1.5">
              <div className="font-mono-code text-[10px] font-bold uppercase text-tertiary">
                Recommended Fix Pattern
              </div>
              <p className="text-on-surface leading-relaxed">{activeFinding.suggestedFix}</p>
            </div>
          </div>
        </section>
      ) : (
        <div className="p-8 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 text-center space-y-2">
          <Icon name="check_circle" className="text-[32px] text-tertiary mx-auto" />
          <div className="font-geist text-base font-semibold text-on-surface">
            No Structural Bugs or Code Smells Detected
          </div>
          <p className="text-xs text-on-surface-variant max-w-md mx-auto">
            All indexed files in the selected repository passed AST complexity and lint hygiene checks.
          </p>
        </div>
      )}

      {/* Findings Table */}
      <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden">
        <div className="p-4 border-b border-outline-variant/35 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {['All', 'bug', 'smell', 'duplication', 'unused-import'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1 rounded-lg text-xs font-mono-code capitalize transition-colors ${
                  categoryFilter === cat
                    ? 'bg-primary text-on-primary font-semibold'
                    : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {cat === 'All' ? 'All Categories' : cat}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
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

            <div className="w-56">
              <AnimatedInput
                compact
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search file or bug..."
                leftIcon={<Icon name="search" className="text-[16px]" />}
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant/30 bg-surface-container-low/60 text-[11px] font-mono-code uppercase text-on-surface-variant">
                <th className="py-3 px-4 font-semibold">Defect / Smell</th>
                <th className="py-3 px-4 font-semibold">Category</th>
                <th className="py-3 px-4 font-semibold">Severity</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/25 text-xs">
              {filtered.map((item) => (
                <tr
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className={`cursor-pointer transition-colors ${
                    activeFinding?.id === item.id ? 'bg-primary/10' : 'hover:bg-surface-container-low/50'
                  }`}
                >
                  <td className="py-3 px-4">
                    <div className="font-semibold text-on-surface">{item.title}</div>
                    <div className="font-mono-code text-[11px] text-on-surface-variant mt-0.5">
                      {item.file}:{item.line} · {item.language}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono-code uppercase text-[11px] text-secondary font-semibold">
                    {item.category}
                  </td>
                  <td className="py-3 px-4 font-mono-code">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        item.severity === 'Critical'
                          ? 'bg-error/15 text-error'
                          : item.severity === 'High'
                          ? 'bg-warning/15 text-warning'
                          : 'bg-secondary/15 text-secondary'
                      }`}
                    >
                      {item.severity}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono-code">
                    <span className={resolvedIds[item.id] ? 'text-tertiary font-semibold' : 'text-warning font-semibold'}>
                      {resolvedIds[item.id] ? 'Triaged' : item.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => navigate('/refactoring-studio')}
                      className="px-3 py-1 rounded-md bg-primary/15 text-primary font-mono-code font-semibold hover:bg-primary/25"
                    >
                      Inspect Fix
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-on-surface-variant">
                    No findings match the current filters.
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
