import React, { useMemo, useState } from 'react';
import { DiffEditor } from '@monaco-editor/react';
import '../../lib/monacoSetup';
import { getMonacoLanguageId } from '../../lib/languageUtils';
import { Icon } from '../ui/Icon';
import { GlobalLoader } from '../common/GlobalLoader';
import type { VersionSnapshot } from './studioTypes';

interface VersionHistoryPanelProps {
  versions: VersionSnapshot[];
  activeFilePath: string;
  currentContent: string;
  theme: 'dark' | 'light';
  restoring: boolean;
  onRestore: (versionId: string) => Promise<void>;
}

export function VersionHistoryPanel({
  versions,
  activeFilePath,
  currentContent,
  theme,
  restoring,
  onRestore,
}: VersionHistoryPanelProps) {
  const [filterByFile, setFilterByFile] = useState(true);
  const [compareTarget, setCompareTarget] = useState<VersionSnapshot | null>(null);
  const [confirmRestoreTarget, setConfirmRestoreTarget] = useState<VersionSnapshot | null>(null);

  const visibleVersions = useMemo(() => {
    return filterByFile
      ? versions.filter((v) => v.filePath === activeFilePath)
      : versions;
  }, [versions, filterByFile, activeFilePath]);

  const sourceLabel = (src: VersionSnapshot['source']) => {
    switch (src) {
      case 'original':
        return { text: 'Original Baseline', cls: 'bg-surface-container-high text-on-surface' };
      case 'ai_patch':
        return { text: 'AI Approved', cls: 'bg-secondary/15 text-secondary' };
      case 'restore':
        return { text: 'Restored', cls: 'bg-warning/15 text-warning' };
      case 'github_sync':
        return { text: 'GitHub Sync', cls: 'bg-primary/15 text-primary' };
      default:
        return { text: 'Manual Save', cls: 'bg-tertiary/15 text-tertiary' };
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-mono-code font-semibold text-on-surface">
          Version Snapshots ({visibleVersions.length})
        </div>
        <button
          type="button"
          onClick={() => setFilterByFile((v) => !v)}
          className="px-2.5 py-1 rounded-lg bg-surface-container-low border border-outline-variant/45 text-[11px] font-mono-code text-on-surface"
        >
          {filterByFile ? `Only ${activeFilePath.split('/').pop()}` : 'All Files'}
        </button>
      </div>

      {visibleVersions.length === 0 ? (
        <div className="p-6 rounded-xl bg-surface-container-low border border-outline-variant/35 text-xs text-on-surface-variant text-center">
          Save edits or apply AI changes to build recoverable version snapshots.
        </div>
      ) : (
        <div className="space-y-2 max-h-[340px] overflow-y-auto codepilot-scrollbar pr-1">
          {visibleVersions.map((ver) => {
            const badge = sourceLabel(ver.source);
            return (
              <div
                key={ver.id}
                className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40 space-y-1.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`px-2 py-0.5 rounded font-mono-code text-[10px] font-semibold ${badge.cls}`}>
                      {badge.text}
                    </span>
                    <span className="font-mono-code text-[11px] text-on-surface truncate">
                      {ver.filePath}
                    </span>
                  </div>
                  <span className="font-mono-code text-[10px] text-on-surface-variant">
                    {new Date(ver.createdAt).toLocaleString()}
                  </span>
                </div>

                <div className="text-[11px] text-on-surface-variant">
                  By <strong className="text-on-surface">{ver.authorName}</strong>
                  {ver.agentName ? ` · via ${ver.agentName}` : ''} — {ver.summary}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCompareTarget(ver)}
                    className="px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/50 text-[11px] font-semibold text-on-surface flex items-center gap-1"
                  >
                    <Icon name="compare_arrows" className="text-[14px]" />
                    <span>Compare vs Current</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRestoreTarget(ver)}
                    className="px-2.5 py-1 rounded-lg bg-primary/15 hover:bg-primary/25 text-[11px] font-semibold text-primary flex items-center gap-1"
                  >
                    <Icon name="restore" className="text-[14px]" />
                    <span>Restore Previous Version</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Side-by-side Version Compare Modal */}
      {compareTarget && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          onClick={() => setCompareTarget(null)}
        >
          <div
            className="w-full max-w-5xl h-[80vh] rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-outline-variant/40 flex items-center justify-between gap-3">
              <div>
                <div className="font-geist text-sm font-semibold text-on-surface">
                  Snapshot Comparison — {compareTarget.filePath}
                </div>
                <div className="text-[11px] font-mono-code text-on-surface-variant">
                  Left: Snapshot {compareTarget.id} ({new Date(compareTarget.createdAt).toLocaleString()}) · Right: Active Editor Content
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmRestoreTarget(compareTarget);
                    setCompareTarget(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                >
                  Restore This Snapshot
                </button>
                <button
                  type="button"
                  onClick={() => setCompareTarget(null)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container"
                >
                  <Icon name="close" className="text-[18px]" />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0">
              <DiffEditor
                height="100%"
                language={getMonacoLanguageId(compareTarget.filePath)}
                original={compareTarget.content}
                modified={currentContent}
                keepCurrentOriginalModel
                keepCurrentModifiedModel
                theme={theme === 'dark' ? 'vs-dark' : 'light'}
                loading={<GlobalLoader variant="section" contained={false} minHeight="320px" message="Comparing snapshots..." />}
                options={{ renderSideBySide: true, readOnly: true, minimap: { enabled: false }, fontSize: 12.5 }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog Before Restore */}
      {confirmRestoreTarget && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          onClick={() => setConfirmRestoreTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-warning/15 text-warning flex items-center justify-center">
                <Icon name="restore" className="text-[18px]" />
              </div>
              <h4 className="font-geist text-base font-semibold text-on-surface">
                Confirm Version Restore
              </h4>
            </div>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              Restoring <code className="font-mono-code text-primary">{confirmRestoreTarget.filePath}</code> to snapshot{' '}
              <code className="font-mono-code">{confirmRestoreTarget.id}</code> (created{' '}
              {new Date(confirmRestoreTarget.createdAt).toLocaleString()}). Your current file state will be backed up automatically before rollback.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={restoring}
                onClick={() => setConfirmRestoreTarget(null)}
                className="px-4 py-2 rounded-lg bg-surface-container text-xs font-semibold text-on-surface"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={async () => {
                  const target = confirmRestoreTarget;
                  await onRestore(target.id);
                  setConfirmRestoreTarget(null);
                }}
                className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5"
              >
                {restoring ? <GlobalLoader variant="inline" message="Restoring..." /> : 'Confirm Restore'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
