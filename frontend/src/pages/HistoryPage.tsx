import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/ui/Icon';
import { PageSkeleton } from '../components/ui/Skeleton';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { AnimatedSelect } from '../components/common/AnimatedSelect';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';
import { apiUrl } from '../lib/apiClient';

interface RunRecord {
  id: string;
  repoId: string;
  repoName: string;
  commitSha: string;
  branch: string;
  trigger: string;
  status: 'Passed' | 'Issues Flagged' | 'Completed';
  qualityBefore: number;
  qualityAfter: number;
  issuesFound: number;
  astNodes: number;
  durationSec: number;
  timestamp: string;
  summary: string;
}

export function HistoryPage() {
  const { user, token } = useAuth();
  const { activeRepo } = useWorkspace();
  const { addToast } = useToast();

  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [auditEvents, setAuditEvents] = useState<{ id: string; action: string; actorName: string; detail: string; timestamp: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareModalOpen, setCompareModalOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');

  useEffect(() => {
    let active = true;
    const loadRuns = async () => {
      if (!user) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
        const [res, audRes] = await Promise.all([
          fetch(apiUrl('/api/runs'), {
            credentials: 'include',
            headers,
          }),
          fetch(apiUrl('/api/audit-events'), {
            credentials: 'include',
            headers,
          }).catch(() => null),
        ]);
        if (res.ok && active) {
          const data = await res.json();
          const list: RunRecord[] = data.runs || [];
          setRuns(list);
          if (list.length > 0) setSelectedRunId(list[0].id);
          if (list.length >= 2) setCompareIds([list[0].id, list[1].id]);
        }
        if (audRes?.ok && active) {
          const ad = await audRes.json();
          setAuditEvents(ad.auditEvents || []);
        }
      } catch {
        if (active) addToast({ title: 'Unable to load analysis run ledger', variant: 'error' });
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadRuns();
    return () => {
      active = false;
    };
  }, [user, token]);

  const filteredRuns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return runs.filter((run) => {
      if (statusFilter !== 'All' && run.status !== statusFilter) return false;
      if (
        q &&
        !run.id.toLowerCase().includes(q) &&
        !run.commitSha.toLowerCase().includes(q) &&
        !run.repoName.toLowerCase().includes(q) &&
        !run.summary.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [runs, statusFilter, searchQuery]);

  const activeRun = runs.find((r) => r.id === selectedRunId) || filteredRuns[0] || null;
  const compareRunA = runs.find((r) => r.id === compareIds[0]) || runs[0] || null;
  const compareRunB = runs.find((r) => r.id === compareIds[1]) || runs[1] || null;

  const toggleCompareId = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const handleExportRuns = () => {
    const blob = new Blob([JSON.stringify(runs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `codepilot-run-ledger.json`;
    a.click();
    URL.revokeObjectURL(url);
    addToast({
      title: 'Run Ledger Exported',
      description: `Downloaded ${runs.length} historical audit runs as JSON.`,
      variant: 'success',
    });
  };

  if (loading) return <PageSkeleton message="Loading analysis run ledger..." />;

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-code text-on-surface-variant mb-1">
            <span>Workspace / {activeRepo?.fullName || 'All Repositories'}</span>
            <span className="px-2 py-0.5 rounded bg-tertiary/15 text-tertiary font-semibold">
              Audit Ledger Synced
            </span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            Run Ledger &amp; Audit Trail
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Track repository uploads, AST scans, security audits, and refactoring verification snapshots.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCompareModalOpen(true)}
            disabled={compareIds.length < 2}
            className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface disabled:opacity-50"
          >
            Compare Selected Runs ({compareIds.length})
          </button>
          <button
            type="button"
            onClick={handleExportRuns}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold shadow-sm"
          >
            Export Ledger JSON
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-wrap items-center gap-2.5">
        <div className="flex-1 min-w-[220px]">
          <AnimatedInput
            compact
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter runs by ID, commit SHA, repository, or summary..."
            leftIcon={<Icon name="search" className="text-[16px]" />}
          />
        </div>

        <AnimatedSelect
          compact
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="All">Status: All</option>
          <option value="Passed">Passed</option>
          <option value="Issues Flagged">Issues Flagged</option>
          <option value="Completed">Completed</option>
        </AnimatedSelect>
      </div>

      {/* Ledger + Deep Dive */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant/30 bg-surface-container-low/60 text-[11px] font-mono-code uppercase text-on-surface-variant">
                  <th className="py-3 px-4 w-10">Cmp</th>
                  <th className="py-3 px-3 font-semibold">Run &amp; Repository</th>
                  <th className="py-3 px-3 font-semibold">Trigger</th>
                  <th className="py-3 px-4 font-semibold text-right">Quality</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/25 text-xs">
                {filteredRuns.map((run) => {
                  const isSelected = activeRun?.id === run.id;
                  const isChecked = compareIds.includes(run.id);
                  return (
                    <tr
                      key={run.id}
                      onClick={() => setSelectedRunId(run.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-primary/10' : 'hover:bg-surface-container-low/50'
                      }`}
                    >
                      <td className="py-3.5 px-4" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleCompareId(run.id)}
                          className="accent-primary"
                        />
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-code font-bold text-primary">{run.id}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono-code text-[10px] font-semibold ${
                              run.status === 'Passed'
                                ? 'bg-tertiary/15 text-tertiary'
                                : run.status === 'Issues Flagged'
                                ? 'bg-error/15 text-error'
                                : 'bg-surface-container-high text-on-surface-variant'
                            }`}
                          >
                            {run.status}
                          </span>
                        </div>
                        <div className="font-mono-code text-[11px] text-on-surface mt-1">
                          {run.repoName} · {run.commitSha}
                        </div>
                        <div className="text-[11px] text-on-surface-variant mt-0.5">
                          {new Date(run.timestamp).toLocaleString()} ({run.durationSec}s)
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="font-medium text-on-surface">{run.trigger}</div>
                        <div className="font-mono-code text-[11px] text-secondary mt-0.5">
                          {run.branch} · {run.astNodes.toLocaleString()} nodes
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-code tabular-nums">
                        <div className="font-semibold text-tertiary">{run.qualityAfter}</div>
                        <div className="text-[11px] text-on-surface-variant">
                          {run.issuesFound} findings
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredRuns.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-xs text-on-surface-variant">
                      No analysis runs logged yet. Upload a repository archive, files, or folder to record runs.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Run Detail */}
        <aside className="xl:col-span-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 p-5 space-y-4">
          {activeRun ? (
            <>
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-outline-variant/35">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-geist text-lg font-semibold text-on-surface">
                      Run {activeRun.id}
                    </h2>
                    <span className="px-2 py-0.5 rounded bg-tertiary/15 text-tertiary font-mono-code text-[10px] font-semibold">
                      {activeRun.status}
                    </span>
                  </div>
                  <p className="font-mono-code text-xs text-on-surface-variant mt-0.5">
                    {activeRun.repoName} ({activeRun.commitSha})
                  </p>
                </div>
              </div>

              <p className="text-xs text-on-surface leading-relaxed">{activeRun.summary}</p>

              <div className="grid grid-cols-2 gap-2.5 font-mono-code text-xs">
                <div className="p-3 rounded-lg bg-surface-container-low">
                  <div className="text-[10px] text-on-surface-variant">QUALITY SCORE</div>
                  <div className="font-semibold text-tertiary mt-1">
                    {activeRun.qualityBefore} → {activeRun.qualityAfter}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-surface-container-low">
                  <div className="text-[10px] text-on-surface-variant">AST NODES</div>
                  <div className="font-semibold text-secondary mt-1">
                    {activeRun.astNodes.toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-surface-container-low">
                  <div className="text-[10px] text-on-surface-variant">FINDINGS</div>
                  <div className="font-semibold text-warning mt-1">{activeRun.issuesFound}</div>
                </div>
                <div className="p-3 rounded-lg bg-surface-container-low">
                  <div className="text-[10px] text-on-surface-variant">DURATION</div>
                  <div className="font-semibold text-on-surface mt-1">{activeRun.durationSec}s</div>
                </div>
              </div>
            </>
          ) : (
            <div className="text-xs text-on-surface-variant text-center py-6">
              Select an analysis run from the ledger to inspect its snapshot metrics.
            </div>
          )}
        </aside>
      </div>

      {/* Audit Events Section */}
      <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-geist text-base font-semibold text-on-surface">
            Security, Repository &amp; Version Audit Events ({auditEvents.length})
          </h2>
          <span className="text-[11px] font-mono-code text-on-surface-variant">
            User-attributed immutable activity feed
          </span>
        </div>
        {auditEvents.length === 0 ? (
          <div className="text-xs text-on-surface-variant py-4 text-center">
            No version saves, patch approvals, or repository actions logged yet.
          </div>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto codepilot-scrollbar">
            {auditEvents.slice(0, 30).map((evt) => (
              <div
                key={evt.id}
                className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/35 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-mono-code text-[10px] font-semibold mr-2">
                    {evt.action}
                  </span>
                  <span className="text-on-surface font-medium">{evt.detail}</span>
                </div>
                <span className="font-mono-code text-[11px] text-on-surface-variant shrink-0">
                  {evt.actorName} · {new Date(evt.timestamp).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Comparison Modal */}
      {compareModalOpen && compareRunA && compareRunB && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setCompareModalOpen(false)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-outline-variant/40 flex items-center justify-between">
              <h3 className="font-geist text-base font-semibold text-on-surface">
                Run Comparison: {compareRunA.id} vs {compareRunB.id}
              </h3>
              <button
                type="button"
                onClick={() => setCompareModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {[compareRunA, compareRunB].map((run) => (
                <div key={run.id} className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/40 space-y-2">
                  <div className="flex justify-between font-mono-code">
                    <span className="font-bold text-primary">{run.id}</span>
                    <span className="text-tertiary font-semibold">Quality {run.qualityAfter}</span>
                  </div>
                  <div className="font-semibold text-on-surface">{run.repoName}</div>
                  <div className="font-mono-code text-[11px] text-on-surface-variant">
                    {run.branch} · {run.astNodes.toLocaleString()} nodes · {run.issuesFound} findings
                  </div>
                  <p className="text-on-surface-variant">{run.summary}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
