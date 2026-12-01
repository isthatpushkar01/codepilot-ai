import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../ui/Icon';
import { GlobalLoader } from '../common/GlobalLoader';
import { AnimatedInput } from '../common/AnimatedInput';
import { AnimatedSelect } from '../common/AnimatedSelect';
import { useToast } from '../../context/ToastContext';
import type { StudioFile } from './studioTypes';

interface GitHubWorkflowModalProps {
  open: boolean;
  onClose: () => void;
  token: string | null;
  owner: string;
  repoName: string;
  defaultBranch: string;
  files: StudioFile[];
}

interface BranchInfo {
  name: string;
  protected: boolean;
}

interface CommitInfo {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  date: string;
  htmlUrl: string;
}

interface PullInfo {
  number: number;
  title: string;
  state: string;
  html_url: string;
  head: { ref: string };
  base: { ref: string };
}

export function GitHubWorkflowModal({
  open,
  onClose,
  token,
  owner,
  repoName,
  defaultBranch,
  files,
}: GitHubWorkflowModalProps) {
  const { addToast } = useToast();
  const [tab, setTab] = useState<'branch_commit' | 'pulls' | 'commits'>('branch_commit');
  const [branches, setBranches] = useState<BranchInfo[]>([]);
  const [workingBranch, setWorkingBranch] = useState('');
  const [newBranchSuffix, setNewBranchSuffix] = useState('ai-refactor-1');
  const [creatingBranch, setCreatingBranch] = useState(false);

  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());
  const [commitMessage, setCommitMessage] = useState('refactor: apply reviewed CodePilot AI fixes');
  const [committing, setCommitting] = useState(false);

  const [prTitle, setPrTitle] = useState('CodePilot AI: Verified Refactoring & Security Fixes');
  const [prBody, setPrBody] = useState('Reviewed diffs verified with AST analyzer and unit tests.');
  const [creatingPr, setCreatingPr] = useState(false);

  const [commits, setCommits] = useState<CommitInfo[]>([]);
  const [pulls, setPulls] = useState<PullInfo[]>([]);
  const [prComments, setPrComments] = useState<{ id: number; user: { login: string }; body: string }[]>([]);
  const [selectedPrNumber, setSelectedPrNumber] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadGitData = useCallback(async () => {
    if (!open || !token || !owner || !repoName) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const [brRes, prRes] = await Promise.all([
        fetch(`/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/branches`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/pulls`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (brRes.ok) {
        const bData = await brRes.json();
        const list: BranchInfo[] = bData.branches || [];
        setBranches(list);
        const nonDefault = list.find((b) => b.name !== defaultBranch);
        setWorkingBranch(nonDefault?.name || '');
      } else {
        const err = await brRes.json().catch(() => ({}));
        setErrorMsg(err.error || 'Connect your GitHub App account first to push commits or open PRs.');
      }
      if (prRes.ok) {
        const pData = await prRes.json();
        setPulls(pData.pulls || []);
      }
      const cRes = await fetch(
        `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/commits?branch=${encodeURIComponent(defaultBranch)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (cRes.ok) {
        const cd = await cRes.json();
        setCommits(cd.commits || []);
      }
    } finally {
      setLoading(false);
    }
  }, [open, token, owner, repoName, defaultBranch]);

  useEffect(() => {
    if (open) {
      setSelectedFiles(new Set(files.slice(0, 1).map((f) => f.path)));
      void loadGitData();
    }
  }, [open, files, loadGitData]);

  if (!open) return null;

  const handleCreateWorkingBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !newBranchSuffix.trim()) return;
    setCreatingBranch(true);
    setErrorMsg('');
    try {
      const res = await fetch(
        `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/branches`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            baseBranch: defaultBranch,
            branchName: newBranchSuffix.trim(),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not create working branch.');
        return;
      }
      setWorkingBranch(data.branchName);
      addToast({ title: `Created branch ${data.branchName}`, variant: 'success' });
      await loadGitData();
    } finally {
      setCreatingBranch(false);
    }
  };

  const handleCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !workingBranch || selectedFiles.size === 0) return;
    setCommitting(true);
    setErrorMsg('');
    try {
      const payloadFiles = files
        .filter((f) => selectedFiles.has(f.path))
        .map((f) => ({ path: f.path, content: f.content }));

      const res = await fetch(
        `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/commit`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            branch: workingBranch,
            message: commitMessage.trim(),
            files: payloadFiles,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Commit failed.');
        return;
      }
      addToast({
        title: `Committed ${data.committed.length} file(s) to ${workingBranch}`,
        variant: 'success',
      });
      await loadGitData();
    } finally {
      setCommitting(false);
    }
  };

  const handleCreatePr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !workingBranch || workingBranch === defaultBranch) {
      setErrorMsg(`Select a dedicated working branch (not ${defaultBranch}) before opening a PR.`);
      return;
    }
    setCreatingPr(true);
    setErrorMsg('');
    try {
      const res = await fetch(
        `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/pulls`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            title: prTitle.trim(),
            body: prBody.trim(),
            head: workingBranch,
            base: defaultBranch,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Pull Request creation failed.');
        return;
      }
      addToast({
        title: `Pull Request #${data.pull.number} Created`,
        description: `${workingBranch} -> ${defaultBranch}`,
        variant: 'success',
      });
      setTab('pulls');
      await loadGitData();
    } finally {
      setCreatingPr(false);
    }
  };

  const loadPrDetails = async (num: number) => {
    if (!token) return;
    setSelectedPrNumber(num);
    const res = await fetch(
      `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/pulls?number=${num}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.ok) {
      const data = await res.json();
      setPrComments(data.comments || []);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-outline-variant/40 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-geist text-base font-semibold text-on-surface">
              GitHub Branch, Commit &amp; Pull Request Workflow — {owner}/{repoName}
            </h3>
            <p className="text-xs text-on-surface-variant">
              Protected workflow: commits and AI patches always push to a dedicated working branch, never directly to {defaultBranch}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container"
          >
            <Icon name="close" className="text-[18px]" />
          </button>
        </div>

        <div className="px-6 pt-3 border-b border-outline-variant/35 flex gap-2">
          {[
            { id: 'branch_commit', label: 'Branch, Commit & Open PR' },
            { id: 'pulls', label: `Pull Requests (${pulls.length})` },
            { id: 'commits', label: `Recent Commits (${commits.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
                tab === t.id
                  ? 'border-primary text-primary'
                  : 'border-transparent text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-6 overflow-y-auto codepilot-scrollbar space-y-5 flex-1">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-error/15 border border-error/40 text-xs text-error flex items-center gap-2">
              <Icon name="error" className="text-[17px] shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {loading ? (
            <GlobalLoader variant="section" minHeight="240px" message="Loading GitHub branches & PRs..." />
          ) : tab === 'branch_commit' ? (
            <div className="space-y-5">
              {/* Step 1: Create or Select Working Branch */}
              <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/45 space-y-3">
                <div className="text-xs font-semibold text-on-surface">
                  1. Working Branch (branched from {defaultBranch})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block font-mono-code text-[11px] text-on-surface-variant mb-1">
                      Select Existing Working Branch
                    </label>
                    <AnimatedSelect
                      compact
                      value={workingBranch}
                      onChange={(e) => setWorkingBranch(e.target.value)}
                    >
                      <option value="">-- Select or create working branch --</option>
                      {branches
                        .filter((b) => b.name !== defaultBranch)
                        .map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.name}
                          </option>
                        ))}
                    </AnimatedSelect>
                  </div>

                  <form onSubmit={handleCreateWorkingBranch} className="flex gap-2 items-end">
                    <div className="flex-1">
                      <AnimatedInput
                        compact
                        label="Create New codepilot/* Branch"
                        type="text"
                        value={newBranchSuffix}
                        onChange={(e) => setNewBranchSuffix(e.target.value)}
                        placeholder="ai-refactor-1"
                        className="font-mono-code"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={creatingBranch}
                      className="h-9 px-3 rounded-lg bg-secondary text-on-secondary text-xs font-semibold whitespace-nowrap"
                    >
                      {creatingBranch ? '...' : 'Create Branch'}
                    </button>
                  </form>
                </div>
              </div>

              {/* Step 2: Commit Changed Files */}
              <form
                onSubmit={handleCommit}
                className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/45 space-y-3"
              >
                <div className="text-xs font-semibold text-on-surface">
                  2. Commit Approved Files to {workingBranch || '(select working branch above)'}
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1.5 font-mono-code text-xs">
                  {files.map((f) => (
                    <label key={f.path} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedFiles.has(f.path)}
                        onChange={() =>
                          setSelectedFiles((prev) => {
                            const next = new Set(prev);
                            if (next.has(f.path)) next.delete(f.path);
                            else next.add(f.path);
                            return next;
                          })
                        }
                        className="accent-primary"
                      />
                      <span className="text-on-surface">{f.path}</span>
                    </label>
                  ))}
                </div>
                <AnimatedInput
                  label="Commit Message"
                  type="text"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  required
                />
                <button
                  type="submit"
                  disabled={committing || !workingBranch || selectedFiles.size === 0}
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold disabled:opacity-50"
                >
                  {committing ? 'Pushing Commit...' : `Commit ${selectedFiles.size} File(s) to ${workingBranch || 'Branch'}`}
                </button>
              </form>

              {/* Step 3: Create Pull Request */}
              <form
                onSubmit={handleCreatePr}
                className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/45 space-y-3"
              >
                <div className="text-xs font-semibold text-on-surface">
                  3. Open Pull Request ({workingBranch || '...'} → {defaultBranch})
                </div>
                <AnimatedInput
                  label="Pull Request Title"
                  type="text"
                  value={prTitle}
                  onChange={(e) => setPrTitle(e.target.value)}
                  required
                />
                <textarea
                  rows={2}
                  value={prBody}
                  onChange={(e) => setPrBody(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-surface-container border border-outline-variant/50 text-xs text-on-surface"
                  placeholder="Describe verified improvements..."
                />
                <button
                  type="submit"
                  disabled={creatingPr || !workingBranch}
                  className="px-4 py-2 rounded-xl bg-tertiary text-on-primary text-xs font-semibold disabled:opacity-50"
                >
                  {creatingPr ? 'Opening Pull Request...' : 'Create Pull Request'}
                </button>
              </form>
            </div>
          ) : tab === 'pulls' ? (
            <div className="space-y-3">
              {pulls.map((pr) => (
                <div
                  key={pr.number}
                  className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/45 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-on-surface">
                      #{pr.number} · {pr.title}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-mono-code text-[10px] uppercase">
                      {pr.state}
                    </span>
                  </div>
                  <div className="font-mono-code text-[11px] text-on-surface-variant">
                    {pr.head.ref} → {pr.base.ref}
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadPrDetails(pr.number)}
                    className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant/50 text-[11px] font-semibold text-on-surface"
                  >
                    Inspect Review Comments
                  </button>
                  {selectedPrNumber === pr.number && (
                    <div className="pt-2 border-t border-outline-variant/30 space-y-1.5">
                      {prComments.length === 0 ? (
                        <div className="text-[11px] text-on-surface-variant">No review comments yet.</div>
                      ) : (
                        prComments.map((c) => (
                          <div key={c.id} className="p-2 rounded bg-surface-container text-[11px]">
                            <strong className="text-primary">@{c.user.login}:</strong> {c.body}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              ))}
              {pulls.length === 0 && (
                <div className="p-6 text-center text-xs text-on-surface-variant">No pull requests found.</div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {commits.map((c) => (
                <div
                  key={c.sha}
                  className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-on-surface truncate">{c.message}</div>
                    <div className="text-[11px] font-mono-code text-on-surface-variant">
                      {c.author} · {new Date(c.date).toLocaleString()}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-surface-container font-mono-code text-[11px] text-primary shrink-0">
                    {c.shortSha}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
