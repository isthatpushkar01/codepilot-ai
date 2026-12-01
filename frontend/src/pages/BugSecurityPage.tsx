import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { PageSkeleton } from '../components/ui/Skeleton';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';
import { apiUrl } from '../lib/apiClient';

interface FindingRecord {
  id: string;
  title: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  category: string;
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

export function BugSecurityPage() {
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const { activeRepo } = useWorkspace();
  const { addToast } = useToast();

  const [findings, setFindings] = useState<FindingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>('');
  const [severityFilter, setSeverityFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [remediated, setRemediated] = useState<Record<string, boolean>>({});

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
          setFindings(all);
          const initialTriaged: Record<string, boolean> = {};
          for (const item of all) {
            if (item.triaged || item.status === 'Triaged') initialTriaged[item.id] = true;
          }
          setRemediated(initialTriaged);
          if (all.length > 0) setSelectedId(all[0].id);
        }
      } catch {
        if (active) addToast({ title: 'Unable to load codebase findings', variant: 'error' });
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadFindings();
    return () => {
      active = false;
    };
  }, [user, token, activeRepo?.id]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return findings.filter((f) => {
      if (severityFilter !== 'All' && f.severity !== severityFilter) return false;
      if (
        q &&
        !f.title.toLowerCase().includes(q) &&
        !(f.cwe || '').toLowerCase().includes(q) &&
        !f.file.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [findings, severityFilter, searchQuery]);

  const activeFinding = filtered.find((f) => f.id === selectedId) || filtered[0] || null;
  const criticalCount = findings.filter((f) => f.severity === 'Critical' && !remediated[f.id]).length;
  const highCount = findings.filter((f) => f.severity === 'High' && !remediated[f.id]).length;
  const resolvedCount = Object.values(remediated).filter(Boolean).length;
  const securityScore = Math.max(45, Math.min(99, 95 - criticalCount * 11 - highCount * 5));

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
          title: 'Failed to save triage status',
          description: err.error || `HTTP ${res.status}`,
          variant: 'error',
        });
        return;
      }
      setRemediated((prev) => ({ ...prev, [finding.id]: true }));
      addToast({
        title: 'Finding Triaged',
        description: `Open ${finding.file} in Refactoring Studio to synthesize an AST patch.`,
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

  if (loading) return <PageSkeleton message="Scanning codebase findings & CWE risks..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono-code text-on-surface-variant mb-1">
            <Icon name="shield_with_heart" className="text-[16px] text-error" />
            <span>Unified Bug Detection &amp; CWE Security Triage</span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            Bug Detection &amp; Security Engine
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Combined static defect and security posture view across your indexed repositories.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/bug-detection')}
            className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface hover:border-primary/50"
          >
            Bug Detection View
          </button>
          <button
            type="button"
            onClick={() => navigate('/security-analysis')}
            className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface hover:border-primary/50"
          >
            Security Posture View
          </button>
          <button
            type="button"
            onClick={() => navigate('/refactoring-studio')}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold shadow-sm"
          >
            Open Remediation Studio
          </button>
        </div>
      </div>

      {/* Posture + Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-4 p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-mono-code text-on-surface-variant">SECURITY POSTURE</div>
            <div className="font-geist text-4xl font-semibold text-on-surface mt-2 tabular-nums">
              {securityScore}
              <span className="text-base text-on-surface-variant">/100</span>
            </div>
            <div className="text-xs font-mono-code text-tertiary mt-1">
              {resolvedCount} / {findings.length} Findings Triaged
            </div>
          </div>
          <svg className="w-24 h-24 -rotate-90 shrink-0" viewBox="0 0 96 96">
            <circle cx="48" cy="48" r="38" fill="none" stroke="var(--color-surface-container-highest)" strokeWidth="8" />
            <circle
              cx="48"
              cy="48"
              r="38"
              fill="none"
              stroke={securityScore >= 85 ? 'var(--color-tertiary)' : 'var(--color-warning)'}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * 38}`}
              strokeDashoffset={`${2 * Math.PI * 38 * (1 - securityScore / 100)}`}
            />
          </svg>
        </section>

        <section className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {[
            { label: 'CRITICAL', count: criticalCount, tone: 'text-error', desc: 'Immediate fix advised' },
            { label: 'HIGH SEVERITY', count: highCount, tone: 'text-warning', desc: 'Unsafe sinks & logic' },
            { label: 'TRIAGED', count: resolvedCount, tone: 'text-tertiary', desc: 'Staged for patch' },
            { label: 'TOTAL FINDINGS', count: findings.length, tone: 'text-secondary', desc: 'Live AST/Lint' },
          ].map((card) => (
            <div
              key={card.label}
              className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col justify-between"
            >
              <div className="text-[10px] font-mono-code text-on-surface-variant">{card.label}</div>
              <div className={`font-geist text-2xl font-semibold mt-2 tabular-nums ${card.tone}`}>
                {card.count}
              </div>
              <div className="text-[11px] text-on-surface-variant mt-1">{card.desc}</div>
            </div>
          ))}
        </section>
      </div>

      {/* Selected Finding Detail */}
      {activeFinding && (
        <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-outline-variant/35">
            <div>
              <div className="flex flex-wrap items-center gap-2 font-mono-code text-xs">
                <span className="px-2 py-0.5 rounded bg-error/15 text-error font-bold">
                  {activeFinding.severity}
                </span>
                <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-semibold">
                  {activeFinding.cwe || activeFinding.category}
                </span>
                <span className="text-on-surface-variant">
                  {activeFinding.file}:{activeFinding.line}
                </span>
              </div>
              <h2 className="font-geist text-lg font-semibold text-on-surface mt-1.5">
                {activeFinding.title}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => void handleTriage(activeFinding)}
              disabled={Boolean(remediated[activeFinding.id])}
              className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold whitespace-nowrap disabled:opacity-60"
            >
              {remediated[activeFinding.id] ? 'Triaged ✓' : 'Mark Triaged'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/40">
              <div className="font-mono-code text-[10px] font-bold uppercase text-error mb-1">
                Risk Analysis
              </div>
              <p className="text-on-surface leading-relaxed">{activeFinding.explanation}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-tertiary/10 border border-tertiary/30">
              <div className="font-mono-code text-[10px] font-bold uppercase text-tertiary mb-1">
                Recommended Fix
              </div>
              <p className="text-on-surface leading-relaxed">{activeFinding.suggestedFix}</p>
            </div>
          </div>
        </section>
      )}

      {/* Backlog Table */}
      <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden">
        <div className="p-4 border-b border-outline-variant/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {['All', 'Critical', 'High', 'Medium', 'Low'].map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`px-3 py-1 rounded-lg text-xs font-mono-code ${
                  severityFilter === sev
                    ? 'bg-primary text-on-primary font-semibold'
                    : 'bg-surface-container-low text-on-surface-variant'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>

          <div className="w-64">
            <AnimatedInput
              compact
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search CWE, file..."
              leftIcon={<Icon name="search" className="text-[16px]" />}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant/30 bg-surface-container-low/60 text-[11px] font-mono-code uppercase text-on-surface-variant">
                <th className="py-3 px-4 font-semibold">Finding</th>
                <th className="py-3 px-4 font-semibold">CWE / Category</th>
                <th className="py-3 px-4 font-semibold">Severity</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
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
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-on-surface">{item.title}</div>
                    <div className="font-mono-code text-[11px] text-on-surface-variant mt-0.5">
                      {item.repoName} · {item.file}:{item.line}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 font-mono-code">
                    <span className="font-semibold text-primary">{item.cwe || item.category}</span>
                  </td>
                  <td className="py-3.5 px-4 font-mono-code font-semibold">{item.severity}</td>
                  <td className="py-3.5 px-4 font-mono-code">
                    <span className={remediated[item.id] ? 'text-tertiary font-semibold' : 'text-error font-semibold'}>
                      {remediated[item.id] ? 'Triaged' : item.status}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => navigate('/refactoring-studio')}
                      className="px-3 py-1 rounded-md bg-primary/15 text-primary font-mono-code font-semibold hover:bg-primary/25"
                    >
                      Open Studio
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-on-surface-variant">
                    No findings found.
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
