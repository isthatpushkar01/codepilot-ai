import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { PageSkeleton } from '../components/ui/Skeleton';
import { GlobalLoader } from '../components/common/GlobalLoader';
import { AnimatedInput } from '../components/common/AnimatedInput';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';

interface NodeExplanation {
  summary: string;
  risks: string[];
  recommendation: string;
}

interface AstParsedNode {
  id: string;
  kind: string;
  name: string;
  line: number;
  endLine: number;
  depth: number;
  complexity: number;
  paramsCount: number;
  sourceSlice: string;
}

interface RepoFileAst {
  path: string;
  language: string;
  content: string;
  analysis?: {
    loc: number;
    astNodesCount: number;
    maxDepth: number;
    parseLatencyMs: number;
    avgComplexity: number;
    syntaxErrors: { line: number; message: string }[];
    nodes: AstParsedNode[];
  };
}

type BottomTab = 'logs' | 'diagnostics' | 'json';

export function AstExplorerPage() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const { activeRepo } = useWorkspace();
  const { addToast } = useToast();

  const [files, setFiles] = useState<RepoFileAst[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [zoom, setZoom] = useState<number>(100);
  const [nodeFilter, setNodeFilter] = useState<string>('');
  const [fileFilter, setFileFilter] = useState<string>('');
  const [expandedAll, setExpandedAll] = useState<boolean>(true);
  const [bottomTab, setBottomTab] = useState<BottomTab>('logs');
  const [bottomCollapsed, setBottomCollapsed] = useState<boolean>(false);
  const [explaining, setExplaining] = useState(false);
  const [nodeExplanation, setNodeExplanation] = useState<NodeExplanation | null>(null);

  useEffect(() => {
    let active = true;
    const loadFiles = async () => {
      if (!activeRepo || !token) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(`/api/repos/${encodeURIComponent(activeRepo.id)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && active) {
          const data = await res.json();
          const list: RepoFileAst[] = data.repo?.files || [];
          setFiles(list);
          if (list.length > 0) {
            setSelectedPath(list[0].path);
            const firstNode = list[0].analysis?.nodes?.[0]?.id || '';
            setSelectedNodeId(firstNode);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadFiles();
    return () => {
      active = false;
    };
  }, [activeRepo, token]);

  const activeFile = files.find((f) => f.path === selectedPath) || files[0] || null;
  const fileNodes = useMemo(() => activeFile?.analysis?.nodes || [], [activeFile]);

  const selectedNode = useMemo(
    () => fileNodes.find((n) => n.id === selectedNodeId) || fileNodes[0] || null,
    [fileNodes, selectedNodeId]
  );

  const visibleFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.path.toLowerCase().includes(q) || f.language.toLowerCase().includes(q));
  }, [files, fileFilter]);

  const filteredNodes = useMemo(() => {
    const q = nodeFilter.trim().toLowerCase();
    if (!q) return fileNodes;
    return fileNodes.filter(
      (n) => n.kind.toLowerCase().includes(q) || n.name.toLowerCase().includes(q)
    );
  }, [fileNodes, nodeFilter]);

  const handleSelectFile = (path: string) => {
    setSelectedPath(path);
    setNodeExplanation(null);
    const next = files.find((f) => f.path === path);
    setSelectedNodeId(next?.analysis?.nodes?.[0]?.id || '');
  };

  const handleCopyJson = async () => {
    if (!selectedNode) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(selectedNode, null, 2));
    } catch {
      // clipboard blocked
    }
    addToast({
      title: 'AST Node JSON Copied',
      description: `${selectedNode.kind} (${selectedNode.name}) copied.`,
      variant: 'success',
    });
  };

  const handleExplainNode = async () => {
    if (!selectedNode || !activeFile || !token) return;
    setExplaining(true);
    setNodeExplanation(null);
    try {
      const res = await fetch('/api/agents/explain-node', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          filePath: activeFile.path,
          nodeKind: selectedNode.kind,
          nodeName: selectedNode.name,
          sourceSlice: selectedNode.sourceSlice,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast({ title: 'AI Explanation Unavailable', description: data.error, variant: 'error' });
      } else if (typeof data.explanation === 'string') {
        setNodeExplanation({ summary: data.explanation, risks: [], recommendation: '' });
      } else if (data.explanation && typeof data.explanation === 'object') {
        setNodeExplanation({
          summary: String(data.explanation.summary || ''),
          risks: Array.isArray(data.explanation.risks) ? data.explanation.risks.map(String) : [],
          recommendation: String(data.explanation.recommendation || ''),
        });
      }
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

  if (!activeFile) {
    return (
      <div className="p-8 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 text-center space-y-3">
        <Icon name="account_tree" className="text-[36px] text-primary mx-auto" />
        <h1 className="font-geist text-xl font-semibold text-on-surface">
          No Source Files Indexed in Selected Repository
        </h1>
        <p className="text-xs text-on-surface-variant">
          Connect a GitHub repository or upload a ZIP archive to inspect its live AST tree.
        </p>
        <div className="flex justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => navigate('/repositories/github')}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
          >
            Connect GitHub
          </button>
          <button
            type="button"
            onClick={() => navigate('/repositories/upload')}
            className="px-4 py-2 rounded-lg bg-surface-container text-xs font-semibold text-on-surface"
          >
            Upload ZIP
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Breadcrumb & Controls */}
      <div className="p-3.5 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-code">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container-low text-on-surface">
            <Icon name="account_tree" className="text-[16px] text-primary" />
            <span className="font-semibold">{activeRepo?.fullName}</span>
          </div>
          <span className="text-on-surface-variant">/</span>
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-primary/15 text-primary font-semibold">
            <span>{activeFile.path}</span>
            <span className="px-1.5 py-0.5 rounded bg-primary text-on-primary text-[10px]">
              {activeFile.language}
            </span>
          </div>
          <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant">
            {(activeFile.analysis?.astNodesCount || 0).toLocaleString()} nodes
          </span>
          <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant">
            Depth {activeFile.analysis?.maxDepth || 1}
          </span>
          <span className="px-2 py-0.5 rounded bg-tertiary/15 text-tertiary font-semibold">
            {activeFile.analysis?.parseLatencyMs || 1}ms
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-48">
            <AnimatedInput
              compact
              type="text"
              value={nodeFilter}
              onChange={(e) => setNodeFilter(e.target.value)}
              placeholder="Filter AST nodes..."
              className="font-mono-code"
              leftIcon={<Icon name="filter_list" className="text-[15px]" />}
            />
          </div>

          <button
            type="button"
            onClick={() => navigate('/ast-explorer/graph')}
            className="h-8 px-3 rounded-lg bg-secondary/15 text-secondary hover:bg-secondary/25 text-xs font-mono-code font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Icon name="hub" className="text-[15px]" />
            <span>Open Interactive Graph</span>
          </button>

          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-surface-container-low border border-outline-variant/40 font-mono-code text-xs">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(75, z - 15))}
              className="w-7 h-7 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
            >
              <Icon name="remove" className="text-[15px]" />
            </button>
            <span className="px-1.5 text-[11px] font-semibold tabular-nums">{zoom}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(130, z + 15))}
              className="w-7 h-7 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
            >
              <Icon name="add" className="text-[15px]" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setExpandedAll((v) => !v)}
            className="h-8 px-2.5 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/40 text-xs font-mono-code text-on-surface flex items-center gap-1"
          >
            <Icon name={expandedAll ? 'unfold_less' : 'unfold_more'} className="text-[15px]" />
            <span>{expandedAll ? 'Flat' : 'Indent'}</span>
          </button>
        </div>
      </div>

      {/* 3-Column AST Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left File Explorer */}
        <aside className="lg:col-span-3 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 p-4 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono-code text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                Repository Files ({files.length})
              </span>
            </div>

            <AnimatedInput
              compact
              type="text"
              value={fileFilter}
              onChange={(e) => setFileFilter(e.target.value)}
              placeholder="Search files..."
              leftIcon={<Icon name="search" className="text-[15px]" />}
            />

            <div className="space-y-1 font-mono-code text-xs max-h-80 overflow-y-auto codepilot-scrollbar">
              {visibleFiles.map((file) => {
                const active = file.path === activeFile.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => handleSelectFile(file.path)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors ${
                      active
                        ? 'bg-primary/15 text-primary border border-primary/30 font-semibold'
                        : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                    }`}
                  >
                    <span className="truncate">{file.path}</span>
                    <span className="text-[10px] opacity-80 shrink-0">{file.analysis?.loc || 0}L</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-surface-container-low border border-outline-variant/35 font-mono-code text-[11px] space-y-1">
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Mean Complexity</span>
              <span className="text-on-surface font-semibold">CC {activeFile.analysis?.avgComplexity || 1}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Symbols Extracted</span>
              <span className="text-secondary font-semibold tabular-nums">{fileNodes.length}</span>
            </div>
          </div>
        </aside>

        {/* Center AST Node Hierarchy */}
        <section className="lg:col-span-5 rounded-xl bg-surface-container-low dark:bg-surface-container-lowest border border-outline-variant/45 ast-canvas-grid p-5 relative overflow-auto min-h-[460px] max-h-[580px] codepilot-scrollbar">
          <div className="flex items-center justify-between gap-2 mb-4">
            <span className="px-2.5 py-1 rounded-lg bg-surface-container-lowest/90 dark:bg-surface-container border border-outline-variant/50 font-mono-code text-[11px] text-on-surface">
              Parsed Syntax Nodes ({filteredNodes.length})
            </span>
            <span className="font-mono-code text-[11px] text-tertiary">
              {activeFile.language} AST
            </span>
          </div>

          <div className="space-y-2.5 origin-top-left transition-transform" style={{ transform: `scale(${zoom / 100})` }}>
            {filteredNodes.length === 0 ? (
              <div className="p-6 rounded-xl bg-surface-container border border-outline-variant/40 text-xs text-on-surface-variant text-center">
                No extracted AST symbols match "{nodeFilter}".
              </div>
            ) : (
              filteredNodes.map((node) => {
                const isSelected = selectedNode?.id === node.id;
                const indent = expandedAll ? Math.min(node.depth, 4) * 14 : 0;
                return (
                  <div
                    key={node.id}
                    style={{ marginLeft: `${indent}px` }}
                    onClick={() => {
                      setSelectedNodeId(node.id);
                      setNodeExplanation(null);
                    }}
                    className={`p-3 rounded-xl border cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-surface-container-lowest dark:bg-surface-container-high border-primary ring-2 ring-primary/25 shadow-md'
                        : 'bg-surface-container-lowest/95 dark:bg-surface-container border-outline-variant/50 hover:border-secondary/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-mono-code text-[10px] font-semibold">
                          {node.kind}
                        </span>
                        <span className="font-mono-code text-xs font-semibold text-on-surface truncate">
                          {node.name}
                        </span>
                      </div>
                      <span className="font-mono-code text-[10px] text-on-surface-variant shrink-0">
                        CC:{node.complexity}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] font-mono-code text-on-surface-variant">
                      <span>
                        L{node.line} → L{node.endLine}
                      </span>
                      <span className="text-secondary">Depth {node.depth}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Right Node Inspector */}
        <aside className="lg:col-span-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 p-4 flex flex-col justify-between gap-4">
          {selectedNode ? (
            <>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-on-surface">Node Inspector</div>
                    <div className="font-mono-code text-[11px] text-on-surface-variant">
                      L{selectedNode.line}–L{selectedNode.endLine}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-mono-code text-on-surface transition-colors"
                  >
                    <Icon name="content_copy" className="text-[14px]" />
                    <span>Copy JSON</span>
                  </button>
                </div>

                <div className="p-3 rounded-lg bg-surface-container-low border border-outline-variant/40">
                  <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-mono-code text-[11px] font-semibold">
                    {selectedNode.kind}
                  </span>
                  <div className="font-geist text-lg font-semibold text-on-surface mt-2">
                    {selectedNode.name}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 font-mono-code text-xs">
                  <div className="p-2.5 rounded-lg bg-surface-container-low">
                    <div className="text-[10px] text-on-surface-variant">LINE SPAN</div>
                    <div className="font-semibold text-on-surface mt-0.5">
                      L{selectedNode.line}:L{selectedNode.endLine}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container-low">
                    <div className="text-[10px] text-on-surface-variant">DEPTH</div>
                    <div className="font-semibold text-secondary mt-0.5">{selectedNode.depth}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container-low">
                    <div className="text-[10px] text-on-surface-variant">PARAMS</div>
                    <div className="font-semibold text-on-surface mt-0.5">{selectedNode.paramsCount}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container-low">
                    <div className="text-[10px] text-on-surface-variant">COMPLEXITY</div>
                    <div className="font-semibold text-tertiary mt-0.5">CC = {selectedNode.complexity}</div>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-mono-code text-on-surface-variant mb-1.5">
                    SOURCE SLICE
                  </div>
                  <pre className="p-3 rounded-lg bg-[#0c0e17] text-[#e1e1f0] font-mono-code text-[11px] leading-relaxed overflow-x-auto max-h-40 border border-outline-variant/40">
                    <code>{selectedNode.sourceSlice}</code>
                  </pre>
                </div>

                {nodeExplanation && (
                  <div className="p-3 rounded-lg bg-primary/10 border border-primary/30 text-xs text-on-surface leading-relaxed space-y-2">
                    <div className="font-mono-code text-[10px] font-bold uppercase text-primary">
                      AI Semantic Explanation
                    </div>
                    {nodeExplanation.summary && <p>{nodeExplanation.summary}</p>}
                    {nodeExplanation.risks.length > 0 && (
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-warning">
                        {nodeExplanation.risks.map((risk, idx) => (
                          <li key={idx}>{risk}</li>
                        ))}
                      </ul>
                    )}
                    {nodeExplanation.recommendation && (
                      <p className="text-[11px] text-tertiary font-medium">
                        Recommendation: {nodeExplanation.recommendation}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExplainNode}
                  disabled={explaining}
                  className="py-2.5 px-3 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/45 text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {explaining ? (
                    <GlobalLoader variant="inline" message="Running AI Agents..." />
                  ) : (
                    <>
                      <Icon name="psychology" className="text-[16px] text-secondary" />
                      <span>Explain Node</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/refactoring-studio')}
                  className="py-2.5 px-3 rounded-xl bg-primary text-on-primary text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-95 shadow-sm"
                >
                  <Icon name="auto_fix_high" className="text-[16px]" />
                  <span>Refactor</span>
                </button>
              </div>
            </>
          ) : (
            <div className="text-xs text-on-surface-variant p-4 text-center">
              Select an AST node to inspect its span and complexity.
            </div>
          )}
        </aside>
      </div>

      {/* Collapsible Bottom Engine Drawer */}
      <section className="rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/45 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-outline-variant/35 flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'logs', label: 'Parser Summary' },
              {
                id: 'diagnostics',
                label: `Syntax Errors (${activeFile.analysis?.syntaxErrors?.length || 0})`,
              },
              { id: 'json', label: 'Raw AST Node JSON' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setBottomTab(tab.id as BottomTab);
                  setBottomCollapsed(false);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-mono-code transition-colors ${
                  bottomTab === tab.id
                    ? 'bg-primary/15 text-primary font-semibold'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setBottomCollapsed((v) => !v)}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high"
          >
            <Icon name={bottomCollapsed ? 'expand_less' : 'expand_more'} className="text-[18px]" />
          </button>
        </div>

        {!bottomCollapsed && (
          <div className="p-4 bg-[#0c0e17] text-[#e1e1f0] font-mono-code text-xs space-y-1.5 max-h-48 overflow-y-auto codepilot-scrollbar">
            {bottomTab === 'logs' && (
              <>
                <div>
                  <span className="text-[#4bd7f6]">[PARSER]</span> Target {activeFile.path} ({activeFile.analysis?.loc || 0} LOC, {activeFile.language})
                </div>
                <div>
                  <span className="text-[#4edea3]">[AST]</span> Parsed {activeFile.analysis?.astNodesCount || 0} AST nodes, max depth {activeFile.analysis?.maxDepth || 1} in {activeFile.analysis?.parseLatencyMs || 1}ms.
                </div>
                {selectedNode && (
                  <div>
                    <span className="text-[#cebdff]">[FOCUS]</span> {selectedNode.kind}::{selectedNode.name} (L{selectedNode.line}–L{selectedNode.endLine}, CC={selectedNode.complexity})
                  </div>
                )}
              </>
            )}
            {bottomTab === 'diagnostics' && (
              activeFile.analysis?.syntaxErrors?.length ? (
                activeFile.analysis.syntaxErrors.map((e, i) => (
                  <div key={i} className="text-[#ffb4ab]">
                    Line {e.line}: {e.message}
                  </div>
                ))
              ) : (
                <div className="text-[#4edea3]">✓ Zero syntax errors detected in {activeFile.path}.</div>
              )
            )}
            {bottomTab === 'json' && (
              <pre className="text-[11px] leading-relaxed">
                {JSON.stringify(selectedNode || {}, null, 2)}
              </pre>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
