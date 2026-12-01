import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { PatchApprovalModal } from '../components/studio/PatchApprovalModal';
import type { StagedPatchProposal } from '../components/studio/studioTypes';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { apiUrl } from '../lib/apiClient';

const AGENT_SPECS = [
  {
    id: 'AGT-001',
    name: 'Code Analyzer Agent',
    role: 'Static Structure & Dependency Topology',
    engine: 'AST Router + gemini-4-hydrogen',
    responsibilities: [
      'Parses incoming repository files into cross-file dependency graphs',
      'Identifies public APIs, tight coupling, and architectural hotspots',
      'Routes context snippets across downstream specialized agents',
    ],
  },
  {
    id: 'AGT-002',
    name: 'Debugging Agent',
    role: 'Root-Cause Fault Localization',
    engine: 'gemini-4-hydrogen + Diagnostic Inspector',
    responsibilities: [
      'Traces logical bugs, null dereferences, and unhandled error paths',
      'Detects mutable defaults, empty catch blocks, and off-by-one guards',
      'Synthesizes targeted, behavior-preserving fixes ready for diff review',
    ],
  },
  {
    id: 'AGT-003',
    name: 'Frontend Development Agent',
    role: 'UI Components, Hooks & Accessibility',
    engine: 'gemini-4-hydrogen + TS/JSX',
    responsibilities: [
      'Audits React hook dependencies, memoization, and clean state ownership',
      'Enforces semantic ARIA attributes and responsive theme consistency',
      'Prevents unsafe HTML injection or stale effect closures',
    ],
  },
  {
    id: 'AGT-004',
    name: 'Backend Development Agent',
    role: 'APIs, Auth Boundaries & Error Handling',
    engine: 'gemini-4-hydrogen + Server AST',
    responsibilities: [
      'Validates API input schemas, parameterized queries, and session checks',
      'Hardens async handlers with explicit status codes and safe error responses',
      'Enforces least-privilege authorization across resource endpoints',
    ],
  },
  {
    id: 'AGT-005',
    name: 'AST Analysis Agent',
    role: 'Syntax Tree Complexity & Dead Paths',
    engine: 'TS Compiler API + Python AST',
    responsibilities: [
      'Computes cyclomatic complexity, nesting depth, and maintainability index',
      'Detects unreachable branches, unused imports, and shadowed identifiers',
      'Feeds structural metrics into the refactoring and optimization stages',
    ],
  },
  {
    id: 'AGT-006',
    name: 'Security Audit Agent',
    role: 'CWE Vulnerability & Taint Triage',
    engine: 'ESLint / Python AST + gemini-4-hydrogen',
    responsibilities: [
      'Detects dangerous sinks (eval, SQL concatenation, command injection, secrets)',
      'Assigns CWE identifiers, severity levels, and line-accurate fixes',
      'Prevents secret leakage and validates cryptographic token handling',
    ],
  },
  {
    id: 'AGT-007',
    name: 'Performance Optimization Agent',
    role: 'Algorithmic & Allocation Efficiency',
    engine: 'gemini-4-hydrogen + Complexity Metrics',
    responsibilities: [
      'Reduces cyclomatic complexity and nested quadratic loops',
      'Replaces redundant memory allocations and repeated computations',
      'Tracks maintainability index before and after optimization',
    ],
  },
  {
    id: 'AGT-008',
    name: 'Refactoring Agent',
    role: 'Structural Simplification & Clean Architecture',
    engine: 'gemini-4-hydrogen + Post-Parse Validator',
    responsibilities: [
      'Extracts complex blocks into cohesive helper functions with guard clauses',
      'Eliminates duplication and tightens TypeScript/Python type signatures',
      'Emits complete compilable files staged for Monaco DiffEditor review',
    ],
  },
  {
    id: 'AGT-009',
    name: 'Testing Agent',
    role: 'Unit Test Synthesis & Sandbox Execution',
    engine: 'python3 unittest (-I) / TS Compiler Check',
    responsibilities: [
      'Generates regression unit tests covering boundary and failure inputs',
      'Runs isolated Python unittest suites inside temporary sandbox directories',
      'Reports real pass/fail assertions and execution timings',
    ],
  },
  {
    id: 'AGT-010',
    name: 'Documentation Agent',
    role: 'Docstrings, JSDoc & Change Rationale',
    engine: 'gemini-4-hydrogen',
    responsibilities: [
      'Adds concise docstrings and JSDoc annotations to public interfaces',
      'Documents module invariants and subtle concurrency/error constraints',
      'Generates clear onboarding rationale alongside every staged patch',
    ],
  },
  {
    id: 'AGT-011',
    name: 'Code Review Agent',
    role: 'Post-Patch AST Gatekeeper & Human Approval',
    engine: 'Local TS/ESLint & Python AST Gatekeeper',
    responsibilities: [
      'Parses every AI-generated file to reject syntax regressions before approval',
      'Stages diffs cleanly with rollback snapshots in Version History',
      'Labels every proposal honestly as verified, needs_review, or rejected_syntax',
    ],
  },
];

