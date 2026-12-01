import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { PageSkeleton } from '../components/ui/Skeleton';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { AnimatedSelect } from '../components/common/AnimatedSelect';
import { apiUrl } from '../lib/apiClient';

interface ComplianceReport {
  id: string;
  title: string;
  repoName: string;
  scope: string;
  format: string;
  generatedAt: string;
  score: string;
  merkleHash: string;
  status: 'Certified' | 'Draft';
  findingsCount: number;
}

export function ReportsPage() {
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const { activeRepo } = useWorkspace();
  const { addToast } = useToast();

  const [reports, setReports] = useState<ComplianceReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [cadence, setCadence] = useState<'weekly' | 'sprint' | 'monthly'>('weekly');

  useEffect(() => {
    let active = true;
    const loadReports = async () => {
      if (!user) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(apiUrl('/api/reports'), {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok && active) {
          const data = await res.json();
          setReports(data.reports || []);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadReports();
    return () => {
      active = false;
    };
  }, [user, token]);

  const handleGenerateReport = async () => {
    if (!user) return;
    setGenerating(true);
    try {
      const res = await fetch(apiUrl('/api/reports/generate'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ repoId: activeRepo?.id, cadence }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast({ title: 'Report Generation Failed', description: data.error, variant: 'error' });
      } else if (data.report) {
        setReports((prev) => [data.report, ...prev]);
        addToast({
          title: `Generated Audit Report ${data.report.id}`,
          description: `SHA-256 attestation attached for ${data.report.repoName}.`,
          variant: 'success',
        });
      }
    } catch (err) {
      addToast({
        title: 'Report Generation Error',
        description: err instanceof Error ? err.message : 'Unable to generate audit report.',
        variant: 'error',
      });
    } finally {
      setGenerating(false);
    }
  };

  if (loading) return <PageSkeleton message="Loading security & compliance reports..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-mono-code text-on-surface-variant mb-1">
            ISO/IEC 5055 · SARIF v2.1 · Auditable Snapshots
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            Compliance &amp; Executive Reports
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Generate repository audit dossiers computed from real AST complexity and security findings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <AnimatedSelect
            compact
            value={cadence}
            onChange={(e) => setCadence(e.target.value as 'weekly' | 'sprint' | 'monthly')}
          >
            <option value="weekly">Cadence: Weekly Digest</option>
            <option value="sprint">Cadence: Per-Sprint</option>
            <option value="monthly">Cadence: Monthly Board</option>
          </AnimatedSelect>

          <button
            type="button"
            onClick={handleGenerateReport}
            disabled={generating}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-2 shadow-sm disabled:opacity-60"
          >
            {generating ? (
              <GlobalLoader variant="inline" message="Generating security report..." />
            ) : (
              <>
                <Icon name="add_chart" className="text-[17px]" />
                <span>Generate Audit Report</span>
              </>
            )}
          </button>
        </div>
      </div>

      {reports.length === 0 ? (
        <div className="p-10 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-dashed border-outline-variant/60 text-center space-y-3">
          <Icon name="insights" className="text-[36px] text-primary mx-auto" />
          <div className="font-geist text-lg font-semibold text-on-surface">
            No Audit Reports Generated Yet
          </div>
          <p className="text-xs text-on-surface-variant max-w-md mx-auto">
            Click "Generate Audit Report" above to snapshot your active repository's maintainability, complexity, and CWE findings.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {reports.map((rep) => (
            <div
              key={rep.id}
              className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col justify-between gap-4 hover:border-primary/45 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-2 font-mono-code text-xs">
                  <span className="font-bold text-primary">{rep.id}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      rep.status === 'Certified'
                        ? 'bg-tertiary/15 text-tertiary'
                        : 'bg-warning/15 text-warning'
                    }`}
                  >
                    {rep.status}
                  </span>
                </div>
                <h3 className="font-geist text-base font-semibold text-on-surface mt-2">
                  {rep.title}
                </h3>
                <p className="text-xs text-on-surface-variant mt-1">
                  {rep.repoName} · {rep.scope}
                </p>
              </div>

              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-surface-container-low font-mono-code text-xs flex items-center justify-between">
                  <span className="text-on-surface-variant">{rep.format}</span>
                  <span className="font-semibold text-tertiary">{rep.score}</span>
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono-code text-on-surface-variant">
                  <span>Hash: {rep.merkleHash}</span>
                  <button
                    type="button"
                    onClick={() => navigate(`/reports/${encodeURIComponent(rep.id)}`)}
                    className="px-3 py-1.5 rounded-md bg-primary/15 text-primary font-semibold hover:bg-primary/25"
                  >
                    Preview Report →
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
