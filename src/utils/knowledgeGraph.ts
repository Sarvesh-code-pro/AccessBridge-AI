import { cosineSimilarity, detectDuplicateContent, type VectorChunk } from './vectorStore';

export type GraphNodeKind = 'source' | 'concept';
export type GraphEdgeKind = 'mentions' | 'co-occurs' | 'semantic' | 'overlap';

export interface GraphPassageRef {
  fileName: string;
  paragraphNumber: number;
  excerpt: string;
}

export interface KnowledgeNode {
  id: string;
  label: string;
  kind: GraphNodeKind;
  weight: number;
  x: number;
  y: number;
  explanation: string;
  sources: string[];
  passages: GraphPassageRef[];
}

export interface KnowledgeEdge {
  id: string;
  from: string;
  to: string;
  kind: GraphEdgeKind;
  weight: number;
  label: string;
}

export interface KnowledgeGraphData {
  nodes: KnowledgeNode[];
  edges: KnowledgeEdge[];
  stats: {
    sourceCount: number;
    conceptCount: number;
    edgeCount: number;
    semanticEdgeCount: number;
    hasEmbeddings: boolean;
  };
}

const STOP = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were', 'have', 'has', 'had',
  'not', 'but', 'can', 'will', 'all', 'any', 'our', 'you', 'your', 'they', 'their', 'them', 'into',
  'about', 'more', 'also', 'when', 'what', 'which', 'who', 'where', 'while', 'than', 'then', 'only',
  'such', 'been', 'being', 'does', 'did', 'some', 'very', 'just', 'like', 'over', 'most', 'each',
  'both', 'must', 'should', 'could', 'would', 'make', 'made', 'using', 'used', 'there', 'here',
  'these', 'those', 'its', 'via', 'per', 'may', 'own', 'between', 'across', 'through', 'other',
  'possible', 'scene', 'image', 'visual', 'contrast', 'lighting', 'tones', 'portrait', 'landscape',
  'dominant', 'aspect', 'pixels', 'text', 'extracted', 'readable', 'detected', 'source', 'sample',
  'file', 'page', 'click', 'note', 'real', 'demo', 'time', 'date', 'hall', 'invited',
  'है', 'हैं', 'और', 'के', 'का', 'की', 'को', 'में', 'से', 'पर', 'यह', 'वह', 'भी', 'तो', 'ही',
  'आहे', 'आणि', 'च्या', 'मध्ये', 'किंवा', 'त्या', 'ही', 'हे', 'ते', 'पण', 'तर', 'नाही',
]);

function tokenizeConcepts(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{M}]{4,}/gu) || []).filter(
    (t) => !STOP.has(t) && !/^\d+$/.test(t)
  );
}

