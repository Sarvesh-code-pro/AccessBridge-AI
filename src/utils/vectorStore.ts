/**
 * Local IndexedDB Vector Store + Hybrid Semantic/Lexical Ranking
 * Zero external packages — stores multilingual-e5-small normalized vectors locally.
 */

const DB_NAME = 'accessbridge_vectors_v1';
const DB_VERSION = 2;
const STORE_DOCS = 'docs';
const STORE_CHUNKS = 'chunks';
const STORE_COLLECTIONS = 'collections';

export interface IndexedDocMeta {
  docId: string;
  title: string;
  chunkCount: number;
  model: string;
  indexedAt: number;
  collectionId?: string;
  fileName?: string;
}

export interface CollectionMeta {
  collectionId: string;
  name: string;
  createdAt: number;
  docIds: string[];
  fileNames: string[];
  docCount: number;
  chunkCount: number;
  model: string; // 'multilingual-e5-small' or 'lexical-only'
}

export interface VectorChunk {
  id: string; // `${docId}:${chunkIndex}`
  docId: string;
  collectionId?: string;
  fileName?: string;
  chunkIndex: number;
  paragraphNumber: number;
  text: string;
  vector: number[]; // L2-normalized embedding (may be empty for lexical-only)
}

export function hashDocumentText(title: string, text: string): string {
  const input = `${title}\n${text.slice(0, 6000)}\n${text.length}`;
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `doc-${(h >>> 0).toString(16)}`;
}

export function chunkDocumentParagraphs(text: string, maxChunks = 80): { paragraphNumber: number; text: string }[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 12);

  const chunks: { paragraphNumber: number; text: string }[] = [];
  for (let i = 0; i < paragraphs.length && chunks.length < maxChunks; i++) {
    const para = paragraphs[i];
    if (para.length <= 700) {
      chunks.push({ paragraphNumber: i + 1, text: para });
    } else {
      // Split long paragraph into ~600 char overlapping slices preserving paragraph citation
      let start = 0;
      while (start < para.length && chunks.length < maxChunks) {
        const end = Math.min(para.length, start + 600);
        chunks.push({ paragraphNumber: i + 1, text: para.slice(start, end).trim() });
        if (end >= para.length) break;
        start += 500;
      }
    }
  }
  return chunks;
}

