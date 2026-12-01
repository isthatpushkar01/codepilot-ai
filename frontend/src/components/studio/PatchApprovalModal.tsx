import React, { useEffect, useState } from 'react';
import { DiffEditor } from '@monaco-editor/react';
import '../../lib/monacoSetup';
import { getMonacoLanguageId } from '../../lib/languageUtils';
import { Icon } from '../ui/Icon';
import { GlobalLoader } from '../common/GlobalLoader';
import type { StagedPatchProposal } from './studioTypes';

interface PatchApprovalModalProps {
  patch: StagedPatchProposal | null;
  theme: 'dark' | 'light';
  deciding: boolean;
  onClose: () => void;
  onDecision: (patchId: string, decision: 'accept' | 'accept_selected' | 'reject', selectedFiles?: string[]) => void;
}

export function PatchApprovalModal({
  patch,
  theme,
  deciding,
  onClose,
  onDecision,
}: PatchApprovalModalProps) {
  const [selectedFilePath, setSelectedFilePath] = useState<string>('');
  const [checkedFiles, setCheckedFiles] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!patch) return;
    setSelectedFilePath(patch.files[0]?.filePath || '');
    setCheckedFiles(new Set(patch.files.map((f) => f.filePath)));
  }, [patch]);

  if (!patch) return null;

  const currentFile =
    patch.files.find((f) => f.filePath === selectedFilePath) || patch.files[0];

  const toggleFile = (fp: string) => {
    setCheckedFiles((prev) => {
      const next = new Set(prev);
      if (next.has(fp)) next.delete(fp);
      else next.add(fp);
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-6 bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-outline-variant/40 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-secondary/15 text-secondary font-mono-code text-[11px] font-semibold">
                {patch.agentName}
              </span>
              <span className="font-mono-code text-xs text-on-surface-variant">
                {patch.files.length} file(s) staged · Review diff before applying
              </span>
            </div>
            <h3 className="font-geist text-base font-semibold text-on-surface mt-1 truncate">
              {patch.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
          >
            <Icon name="close" className="text-[18px]" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* File list + Explanation */}
          <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-outline-variant/35 p-4 space-y-4 overflow-y-auto codepilot-scrollbar">
            <div className="text-xs text-on-surface-variant leading-relaxed">
              <div className="font-semibold text-on-surface mb-1">AI Explanation &amp; Rationale</div>
              <p className="whitespace-pre-line">{patch.explanation}</p>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-mono-code uppercase font-semibold text-on-surface-variant">
                Proposed File Changes ({patch.files.length})
              </div>
              {patch.files.map((pf) => {
                const isActive = currentFile?.filePath === pf.filePath;
                const isChecked = checkedFiles.has(pf.filePath);
                return (
                  <div
                    key={pf.filePath}
                    className={`p-3 rounded-xl border transition-colors ${
                      isActive
                        ? 'bg-primary/10 border-primary/50'
                        : 'bg-surface-container-low border-outline-variant/40'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleFile(pf.filePath)}
                        className="mt-1 accent-primary"
                        aria-label={`Select ${pf.filePath}`}
                      />
                      <button
                        type="button"
                        onClick={() => setSelectedFilePath(pf.filePath)}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="font-mono-code text-xs font-semibold text-on-surface truncate">
                          {pf.filePath}
                        </div>
                        <div className="text-[11px] text-on-surface-variant mt-0.5 line-clamp-2">
                          {pf.summary}
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 font-mono-code text-[10px]">
                          <span
                            className={`px-1.5 py-0.5 rounded font-semibold ${
                              pf.qaStatus === 'verified'
                                ? 'bg-tertiary/15 text-tertiary'
                                : pf.qaStatus === 'rejected_syntax'
                                ? 'bg-error/15 text-error'
                                : 'bg-warning/15 text-warning'
                            }`}
                          >
                            {pf.qaStatus === 'verified'
                              ? 'AST Verified'
                              : pf.qaStatus === 'rejected_syntax'
                              ? `Syntax Error (${pf.errorsCount})`
                              : 'Needs Review'}
                          </span>
                        </div>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Side-by-side Monaco Diff */}
          <div className="lg:col-span-8 flex flex-col min-h-[380px] bg-[#0B0D14]">
            {currentFile && (
              <>
                <div className="px-4 py-2 border-b border-outline-variant/30 bg-surface-container-low flex items-center justify-between text-xs font-mono-code">
                  <span className="font-semibold text-on-surface">{currentFile.filePath}</span>
                  <span className="text-on-surface-variant">
                    Original (Left) vs Proposed AI Fix (Right)
                  </span>
                </div>
                <div className="flex-1 min-h-[360px]">
                  <DiffEditor
                    height="100%"
                    language={getMonacoLanguageId(currentFile.language || currentFile.filePath)}
                    original={currentFile.originalContent}
                    modified={currentFile.proposedContent}
                    keepCurrentOriginalModel
                    keepCurrentModifiedModel
                    theme={theme === 'dark' ? 'vs-dark' : 'light'}
                    loading={
                      <GlobalLoader
                        variant="section"
                        contained={false}
                        minHeight="340px"
                        message="Rendering side-by-side diff..."
                      />
                    }
                    options={{
                      renderSideBySide: true,
                      readOnly: true,
                      minimap: { enabled: false },
                      fontSize: 12.5,
                    }}
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer Actions — Mandatory Explicit Approval */}
        <div className="px-5 py-3.5 border-t border-outline-variant/40 bg-surface-container-low/70 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-on-surface-variant">
            Accepting creates an automatic rollback snapshot in Version History before applying changes.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={deciding}
              onClick={() => onDecision(patch.id, 'reject')}
              className="px-4 py-2 rounded-xl bg-error/15 hover:bg-error/25 border border-error/40 text-xs font-semibold text-error disabled:opacity-60"
            >
              Reject Changes
            </button>
            {patch.files.length > 1 && (
              <button
                type="button"
                disabled={deciding || checkedFiles.size === 0}
                onClick={() =>
                  onDecision(patch.id, 'accept_selected', Array.from(checkedFiles))
                }
                className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/60 text-xs font-semibold text-on-surface disabled:opacity-60"
              >
                Accept Selected ({checkedFiles.size})
              </button>
            )}
            <button
              type="button"
              disabled={deciding}
              onClick={() => onDecision(patch.id, 'accept')}
              className="px-5 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5 hover:opacity-95 disabled:opacity-60"
            >
              {deciding ? (
                <GlobalLoader variant="inline" message="Applying & Indexing..." />
              ) : (
                <>
                  <Icon name="check" className="text-[16px]" />
                  <span>Accept Changes</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
