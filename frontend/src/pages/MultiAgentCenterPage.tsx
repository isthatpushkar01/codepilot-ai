import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Background, Controls, ReactFlow, type Edge, type Node } from '@xyflow/react';
import { Icon } from '../components/ui/Icon';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { AnimatedSelect } from '../components/common/AnimatedSelect';
import { PatchApprovalModal } from '../components/studio/PatchApprovalModal';
import type { StagedPatchProposal } from '../components/studio/studioTypes';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { apiUrl } from '../lib/apiClient';

interface AgentCardSpec {
  id: string;
  stage: number;
  name: string;
  role: string;
  engine: string;
  currentTask: string;
}

const SWARM_PIPELINE: AgentCardSpec[] = [
  {
    id: 'AGT-001',
    stage: 1,
    name: 'Code Analyzer Agent',
    role: 'Static Structure & Dependency Topology',
    engine: 'AST Router + gemini-4-hydrogen',
    currentTask: 'Map imports, cross-file references, and module boundaries',
  },
  {
    id: 'AGT-002',
    stage: 2,
    name: 'Debugging Agent',
    role: 'Root-Cause Fault Localization',
    engine: 'gemini-4-hydrogen + Stack Trace Audit',
    currentTask: 'Pinpoint null derefs, race conditions, and logic edge cases',
  },
  {
    id: 'AGT-003',
    stage: 3,
    name: 'Frontend Development Agent',
    role: 'UI Components, Hooks & Accessibility',
    engine: 'gemini-4-hydrogen + TS/JSX',
    currentTask: 'Audit React state synchronization, memoization, and a11y',
  },
  {
    id: 'AGT-004',
    stage: 4,
    name: 'Backend Development Agent',
    role: 'APIs, Auth Boundaries & I/O',
    engine: 'gemini-4-hydrogen + Node/Python',
    currentTask: 'Verify input sanitization, error codes, and auth guards',
  },
  {
    id: 'AGT-005',
    stage: 5,
    name: 'AST Analysis Agent',
    role: 'Syntax Tree Complexity & Dead Paths',
    engine: 'TS Compiler + Python AST',
    currentTask: 'Compute cyclomatic complexity, depth, and unreachable nodes',
  },
  {
    id: 'AGT-006',
    stage: 6,
    name: 'Security Audit Agent',
    role: 'CWE Vulnerability & Taint Audit',
    engine: 'ESLint / Python AST + Gemini',
    currentTask: 'Flag eval, SQL concatenation, command injection, and secrets',
  },
  {
    id: 'AGT-007',
    stage: 7,
    name: 'Performance Optimization Agent',
    role: 'Algorithmic & Allocation Efficiency',
    engine: 'gemini-4-hydrogen + Complexity Metrics',
    currentTask: 'Eliminate quadratic loops and redundant memory allocations',
  },
  {
    id: 'AGT-008',
    stage: 8,
    name: 'Refactoring Agent',
    role: 'Modular Decomposition & Clean Code',
    engine: 'gemini-4-hydrogen + Post-Parse Guard',
    currentTask: 'Synthesize cohesive helper methods and guard clauses',
  },
  {
    id: 'AGT-009',
    stage: 9,
    name: 'Testing Agent',
    role: 'Unit & Edge-Case Test Synthesis',
    engine: 'python3 unittest (-I) / TS Check',
    currentTask: 'Generate regression unit tests covering boundary inputs',
  },
  {
    id: 'AGT-010',
    stage: 10,
    name: 'Documentation Agent',
    role: 'Docstrings, JSDoc & Change Rationale',
    engine: 'gemini-4-hydrogen',
    currentTask: 'Document invariants, parameter types, and patch rationale',
  },
  {
    id: 'AGT-011',
    stage: 11,
    name: 'Code Review Agent',
    role: 'Final Gatekeeper & Regression Guard',
    engine: 'AST Validator + Gemini Review',
    currentTask: 'Re-parse synthesized diff and stage patch for human approval',
  },
];