export function AgentDetailPage() {
  const { agentId } = useParams<{ agentId: string }>();
  const { user, token } = useAuth();
  const { activeRepo, refreshWorkspace } = useWorkspace();
  const { theme } = useTheme();
  const { addToast } = useToast();

  const agent =
    AGENT_SPECS.find((a) => a.id.toLowerCase() === (agentId || '').toLowerCase()) || AGENT_SPECS[0];
  const [prompt, setPrompt] = useState('');
  const [running, setRunning] = useState(false);
  const [streamLogs, setStreamLogs] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [stagedPatch, setStagedPatch] = useState<StagedPatchProposal | null>(null);
  const [patchModalOpen, setPatchModalOpen] = useState(false);
  const [decidingPatch, setDecidingPatch] = useState(false);
  const streamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  const handleRunAgentJob = async () => {
    if (!activeRepo || !user) return;
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setRunning(true);
    setErrorMsg('');
    setStagedPatch(null);
    setStreamLogs([`Dispatching ${agent.id} (${agent.name}) on ${activeRepo.fullName}...`]);

    try {
      const res = await fetch(apiUrl('/api/agents/run'), {
        method: 'POST',
        credentials: 'include',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          repoId: activeRepo.id,
          mode: `${agent.name}: ${agent.role}`,
          prompt: prompt.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to launch agent job.');
        setRunning(false);
        return;
      }

      const streamRes = await fetch(
        apiUrl(`/api/agents/jobs/${encodeURIComponent(data.jobId)}/stream`),
        {
          credentials: 'include',
          signal: controller.signal,
          headers: {
            Accept: 'text/event-stream',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        }
      );

      if (!streamRes.ok || !streamRes.body) {
        setErrorMsg(`Stream unavailable (HTTP ${streamRes.status}).`);
        setRunning(false);
        return;
      }

      const reader = streamRes.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const jsonPayload = line.slice(5).trim();
          if (!jsonPayload) continue;
          try {
            const parsed = JSON.parse(jsonPayload);
            if (parsed.type === 'log') {
              setStreamLogs((prev) => [
                ...prev,
                `[${parsed.event.ts}] ${parsed.event.agentId} (${parsed.event.status}): ${parsed.event.detail}`,
              ]);
            } else if (parsed.type === 'complete') {
              setStreamLogs((prev) => [
                ...prev,
                `Pipeline completed (${parsed.result?.validation?.qaStatus || 'finished'}).`,
              ]);
              if (parsed.patchProposal) {
                setStagedPatch(parsed.patchProposal);
              }
              setRunning(false);
              controller.abort();
              addToast({ title: `${agent.id} Job Completed`, variant: 'success' });
              return;
            } else if (parsed.type === 'error') {
              setErrorMsg(parsed.error || 'Agent execution error.');
              setRunning(false);
              controller.abort();
              return;
            }
          } catch {
            // ignore malformed event chunk
          }
        }
      }
      setRunning(false);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setErrorMsg(err instanceof Error ? err.message : 'Network error.');
      setRunning(false);
    }
  };

  const handlePatchDecision = async (
    id: string,
    decision: 'accept' | 'accept_selected' | 'reject',
    selectedFiles?: string[]
  ) => {
    if (!user) return;
    setDecidingPatch(true);
    try {
      const res = await fetch(apiUrl(`/api/patches/${encodeURIComponent(id)}/decision`), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ decision, selectedFiles }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast({ title: 'Decision Failed', description: data.error, variant: 'error' });
        return;
      }
      setPatchModalOpen(false);
      setStagedPatch(null);
      await refreshWorkspace();
      addToast({
        title: decision === 'reject' ? 'Changes Rejected' : 'Changes Applied Safely',
        variant: decision === 'reject' ? 'info' : 'success',
      });
    } finally {
      setDecidingPatch(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono-code text-on-surface-variant mb-1">
            <Link to="/multi-agent-center" className="hover:text-primary">
              Multi-Agent Center
            </Link>
            <span>/</span>
            <span className="text-primary font-semibold">{agent.id}</span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold text-on-surface">
            {agent.name}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">{agent.role}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          {stagedPatch && (
            <button
              type="button"
              onClick={() => setPatchModalOpen(true)}
              className="px-4 py-2.5 rounded-xl bg-warning/20 border border-warning/50 text-warning text-xs font-semibold flex items-center gap-1.5"
            >
              <Icon name="difference" className="text-[16px]" />
              <span>Review Staged Diff</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleRunAgentJob}
            disabled={running || !activeRepo}
            className="px-4 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-semibold flex items-center gap-2 disabled:opacity-60"
          >
            {running ? (
              <GlobalLoader variant="inline" message="Running AI Agents..." />
            ) : (
              <>
                <Icon name="play_arrow" className="text-[17px]" />
                <span>Run Agent on Active Repo</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 11-Agent Switcher */}
      <div className="flex flex-wrap gap-2">
        {AGENT_SPECS.map((spec) => (
          <Link
            key={spec.id}
            to={`/multi-agent-center/${spec.id}`}
            className={`px-3 py-1.5 rounded-lg font-mono-code text-xs transition-colors ${
              spec.id === agent.id
                ? 'bg-primary text-on-primary font-semibold'
                : 'bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {spec.id} · {spec.name.replace(' Agent', '')}
          </Link>
        ))}
      </div>

      {/* Optional Focused Prompt */}
      <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45">
        <AnimatedInput
          compact
          label={`Optional Instruction for ${agent.name}`}
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={`Focus ${agent.name} on a specific bug, function, or security invariant...`}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 p-5 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 space-y-4">
          <div>
            <div className="text-[11px] font-mono-code uppercase text-on-surface-variant">
              Execution Engine
            </div>
            <div className="font-mono-code text-sm font-semibold text-secondary mt-1">
              {agent.engine}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-mono-code uppercase text-on-surface-variant">
              Core Responsibilities
            </div>
            <ul className="space-y-2 text-xs text-on-surface leading-relaxed">
              {agent.responsibilities.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Icon name="check_circle" className="text-[16px] text-tertiary shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="lg:col-span-7 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-outline-variant/35 flex items-center justify-between text-xs font-mono-code">
            <span className="font-semibold text-on-surface">Live SSE Execution Trace</span>
            <span className="text-on-surface-variant">{activeRepo?.fullName || 'No repo'}</span>
          </div>
          {errorMsg && (
            <div className="m-4 p-3 rounded-xl bg-error/15 border border-error/40 text-xs text-error">
              {errorMsg}
            </div>
          )}
          <div className="p-4 bg-[#0B0D14] text-white font-mono-code text-xs space-y-1.5 flex-1 min-h-[240px] max-h-80 overflow-y-auto">
            {streamLogs.length === 0 ? (
              <div className="text-[#B3B9CE]">
                Click &quot;Run Agent on Active Repo&quot; to stream real-time AST &amp; Gemini agent steps.
              </div>
            ) : (
              streamLogs.map((line, i) => <div key={i}>{line}</div>)
            )}
          </div>
        </section>
      </div>

      <PatchApprovalModal
        patch={patchModalOpen ? stagedPatch : null}
        theme={theme}
        deciding={decidingPatch}
        onClose={() => setPatchModalOpen(false)}
        onDecision={handlePatchDecision}
      />
    </div>
  );
}
