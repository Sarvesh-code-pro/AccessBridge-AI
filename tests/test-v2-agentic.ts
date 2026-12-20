import assert from 'node:assert/strict';
import { planGoalLocally } from '../src/agent/bridgeAgent';
import { isAllowlistedTool } from '../src/agent/toolRegistry';
import {
  chunkDocumentParagraphs,
  cosineSimilarity,
  l2Normalize,
  rankHybridChunks,
} from '../src/utils/vectorStore';
import { prepareIsolatedAuditHtml } from '../src/utils/htmlAuditor';
import { matchVoiceCommand } from '../src/utils/voiceCommands';

let count = 0;
function test(name: string, fn: () => void) {
  fn();
  count++;
  console.log(`PASS: ${name}`);
}

test('toolRegistry allowlist blocks arbitrary code/unknown tools', () => {
  assert.equal(isAllowlistedTool('run_ocr'), true);
  assert.equal(isAllowlistedTool('audit_html_export'), true);
  assert.equal(isAllowlistedTool('eval'), false);
  assert.equal(isAllowlistedTool('delete_all_files'), false);
});

test('bridgeAgent local planner builds valid multi-step PDF workflow', () => {
  const fakePdf = { name: 'notes.pdf', type: 'application/pdf' } as File;
  const steps = planGoalLocally('Extract text, summarize, export accessible HTML, audit it, and read aloud', fakePdf, 'en');
  const ids = steps.map((s) => s.toolId);
  assert.ok(ids.includes('inspect_file'));
  assert.ok(ids.includes('extract_document'));
  assert.ok(ids.includes('summarize_text'));
  assert.ok(ids.includes('export_accessible_html'));
  assert.ok(ids.includes('audit_html_export'));
  assert.ok(ids.includes('read_aloud'));
});

test('bridgeAgent local planner builds valid Image workflow (scene + OCR + HTML)', () => {
  const fakeImg = { name: 'poster.png', type: 'image/png' } as File;
  const steps = planGoalLocally('Describe this image, extract text with OCR, and export accessible HTML report', fakeImg, 'hi');
  const ids = steps.map((s) => s.toolId);
  assert.ok(ids.includes('describe_image'));
  assert.ok(ids.includes('run_ocr'));
  assert.ok(ids.includes('export_accessible_html'));
  const ocrStep = steps.find((s) => s.toolId === 'run_ocr');
  assert.equal(ocrStep?.args?.language, 'hin');
});

test('vectorStore normalization, cosine similarity & hybrid ranking', () => {
  const normA = l2Normalize([3, 4]);
  assert.ok(Math.abs(normA[0] - 0.6) < 0.001);
  assert.ok(Math.abs(cosineSimilarity(normA, normA) - 1) < 0.001);
  assert.ok(Math.abs(cosineSimilarity([1, 0], [0, 1])) < 0.001);

  const chunks = [
    { id: 'd:0', docId: 'd', chunkIndex: 0, paragraphNumber: 1, text: 'Cooking pasta with fresh tomatoes.', vector: l2Normalize([0.1, 0.99]) },
    { id: 'd:1', docId: 'd', chunkIndex: 1, paragraphNumber: 2, text: 'Screen readers enable blind students to access documents.', vector: l2Normalize([0.98, 0.1]) },
  ];
  const ranked = rankHybridChunks('screen readers for blind learners', l2Normalize([1, 0]), chunks, 2);
  assert.equal(ranked[0].paragraphNumber, 2);
  assert.ok(ranked[0].semanticScore > 0.9);
  assert.ok(ranked[0].hybridScore > ranked[1].hybridScore);

  const split = chunkDocumentParagraphs('First paragraph is long enough.\n\nSecond paragraph is also long enough.');
  assert.equal(split.length, 2);
});

test('htmlAuditor prepareIsolatedAuditHtml strips scripts, handlers, injects strict CSP', () => {
  const evil = '<html><head><title>X</title></head><body onclick="alert(1)"><script>fetch("https://evil.test")</script><img src=x onerror=steal() alt="ok"></body></html>';
  const safe = prepareIsolatedAuditHtml(evil);
  assert.ok(!safe.toLowerCase().includes('<script'));
  assert.ok(!safe.toLowerCase().includes('onclick='));
  assert.ok(!safe.toLowerCase().includes('onerror='));
  assert.ok(safe.includes("default-src 'none'"));
  assert.ok(safe.includes("script-src 'none'"));
});

test('voiceCommands recognizes Bridge Agent & HTML Auditor', () => {
  assert.equal(matchVoiceCommand('open bridge agent')?.type, 'navigate');
  assert.equal(matchVoiceCommand('ब्रिज एजंट उघडा')?.type, 'navigate');
  assert.equal(matchVoiceCommand('open html auditor')?.type, 'navigate');
});

console.log(`\nALL ${count} V2.0 UNIT TESTS PASSED!`);