export function MultiAgentCenterPage() {
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const { activeRepo, refreshWorkspace } = useWorkspace();
  const { theme } = useTheme();
  const { addToast } = useToast();

  const [repoFiles, setRepoFiles] = useState<string[]>([]);
  const [selectedFilePath, setSelectedFilePath] = useState<string>('');
  const [userPrompt, setUserPrompt] = useState<string>(
    'Audit security risks, reduce cyclomatic complexity, add missing edge-case guards, and synthesize unit tests.'
  );
  const [runningPipeline, setRunningPipeline] = useState(false);
  const [logs, setLogs] = useState<string[]>([
    '[READY] 11-agent orchestrator standing by. Enter an instruction and click "Trigger 11-Agent Swarm".',
  ]);
  const [activeAgentIds, setActiveAgentIds] = useState<Record<string, string>>({});
  const [stagedPatch, setStagedPatch] = useState<StagedPatchProposal | null>(null);
  const [patchModalOpen, setPatchModalOpen] = useState(false);
  const [decidingPatch, setDecidingPatch] = useState(false);
  const streamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!activeRepo || !user) {
      setRepoFiles([]);
      setSelectedFilePath('');
      return;
    }
    fetch(apiUrl(`/api/repos/${encodeURIComponent(activeRepo.id)}`), {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.repo?.files) return;
        const paths = (data.repo.files as { path: string }[]).map((f) => f.path);
        setRepoFiles(paths);
        setSelectedFilePath((prev) => (prev && paths.includes(prev) ? prev : paths[0] || ''));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeRepo, user, token]);

  const flowNodes: Node[] = useMemo(() => {
    const positions = [
      // Tier 1: Intake & AST
      { x: 180, y: 0 }, // AGT-001
      { x: 420, y: 0 }, // AGT-005
      // Tier 2: Diagnostics, Security, Perf
      { x: 40, y: 110 }, // AGT-002
      { x: 300, y: 110 }, // AGT-006
      { x: 560, y: 110 }, // AGT-007
      // Tier 3: Domain Engineering & Refactoring
      { x: 40, y: 225 }, // AGT-003
      { x: 300, y: 225 }, // AGT-004
      { x: 560, y: 225 }, // AGT-008
      // Tier 4: Verification & Review
      { x: 140, y: 340 }, // AGT-009
      { x: 420, y: 340 }, // AGT-010
      { x: 280, y: 445 }, // AGT-011
    ];

    const byOrder = [
      'AGT-001',
      'AGT-005',
      'AGT-002',
      'AGT-006',
      'AGT-007',
      'AGT-003',
      'AGT-004',
      'AGT-008',
      'AGT-009',
      'AGT-010',
      'AGT-011',
    ];

    return byOrder.map((id, idx) => {
      const agent = SWARM_PIPELINE.find((a) => a.id === id)!;
      const status = activeAgentIds[agent.id];
      return {
        id: agent.id,
        position: positions[idx],
        data: {
          label: `${agent.id}: ${agent.name}${status ? ` (${status})` : ''}`,
        },
        style: {
          borderRadius: 12,
          padding: 10,
          fontSize: 11.5,
          fontWeight: 600,
          width: 210,
          border:
            status === 'running'
              ? '2px solid #9857FF'
              : status === 'completed'
              ? '2px solid #4edea3'
              : status === 'error'
              ? '2px solid #f43f5e'
              : '1px solid rgba(140,140,170,0.4)',
        },
      };
    });
  }, [activeAgentIds]);

  const flowEdges: Edge[] = useMemo(
    () => [
      { id: 'e1-2', source: 'AGT-001', target: 'AGT-002', animated: runningPipeline },
      { id: 'e1-6', source: 'AGT-001', target: 'AGT-006', animated: runningPipeline },
      { id: 'e5-6', source: 'AGT-005', target: 'AGT-006', animated: runningPipeline },
      { id: 'e5-7', source: 'AGT-005', target: 'AGT-007', animated: runningPipeline },
      { id: 'e2-3', source: 'AGT-002', target: 'AGT-003', animated: runningPipeline },
      { id: 'e6-4', source: 'AGT-006', target: 'AGT-004', animated: runningPipeline },
      { id: 'e7-8', source: 'AGT-007', target: 'AGT-008', animated: runningPipeline },
      { id: 'e3-9', source: 'AGT-003', target: 'AGT-009', animated: runningPipeline },
      { id: 'e4-9', source: 'AGT-004', target: 'AGT-009', animated: runningPipeline },
      { id: 'e8-10', source: 'AGT-008', target: 'AGT-010', animated: runningPipeline },
      { id: 'e9-11', source: 'AGT-009', target: 'AGT-011', animated: runningPipeline },
      { id: 'e10-11', source: 'AGT-010', target: 'AGT-011', animated: runningPipeline },
    ],
    [runningPipeline]
  );

  const handleTriggerPipeline = async () => {
    if (!activeRepo || !user) return;
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setRunningPipeline(true);
    setStagedPatch(null);
    setActiveAgentIds({ 'AGT-005': 'running' });
    setLogs([
      `[DISPATCH] Launching 11-agent swarm on ${activeRepo.fullName}${
        selectedFilePath ? ` (${selectedFilePath})` : ''
      }...`,
    ]);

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
          filePath: selectedFilePath || undefined,
          prompt: userPrompt.trim() || undefined,
          mode: '11-Agent Full Swarm Analysis, Security & Safe Refactoring',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRunningPipeline(false);
        setLogs((prev) => [...prev, `[ERROR] ${data.error || 'Dispatch failed'}`]);
        addToast({ title: 'Agent Dispatch Failed', description: data.error, variant: 'error' });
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
        setRunningPipeline(false);
        setLogs((prev) => [...prev, `[ERROR] Stream unavailable (HTTP ${streamRes.status})`]);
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
            if (parsed.type === 'log' && parsed.event) {
              const evt = parsed.event;
              setLogs((prev) => [
                ...prev,
                `[${evt.ts}] ${evt.agentId} (${evt.agentName}) [${evt.status}]: ${evt.detail}`,
              ]);
              setActiveAgentIds((prev) => ({ ...prev, [evt.agentId]: evt.status }));
            } else if (parsed.type === 'complete') {
              const completedMap: Record<string, string> = {};
              for (const spec of SWARM_PIPELINE) completedMap[spec.id] = 'completed';
              setActiveAgentIds((prev) => ({ ...completedMap, ...prev }));
              setLogs((prev) => [
                ...prev,
                `[COMPLETE] QA Status: ${parsed.result?.validation?.qaStatus || 'finished'}${
                  parsed.patchProposal ? ` · Patch ${parsed.patchProposal.id} staged for approval.` : ''
                }`,
              ]);
              if (parsed.patchProposal) {
                setStagedPatch(parsed.patchProposal);
              }
              setRunningPipeline(false);
              controller.abort();
              addToast({
                title: '11-Agent Swarm Complete',
                description: parsed.patchProposal
                  ? 'Diff staged — review before applying changes.'
                  : 'Inspection completed cleanly.',
                variant: 'success',
              });
              return;
            } else if (parsed.type === 'error') {
              setLogs((prev) => [...prev, `[ERROR] ${parsed.error}`]);
              setRunningPipeline(false);
              controller.abort();
              addToast({
                title: 'Pipeline Stopped',
                description: parsed.error,
                variant: 'error',
              });
              return;
            }
          } catch {
            // ignore malformed chunk
          }
        }
      }
      setRunningPipeline(false);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setRunningPipeline(false);
      addToast({
        title: 'Pipeline Error',
        description: err instanceof Error ? err.message : 'Network error',
        variant: 'error',
      });
    }
  };

  const handlePatchDecision = async (
    patchId: string,
    decision: 'accept' | 'accept_selected' | 'reject',
    selectedFiles?: string[]
  ) => {
    if (!user) return;
    setDecidingPatch(true);
    try {
      const res = await fetch(apiUrl(`/api/patches/${encodeURIComponent(patchId)}/decision`), {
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
        title: decision === 'reject' ? 'Changes Rejected' : 'Patch Applied with Snapshot',
        description:
          decision === 'reject'
            ? 'Repository source files left unchanged.'
            : 'Pre-apply rollback snapshot stored in Version History.',
        variant: decision === 'reject' ? 'info' : 'success',
      });
    } finally {
      setDecidingPatch(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono-code text-on-surface-variant mb-1">
            <span>Orchestrator Runtime</span>
            <span>·</span>
            <span className={runningPipeline ? 'text-secondary font-semibold' : 'text-tertiary font-semibold'}>
              {runningPipeline ? 'Executing 11-Agent SSE Pipeline' : '11 Specialized Agents Ready'}
            </span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            Multi-Agent Intelligence Center
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            11-agent prompt-driven coordination across AST parsing, security auditing, debugging, refactoring, testing, and staged diff review.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {stagedPatch && (
            <button
              type="button"
              onClick={() => setPatchModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-warning/20 border border-warning/50 text-xs font-semibold text-warning hover:bg-warning/25"
            >
              <Icon name="difference" className="text-[17px]" />
              <span>Review Staged Diff</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => navigate('/refactoring-studio')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface hover:border-primary/50"
          >
            <Icon name="auto_fix_high" className="text-[17px] text-secondary" />
            <span>Open Studio</span>
          </button>

          <button
            type="button"
            onClick={handleTriggerPipeline}
            disabled={runningPipeline || !activeRepo}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold shadow-sm hover:opacity-95 disabled:opacity-60"
          >
            {runningPipeline ? (
              <GlobalLoader variant="inline" message="Running 11 Agents..." />
            ) : (
              <>
                <Icon name="bolt" className="text-[17px]" />
                <span>Trigger 11-Agent Swarm</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Prompt-Driven Swarm Controls */}
      <section className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-4">
          <AnimatedSelect
            compact
            containerClassName="w-full"
            label="Target Repository File"
            value={selectedFilePath}
            onChange={(e) => setSelectedFilePath(e.target.value)}
          >
            {repoFiles.length > 0 ? (
              repoFiles.map((fp) => (
                <option key={fp} value={fp}>
                  {fp}
                </option>
              ))
            ) : (
              <option value="">
                {activeRepo ? 'Loading files...' : 'Select a repository first'}
              </option>
            )}
          </AnimatedSelect>
        </div>
        <div className="lg:col-span-8">
          <AnimatedInput
            compact
            label="Swarm Instruction Prompt (Natural Language)"
            type="text"
            value={userPrompt}
            onChange={(e) => setUserPrompt(e.target.value)}
            placeholder="Describe bugs to fix, optimizations, tests, or refactoring goals..."
          />
        </div>
      </section>

      {stagedPatch && (
        <div className="p-4 rounded-xl bg-warning/10 border border-warning/40 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-on-surface">
            <span className="font-semibold text-warning">Staged Diff Ready for Approval:</span>{' '}
            {stagedPatch.title} — original source remains untouched until you explicitly approve.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPatchModalOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold"
            >
              Inspect &amp; Approve Diff
            </button>
          </div>
        </div>
      )}

      {/* Interactive React Flow Topology */}
      <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden">
        <div className="px-5 py-3 border-b border-outline-variant/35 flex items-center justify-between">
          <div>
            <h2 className="font-geist text-base font-semibold text-on-surface">
              11-Agent Collaborative Orchestration Graph
            </h2>
            <p className="text-xs text-on-surface-variant">
              Click any node to inspect capabilities or launch focused execution
            </p>
          </div>
          <span className="font-mono-code text-xs text-tertiary font-semibold">
            Target: {activeRepo?.fullName || 'No Repo'}
          </span>
        </div>
        <div className="h-[460px] w-full">
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            forceColorMode={theme}
            fitView
            onNodeClick={(_e, node) => navigate(`/multi-agent-center/${node.id}`)}
          >
            <Background />
            <Controls />
          </ReactFlow>
        </div>
      </section>

      {/* 11 Agent Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {SWARM_PIPELINE.map((agent) => {
          const st = activeAgentIds[agent.id] || 'Ready';
          return (
            <div
              key={agent.id}
              onClick={() => navigate(`/multi-agent-center/${agent.id}`)}
              className="p-5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 hover:border-primary/50 cursor-pointer transition-all flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-mono-code text-[11px] font-bold">
                    {agent.id}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-mono-code font-semibold capitalize ${
                      st === 'completed'
                        ? 'text-tertiary'
                        : st === 'running'
                        ? 'text-secondary'
                        : st === 'error'
                        ? 'text-error'
                        : 'text-on-surface-variant'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        st === 'completed'
                          ? 'bg-tertiary'
                          : st === 'running'
                          ? 'bg-secondary animate-pulse'
                          : st === 'error'
                          ? 'bg-error'
                          : 'bg-outline-variant'
                      }`}
                    />
                    {st}
                  </span>
                </div>
                <h3 className="font-geist text-base font-semibold text-on-surface mt-2.5">
                  {agent.name}
                </h3>
                <p className="text-xs text-on-surface-variant mt-0.5">{agent.role}</p>
                <p className="text-xs font-mono-code text-on-surface mt-2.5 p-2.5 rounded-lg bg-surface-container-low">
                  {agent.currentTask}
                </p>
              </div>

              <div className="flex items-center justify-between pt-1 text-[11px] font-mono-code text-on-surface-variant">
                <span>{agent.engine}</span>
                <span className="text-primary font-semibold">Inspect →</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live SSE Log Terminal */}
      <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden">
        <div className="px-4 py-3 border-b border-outline-variant/35 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-mono-code font-semibold text-on-surface">
            <Icon name="terminal" className="text-[16px] text-tertiary" />
            <span>Live Server-Sent Events (SSE) 11-Agent Stream</span>
          </div>
          <button
            type="button"
            onClick={() => setLogs([])}
            className="text-xs font-mono-code text-on-surface-variant hover:text-on-surface"
          >
            Clear Logs
          </button>
        </div>
        <div className="p-4 bg-[#0c0e17] text-[#e1e1f0] font-mono-code text-xs space-y-1.5 min-h-[180px] max-h-64 overflow-y-auto codepilot-scrollbar">
          {logs.length === 0 ? (
            <div className="text-[#948ea1]">Stream cleared. Trigger a run to view live SSE events.</div>
          ) : (
            logs.map((line, i) => (
              <div key={`${i}-${line.slice(0, 12)}`} className="leading-relaxed">
                {line}
              </div>
            ))
          )}
        </div>
      </section>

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
