import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';

interface UploadSummary {
  archiveName: string;
  totalEntries: number;
  analyzedFilesCount: number;
  skippedCount: number;
  totalAstNodes: number;
  averageQualityScore: number;
  primaryLanguage: string;
}

export function ZipUploadPage() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const { refreshWorkspace, setActiveRepo } = useWorkspace();
  const { addToast } = useToast();

  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [summary, setSummary] = useState<UploadSummary | null>(null);

  const processZipFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setErrorMsg('Please select a valid .zip archive.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setErrorMsg('Archive exceeds 20 MB maximum upload size.');
      return;
    }

    setErrorMsg('');
    setUploading(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read archive file.'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/repos/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          archiveName: file.name,
          base64Data,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Archive inspection failed.');
        return;
      }

      setSummary(data.inspectedSummary);
      await refreshWorkspace();
      if (data.repo) {
        setActiveRepo(data.repo);
      }
      addToast({
        title: `Indexed ${file.name}`,
        description: `${data.repo.filesCount} source files parsed into ${data.repo.astNodes.toLocaleString()} AST nodes.`,
        variant: 'success',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono-code text-on-surface-variant mb-1">
            <Link to="/repositories" className="hover:text-primary">
              Repositories
            </Link>
            <span>/</span>
            <span className="text-secondary font-semibold">ZIP Archive Upload</span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold text-on-surface">
            Upload ZIP Repository
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Server-side AdmZip extraction validates entry paths against Zip-Slip traversal and parses every supported source file.
          </p>
        </div>

        <Link
          to="/repositories/github"
          className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface hover:border-primary/60"
        >
          Connect GitHub Instead
        </Link>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-error/15 border border-error/40 text-xs text-error flex items-center gap-2">
          <Icon name="error" className="text-[18px] shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void processZipFile(f);
        }}
        className={`block p-12 rounded-2xl border-2 border-dashed text-center cursor-pointer transition-all ${
          dragging
            ? 'border-primary bg-primary/10'
            : 'border-outline-variant/70 bg-surface-container-lowest dark:bg-surface-container hover:border-secondary'
        }`}
      >
        {uploading ? (
          <GlobalLoader
            variant="section"
            minHeight="160px"
            contained={false}
            message="Extracting archive & analyzing Abstract Syntax Tree..."
          />
        ) : (
          <>
            <div className="w-14 h-14 mx-auto rounded-2xl bg-secondary/15 text-secondary flex items-center justify-center mb-4">
              <Icon name="upload_file" className="text-[28px]" />
            </div>
            <h2 className="font-geist text-lg font-semibold text-on-surface">
              Drop a .ZIP source archive here
            </h2>
          </>
        )}
        <p className="text-xs text-on-surface-variant mt-2 max-w-md mx-auto leading-relaxed">
          Supports TypeScript, JavaScript, Python, Go, Rust, and configuration files up to 20 MB. Skips node_modules, .git, and binary blobs automatically.
        </p>
        <span className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold shadow-sm">
          <Icon name="folder_open" className="text-[16px]" />
          <span>Browse Local .ZIP File</span>
        </span>
        <input
          type="file"
          accept=".zip"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void processZipFile(f);
          }}
          className="hidden"
        />
      </label>

      {summary && (
        <div className="p-6 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-tertiary/40 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-mono-code text-tertiary font-semibold">
                Archive Inspection Complete
              </div>
              <h3 className="font-geist text-lg font-semibold text-on-surface mt-0.5">
                {summary.archiveName}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => navigate('/repositories/explorer')}
              className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold"
            >
              Open in Repository Explorer →
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono-code">
            <div className="p-3 rounded-xl bg-surface-container-low">
              <div className="text-[10px] text-on-surface-variant">ANALYZED FILES</div>
              <div className="text-lg font-semibold text-on-surface mt-1 tabular-nums">
                {summary.analyzedFilesCount}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-surface-container-low">
              <div className="text-[10px] text-on-surface-variant">AST NODES</div>
              <div className="text-lg font-semibold text-secondary mt-1 tabular-nums">
                {summary.totalAstNodes.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-surface-container-low">
              <div className="text-[10px] text-on-surface-variant">MAINTAINABILITY</div>
              <div className="text-lg font-semibold text-tertiary mt-1 tabular-nums">
                {summary.averageQualityScore} / 100
              </div>
            </div>
            <div className="p-3 rounded-xl bg-surface-container-low">
              <div className="text-[10px] text-on-surface-variant">PRIMARY STACK</div>
              <div className="text-lg font-semibold text-primary mt-1">{summary.primaryLanguage}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