export function l2Normalize(vec: number[]): number[] {
  let norm = 0;
  for (let i = 0; i < vec.length; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm);
  if (norm === 0) return vec.slice();
  return vec.map((v) => v / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

function lexicalOverlapScore(query: string, passage: string): { score: number; matchedTerms: string[] } {
  const stop = new Set(['the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'what', 'how', 'why', 'is', 'in', 'on', 'at', 'to', 'of', 'by', 'as', 'or', 'an', 'be', 'do', 'है', 'हैं', 'और', 'के', 'का', 'की', 'को', 'में', 'से', 'आहे', 'आणि', 'च्या', 'मध्ये']);
  const qTerms = Array.from(
    new Set((query.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []).filter((t) => t.length >= 2 && !stop.has(t)))
  );
  if (qTerms.length === 0) return { score: 0, matchedTerms: [] };
  const pLower = passage.toLowerCase();
  const matched: string[] = [];
  for (const t of qTerms) {
    if (pLower.includes(t)) matched.push(t);
  }
  return { score: matched.length / qTerms.length, matchedTerms: matched };
}

export interface HybridMatch {
  docId?: string;
  fileName?: string;
  paragraphNumber: number;
  text: string;
  semanticScore: number;
  lexicalScore: number;
  hybridScore: number;
  matchedTerms: string[];
}

export function rankHybridChunks(
  query: string,
  queryVector: number[] | null,
  chunks: VectorChunk[],
  topK = 3,
  sourceFilter?: string
): HybridMatch[] {
  const pool =
    sourceFilter && sourceFilter !== 'all'
      ? chunks.filter((c) => c.docId === sourceFilter || c.fileName === sourceFilter)
      : chunks;

  const scored: HybridMatch[] = pool.map((chunk) => {
    const hasVec = Boolean(queryVector && queryVector.length > 0 && chunk.vector && chunk.vector.length > 0);
    const sem = hasVec && queryVector ? Math.max(0, cosineSimilarity(queryVector, chunk.vector)) : 0;
    const lex = lexicalOverlapScore(query, chunk.text);
    // When semantic embeddings exist, fuse 70% semantic + 30% lexical; otherwise 100% lexical
    const hybrid = hasVec ? sem * 0.7 + lex.score * 0.3 : lex.score;
    return {
      docId: chunk.docId,
      fileName: chunk.fileName,
      paragraphNumber: chunk.paragraphNumber,
      text: chunk.text,
      semanticScore: Number(sem.toFixed(3)),
      lexicalScore: Number(lex.score.toFixed(3)),
      hybridScore: Number(hybrid.toFixed(3)),
      matchedTerms: lex.matchedTerms,
    };
  });

  return scored
    .sort((a, b) => b.hybridScore - a.hybridScore)
    .slice(0, topK);
}

export interface RrfMmrMatch extends HybridMatch {
  rrfScore: number;
  diversityAdjustedScore: number;
}

function tokenJaccard(a: string, b: string): number {
  const sa = new Set((a.toLowerCase().match(/[\p{L}\p{M}\p{N}]{3,}/gu) || []));
  const sb = new Set((b.toLowerCase().match(/[\p{L}\p{M}\p{N}]{3,}/gu) || []));
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  sa.forEach((t) => {
    if (sb.has(t)) inter++;
  });
  return inter / (sa.size + sb.size - inter);
}

/**
 * Reciprocal Rank Fusion (RRF, k=60) + Maximal Marginal Relevance (MMR) diversification.
 * Combines semantic and lexical rankings cleanly without brittle scale assumptions and
 * prevents returning near-duplicate paragraphs from the same file.
 */
export function rankChunksRrfMmr(
  query: string,
  queryVector: number[] | null,
  chunks: VectorChunk[],
  topK = 4,
  options?: { sourceFilter?: string; lambda?: number; rrfK?: number }
): RrfMmrMatch[] {
  const lambda = options?.lambda ?? 0.72;
  const rrfK = options?.rrfK ?? 60;
  const pool =
    options?.sourceFilter && options.sourceFilter !== 'all'
      ? chunks.filter((c) => c.docId === options.sourceFilter || c.fileName === options.sourceFilter)
      : chunks;

  if (pool.length === 0) return [];

  const hasQueryVec = Boolean(queryVector && queryVector.length > 0);
  const scored = pool.map((chunk) => {
    const hasVec = hasQueryVec && Boolean(chunk.vector && chunk.vector.length > 0);
    const sem = hasVec && queryVector ? Math.max(0, cosineSimilarity(queryVector, chunk.vector)) : 0;
    const lex = lexicalOverlapScore(query, chunk.text);
    const hybrid = hasVec ? sem * 0.7 + lex.score * 0.3 : lex.score;
    return { chunk, sem, lex, hybrid };
  });

  // Rank independently by semantic & lexical scores
  const semOrder = hasQueryVec
    ? [...scored].sort((a, b) => b.sem - a.sem)
    : [];
  const lexOrder = [...scored].sort((a, b) => b.lex.score - a.lex.score);

  const semRank = new Map<string, number>();
  semOrder.forEach((item, idx) => semRank.set(item.chunk.id, idx + 1));
  const lexRank = new Map<string, number>();
  lexOrder.forEach((item, idx) => lexRank.set(item.chunk.id, idx + 1));

  // Compute RRF score (normalized 0..1 relative to max theoretical RRF)
  const maxRrf = (hasQueryVec ? 1 / (rrfK + 1) : 0) + 1 / (rrfK + 1);
  const candidates = scored
    .map((item) => {
      const sPart = hasQueryVec ? 1 / (rrfK + (semRank.get(item.chunk.id) || scored.length)) : 0;
      const lPart = item.lex.score > 0 ? 1 / (rrfK + (lexRank.get(item.chunk.id) || scored.length)) : 0;
      const rrfScore = maxRrf > 0 ? (sPart + lPart) / maxRrf : 0;
      return { ...item, rrfScore };
    })
    // In lexical-only mode, ignore chunks with zero keyword overlap
    .filter((c) => (hasQueryVec ? c.rrfScore > 0 : c.lex.score > 0));

  if (candidates.length === 0) return [];

  // Greedy MMR diversification
  const selected: { item: (typeof candidates)[number]; mmrScore: number }[] = [];
  const remaining = [...candidates];

  while (selected.length < topK && remaining.length > 0) {
    let bestIdx = 0;
    let bestMmr = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      let maxSimToSelected = 0;
      for (const prev of selected) {
        const bothVec =
          cand.chunk.vector.length > 0 && prev.item.chunk.vector.length > 0;
        const sim = bothVec
          ? Math.max(0, cosineSimilarity(cand.chunk.vector, prev.item.chunk.vector))
          : tokenJaccard(cand.chunk.text, prev.item.chunk.text);
        if (sim > maxSimToSelected) maxSimToSelected = sim;
      }
      const mmr = lambda * cand.rrfScore - (1 - lambda) * maxSimToSelected;
      if (mmr > bestMmr) {
        bestMmr = mmr;
        bestIdx = i;
      }
    }

    const chosen = remaining.splice(bestIdx, 1)[0];
    selected.push({ item: chosen, mmrScore: bestMmr });
  }

  return selected.map(({ item, mmrScore }) => ({
    docId: item.chunk.docId,
    fileName: item.chunk.fileName,
    paragraphNumber: item.chunk.paragraphNumber,
    text: item.chunk.text,
    semanticScore: Number(item.sem.toFixed(3)),
    lexicalScore: Number(item.lex.score.toFixed(3)),
    hybridScore: Number(item.hybrid.toFixed(3)),
    matchedTerms: item.lex.matchedTerms,
    rrfScore: Number(item.rrfScore.toFixed(3)),
    diversityAdjustedScore: Number(mmrScore.toFixed(3)),
  }));
}

export interface DuplicatePair {
  fileA: string;
  fileB: string;
  overlapPercent: number;
  reason: 'exact' | 'near-duplicate';
}

function tokenizeShingles(text: string): Set<string> {
  const words = (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []).filter((w) => w.length >= 3);
  const shingles = new Set<string>();
  if (words.length < 4) {
    for (const w of words) shingles.add(w);
    return shingles;
  }
  for (let i = 0; i <= words.length - 4; i++) {
    shingles.add(`${words[i]} ${words[i + 1]} ${words[i + 2]} ${words[i + 3]}`);
  }
  return shingles;
}

/**
 * Real duplicate / overlapping-content detector using 4-word shingle Jaccard similarity.
 */
export function detectDuplicateContent(
  docs: { fileName: string; text: string }[],
  threshold = 0.45
): DuplicatePair[] {
  const pairs: DuplicatePair[] = [];
  const prepared = docs.map((d) => ({
    fileName: d.fileName,
    norm: d.text.trim().toLowerCase().replace(/\s+/g, ' '),
    shingles: tokenizeShingles(d.text),
  }));

  for (let i = 0; i < prepared.length; i++) {
    for (let j = i + 1; j < prepared.length; j++) {
      const a = prepared[i];
      const b = prepared[j];
      if (!a.norm || !b.norm) continue;
      if (a.norm === b.norm) {
        pairs.push({ fileA: a.fileName, fileB: b.fileName, overlapPercent: 100, reason: 'exact' });
        continue;
      }
      if (a.shingles.size === 0 || b.shingles.size === 0) continue;
      let intersect = 0;
      const small = a.shingles.size <= b.shingles.size ? a.shingles : b.shingles;
      const big = small === a.shingles ? b.shingles : a.shingles;
      for (const s of small) {
        if (big.has(s)) intersect++;
      }
      const union = a.shingles.size + b.shingles.size - intersect;
      const jaccard = union > 0 ? intersect / union : 0;
      if (jaccard >= threshold) {
        pairs.push({
          fileA: a.fileName,
          fileB: b.fileName,
          overlapPercent: Math.round(jaccard * 100),
          reason: jaccard >= 0.92 ? 'exact' : 'near-duplicate',
        });
      }
    }
  }
  return pairs.sort((x, y) => y.overlapPercent - x.overlapPercent);
}

export interface CrossDocTopic {
  topic: string;
  totalCount: number;
  sources: string[];
}

const TOPIC_STOP = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were', 'have', 'has', 'had',
  'not', 'but', 'can', 'will', 'all', 'any', 'our', 'you', 'your', 'they', 'their', 'them', 'into',
  'about', 'more', 'also', 'when', 'what', 'which', 'who', 'where', 'while', 'than', 'then', 'only',
  'such', 'been', 'being', 'does', 'did', 'some', 'very', 'just', 'like', 'over', 'most', 'each',
  'both', 'must', 'should', 'could', 'would', 'make', 'made', 'using', 'used', 'there', 'here',
  'these', 'those', 'its', 'via', 'per', 'may', 'own', 'between', 'across', 'through', 'other',
  'possible', 'scene', 'image', 'visual', 'contrast', 'lighting', 'tones', 'portrait', 'landscape',
  'dominant', 'aspect', 'pixels', 'text', 'extracted', 'readable', 'detected', 'source',
  'है', 'हैं', 'और', 'के', 'का', 'की', 'को', 'में', 'से', 'पर', 'यह', 'वह', 'भी', 'तो',
  'आहे', 'आणि', 'च्या', 'मध्ये', 'किंवा', 'त्या', 'ही', 'हे', 'ते', 'पण', 'नाही',
]);

/**
 * Deterministic cross-document topic clustering showing which uploaded files discuss each term.
 */
export function identifyCrossDocTopics(
  docs: { fileName: string; text: string }[],
  limit = 10
): CrossDocTopic[] {
  const map = new Map<string, { count: number; sources: Set<string> }>();
  for (const doc of docs) {
    const tokens = (doc.text.toLowerCase().match(/[\p{L}\p{M}]{4,}/gu) || []).filter(
      (t) => !TOPIC_STOP.has(t)
    );
    for (const tok of tokens) {
      let entry = map.get(tok);
      if (!entry) {
        entry = { count: 0, sources: new Set() };
        map.set(tok, entry);
      }
      entry.count += 1;
      entry.sources.add(doc.fileName);
    }
  }
  return Array.from(map.entries())
    .map(([topic, val]) => ({
      topic,
      totalCount: val.count,
      sources: Array.from(val.sources),
      score: val.count * (1 + (val.sources.size - 1) * 0.8),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ topic, totalCount, sources }) => ({ topic, totalCount, sources }));
}

function openVectorDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DOCS)) {
        const docStore = db.createObjectStore(STORE_DOCS, { keyPath: 'docId' });
        docStore.createIndex('byCollectionId', 'collectionId', { unique: false });
      } else {
        const tx = req.transaction;
        const docStore = tx?.objectStore(STORE_DOCS);
        if (docStore && !docStore.indexNames.contains('byCollectionId')) {
          docStore.createIndex('byCollectionId', 'collectionId', { unique: false });
        }
      }
      if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
        const store = db.createObjectStore(STORE_CHUNKS, { keyPath: 'id' });
        store.createIndex('byDocId', 'docId', { unique: false });
        store.createIndex('byCollectionId', 'collectionId', { unique: false });
      } else {
        const tx = req.transaction;
        const store = tx?.objectStore(STORE_CHUNKS);
        if (store && !store.indexNames.contains('byCollectionId')) {
          store.createIndex('byCollectionId', 'collectionId', { unique: false });
        }
      }
      if (!db.objectStoreNames.contains(STORE_COLLECTIONS)) {
        db.createObjectStore(STORE_COLLECTIONS, { keyPath: 'collectionId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open IndexedDB vector store.'));
  });
}

