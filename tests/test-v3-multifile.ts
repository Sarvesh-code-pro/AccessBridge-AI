import assert from 'node:assert/strict';
import { ALLOWLISTED_TOOL_IDS, isAllowlistedTool } from '../src/agent/toolRegistry';
import {
  detectDuplicateContent,
  identifyCrossDocTopics,
  rankHybridChunks,
  type VectorChunk,
} from '../src/utils/vectorStore';
import {
  buildLearningPackageHtml,
  buildLearningPackageText,
  buildLearningPackageZipEntries,
} from '../src/utils/learningPackage';
import { buildZipArchive } from '../src/utils/zipBuilder';
import { analyzeTextIntelligence } from '../src/utils/textIntelligence';

// 1. Tool Registry Allowlist (16 tools, original 14 preserved)
assert.equal(ALLOWLISTED_TOOL_IDS.length, 16, 'Expected 16 allowlisted tools');
assert.ok(isAllowlistedTool('index_collection'));
assert.ok(isAllowlistedTool('build_learning_package'));
assert.ok(isAllowlistedTool('audit_html_export'));
assert.ok(!isAllowlistedTool('eval_code'));
assert.ok(!isAllowlistedTool('rm_rf'));
console.log('[PASS] 1. Tool registry allowlist (16 tools, rejects arbitrary names)');

// 2. Duplicate Content Detection
const dups = detectDuplicateContent([
  { fileName: 'lecture-a.txt', text: 'Universal design ensures digital products work cleanly for every learner across devices and browsers.' },
  { fileName: 'lecture-a-copy.txt', text: 'Universal design ensures digital products work cleanly for every learner across devices and browsers.' },
  { fileName: 'unrelated.txt', text: 'Photosynthesis converts sunlight into chemical energy inside plant chloroplasts.' },
]);
assert.equal(dups.length, 1);
assert.equal(dups[0].reason, 'exact');
assert.equal(dups[0].overlapPercent, 100);
console.log('[PASS] 2. Duplicate content detector (100% exact match, ignores unrelated)');

// 3. Cross-Doc Topic Identification
const topics = identifyCrossDocTopics([
  { fileName: 'pdf-notes.txt', text: 'Accessibility landmarks support screen readers. Accessibility captions help deaf students.' },
  { fileName: 'video-vtt.txt', text: 'Captions and accessibility standards matter in every inclusive university classroom.' },
]);
assert.ok(topics.length > 0);
assert.equal(topics[0].topic, 'accessibility');
assert.equal(topics[0].sources.length, 2);
console.log('[PASS] 3. Cross-document topic identification (ranked across multiple files)');

// 4. Hybrid Cross-Document Retrieval + Source Filtering + Lexical Fallback
const chunks: VectorChunk[] = [
  {
    id: 'c1',
    docId: 'd1',
    fileName: 'notes.txt',
    chunkIndex: 0,
    paragraphNumber: 1,
    text: 'High contrast themes improve readability for low vision learners.',
    vector: [1, 0, 0],
  },
  {
    id: 'c2',
    docId: 'd2',
    fileName: 'transcript.vtt',
    chunkIndex: 0,
    paragraphNumber: 2,
    text: 'Live captions transcribe microphone speech in real time.',
    vector: [0, 1, 0],
  },
];
const semHits = rankHybridChunks('speech captions', [0, 0.99, 0.1], chunks, 2, 'all');
assert.equal(semHits[0].fileName, 'transcript.vtt');
const filteredHits = rankHybridChunks('speech captions', [0, 0.99, 0.1], chunks, 2, 'notes.txt');
assert.equal(filteredHits.length, 1);
assert.equal(filteredHits[0].fileName, 'notes.txt');
const lexHits = rankHybridChunks('contrast vision', null, chunks, 2, 'all');
assert.equal(lexHits[0].fileName, 'notes.txt');
assert.equal(lexHits[0].semanticScore, 0);
console.log('[PASS] 4. Cross-doc hybrid ranking, source filter, and offline lexical fallback');

