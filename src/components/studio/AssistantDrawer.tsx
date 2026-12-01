import React, { useState } from 'react';
import { Icon } from '../ui/Icon';
import { GlobalLoader } from '../common/GlobalLoader';
import type { AssistantChatMessage, StagedPatchProposal } from './studioTypes';

interface AssistantDrawerProps {
  messages: AssistantChatMessage[];
  sending: boolean;
  repoName: string;
  activeFilePath: string;
  onSend: (prompt: string) => Promise<void>;
  onOpenPatch: (patchId: string) => void;
  stagedPatches: StagedPatchProposal[];
}

const SAMPLE_PROMPTS = [
  { label: 'Hindi Debug', text: 'Is file ke bugs aur security issues Hindi mein samjhao aur safe fix propose karo.' },
  { label: 'Hinglish Optimize', text: 'Is code ko Hinglish mein explain karo aur complexity optimize karke clean fix diff banao.' },
  { label: 'Explain & Trace', text: 'Explain how this file interacts with other modules in this repository and flag edge cases.' },
  { label: 'Security & Tests', text: 'Audit this file for security risks, propose a fix, and generate unit tests.' },
];

export function AssistantDrawer({
  messages,
  sending,
  repoName,
  activeFilePath,
  onSend,
  onOpenPatch,
  stagedPatches,
}: AssistantDrawerProps) {
  const [input, setInput] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    const text = input.trim();
    setInput('');
    await onSend(text);
  };

  return (
    <div className="flex flex-col h-full space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Icon name="translate" className="text-[16px] text-secondary" />
          <span className="font-geist text-xs font-semibold text-on-surface">
            Multilingual AI Assistant
          </span>
        </div>
        <span className="px-2 py-0.5 rounded bg-secondary/15 text-secondary font-mono-code text-[10px] font-semibold">
          HI / EN / Hinglish
        </span>
      </div>

      <div className="text-[11px] font-mono-code text-on-surface-variant truncate">
        Scoped to <span className="text-primary">{repoName}</span> · {activeFilePath}
      </div>

      {/* Quick Prompt Chips */}
      <div className="flex flex-wrap gap-1.5">
        {SAMPLE_PROMPTS.map((chip) => (
          <button
            key={chip.label}
            type="button"
            disabled={sending}
            onClick={() => void onSend(chip.text)}
            className="px-2 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/45 text-[10px] font-mono-code text-on-surface"
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div className="flex-1 min-h-[240px] max-h-[360px] overflow-y-auto codepilot-scrollbar space-y-2.5 pr-1">
        {messages.length === 0 ? (
          <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/35 text-xs text-on-surface-variant leading-relaxed">
            Ask anything in <strong>English, Hindi, Hinglish</strong>, or another language. Proposed code changes are staged as diffs for your explicit approval — never silently overwritten.
          </div>
        ) : (
          messages.map((msg) => {
            const linkedPatch = msg.patchId
              ? stagedPatches.find((p) => p.id === msg.patchId)
              : undefined;
            return (
              <div
                key={msg.id}
                className={`p-3 rounded-xl text-xs space-y-1.5 ${
                  msg.role === 'user'
                    ? 'bg-primary/15 border border-primary/35 text-on-surface ml-4'
                    : 'bg-surface-container-low border border-outline-variant/45 text-on-surface mr-2'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono-code text-on-surface-variant">
                  <span className="font-semibold text-on-surface">
                    {msg.role === 'user' ? 'You' : 'CodePilot Assistant'}
                  </span>
                  {msg.languageHint && <span>{msg.languageHint}</span>}
                </div>
                <p className="whitespace-pre-line leading-relaxed">{msg.content}</p>
                {msg.relatedFiles && msg.relatedFiles.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {msg.relatedFiles.map((rf) => (
                      <span
                        key={rf}
                        className="px-1.5 py-0.5 rounded bg-surface-container font-mono-code text-[10px] text-primary"
                      >
                        {rf}
                      </span>
                    ))}
                  </div>
                )}
                {msg.patchId && (
                  <button
                    type="button"
                    onClick={() => onOpenPatch(msg.patchId!)}
                    className="mt-1 px-2.5 py-1 rounded-lg bg-secondary text-on-secondary text-[11px] font-semibold flex items-center gap-1"
                  >
                    <Icon name="difference" className="text-[14px]" />
                    <span>
                      {linkedPatch?.status === 'pending'
                        ? 'Review & Approve Staged Diff'
                        : `Diff (${linkedPatch?.status || 'view'})`}
                    </span>
                  </button>
                )}
              </div>
            );
          })
        )}
        {sending && (
          <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/45">
            <GlobalLoader variant="inline" message="Analyzing active repository context..." />
          </div>
        )}
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="space-y-2 pt-1">
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask in English, Hindi, or Hinglish..."
          className="w-full p-2.5 rounded-xl bg-surface-container-low border border-outline-variant/60 text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary resize-none"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="w-full h-9 rounded-xl bg-primary text-on-primary text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
        >
          <Icon name="send" className="text-[15px]" />
          <span>Ask Assistant</span>
        </button>
      </form>
    </div>
  );
}