export async function saveDocumentVectors(
  meta: IndexedDocMeta,
  chunks: VectorChunk[]
): Promise<void> {
  const db = await openVectorDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_DOCS, STORE_CHUNKS], 'readwrite');
      tx.objectStore(STORE_DOCS).put(meta);
      const chunkStore = tx.objectStore(STORE_CHUNKS);
      for (const ch of chunks) {
        chunkStore.put({ ...ch, vector: l2Normalize(ch.vector) });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save vectors to IndexedDB.'));
    });
  } finally {
    db.close();
  }
}

export async function getDocumentVectors(docId: string): Promise<VectorChunk[]> {
  const db = await openVectorDb();
  try {
    return await new Promise<VectorChunk[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, 'readonly');
      const idx = tx.objectStore(STORE_CHUNKS).index('byDocId');
      const req = idx.getAll(docId);
      req.onsuccess = () => {
        const items = (req.result || []) as VectorChunk[];
        items.sort((a, b) => a.chunkIndex - b.chunkIndex);
        resolve(items);
      };
      req.onerror = () => reject(req.error || new Error('Failed to load document vectors.'));
    });
  } finally {
    db.close();
  }
}

export async function listIndexedDocuments(): Promise<IndexedDocMeta[]> {
  const db = await openVectorDb();
  try {
    return await new Promise<IndexedDocMeta[]>((resolve, reject) => {
      const tx = db.transaction(STORE_DOCS, 'readonly');
      const req = tx.objectStore(STORE_DOCS).getAll();
      req.onsuccess = () => {
        const items = (req.result || []) as IndexedDocMeta[];
        items.sort((a, b) => b.indexedAt - a.indexedAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error || new Error('Failed to list indexed documents.'));
    });
  } finally {
    db.close();
  }
}

export async function deleteDocumentVectors(docId: string): Promise<void> {
  const db = await openVectorDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_DOCS, STORE_CHUNKS], 'readwrite');
      tx.objectStore(STORE_DOCS).delete(docId);
      const chunkStore = tx.objectStore(STORE_CHUNKS);
      const idx = chunkStore.index('byDocId');
      const cursorReq = idx.openKeyCursor(IDBKeyRange.only(docId));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          chunkStore.delete(cursor.primaryKey);
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete indexed document.'));
    });
  } finally {
    db.close();
  }
}