// 5. Learning Package HTML / TXT / ZIP with XSS Injection Defense
const xssSource = 'Safe line.\n\n<script>alert("xss")</script><img src=x onerror=alert(1)>';
const pkgInput = {
  collectionName: 'Test <Study> Pack',
  goal: 'Make study pack accessible',
  createdAt: Date.now(),
  sources: [
    {
      id: 's1',
      fileName: 'notes.txt',
      kind: 'text' as const,
      sizeLabel: '2 KB',
      status: 'done' as const,
      engineLabel: 'Plain Text Reader',
      extractedText: xssSource,
      warnings: [],
    },
  ],
  summaryReport: analyzeTextIntelligence('Accessibility improves learning. Semantic HTML helps screen readers.'),
  topics,
  duplicates: [],
  questions: [
    {
      id: 'q1',
      question: 'Why use semantic HTML?',
      answer: 'It helps screen readers navigate landmarks.',
      sourceFile: 'notes.txt',
      sourceParagraph: 1,
    },
  ],
  flashcards: [
    {
      id: 'f1',
      front: 'Semantic HTML',
      back: 'Helps screen readers navigate landmarks.',
      sourceFile: 'notes.txt',
      sourceParagraph: 1,
    },
  ],
  embeddingModel: 'lexical-only' as const,
  auditReport: null,
  preferences: {
    language: 'mr' as const,
    explanationDepth: 'simple' as const,
    summaryLength: 'short' as const,
    presentationMode: 'audio-first' as const,
    dyslexiaFriendly: true,
    lowVision: true,
    revisionFocused: true,
  },
};

const html = buildLearningPackageHtml(pkgInput);
assert.ok(html.includes('lang="mr"'));
assert.ok(html.includes('class="skip-link"'));
assert.ok(html.includes('font-size: 20px'), 'Low vision font size must apply');
assert.ok(html.includes('letter-spacing: 0.03em'), 'Dyslexia spacing must apply');
assert.ok(!html.includes('<script>alert'), 'XSS script tag must be escaped!');
assert.ok(html.includes('&lt;script&gt;'), 'Escaped script text preserved safely');
assert.ok(html.includes('ऑफलाइन भाषांतराचा दावा केला जात नाही'), 'Marathi honest translation disclosure');
const txt = buildLearningPackageText(pkgInput);
assert.ok(txt.includes('notes.txt'));
const zipEntries = buildLearningPackageZipEntries(pkgInput, html, txt);
assert.ok(zipEntries.some((e) => e.name === 'index.html'));
assert.ok(zipEntries.some((e) => e.name === 'manifest.json'));
assert.ok(zipEntries.some((e) => e.name.startsWith('sources/01-')));
console.log('[PASS] 5. Learning package HTML/TXT/ZIP entries, MR labels & XSS escaping');

// 6. Real PKZIP Archive Validation
async function checkZip() {
  const blob = buildZipArchive([
    { name: '../evil/index.html', content: '<h1>Hello</h1>' },
    { name: 'notes.txt', content: 'कॅम्पस नोट्स' },
  ]);
  const buf = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(buf.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50, 'Valid PKZIP local header signature');
  assert.equal(view.getUint16(6, true), 0x0800, 'UTF-8 filename flag set');
  assert.ok(view.getUint32(14, true) !== 0, 'CRC-32 computed');
  const textDump = new TextDecoder().decode(buf);
  assert.ok(!textDump.includes('../evil/'), 'Path traversal stripped from ZIP entry name');
  assert.ok(textDump.includes('evil/index.html'));
  assert.ok(buf.length > 100);
  console.log(`[PASS] 6. Pure-TS PKZIP archive valid (${buf.length} bytes, UTF-8 + CRC-32 + traversal-safe)`);
  console.log('\nALL V3 MULTI-FILE UNIT TESTS PASSED (6/6)!');
}
void checkZip();
