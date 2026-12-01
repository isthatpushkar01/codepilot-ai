import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { PageSkeleton } from '../components/ui/Skeleton';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiUrl } from '../lib/apiClient';

interface ReportDetail {
  id: string;
  title: string;
  repoName: string;
  scope: string;
  format: string;
  generatedAt: string;
  score: string;
  merkleHash: string;
  status: 'Certified' | 'Draft';
  summary: string;
  findingsCount: number;
  metrics: {
    maintainability: number;
    avgComplexity: number;
    duplicationPct: number;
    securityCritical: number;
  };
}

export function ReportPreviewPage() {
  const { reportId } = useParams<{ reportId: string }>();
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const { addToast } = useToast();

  const [report, setReport] = useState<ReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadReport = async () => {
      if (!user || !reportId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const res = await fetch(apiUrl(`/api/reports/${encodeURIComponent(reportId)}`), {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const data = await res.json();
        if (!res.ok) {
          if (active) setError(data.error || 'Report could not be loaded.');
        } else if (active) {
          setReport(data.report);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Network error loading report.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadReport();
    return () => {
      active = false;
    };
  }, [reportId, user, token]);

  const handleDownloadJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    addToast({
      title: `Downloaded ${report.id}.json`,
      description: 'Executive audit dossier exported cleanly.',
      variant: 'success',
    });
  };

  if (loading) return <PageSkeleton message="Generating security report..." />;

  if (error || !report) {
    return (
      <div className="p-8 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 text-center space-y-4 max-w-xl mx-auto">
        <Icon name="description" className="text-[36px] text-warning mx-auto" />
        <h1 className="font-geist text-xl font-semibold text-on-surface">
          Audit Report Not Found
        </h1>
        <p className="text-xs text-on-surface-variant">{error || `No report found matching ID "${reportId}".`}</p>
        <button
          type="button"
          onClick={() => navigate('/reports')}
          className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
        >
          ← Back to Reports
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono-code text-on-surface-variant mb-1">
            <Link to="/reports" className="hover:text-primary">
              Compliance &amp; Reports
            </Link>
            <span>/</span>
            <span className="text-primary font-semibold">{report.id}</span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            {report.title}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            {report.repoName} · {report.scope} · Generated {new Date(report.generatedAt).toLocaleString()}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/reports')}
            className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface"
          >
            ← All Reports
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5 shadow-sm"
          >
            <Icon name="download" className="text-[16px]" />
            <span>Download JSON Dossier</span>
          </button>
        </div>
      </div>

      {/* Metrics Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45">
          <div className="text-[10px] font-mono-code text-on-surface-variant">MAINTAINABILITY INDEX</div>
          <div className="font-geist text-3xl font-semibold text-tertiary mt-2 tabular-nums">
            {report.metrics.maintainability}
            <span className="text-sm text-on-surface-variant font-normal">/100</span>
          </div>
        </div>
        <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45">
          <div className="text-[10px] font-mono-code text-on-surface-variant">MEAN CYCLOMATIC CC</div>
          <div className="font-geist text-3xl font-semibold text-secondary mt-2 tabular-nums">
            {report.metrics.avgComplexity}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45">
          <div className="text-[10px] font-mono-code text-on-surface-variant">DUPLICATION RATIO</div>
          <div className="font-geist text-3xl font-semibold text-on-surface mt-2 tabular-nums">
            {report.metrics.duplicationPct}%
          </div>
        </div>
        <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45">
          <div className="text-[10px] font-mono-code text-on-surface-variant">CRITICAL SECURITY</div>
          <div className={`font-geist text-3xl font-semibold mt-2 tabular-nums ${report.metrics.securityCritical > 0 ? 'text-error' : 'text-tertiary'}`}>
            {report.metrics.securityCritical}
          </div>
        </div>
      </div>

      {/* Executive Summary & Attestation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 p-6 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-geist text-base font-semibold text-on-surface">
              Executive Audit Findings
            </h2>
            <span className="px-2.5 py-0.5 rounded bg-tertiary/15 text-tertiary font-mono-code text-xs font-semibold">
              {report.status}
            </span>
          </div>
          <p className="text-sm text-on-surface-variant leading-relaxed">{report.summary}</p>
          <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/35 font-mono-code text-xs space-y-2">
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Composite Score</span>
              <span className="font-semibold text-tertiary">{report.score}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Total Findings Indexed</span>
              <span className="font-semibold text-on-surface">{report.findingsCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Export Standard</span>
              <span className="font-semibold text-secondary">{report.format}</span>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5 p-6 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 space-y-4">
          <div className="flex items-center gap-2">
            <Icon name="fingerprint" className="text-[22px] text-primary" />
            <h2 className="font-geist text-base font-semibold text-on-surface">
              Cryptographic Attestation
            </h2>
          </div>
          <div className="p-4 rounded-xl bg-[#0c0e17] text-[#e1e1f0] font-mono-code text-xs space-y-2 border border-outline-variant/40">
            <div className="text-[#948ea1]">SHA-256 MERKLE ROOT</div>
            <div className="text-[#4edea3] break-all">{report.merkleHash}</div>
            <div className="text-[#948ea1] pt-2">NEXT RECOMMENDED ACTIONS</div>
            <div className="text-[#e1e1f0]">• Review flagged security risks in Security Analysis</div>
            <div className="text-[#e1e1f0]">• Remediate complexity hotspots in Refactoring Studio</div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate('/security-analysis')}
              className="flex-1 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface"
            >
              Inspect Security
            </button>
            <button
              type="button"
              onClick={() => navigate('/refactoring-studio')}
              className="flex-1 py-2 rounded-lg bg-primary/15 text-primary hover:bg-primary/25 text-xs font-semibold"
            >
              Open Studio
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
