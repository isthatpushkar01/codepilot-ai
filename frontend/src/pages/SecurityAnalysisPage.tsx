import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { PageSkeleton } from '../components/ui/Skeleton';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';
import { apiUrl } from '../lib/apiClient';

interface SecurityRecord {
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

export function SecurityAnalysisPage() {
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const { activeRepo } = useWorkspace();
  const { addToast } = useToast();

  const [findings, setFindings] = useState<SecurityRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>('');
  const [severityFilter, setSeverityFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [acknowledged, setAcknowledged] = useState<Record<string, boolean>>({});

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
          const all: SecurityRecord[] = data.findings || [];
          const sec = all.filter((f) => f.category === 'security' || Boolean(f.cwe));
          setFindings(sec);
          const initialAck: Record<string, boolean> = {};
          for (const item of sec) {
            if (item.triaged || item.status === 'Triaged') initialAck[item.id] = true;
          }
          setAcknowledged(initialAck);
          if (sec.length > 0) setSelectedId(sec[0].id);
        }
      } catch {
        if (active) addToast({ title: 'Unable to load security findings', variant: 'error' });
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadFindings();
    return () => {
      active = false;
    };
  }, [user, token, activeRepo?.id]);

  const scoped = useMemo(() => {
    if (!activeRepo) return findings;
    const subset = findings.filter((f) => f.repoId === activeRepo.id);
    return subset.length > 0 ? subset : findings;
  }, [findings, activeRepo]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scoped.filter((f) => {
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
  }, [scoped, severityFilter, searchQuery]);

  const activeFinding = filtered.find((f) => f.id === selectedId) || filtered[0] || null;

  const criticalOpen = scoped.filter((f) => f.severity === 'Critical' && !acknowledged[f.id]).length;
  const highOpen = scoped.filter((f) => f.severity === 'High' && !acknowledged[f.id]).length;
  const resolvedCount = Object.values(acknowledged).filter(Boolean).length;
  const securityScore = Math.max(40, Math.min(99, 96 - criticalOpen * 12 - highOpen * 6));

  const handleExportSarif = () => {
    const sarif = {
      version: '2.1.0',
      $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
      runs: [
        {
          tool: { driver: { name: 'CodePilot AI Security Engine', version: '4.2.0' } },
          results: scoped.map((f) => ({
            ruleId: f.cwe || f.category,
            level: f.severity === 'Critical' || f.severity === 'High' ? 'error' : 'warning',
            message: { text: `${f.title}: ${f.explanation}` },
            locations: [{ physicalLocation: { artifactLocation: { uri: f.file }, region: { startLine: f.line } } }],
          })),
        },
      ],
    };
    const blob = new Blob([JSON.stringify(sarif, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `codepilot-security-${activeRepo?.name || 'workspace'}.sarif.json`;
    a.click();
    URL.revokeObjectURL(url);
    addToast({
      title: 'SARIF Security Bundle Downloaded',
      description: `Exported ${scoped.length} CWE findings in SARIF v2.1 format.`,
      variant: 'success',
    });
  };

  const handleAcknowledge = async (finding: SecurityRecord) => {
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
          title: 'Failed to save acknowledgement',
          description: err.error || `HTTP ${res.status}`,
          variant: 'error',
        });
        return;
      }
      setAcknowledged((prev) => ({ ...prev, [finding.id]: true }));
      addToast({
        title: 'Security Finding Triaged',
        description: 'Staged for AI patch synthesis in Refactoring Studio.',
        variant: 'success',
      });
    } catch (err) {
      addToast({
        title: 'Network Error',
        description: err instanceof Error ? err.message : 'Unable to save acknowledgement.',
        variant: 'error',
      });
    }
  };

  if (loading) return <PageSkeleton message="Generating security report..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono-code text-on-surface-variant mb-1">
            <Icon name="shield_with_heart" className="text-[16px] text-error" />
            <span>CWE Taint &amp; Sink Analysis Engine</span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            Security Analysis &amp; CWE Posture
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Automated detection of hardcoded secrets, command injection, unsafe deserialization, dynamic eval, and SQL injection across indexed source files.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportSarif}
            className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface hover:border-primary/50"
          >
            Export SARIF v2.1
          </button>
          <button
            type="button"
            onClick={() => navigate('/refactoring-studio')}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold shadow-sm hover:opacity-95"
          >
            Open Remediation Studio
          </button>
        </div>
      </div>

      {/* Posture Ring + Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-4 p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-mono-code text-on-surface-variant">SECURITY POSTURE</div>
            <div className="font-geist text-4xl font-semibold text-on-surface mt-2 tabular-nums">
              {securityScore}
              <span className="text-base text-on-surface-variant">/100</span>
            </div>
            <div className="text-xs font-mono-code text-tertiary mt-1">
              {resolvedCount} of {scoped.length} findings triaged
            </div>
          </div>
          <svg className="w-24 h-24 -rotate-90 shrink-0" viewBox="0 0 96 96">
            <circle cx="48" cy="48" r="38" fill="none" stroke="var(--color-surface-container-highest)" strokeWidth="8" />
            <circle
              cx="48"
              cy="48"
              r="38"
              fill="none"
              stroke={securityScore >= 85 ? 'var(--color-tertiary)' : securityScore >= 65 ? 'var(--color-warning)' : 'var(--color-error)'}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * 38}`}
              strokeDashoffset={`${2 * Math.PI * 38 * (1 - securityScore / 100)}`}
            />
          </svg>
        </section>

        <section className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {[
            { label: 'CRITICAL RISKS', count: criticalOpen, tone: 'text-error', desc: 'CWE-78 / 89 / 94 / 798' },
            { label: 'HIGH RISKS', count: highOpen, tone: 'text-warning', desc: 'Pickle / XSS / Shell' },
            { label: 'TRIAGED ITEMS', count: resolvedCount, tone: 'text-tertiary', desc: 'Marked for patch' },
            { label: 'TOTAL SCANNED', count: scoped.length, tone: 'text-secondary', desc: activeRepo?.name || 'All repos' },
          ].map((card) => (
            <div
              key={card.label}
              className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col justify-between"
            >
              <div className="text-[10px] font-mono-code text-on-surface-variant">{card.label}</div>
              <div className={`font-geist text-2xl font-semibold mt-2 tabular-nums ${card.tone}`}>
                {card.count}
              </div>
              <div className="text-[11px] text-on-surface-variant mt-1 truncate">{card.desc}</div>
            </div>
          ))}
        </section>
      </div>

      {/* Selected Security Risk Inspector */}
      {activeFinding ? (
        <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-outline-variant/35">
            <div>
              <div className="flex flex-wrap items-center gap-2 font-mono-code text-xs">
                <span className="px-2 py-0.5 rounded bg-error/15 text-error font-bold">
                  {activeFinding.severity}
                </span>
                {activeFinding.cwe && (
                  <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-semibold">
                    {activeFinding.cwe}
                  </span>
                )}
                <span className="text-on-surface-variant">
                  {activeFinding.file}:{activeFinding.line} ({activeFinding.language})
                </span>
              </div>
              <h2 className="font-geist text-lg font-semibold text-on-surface mt-1.5">
                {activeFinding.title}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleAcknowledge(activeFinding)}
                disabled={Boolean(acknowledged[activeFinding.id])}
                className="px-3.5 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/45 text-xs font-semibold text-on-surface disabled:opacity-60"
              >
                {acknowledged[activeFinding.id] ? 'Triaged ✓' : 'Acknowledge Risk'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/refactoring-studio')}
                className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold shadow-sm"
              >
                Synthesize Security Patch →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-error/5 border border-error/25 space-y-1.5">
              <div className="font-mono-code text-[10px] font-bold uppercase text-error">
                Vulnerability Explanation
              </div>
              <p className="text-on-surface leading-relaxed">{activeFinding.explanation}</p>
            </div>
            <div className="p-4 rounded-xl bg-tertiary/10 border border-tertiary/30 space-y-1.5">
              <div className="font-mono-code text-[10px] font-bold uppercase text-tertiary">
                Secure Remediation Guidance
              </div>
              <p className="text-on-surface leading-relaxed">{activeFinding.suggestedFix}</p>
            </div>
          </div>
        </section>
      ) : (
        <div className="p-8 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 text-center space-y-2">
          <Icon name="verified_user" className="text-[32px] text-tertiary mx-auto" />
          <div className="font-geist text-base font-semibold text-on-surface">
            Zero Security Vulnerabilities Detected
          </div>
          <p className="text-xs text-on-surface-variant max-w-md mx-auto">
            No CWE rule matches or unsafe sinks were found across indexed source files.
          </p>
        </div>
      )}

      {/* Findings Backlog Table */}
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
                <th className="py-3 px-4 font-semibold">Security Finding</th>
                <th className="py-3 px-4 font-semibold">CWE</th>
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
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-on-surface">{item.title}</div>
                    <div className="font-mono-code text-[11px] text-on-surface-variant mt-0.5">
                      {item.repoName} · {item.file}:{item.line}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 font-mono-code font-semibold text-primary">
                    {item.cwe || item.category}
                  </td>
                  <td className="py-3.5 px-4 font-mono-code">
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
                  <td className="py-3.5 px-4 font-mono-code">
                    <span className={acknowledged[item.id] ? 'text-tertiary font-semibold' : 'text-error font-semibold'}>
                      {acknowledged[item.id] ? 'Triaged' : item.status}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => navigate('/refactoring-studio')}
                      className="px-3 py-1 rounded-md bg-primary/15 text-primary font-mono-code font-semibold hover:bg-primary/25"
                    >
                      Fix in Studio
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-on-surface-variant">
                    No security findings match your search filter.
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