export async function clearAllVectors(): Promise<void> {
  const db = await openVectorDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_DOCS, STORE_CHUNKS, STORE_COLLECTIONS], 'readwrite');
      tx.objectStore(STORE_DOCS).clear();
      tx.objectStore(STORE_CHUNKS).clear();
      tx.objectStore(STORE_COLLECTIONS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to clear IndexedDB vectors.'));
    });
  } finally {
    db.close();
  }
}

export async function saveCollection(
  collection: CollectionMeta,
  docs: { meta: IndexedDocMeta; chunks: VectorChunk[] }[]
): Promise<void> {
  const db = await openVectorDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_COLLECTIONS, STORE_DOCS, STORE_CHUNKS], 'readwrite');
      tx.objectStore(STORE_COLLECTIONS).put(collection);
      const docStore = tx.objectStore(STORE_DOCS);
      const chunkStore = tx.objectStore(STORE_CHUNKS);
      for (const item of docs) {
        docStore.put({ ...item.meta, collectionId: collection.collectionId });
        for (const ch of item.chunks) {
          chunkStore.put({
            ...ch,
            collectionId: collection.collectionId,
            fileName: ch.fileName || item.meta.fileName || item.meta.title,
            vector: ch.vector.length > 0 ? l2Normalize(ch.vector) : [],
          });
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save collection to IndexedDB.'));
    });
  } finally {
    db.close();
  }
}

