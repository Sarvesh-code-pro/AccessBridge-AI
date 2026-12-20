import assert from 'node:assert/strict';
import { buildKnowledgeGraph, getConnectedNodeInfo } from '../src/utils/knowledgeGraph';
import {
  buildAdaptiveCards,
  computeTopicMastery,
  createEmptyProgress,
  recordCardReview,
  selectNextAdaptiveCard,
} from '../src/utils/studyCompanion';
import { l2Normalize, rankChunksRrfMmr, type VectorChunk } from '../src/utils/vectorStore';
import { buildCopilotTurn } from '../src/agent/copilotEngine';
import { isAllowlistedTool } from '../src/agent/toolRegistry';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('knowledgeGraph: extracts source/concept nodes, co-occurrence, semantic & overlap links', () => {
  const sources = [
    {
      fileName: 'guide.pdf',
      text: 'Accessibility captions support deaf learners.\n\nSemantic landmarks help screen readers navigate.',
    },
    {
      fileName: 'notes.txt',
      text: 'Accessibility captions improve comprehension for every learner.\n\nSemantic landmarks matter in HTML5.',
    },
    {
      fileName: 'notes-copy.txt',
      text: 'Accessibility captions improve comprehension for every learner.\n\nSemantic landmarks matter in HTML5.',
    },
  ];
  const chunks: VectorChunk[] = [
    { id: 'c1', docId: 'd1', fileName: 'guide.pdf', chunkIndex: 0, paragraphNumber: 1, text: sources[0].text, vector: l2Normalize([0.9, 0.4, 0]) },
    { id: 'c2', docId: 'd2', fileName: 'notes.txt', chunkIndex: 0, paragraphNumber: 1, text: sources[1].text, vector: l2Normalize([0.88, 0.42, 0]) },
  ];

  const g = buildKnowledgeGraph(sources, chunks, 10);
  assert.equal(g.stats.sourceCount, 3);
  assert.ok(g.stats.conceptCount >= 2);
  assert.ok(g.edges.some((e) => e.kind === 'mentions'));
  assert.ok(g.edges.some((e) => e.kind === 'co-occurs'));
  assert.ok(g.edges.some((e) => e.kind === 'semantic'), 'Expected E5 cosine semantic link');
  assert.ok(g.edges.some((e) => e.kind === 'overlap'), 'Expected Jaccard overlap link');

  const conns = getConnectedNodeInfo(g, g.nodes[0].id);
  assert.ok(conns.length >= 1);

  const empty = buildKnowledgeGraph([]);
  assert.equal(empty.nodes.length, 0);
});

test('knowledgeGraph: preserves Devanagari concepts safely', () => {
  const g = buildKnowledgeGraph([
    { fileName: 'marathi.txt', text: 'कॅम्पस सूचना पोस्टर\n\nकॅम्पस सुगम्यता कार्यशाळा सर्वांसाठी आहे.' },
  ]);
  assert.ok(g.nodes.some((n) => n.label.includes('कॅम्पस')));
});

test('studyCompanion: SM-2 mastery updates, weak concept detection & adaptive selection', () => {
  const cards = buildAdaptiveCards(
    [
      {
        id: 'q1',
        question: 'Fill in the blank: ________ captions support deaf learners.',
        answer: 'Live captions transcribe microphone speech in real time.',
        sourceFile: 'guide.pdf',
        sourceParagraph: 1,
      },
      {
        id: 'q2',
        question: 'According to ¶2, summarize why semantic HTML5 landmarks help screen readers navigate documents effectively?',
        answer: 'Semantic HTML5 landmarks such as header, nav, main, article, and footer allow screen reader users to jump directly between sections without tabbing through boilerplate.',
        sourceFile: 'notes.txt',
        sourceParagraph: 2,
      },
    ],
    []
  );
  assert.equal(cards.length, 2);

  let store = createEmptyProgress();
  store = recordCardReview(store, cards[0], 'again', 1000);
  const m1 = computeTopicMastery(cards, store);
  assert.equal(m1[0].status, 'weak');
  assert.equal(store.cards[cards[0].id].intervalDays, 0);

  const nextPick = selectNextAdaptiveCard(cards, store, 2000);
  assert.equal(nextPick?.card.id, cards[0].id, 'Weak card must be prioritized');

  store = recordCardReview(store, cards[0], 'easy', 3000);
  store = recordCardReview(store, cards[1], 'easy', 4000);
  store = recordCardReview(store, cards[1], 'easy', 5000);
  const m2 = computeTopicMastery(cards, store);
  assert.ok(m2.some((t) => t.status === 'strong'));
  assert.ok(store.cards[cards[1].id].intervalDays >= 3);
});

