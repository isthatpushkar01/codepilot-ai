import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';
import { apiUrl } from '../lib/apiClient';

type UploadMode = 'ZIP' | 'MULTI_FILE' | 'FOLDER';

interface StagedClientFile {
  id: string;
  file: File;
  relativePath: string;
}

interface UploadSummary {
  repoName: string;
  uploadType: string;
  totalEntries: number;
  analyzedFilesCount: number;
  skippedCount: number;
  skippedReasons?: { path: string; reason: string }[];
  totalFolders: number;
  totalSizeBytes: number;
  totalAstNodes: number;
  averageQualityScore: number;
  primaryLanguage: string;
}

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 500;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ZipUploadPage() {
  const navigate = useNavigate();
  const { token, storageStatus, hasPermission } = useAuth();
  const { refreshWorkspace, setActiveRepo } = useWorkspace();
  const { addToast } = useToast();

  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const multiInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  const [mode, setMode] = useState<UploadMode>('ZIP');
  const [repoName, setRepoName] = useState('');
  const [description, setDescription] = useState('');
  const [stagedFiles, setStagedFiles] = useState<StagedClientFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [summary, setSummary] = useState<UploadSummary | null>(null);
  const [showSkipped, setShowSkipped] = useState(false);

  // Set webkitdirectory safely via DOM property for folder uploads
  useEffect(() => {
    const el = folderInputRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, [mode]);

  const totalSelectedBytes = useMemo(
    () => stagedFiles.reduce((acc, item) => acc + item.file.size, 0),
    [stagedFiles]
  );

  const canUpload = hasPermission('repo:create');

  const stageFileList = (fileList: FileList | File[], nextMode?: UploadMode) => {
    setErrorMsg('');
    const list = Array.from(fileList);
    if (list.length === 0) return;

    const effectiveMode =
      nextMode ||
      (list.length === 1 && list[0].name.toLowerCase().endsWith('.zip') ? 'ZIP' : mode);
    if (nextMode) setMode(nextMode);

    if (effectiveMode === 'ZIP') {
      const zipFile = list.find((f) => f.name.toLowerCase().endsWith('.zip')) || list[0];
      if (!zipFile.name.toLowerCase().endsWith('.zip')) {
        setErrorMsg('Please select a valid .zip archive in ZIP Upload mode.');
        return;
      }
      if (zipFile.size > MAX_TOTAL_BYTES) {
        setErrorMsg('ZIP archive exceeds the 25 MB upload limit.');
        return;
      }
      setStagedFiles([
        {
          id: `${zipFile.name}-${zipFile.size}`,
          file: zipFile,
          relativePath: zipFile.name,
        },
      ]);
      if (!repoName.trim()) {
        setRepoName(zipFile.name.replace(/\.zip$/i, ''));
      }
      return;
    }

    const mapped: StagedClientFile[] = list.slice(0, MAX_FILES).map((f, idx) => {
      const withRel = f as File & { webkitRelativePath?: string };
      const rel =
        withRel.webkitRelativePath && withRel.webkitRelativePath.trim()
          ? withRel.webkitRelativePath
          : f.name;
      return {
        id: `${rel}-${f.size}-${idx}`,
        file: f,
        relativePath: rel,
      };
    });

    if (list.length > MAX_FILES) {
      setErrorMsg(`Selection truncated to the maximum ${MAX_FILES} files per upload.`);
    }

    const total = mapped.reduce((acc, item) => acc + item.file.size, 0);
    if (total > MAX_TOTAL_BYTES) {
      setErrorMsg(`Selected files total ${formatBytes(total)}, exceeding the 25 MB upload limit.`);
      return;
    }

    setStagedFiles(mapped);
    if (!repoName.trim()) {
      const firstRel = mapped[0]?.relativePath || '';
      const rootFolder = firstRel.includes('/') ? firstRel.split('/')[0] : 'uploaded-project';
      setRepoName(rootFolder);
    }
  };

  const handleCancelUpload = () => {
    if (xhrRef.current) {
      xhrRef.current.abort();
      xhrRef.current = null;
      setUploading(false);
      setProgressPct(0);
      addToast({ title: 'Upload Cancelled', variant: 'info' });
    }
  };

  const handleUploadSubmit = async () => {
    if (!canUpload) {
      setErrorMsg('Your current RBAC role is read-only and cannot upload repositories.');
      return;
    }
    if (stagedFiles.length === 0) {
      setErrorMsg('Select a .zip archive, source files, or a project folder first.');
      return;
    }
    if (totalSelectedBytes > MAX_TOTAL_BYTES) {
      setErrorMsg('Total payload exceeds the 25 MB limit.');
      return;
    }

    setErrorMsg('');
    setSummary(null);
    setUploading(true);
    setProgressPct(5);

    const formData = new FormData();
    formData.append('uploadType', mode);
    if (repoName.trim()) formData.append('repoName', repoName.trim());
    if (description.trim()) formData.append('description', description.trim());
    formData.append(
      'relativePaths',
      JSON.stringify(stagedFiles.map((item) => item.relativePath))
    );
    for (const item of stagedFiles) {
      formData.append('files', item.file, item.file.name);
    }

    try {
      const responseData = await new Promise<{
        repo: unknown;
        inspectedSummary: UploadSummary;
      }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhrRef.current = xhr;
        xhr.open('POST', apiUrl('/api/repos/upload'));
        xhr.withCredentials = true;
        if (token) {
          xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        }

        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable) {
            const pct = Math.min(92, Math.round((evt.loaded / evt.total) * 90));
            setProgressPct(pct);
          }
        };

        xhr.onload = () => {
          xhrRef.current = null;
          setProgressPct(100);
          try {
            const parsed = JSON.parse(xhr.responseText || '{}');
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve(parsed);
            } else {
              reject(new Error(parsed.error || `Upload failed (HTTP ${xhr.status}).`));
            }
          } catch {
            reject(new Error(`Invalid server response (HTTP ${xhr.status}).`));
          }
        };

        xhr.onerror = () => {
          xhrRef.current = null;
          reject(new Error('Network error during repository upload.'));
        };

        xhr.onabort = () => {
          xhrRef.current = null;
          reject(new Error('Upload aborted.'));
        };

        xhr.send(formData);
      });

      setSummary(responseData.inspectedSummary);
      setStagedFiles([]);
      await refreshWorkspace();
      if (responseData.repo) {
        setActiveRepo(responseData.repo as Parameters<typeof setActiveRepo>[0]);
      }
      addToast({
        title: `Uploaded ${responseData.inspectedSummary.repoName}`,
        description: `${responseData.inspectedSummary.analyzedFilesCount} files indexed (${responseData.inspectedSummary.totalAstNodes.toLocaleString()} AST nodes).`,
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      if (msg !== 'Upload aborted.') {
        setErrorMsg(msg);
      }
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono-code text-on-surface-variant mb-1">
            <Link to="/repositories" className="hover:text-primary">
              Repositories
            </Link>
            <span>/</span>
            <span className="text-secondary font-semibold">Upload Repository</span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold text-on-surface">
            Repository Upload Studio
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Upload a ZIP archive, select multiple source files, or upload an entire project folder for AST indexing and Neon metadata persistence.
          </p>
        </div>

        <Link
          to="/repositories"
          className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface hover:border-primary/60"
        >
          ← Back to Repositories
        </Link>
      </div>

      {/* Honest Storage Provider Banner */}
      <div
        className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
          storageStatus.permanentStorageConfigured
            ? 'bg-tertiary/10 border-tertiary/35 text-on-surface'
            : 'bg-warning/10 border-warning/35 text-on-surface'
        }`}
      >
        <Icon
          name={storageStatus.permanentStorageConfigured ? 'cloud_done' : 'storage'}
          className={`text-[18px] shrink-0 mt-0.5 ${
            storageStatus.permanentStorageConfigured ? 'text-tertiary' : 'text-warning'
          }`}
        />
        <div>
          <div className="font-semibold">
            {storageStatus.permanentStorageConfigured
              ? `Cloud Object Storage Active (${storageStatus.bucket})`
              : 'Local Server Object Storage Fallback Active'}
          </div>
          <p className="text-on-surface-variant mt-0.5">{storageStatus.message}</p>
        </div>
      </div>

      {!canUpload && (
        <div className="p-3.5 rounded-xl bg-error/15 border border-error/40 text-xs text-error flex items-center gap-2">
          <Icon name="lock" className="text-[18px] shrink-0" />
          <span>Your account role has read-only repository permissions and cannot create uploads.</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-error/15 border border-error/40 text-xs text-error flex items-center gap-2">
          <Icon name="error" className="text-[18px] shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Upload Mode Selector Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {(
          [
            {
              id: 'ZIP' as const,
              title: 'ZIP Archive',
              desc: 'Single .zip bundle with Zip-Slip & bomb guards',
              icon: 'folder_zip',
            },
            {
              id: 'MULTI_FILE' as const,
              title: 'Multiple Files',
              desc: 'Pick individual .ts, .py, .js, .go, .rs, or config files',
              icon: 'note_add',
            },
            {
              id: 'FOLDER' as const,
              title: 'Project Folder',
              desc: 'Preserve complete directory tree via webkitdirectory',
              icon: 'drive_folder_upload',
            },
          ]
        ).map((tab) => {
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              disabled={uploading}
              onClick={() => {
                setMode(tab.id);
                setStagedFiles([]);
                setErrorMsg('');
              }}
              className={`p-4 rounded-xl border text-left transition-all ${
                active
                  ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                  : 'border-outline-variant/45 bg-surface-container-lowest dark:bg-surface-container hover:border-primary/45'
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon name={tab.icon} className={`text-[22px] ${active ? 'text-primary' : 'text-secondary'}`} />
                {active && (
                  <span className="px-2 py-0.5 rounded bg-primary text-on-primary font-mono-code text-[10px] font-bold">
                    ACTIVE
                  </span>
                )}
              </div>
              <div className="font-geist text-sm font-semibold text-on-surface mt-2">{tab.title}</div>
              <div className="text-xs text-on-surface-variant mt-0.5">{tab.desc}</div>
            </button>
          );
        })}
      </div>

      {/* Repository Metadata + Drag-and-Drop Container */}
      <div className="p-6 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <AnimatedInput
            compact
            label="Repository Name"
            type="text"
            value={repoName}
            onChange={(e) => setRepoName(e.target.value)}
            placeholder="my-service-refactor"
          />
          <AnimatedInput
            compact
            label="Description (Optional)"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Core backend services and AST modules"
          />
        </div>

        {/* Hidden Inputs */}
        <input
          ref={zipInputRef}
          type="file"
          accept=".zip"
          onChange={(e) => e.target.files && stageFileList(e.target.files, 'ZIP')}
          className="hidden"
        />
        <input
          ref={multiInputRef}
          type="file"
          multiple
          onChange={(e) => e.target.files && stageFileList(e.target.files, 'MULTI_FILE')}
          className="hidden"
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          onChange={(e) => e.target.files && stageFileList(e.target.files, 'FOLDER')}
          className="hidden"
        />

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.length) {
              const dropped = Array.from(e.dataTransfer.files);
              if (dropped.length === 1 && dropped[0].name.toLowerCase().endsWith('.zip')) {
                stageFileList(dropped, 'ZIP');
              } else {
                stageFileList(dropped, 'MULTI_FILE');
              }
            }
          }}
          className={`p-10 rounded-2xl border-2 border-dashed text-center transition-all ${
            dragging
              ? 'border-primary bg-primary/10'
              : 'border-outline-variant/70 bg-surface-container-low/50 hover:border-secondary'
          }`}
        >
          {uploading ? (
            <div className="space-y-4 max-w-md mx-auto">
              <GlobalLoader
                variant="section"
                minHeight="130px"
                contained={false}
                message={`Uploading & Parsing AST (${progressPct}%)...`}
              />
              <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <button
                type="button"
                onClick={handleCancelUpload}
                className="px-4 py-1.5 rounded-lg bg-error/15 text-error text-xs font-semibold hover:bg-error/25"
              >
                Cancel Upload
              </button>
            </div>
          ) : (
            <>
              <div className="w-12 h-12 mx-auto rounded-2xl bg-secondary/15 text-secondary flex items-center justify-center mb-3">
                <Icon
                  name={
                    mode === 'ZIP'
                      ? 'folder_zip'
                      : mode === 'FOLDER'
                      ? 'drive_folder_upload'
                      : 'upload_file'
                  }
                  className="text-[26px]"
                />
              </div>
              <h2 className="font-geist text-base font-semibold text-on-surface">
                {mode === 'ZIP'
                  ? 'Drop a .ZIP archive here or browse'
                  : mode === 'FOLDER'
                  ? 'Select a local project directory to upload'
                  : 'Drop multiple source files here or browse'}
              </h2>
              <p className="text-xs text-on-surface-variant mt-1.5 max-w-lg mx-auto">
                Max 2 MB per file · 25 MB total payload · 500 files per repository. Automatically skips <code>node_modules</code>, <code>.git</code>, executables, and binary blobs.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                {mode === 'ZIP' && (
                  <button
                    type="button"
                    disabled={!canUpload}
                    onClick={() => zipInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold shadow-sm disabled:opacity-50"
                  >
                    <Icon name="folder_zip" className="text-[16px]" />
                    <span>Choose .ZIP Archive</span>
                  </button>
                )}
                {mode === 'MULTI_FILE' && (
                  <button
                    type="button"
                    disabled={!canUpload}
                    onClick={() => multiInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold shadow-sm disabled:opacity-50"
                  >
                    <Icon name="note_add" className="text-[16px]" />
                    <span>Select Multiple Files</span>
                  </button>
                )}
                {mode === 'FOLDER' && (
                  <button
                    type="button"
                    disabled={!canUpload}
                    onClick={() => folderInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold shadow-sm disabled:opacity-50"
                  >
                    <Icon name="drive_folder_upload" className="text-[16px]" />
                    <span>Choose Project Folder</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* Staged Files Preview */}
        {stagedFiles.length > 0 && !uploading && (
          <div className="space-y-3 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-mono-code font-semibold text-on-surface">
                Staged Payload: {stagedFiles.length} file(s) · {formatBytes(totalSelectedBytes)} / 25 MB
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStagedFiles([])}
                  className="px-3 py-1.5 rounded-lg bg-surface-container text-xs font-semibold text-on-surface-variant hover:text-error"
                >
                  Clear All
                </button>
                <button
                  type="button"
                  disabled={!canUpload}
                  onClick={() => void handleUploadSubmit()}
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold shadow-sm hover:opacity-95 disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Icon name="cloud_upload" className="text-[16px]" />
                  <span>Upload &amp; Index Repository</span>
                </button>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto codepilot-scrollbar rounded-xl border border-outline-variant/40 divide-y divide-outline-variant/25 bg-surface-container-low/40 text-xs font-mono-code">
              {stagedFiles.map((item) => {
                const tooBig = item.file.size > MAX_FILE_BYTES && mode !== 'ZIP';
                return (
                  <div
                    key={item.id}
                    className="px-3 py-2 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon
                        name={tooBig ? 'warning' : 'description'}
                        className={`text-[15px] shrink-0 ${tooBig ? 'text-warning' : 'text-primary'}`}
                      />
                      <span className="truncate text-on-surface">{item.relativePath}</span>
                      {tooBig && (
                        <span className="px-1.5 py-0.5 rounded bg-warning/15 text-warning text-[10px]">
                          &gt;2MB (will skip)
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-on-surface-variant">{formatBytes(item.file.size)}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setStagedFiles((prev) => prev.filter((x) => x.id !== item.id))
                        }
                        className="text-on-surface-variant hover:text-error"
                        aria-label="Remove file"
                      >
                        <Icon name="close" className="text-[15px]" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Upload Results Card */}
      {summary && (
        <div className="p-6 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-tertiary/40 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-mono-code text-tertiary font-semibold">
                {summary.uploadType} Repository Indexed Successfully
              </div>
              <h3 className="font-geist text-lg font-semibold text-on-surface mt-0.5">
                {summary.repoName}
              </h3>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => navigate('/repositories/explorer')}
                className="px-3.5 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold"
              >
                Explore Files →
              </button>
              <button
                type="button"
                onClick={() => navigate('/ast-explorer/graph')}
                className="px-3.5 py-2 rounded-xl bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface"
              >
                AST Graph
              </button>
              <button
                type="button"
                onClick={() => navigate('/refactoring-studio')}
                className="px-3.5 py-2 rounded-xl bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface"
              >
                Open Studio
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono-code">
            <div className="p-3 rounded-xl bg-surface-container-low">
              <div className="text-[10px] text-on-surface-variant">FILES INDEXED</div>
              <div className="text-lg font-semibold text-on-surface mt-1 tabular-nums">
                {summary.analyzedFilesCount}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-surface-container-low">
              <div className="text-[10px] text-on-surface-variant">FOLDERS</div>
              <div className="text-lg font-semibold text-on-surface mt-1 tabular-nums">
                {summary.totalFolders}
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
              <div className="text-[10px] text-on-surface-variant">STACK / SIZE</div>
              <div className="text-sm font-semibold text-primary mt-1 truncate">
                {summary.primaryLanguage} · {formatBytes(summary.totalSizeBytes)}
              </div>
            </div>
          </div>

          {summary.skippedCount > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowSkipped((v) => !v)}
                className="text-xs font-mono-code text-warning hover:underline"
              >
                {summary.skippedCount} file(s) skipped by security/allowlist filters ({showSkipped ? 'hide' : 'view details'})
              </button>
              {showSkipped && summary.skippedReasons && (
                <div className="mt-2 p-3 rounded-xl bg-surface-container-low border border-outline-variant/35 max-h-40 overflow-y-auto text-[11px] font-mono-code space-y-1">
                  {summary.skippedReasons.map((s, idx) => (
                    <div key={idx} className="flex justify-between gap-2 text-on-surface-variant">
                      <span className="truncate">{s.path}</span>
                      <span className="text-warning shrink-0">{s.reason}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
