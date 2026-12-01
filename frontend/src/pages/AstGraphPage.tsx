import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  type Node,
  type Edge,
} from '@xyflow/react';
import { Icon } from '../components/ui/Icon';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { PageSkeleton } from '../components/ui/Skeleton';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { AnimatedSelect } from '../components/common/AnimatedSelect';
import { apiUrl } from '../lib/apiClient';

interface RawGraphNode {
  id: string;
  label: string;
  kind: string;
  category: string;
  line: number;
  complexity: number;
  parentId: string | null;
}

interface RawGraphEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
}

interface RepoFileItem {
  path: string;
  language: string;
  content: string;
  analysis?: {
    astNodesCount: number;
    maxDepth: number;
    parseLatencyMs: number;
    graphNodes: RawGraphNode[];
    graphEdges: RawGraphEdge[];
    nodes: {
      id: string;
      kind: string;
      name: string;
      range: string;
      complexity: number;
      sourceSlice: string;
    }[];
  };
}

export function AstGraphPage() {
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const { activeRepo } = useWorkspace();
  const { theme } = useTheme();
  const { addToast } = useToast();

  const [files, setFiles] = useState<RepoFileItem[]>([]);
  const [selectedFilePath, setSelectedFilePath] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [explaining, setExplaining] = useState(false);
  const [aiNote, setAiNote] = useState<{ summary: string; risks: string[]; recommendation: string } | null>(null);

  useEffect(() => {
    let active = true;
    const loadRepo = async () => {
      if (!activeRepo || !user) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(apiUrl(`/api/repos/${encodeURIComponent(activeRepo.id)}`), {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok && active) {
          const data = await res.json();
          const list: RepoFileItem[] = data.repo?.files || [];
          setFiles(list);
          if (list.length > 0) {
            setSelectedFilePath(list[0].path);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadRepo();
    return () => {
      active = false;
    };
  }, [activeRepo, user, token]);

  const activeFile = files.find((f) => f.path === selectedFilePath) || files[0] || null;

  const { flowNodes, flowEdges } = useMemo(() => {
    const rawNodes = activeFile?.analysis?.graphNodes || [];
    const rawEdges = activeFile?.analysis?.graphEdges || [];

    // Layered grid layout grouped by parent/depth order
    const depthCounts = new Map<number, number>();
    const parentDepth = new Map<string, number>();

    const nodes: Node[] = rawNodes.map((rn) => {
      const depth = rn.parentId && parentDepth.has(rn.parentId) ? (parentDepth.get(rn.parentId) || 0) + 1 : 0;
      parentDepth.set(rn.id, depth);
      const colIndex = depthCounts.get(depth) || 0;
      depthCounts.set(depth, colIndex + 1);

      const accent =
        rn.category === 'Program'
          ? 'border-primary bg-primary/15'
          : rn.category === 'Method'
          ? 'border-secondary bg-secondary/15'
          : rn.category === 'Condition'
          ? 'border-warning bg-warning/15'
          : 'border-outline-variant bg-surface-container-low';

      return {
        id: rn.id,
        position: { x: colIndex * 230, y: depth * 125 },
        data: {
          label: (
            <div className={`px-3 py-2 rounded-xl border ${accent} text-left min-w-[180px]`}>
              <div className="flex items-center justify-between gap-2 font-mono-code text-[10px] text-on-surface-variant">
                <span>{rn.kind}</span>
                <span>L{rn.line} · CC {rn.complexity}</span>
              </div>
              <div className="font-mono-code text-xs font-semibold text-on-surface truncate mt-1">
                {rn.label}
              </div>
            </div>
          ),
        },
        style: {
          background: 'transparent',
          border: 'none',
          padding: 0,
        },
      };
    });

    const edges: Edge[] = rawEdges.map((re) => ({
      id: re.id,
      source: re.source,
      target: re.target,
      label: re.label,
      animated: true,
      style: { stroke: theme === 'dark' ? '#9857FF' : '#6538D7' },
    }));

    return { flowNodes: nodes, flowEdges: edges };
  }, [activeFile, theme]);

  const inspectedNode =
    activeFile?.analysis?.nodes.find((n) => n.id === selectedNodeId) ||
    activeFile?.analysis?.nodes[0] ||
    null;

  const handleExplainWithGemini = async () => {
    if (!inspectedNode || !activeFile) return;
    setExplaining(true);
    setAiNote(null);
    try {
      const res = await fetch(apiUrl('/api/agents/explain-node'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          filePath: activeFile.path,
          nodeKind: inspectedNode.kind,
          nodeName: inspectedNode.name,
          sourceSlice: inspectedNode.sourceSlice,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast({ title: 'AI Explanation Unavailable', description: data.error, variant: 'error' });
        return;
      }
      setAiNote(data.explanation);
    } catch (err) {
      addToast({
        title: 'Explanation Failed',
        description: err instanceof Error ? err.message : 'Network error',
        variant: 'error',
      });
    } finally {
      setExplaining(false);
    }
  };

  if (loading) return <PageSkeleton message="Analyzing Abstract Syntax Tree..." />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono-code text-on-surface-variant mb-1">
            <Link to="/ast-explorer" className="hover:text-primary">
              AST Explorer
            </Link>
            <span>/</span>
            <span className="text-primary font-semibold">Interactive React Flow Graph</span>
          </div>
          <h1 className="font-geist text-2xl sm:text-3xl font-semibold text-on-surface">
            AST Graph Visualization
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AnimatedSelect
            compact
            value={selectedFilePath}
            onChange={(e) => {
              setSelectedFilePath(e.target.value);
              setSelectedNodeId(null);
              setAiNote(null);
            }}
          >
            {files.map((f) => (
              <option key={f.path} value={f.path}>
                {f.path} ({f.analysis?.astNodesCount || 0} nodes)
              </option>
            ))}
          </AnimatedSelect>

          <button
            type="button"
            onClick={() => navigate('/ast-explorer')}
            className="px-3.5 py-2 rounded-lg bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface"
          >
            Tree Inspector View
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 h-[560px] rounded-2xl border border-outline-variant/50 bg-surface-container-lowest dark:bg-[#0B0D14] overflow-hidden">
          {flowNodes.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-on-surface-variant">
              Select a TypeScript, JavaScript, or Python file to render its AST graph.
            </div>
          ) : (
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              fitView
              forceColorMode={theme === 'dark' ? 'dark' : 'light'}
              onNodeClick={(_e, node) => {
                setSelectedNodeId(node.id);
                setAiNote(null);
              }}
            >
              <Background />
              <Controls />
              <MiniMap />
            </ReactFlow>
          )}
        </div>

        <aside className="lg:col-span-4 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-geist text-base font-semibold text-on-surface">Node Inspector</h2>
            {activeFile?.analysis && (
              <span className="font-mono-code text-[11px] text-tertiary font-semibold">
                {activeFile.analysis.parseLatencyMs}ms parse
              </span>
            )}
          </div>

          {inspectedNode ? (
            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40">
                <div className="font-mono-code text-[11px] text-primary font-semibold">
                  {inspectedNode.kind}
                </div>
                <div className="font-geist text-base font-semibold text-on-surface mt-1">
                  {inspectedNode.name}
                </div>
                <div className="font-mono-code text-[11px] text-on-surface-variant mt-1">
                  {inspectedNode.range} · CC = {inspectedNode.complexity}
                </div>
              </div>

              <pre className="p-3 rounded-xl bg-[#0B0D14] text-white font-mono-code text-[11px] overflow-x-auto max-h-44">
                <code>{inspectedNode.sourceSlice}</code>
              </pre>

              <button
                type="button"
                onClick={handleExplainWithGemini}
                disabled={explaining}
                className="w-full py-2.5 rounded-xl bg-primary text-on-primary font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {explaining ? (
                  <GlobalLoader variant="inline" message="Running AI Agents..." />
                ) : (
                  <>
                    <Icon name="smart_toy" className="text-[16px]" />
                    <span>Explain Node with AI Agent</span>
                  </>
                )}
              </button>

              {aiNote && (
                <div className="p-3.5 rounded-xl bg-secondary/10 border border-secondary/35 space-y-2">
                  <div className="font-semibold text-on-surface">{aiNote.summary}</div>
                  {aiNote.risks?.length > 0 && (
                    <ul className="list-disc pl-4 space-y-1 text-on-surface-variant">
                      {aiNote.risks.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  )}
                  <div className="text-tertiary font-medium">{aiNote.recommendation}</div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-on-surface-variant">
              Click any node in the interactive graph to inspect its syntax span and source slice.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