function titleCase(word: string): string {
  if (/[^\u0000-\u007F]/.test(word)) return word;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function averageVectors(vecs: number[][]): number[] {
  const valid = vecs.filter((v) => v && v.length > 0);
  if (valid.length === 0) return [];
  const dim = valid[0].length;
  const out = new Array<number>(dim).fill(0);
  for (const v of valid) {
    for (let i = 0; i < dim; i++) out[i] += v[i] || 0;
  }
  return out.map((x) => x / valid.length);
}

/**
 * Builds a deterministic, source-grounded Knowledge Graph from multiple sources
 * and optional IndexedDB semantic vectors. Zero fake relations or hallucinated nodes.
 */
export function buildKnowledgeGraph(
  sources: { fileName: string; text: string }[],
  chunks: VectorChunk[] = [],
  maxConcepts = 12
): KnowledgeGraphData {
  const cleanSources = sources.filter((s) => s.fileName.trim() && s.text.trim());
  const nodes: KnowledgeNode[] = [];
  const edges: KnowledgeEdge[] = [];

  if (cleanSources.length === 0) {
    return {
      nodes,
      edges,
      stats: { sourceCount: 0, conceptCount: 0, edgeCount: 0, semanticEdgeCount: 0, hasEmbeddings: false },
    };
  }

  // 1. Track paragraph-level concept frequencies & co-occurrences
  const conceptMap = new Map<
    string,
    {
      count: number;
      perSource: Map<string, number>;
      passages: GraphPassageRef[];
    }
  >();
  const cooccurMap = new Map<string, number>();

  for (const src of cleanSources) {
    const paragraphs = src.text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 10);

    paragraphs.forEach((para, idx) => {
      const tokens = tokenizeConcepts(para);
      const uniqueInPara = Array.from(new Set(tokens));

      for (const tok of tokens) {
        let entry = conceptMap.get(tok);
        if (!entry) {
          entry = { count: 0, perSource: new Map(), passages: [] };
          conceptMap.set(tok, entry);
        }
        entry.count += 1;
        entry.perSource.set(src.fileName, (entry.perSource.get(src.fileName) || 0) + 1);
      }

      for (const tok of uniqueInPara) {
        const entry = conceptMap.get(tok);
        if (entry && entry.passages.length < 4) {
          entry.passages.push({
            fileName: src.fileName,
            paragraphNumber: idx + 1,
            excerpt: para.length > 220 ? `${para.slice(0, 217).trim()}…` : para,
          });
        }
      }

      // Count co-occurrences among terms in same paragraph
      const capped = uniqueInPara.slice(0, 14);
      for (let i = 0; i < capped.length; i++) {
        for (let j = i + 1; j < capped.length; j++) {
          const a = capped[i];
          const b = capped[j];
          const key = a < b ? `${a}||${b}` : `${b}||${a}`;
          cooccurMap.set(key, (cooccurMap.get(key) || 0) + 1);
        }
      }
    });
  }

  // Select top concepts boosted by cross-source presence
  const topConcepts = Array.from(conceptMap.entries())
    .map(([term, data]) => ({
      term,
      ...data,
      score: data.count * (1 + (data.perSource.size - 1) * 0.9),
    }))
    .filter((c) => c.count >= 2 || cleanSources.length === 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxConcepts);

  const selectedTerms = new Set(topConcepts.map((c) => c.term));

  // 2. Create source nodes
  const srcIdMap = new Map<string, string>();
  cleanSources.forEach((src, i) => {
    const id = `src:${i}`;
    srcIdMap.set(src.fileName, id);
    const words = (src.text.match(/\S+/g) || []).length;
    const paras = src.text.split(/\n{2,}/).filter((p) => p.trim().length >= 10);
    nodes.push({
      id,
      label: src.fileName.length > 26 ? `${src.fileName.slice(0, 23)}…` : src.fileName,
      kind: 'source',
      weight: Math.max(1, Math.min(10, Math.round(words / 40))),
      x: 500,
      y: 310,
      explanation: `Uploaded source "${src.fileName}" containing ${words} words across ${paras.length} paragraph(s).`,
      sources: [src.fileName],
      passages: paras.slice(0, 3).map((p, idx) => ({
        fileName: src.fileName,
        paragraphNumber: idx + 1,
        excerpt: p.trim().length > 220 ? `${p.trim().slice(0, 217)}…` : p.trim(),
      })),
    });
  });

  // 3. Create concept nodes + source→concept "mentions" edges
  topConcepts.forEach((c) => {
    const cid = `cpt:${c.term}`;
    const srcList = Array.from(c.perSource.keys());
    nodes.push({
      id: cid,
      label: titleCase(c.term),
      kind: 'concept',
      weight: Math.min(10, c.count),
      x: 500,
      y: 310,
      explanation: `Key concept appearing ${c.count} time(s) across ${srcList.length} source(s): ${srcList.join(', ')}.`,
      sources: srcList,
      passages: c.passages,
    });

    for (const [fn, cnt] of c.perSource.entries()) {
      const sid = srcIdMap.get(fn);
      if (sid) {
        edges.push({
          id: `e-m-${sid}-${cid}`,
          from: sid,
          to: cid,
          kind: 'mentions',
          weight: cnt,
          label: `${cnt} mention${cnt === 1 ? '' : 's'}`,
        });
      }
    }
  });

  // 4. Concept ↔ Concept co-occurrence edges (top strongest)
  const coEdges = Array.from(cooccurMap.entries())
    .filter(([k]) => {
      const [a, b] = k.split('||');
      return selectedTerms.has(a) && selectedTerms.has(b);
    })
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14);

  for (const [key, cnt] of coEdges) {
    const [a, b] = key.split('||');
    edges.push({
      id: `e-c-${a}-${b}`,
      from: `cpt:${a}`,
      to: `cpt:${b}`,
      kind: 'co-occurs',
      weight: cnt,
      label: `co-occurs (${cnt}¶)`,
    });
  }

  // 5. Real semantic similarity edges when IndexedDB multilingual-e5-small vectors exist
  const embeddedChunks = chunks.filter((ch) => ch.vector && ch.vector.length > 0);
  const hasEmbeddings = embeddedChunks.length >= 2;
  let semanticEdgeCount = 0;

  if (hasEmbeddings && cleanSources.length >= 2) {
    const sourceCentroids = new Map<string, number[]>();
    for (const src of cleanSources) {
      const matching = embeddedChunks.filter((ch) => ch.fileName === src.fileName);
      const avg = averageVectors(matching.map((m) => m.vector));
      if (avg.length > 0) sourceCentroids.set(src.fileName, avg);
    }
    const fnList = Array.from(sourceCentroids.keys());
    for (let i = 0; i < fnList.length; i++) {
      for (let j = i + 1; j < fnList.length; j++) {
        const sim = cosineSimilarity(
          sourceCentroids.get(fnList[i])!,
          sourceCentroids.get(fnList[j])!
        );
        if (sim >= 0.72) {
          const sidA = srcIdMap.get(fnList[i]);
          const sidB = srcIdMap.get(fnList[j]);
          if (sidA && sidB) {
            edges.push({
              id: `e-s-${sidA}-${sidB}`,
              from: sidA,
              to: sidB,
              kind: 'semantic',
              weight: Math.round(sim * 100),
              label: `semantic sim ${sim.toFixed(2)}`,
            });
            semanticEdgeCount++;
          }
        }
      }
    }
  }

  // 6. Real Jaccard duplicate/overlap edges between sources
  const dups = detectDuplicateContent(cleanSources, 0.35);
  for (const d of dups) {
    const sidA = srcIdMap.get(d.fileA);
    const sidB = srcIdMap.get(d.fileB);
    if (sidA && sidB) {
      edges.push({
        id: `e-o-${sidA}-${sidB}`,
        from: sidA,
        to: sidB,
        kind: 'overlap',
        weight: d.overlapPercent,
        label: `~${d.overlapPercent}% overlap`,
      });
    }
  }

  // 7. Deterministic clean dual-ring layout inside 1000 × 620 SVG viewBox
  const cx = 500;
  const cy = 310;
  const srcNodes = nodes.filter((n) => n.kind === 'source');
  const cptNodes = nodes.filter((n) => n.kind === 'concept');

  const srcRadiusX = srcNodes.length === 1 ? 0 : Math.min(200, 120 + srcNodes.length * 16);
  const srcRadiusY = srcNodes.length === 1 ? 0 : Math.min(130, 80 + srcNodes.length * 10);
  srcNodes.forEach((n, i) => {
    const angle = (2 * Math.PI * i) / Math.max(1, srcNodes.length) - Math.PI / 2;
    n.x = Math.round(cx + Math.cos(angle) * srcRadiusX);
    n.y = Math.round(cy + Math.sin(angle) * srcRadiusY);
  });

  const cptRadiusX = 390;
  const cptRadiusY = 235;
  cptNodes.forEach((n, i) => {
    const angle = (2 * Math.PI * i) / Math.max(1, cptNodes.length) - Math.PI / 2 + 0.18;
    n.x = Math.round(cx + Math.cos(angle) * cptRadiusX);
    n.y = Math.round(cy + Math.sin(angle) * cptRadiusY);
  });

  return {
    nodes,
    edges,
    stats: {
      sourceCount: srcNodes.length,
      conceptCount: cptNodes.length,
      edgeCount: edges.length,
      semanticEdgeCount,
      hasEmbeddings,
    },
  };
}

export function getConnectedNodeInfo(graph: KnowledgeGraphData, nodeId: string): {
  node: KnowledgeNode;
  edge: KnowledgeEdge;
}[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const out: { node: KnowledgeNode; edge: KnowledgeEdge }[] = [];
  for (const e of graph.edges) {
    if (e.from === nodeId && byId.has(e.to)) out.push({ node: byId.get(e.to)!, edge: e });
    else if (e.to === nodeId && byId.has(e.from)) out.push({ node: byId.get(e.from)!, edge: e });
  }
  return out;
}