export async function listCollections(): Promise<CollectionMeta[]> {
  const db = await openVectorDb();
  try {
    return await new Promise<CollectionMeta[]>((resolve, reject) => {
      const tx = db.transaction(STORE_COLLECTIONS, 'readonly');
      const req = tx.objectStore(STORE_COLLECTIONS).getAll();
      req.onsuccess = () => {
        const items = (req.result || []) as CollectionMeta[];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error || new Error('Failed to list collections.'));
    });
  } finally {
    db.close();
  }
}

export async function getCollectionChunks(collectionId: string): Promise<VectorChunk[]> {
  const db = await openVectorDb();
  try {
    return await new Promise<VectorChunk[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, 'readonly');
      const idx = tx.objectStore(STORE_CHUNKS).index('byCollectionId');
      const req = idx.getAll(collectionId);
      req.onsuccess = () => {
        const items = (req.result || []) as VectorChunk[];
        items.sort((a, b) => {
          const fc = (a.fileName || '').localeCompare(b.fileName || '');
          return fc !== 0 ? fc : a.chunkIndex - b.chunkIndex;
        });
        resolve(items);
      };
      req.onerror = () => reject(req.error || new Error('Failed to load collection chunks.'));
    });
  } finally {
    db.close();
  }
}

export async function deleteCollection(collectionId: string): Promise<void> {
  const db = await openVectorDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_COLLECTIONS, STORE_DOCS, STORE_CHUNKS], 'readwrite');
      tx.objectStore(STORE_COLLECTIONS).delete(collectionId);

      const docStore = tx.objectStore(STORE_DOCS);
      const docIdx = docStore.index('byCollectionId');
      const docCursorReq = docIdx.openKeyCursor(IDBKeyRange.only(collectionId));
      docCursorReq.onsuccess = () => {
        const cursor = docCursorReq.result;
        if (cursor) {
          docStore.delete(cursor.primaryKey);
          cursor.continue();
        }
      };

      const chunkStore = tx.objectStore(STORE_CHUNKS);
      const chunkIdx = chunkStore.index('byCollectionId');
      const chunkCursorReq = chunkIdx.openKeyCursor(IDBKeyRange.only(collectionId));
      chunkCursorReq.onsuccess = () => {
        const cursor = chunkCursorReq.result;
        if (cursor) {
          chunkStore.delete(cursor.primaryKey);
          cursor.continue();
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete collection.'));
    });
  } finally {
    db.close();
  }
}