test('vectorStore RRF + MMR diversifies duplicate passages across sources', () => {
  const chunks: VectorChunk[] = [
    { id: 'a1', docId: 'a', fileName: 'fileA.txt', chunkIndex: 0, paragraphNumber: 1, text: 'Accessibility captions support deaf students during lectures.', vector: l2Normalize([1, 0]) },
    { id: 'a2', docId: 'a', fileName: 'fileA.txt', chunkIndex: 1, paragraphNumber: 2, text: 'Accessibility captions support deaf students during lectures!', vector: l2Normalize([0.999, 0.01]) },
    { id: 'b1', docId: 'b', fileName: 'fileB.txt', chunkIndex: 0, paragraphNumber: 1, text: 'Live captions and transcripts also aid noisy classrooms.', vector: l2Normalize([0.85, 0.5]) },
  ];
  const res = rankChunksRrfMmr('captions lectures', l2Normalize([1, 0]), chunks, 2, { lambda: 0.55 });
  assert.equal(res.length, 2);
  assert.equal(res[0].fileName, 'fileA.txt');
  assert.equal(res[1].fileName, 'fileB.txt', 'MMR should pick diverse fileB over near-duplicate a2');
  assert.ok(res[0].rrfScore > 0);
});

test('copilotEngine: approval gates, explainability, allowlist & honest refusal', () => {
  const baseCtx = {
    collectionName: 'Demo Pack',
    sourceNames: ['guide.pdf'],
    summaryBullets: ['Captions help deaf learners.'],
    weakTopics: ['Captions'],
    chunks: [
      { id: 'x1', docId: 'x', fileName: 'guide.pdf', chunkIndex: 0, paragraphNumber: 1, text: 'Captions help deaf learners follow spoken lectures.', vector: [] },
    ],
    language: 'en' as const,
    hasGeminiKey: false,
  };

  const delTurn = buildCopilotTurn('delete all collections', baseCtx);
  assert.equal(delTurn.actions?.[0].sensitive, true);
  assert.equal(delTurn.actions?.[0].actionKind, 'delete_collections');
  assert.ok(isAllowlistedTool(delTurn.actions![0].toolId));

  const setTurn = buildCopilotTurn('enable high contrast mode', baseCtx);
  assert.equal(setTurn.actions?.[0].sensitive, true);
  assert.equal(setTurn.actions?.[0].toolId, 'apply_accessibility_setting');

  const whyTurn = buildCopilotTurn('why did you pick these results?', baseCtx);
  assert.ok(whyTurn.text.includes('16-tool allowlist'));

  const weakTurn = buildCopilotTurn('help me with my weak topics', baseCtx);
  assert.ok(weakTurn.text.includes('Captions'));

  const refuseTurn = buildCopilotTurn('quantum black hole wormhole', baseCtx);
  assert.ok(refuseTurn.text.toLowerCase().includes('insufficient information'));

  const hitTurn = buildCopilotTurn('captions lectures', baseCtx);
  assert.ok((hitTurn.citations?.length || 0) >= 1);
});

console.log(`\nALL ${passed} V4.0 UNIT TESTS PASSED!`);
