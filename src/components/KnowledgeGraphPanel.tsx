import React, { useMemo, useState } from 'react';
import {
  FileText,
  List,
  MessageSquare,
  Network,
  Search,
  Sparkles,
  Volume2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';
import {
  buildKnowledgeGraph,
  getConnectedNodeInfo,
  type GraphEdgeKind,
  type KnowledgeNode,
} from '../utils/knowledgeGraph';
import type { VectorChunk } from '../utils/vectorStore';

interface KnowledgeGraphPanelProps {
  sources: { fileName: string; text: string }[];
  chunks: VectorChunk[];
  onSpeak?: (text: string, title?: string) => void;
  onAskCopilot?: (prompt: string) => void;
}

const EDGE_COLORS: Record<GraphEdgeKind, string> = {
  mentions: 'var(--ab-accent, #2563eb)',
  'co-occurs': 'var(--ab-ink-muted, #64748b)',
  semantic: '#10b981',
  overlap: '#f59e0b',
};

export const KnowledgeGraphPanel: React.FC<KnowledgeGraphPanelProps> = ({
  sources,
  chunks,
  onSpeak,
  onAskCopilot,
}) => {
  const [viewMode, setViewMode] = useState<'graph' | 'list'>('graph');
  const [filterKind, setFilterKind] = useState<'all' | 'source' | 'concept'>('all');
  const [query, setQuery] = useState('');
  const [zoom, setZoom] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const graph = useMemo(() => buildKnowledgeGraph(sources, chunks, 12), [sources, chunks]);

  const visibleNodes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return graph.nodes.filter((n) => {
      if (filterKind !== 'all' && n.kind !== filterKind) return false;
      if (q && !n.label.toLowerCase().includes(q) && !n.explanation.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [graph.nodes, filterKind, query]);

  const visibleIds = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);

  const selectedNode: KnowledgeNode | null = useMemo(
    () => graph.nodes.find((n) => n.id === selectedId) || visibleNodes[0] || null,
    [graph.nodes, selectedId, visibleNodes]
  );

  const connections = useMemo(
    () => (selectedNode ? getConnectedNodeInfo(graph, selectedNode.id) : []),
    [graph, selectedNode]
  );

  const connectedIds = useMemo(() => {
    const s = new Set<string>();
    if (selectedNode) s.add(selectedNode.id);
    for (const c of connections) s.add(c.node.id);
    return s;
  }, [selectedNode, connections]);

  const handleNodeKey = (e: React.KeyboardEvent, nodeId: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelectedId(nodeId);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      const idx = visibleNodes.findIndex((n) => n.id === nodeId);
      const next = visibleNodes[(idx + 1) % visibleNodes.length];
      if (next) setSelectedId(next.id);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      const idx = visibleNodes.findIndex((n) => n.id === nodeId);
      const prev = visibleNodes[(idx - 1 + visibleNodes.length) % visibleNodes.length];
      if (prev) setSelectedId(prev.id);
    }
  };

  if (sources.length === 0) {
    return (
      <section className="ab-card rounded-2xl p-6 text-center">
        <Network className="mx-auto mb-2 h-8 w-8 text-accent opacity-75" aria-hidden="true" />
        <h2 className="font-display text-lg font-extrabold text-ink">AI Knowledge Graph</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-ink-secondary">
          Transform files in <strong>Multi-File Learning Package</strong> (or click <strong>Load 4-File Demo Pack</strong>) to generate an interactive, source-grounded concept map with full keyboard and screen-reader access.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <section className="ab-card space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-ink">
              <Network className="h-5 w-5 text-accent" aria-hidden="true" />
              <span>AI Knowledge Graph</span>
            </h2>
            <p className="text-xs text-ink-secondary">
              {graph.stats.sourceCount} source(s) • {graph.stats.conceptCount} concept(s) • {graph.stats.edgeCount} grounded link(s)
              {graph.stats.hasEmbeddings
                ? ` • ${graph.stats.semanticEdgeCount} E5 semantic link(s)`
                : ' • Co-occurrence & Jaccard mode (no cloud APIs)'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Knowledge graph view mode">
            <button
              type="button"
              aria-pressed={viewMode === 'graph'}
              onClick={() => setViewMode('graph')}
              className={`touch-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
                viewMode === 'graph'
                  ? 'border-accent bg-accent text-accent-ink'
                  : 'border-line bg-surface text-ink-secondary'
              }`}
            >
              <Network className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Graph View</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`touch-target inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
                viewMode === 'list'
                  ? 'border-accent bg-accent text-accent-ink'
                  : 'border-line bg-surface text-ink-secondary'
              }`}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Accessible List</span>
            </button>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Filter knowledge graph nodes"
              placeholder="Filter concepts or sources…"
              className="touch-target w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm text-ink"
            />
          </div>
          {(['all', 'source', 'concept'] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={filterKind === k}
              onClick={() => setFilterKind(k)}
              className={`touch-target rounded-xl border px-3 py-2 text-xs font-bold capitalize ${
                filterKind === k
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line bg-surface text-ink-secondary'
              }`}
            >
              {k === 'all' ? 'All Nodes' : `${k}s`}
            </button>
          ))}
          {viewMode === 'graph' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Zoom out graph"
                onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
                className="touch-target rounded-lg border border-line bg-surface p-2 text-ink hover:bg-elevated"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Zoom in graph"
                onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
                className="touch-target rounded-lg border border-line bg-surface p-2 text-ink hover:bg-elevated"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Reset graph zoom"
                onClick={() => setZoom(1)}
                className="touch-target rounded-lg border border-line bg-surface p-2 text-ink hover:bg-elevated"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-3 text-[11px] font-semibold text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-accent" aria-hidden="true" /> Source File
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-accent bg-elevated" aria-hidden="true" /> Concept
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-accent" aria-hidden="true" /> Mentions
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-ink-muted" aria-hidden="true" /> Co-occurs
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-success" aria-hidden="true" /> Semantic (E5)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-warning" aria-hidden="true" /> Overlap
          </span>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {/* Graph or Accessible List */}
          <div className="lg:col-span-2">
            {viewMode === 'graph' ? (
              <div className="overflow-auto rounded-2xl border border-line bg-elevated p-2">
                <svg
                  viewBox="0 0 1000 620"
                  role="application"
                  aria-label="Interactive knowledge graph. Use Tab, Arrow keys, and Enter to inspect sources and concepts."
                  style={{ width: `${zoom * 100}%`, minWidth: '580px' }}
                  className="mx-auto block h-auto transition-all"
                >
                  {/* Edges */}
                  {graph.edges.map((e) => {
                    if (!visibleIds.has(e.from) || !visibleIds.has(e.to)) return null;
                    const fromNode = graph.nodes.find((n) => n.id === e.from);
                    const toNode = graph.nodes.find((n) => n.id === e.to);
                    if (!fromNode || !toNode) return null;
                    const active = selectedNode && (e.from === selectedNode.id || e.to === selectedNode.id);
                    return (
                      <line
                        key={e.id}
                        x1={fromNode.x}
                        y1={fromNode.y}
                        x2={toNode.x}
                        y2={toNode.y}
                        stroke={EDGE_COLORS[e.kind]}
                        strokeWidth={active ? 3.2 : 1.6}
                        strokeOpacity={selectedNode ? (active ? 0.95 : 0.16) : 0.52}
                        strokeDasharray={e.kind === 'co-occurs' ? '5 4' : e.kind === 'overlap' ? '3 3' : undefined}
                      />
                    );
                  })}

                  {/* Nodes */}
                  {visibleNodes.map((n) => {
                    const isSelected = selectedNode?.id === n.id;
                    const isDimmed = selectedNode && !connectedIds.has(n.id);
                    const radius = n.kind === 'source' ? 30 : 22 + Math.min(8, n.weight * 0.8);
                    return (
                      <g
                        key={n.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`${n.kind}: ${n.label}. ${n.explanation}`}
                        aria-pressed={isSelected}
                        onClick={() => setSelectedId(n.id)}
                        onKeyDown={(e) => handleNodeKey(e, n.id)}
                        opacity={isDimmed ? 0.3 : 1}
                        className="cursor-pointer focus:outline-none"
                      >
                        {n.kind === 'source' ? (
                          <rect
                            x={n.x - radius}
                            y={n.y - 22}
                            width={radius * 2}
                            height={44}
                            rx={12}
                            fill={isSelected ? 'var(--ab-accent, #2563eb)' : 'var(--ab-surface, #ffffff)'}
                            stroke={isSelected ? 'var(--ab-accent, #2563eb)' : 'var(--ab-accent, #2563eb)'}
                            strokeWidth={isSelected ? 4 : 2.5}
                          />
                        ) : (
                          <circle
                            cx={n.x}
                            cy={n.y}
                            r={radius}
                            fill={isSelected ? 'var(--ab-accent, #2563eb)' : 'var(--ab-surface, #ffffff)'}
                            stroke={isSelected ? 'var(--ab-ink, #0f172a)' : 'var(--ab-accent, #2563eb)'}
                            strokeWidth={isSelected ? 4 : 2}
                          />
                        )}
                        <text
                          x={n.x}
                          y={n.y + 4}
                          textAnchor="middle"
                          fontSize={n.kind === 'source' ? 11 : 12}
                          fontWeight="700"
                          fill={isSelected ? 'var(--ab-accent-ink, #ffffff)' : 'var(--ab-ink, #0f172a)'}
                        >
                          {n.label.length > 16 ? `${n.label.slice(0, 14)}…` : n.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            ) : (
              <div className="max-h-[480px] overflow-auto rounded-2xl border border-line bg-elevated p-3">
                <ul className="space-y-2" aria-label="Accessible list of knowledge graph nodes">
                  {visibleNodes.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(n.id)}
                        aria-pressed={selectedNode?.id === n.id}
                        className={`flex w-full items-start justify-between gap-2 rounded-xl border p-3 text-left text-xs ${
                          selectedNode?.id === n.id
                            ? 'border-accent bg-accent-soft text-ink'
                            : 'border-line bg-surface text-ink-secondary hover:border-accent'
                        }`}
                      >
                        <span>
                          <strong className="text-sm text-ink">{n.label}</strong>
                          <br />
                          <span>{n.explanation}</span>
                        </span>
                        <span className="shrink-0 rounded-full border border-line bg-elevated px-2 py-0.5 text-[10px] font-bold uppercase text-ink">
                          {n.kind}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Selected Node Detail Panel */}
          <aside
            aria-live="polite"
            className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
          >
            {selectedNode ? (
              <>
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-accent bg-accent-soft px-2 py-0.5 text-[10px] font-bold uppercase text-accent">
                    {selectedNode.kind === 'source' ? (
                      <FileText className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                    )}
                    {selectedNode.kind}
                  </span>
                  <h3 className="mt-1.5 font-display text-base font-extrabold text-ink">
                    {selectedNode.label}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                    {selectedNode.explanation}
                  </p>
                </div>

                {connections.length > 0 && (
                  <div>
                    <h4 className="mb-1 text-[11px] font-bold uppercase text-ink-muted">
                      Connected ({connections.length})
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {connections.slice(0, 10).map((c) => (
                        <button
                          key={c.edge.id}
                          type="button"
                          onClick={() => setSelectedId(c.node.id)}
                          className="rounded-full border border-line bg-elevated px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-accent"
                        >
                          {c.node.label}{' '}
                          <span className="text-ink-muted">({c.edge.label})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {selectedNode.passages.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="text-[11px] font-bold uppercase text-ink-muted">
                      Source Passages
                    </h4>
                    <div className="max-h-44 space-y-1.5 overflow-auto">
                      {selectedNode.passages.map((p, idx) => (
                        <div key={idx} className="rounded-lg border border-line bg-elevated p-2 text-[11px]">
                          <div className="font-bold text-accent">
                            [{p.fileName} • ¶{p.paragraphNumber}]
                          </div>
                          <p className="mt-0.5 text-ink-secondary">{p.excerpt}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-auto flex flex-wrap gap-2 pt-2">
                  {onSpeak && (
                    <button
                      type="button"
                      onClick={() =>
                        onSpeak(
                          `${selectedNode.label}. ${selectedNode.explanation}`,
                          `Concept: ${selectedNode.label}`
                        )
                      }
                      className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-xs font-bold text-accent-ink hover:bg-accent-hover"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Read Aloud</span>
                    </button>
                  )}
                  {onAskCopilot && (
                    <button
                      type="button"
                      onClick={() =>
                        onAskCopilot(`Explain "${selectedNode.label}" using grounded source passages.`)
                      }
                      className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-elevated px-3 py-2 text-xs font-bold text-ink hover:border-accent"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      <span>Ask Copilot</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p className="text-xs text-ink-muted">Select any node to inspect grounded connections and passages.</p>
            )}
          </aside>
        </div>
      </section>
    </div>
  );
};
