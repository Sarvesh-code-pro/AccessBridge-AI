import assert from 'node:assert/strict';
import { contrastRatio, getThemeContrastReport } from '../src/utils/contrast';
import { classifyContent, formatBytes } from '../src/utils/fileRouter';
import { cuesToSrt, cuesToVtt, parseSubtitles } from '../src/utils/subtitleFormat';
import { matchVoiceCommand } from '../src/utils/voiceCommands';
import { analyzeTextIntelligence } from '../src/utils/textIntelligence';
import { answerQuestionLocally, generateRevisionQuestions } from '../src/utils/documentQa';
import { detectGarbledText, diagnoseDocumentContent, diagnoseMediaCaptions } from '../src/utils/contentDiagnostics';
import { buildAccessibleDocumentHtml, buildAccessibleTranscriptHtml } from '../src/utils/accessibleExport';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('contrast: all 4 themes pass AA on all 7 token pairs', () => {
  for (const th of ['light', 'dark', 'hc-yellow', 'hc-white'] as const) {
    const r = getThemeContrastReport(th);
    assert.equal(r.pairs.length, 7);
    assert.equal(r.allPassAA, true, `${th} failed AA`);
  }
  assert.equal(contrastRatio('#ffffff', '#000000'), 21);
});

test('fileRouter: classifies all supported content types', () => {
  assert.equal(classifyContent({ name: 'notes.pdf', type: 'application/pdf' }), 'document');
  assert.equal(classifyContent({ name: 'essay.docx' }), 'document');
  assert.equal(classifyContent({ name: 'poster.png', type: 'image/png' }), 'image');
  assert.equal(classifyContent({ name: 'lecture.mp4', type: 'video/mp4' }), 'video');
  assert.equal(classifyContent({ name: 'audio.mp3', type: 'audio/mpeg' }), 'audio');
  assert.equal(classifyContent({ name: 'subs.vtt' }), 'subtitle');
  assert.equal(classifyContent({ name: 'readme.md' }), 'text');
  assert.equal(classifyContent({ name: 'weird.xyz' }), 'unknown');
  assert.equal(formatBytes(1536), '1.5 KB');
});

test('subtitleFormat: VTT/SRT round-trip', () => {
  const cues = [
    { id: '1', start: 0, end: 4.5, text: 'Hello world from AccessBridge AI.' },
    { id: '2', start: 5.2, end: 9.8, text: 'Captions work cleanly in Hindi & English.' },
  ];
  const vtt = cuesToVtt(cues);
  assert.ok(vtt.startsWith('WEBVTT'));
  const parsedVtt = parseSubtitles(vtt);
  assert.equal(parsedVtt.length, 2);
  assert.equal(parsedVtt[0].text, cues[0].text);
  assert.ok(Math.abs(parsedVtt[0].end - 4.5) < 0.01, `Expected 4.5, got ${parsedVtt[0].end}`);
  assert.ok(Math.abs(parsedVtt[1].start - 5.2) < 0.01);
  assert.ok(Math.abs(parsedVtt[1].end - 9.8) < 0.01, `Expected 9.8, got ${parsedVtt[1].end}`);

  const srt = cuesToSrt(cues);
  const parsedSrt = parseSubtitles(srt);
  assert.equal(parsedSrt.length, 2);
  assert.equal(parsedSrt[1].text, cues[1].text);
  assert.ok(Math.abs(parsedSrt[0].end - 4.5) < 0.01, `Expected 4.5, got ${parsedSrt[0].end}`);
  assert.ok(Math.abs(parsedSrt[1].end - 9.8) < 0.01, `Expected 9.8, got ${parsedSrt[1].end}`);
});

test('voiceCommands: EN / HI / MR intent matching', () => {
  assert.deepEqual(matchVoiceCommand('please open camera assist'), { type: 'navigate', tool: 'camera', label: 'Camera Assist' });
  assert.deepEqual(matchVoiceCommand('high contrast mode'), { type: 'theme', theme: 'hc-yellow', label: 'High Contrast (Yellow/Black)' });
  assert.deepEqual(matchVoiceCommand('switch to hindi'), { type: 'language', language: 'hi', label: 'Language: Hindi' });
  assert.deepEqual(matchVoiceCommand('मराठी'), { type: 'language', language: 'mr', label: 'Language: Marathi' });
  assert.deepEqual(matchVoiceCommand('कॅमेरा उघडा'), { type: 'navigate', tool: 'camera', label: 'Camera Assist' });
  assert.equal(matchVoiceCommand('completely unrelated random phrase'), null);
});

test('textIntelligence: summary, readability, empty input', () => {
  const empty = analyzeTextIntelligence('');
  assert.equal(empty.wordCount, 0);
  const sample = 'Digital accessibility ensures all students can learn independently. Screen readers help blind learners read structured documents. Live captions help deaf students follow classroom lectures accurately. Clear fonts reduce eye strain for everyone.';
  const rep = analyzeTextIntelligence(sample);
  assert.ok(rep.wordCount > 25);
  assert.ok(rep.summaryBullets.length >= 2);
  assert.ok(rep.keywords.length >= 3);
  assert.ok(rep.readabilityScore >= 0 && rep.readabilityScore <= 100);
});

test('documentQa: grounded match, unsupported refusal, revision questions', () => {
  const doc = `Intro\n\nPerceivability means information must be presented in ways every user can sense and read.\n\nOperability ensures every feature works smoothly with keyboard or voice commands.`;
  const ok = answerQuestionLocally(doc, 'What does perceivability mean?');
  assert.equal(ok.found, true);
  assert.equal(ok.passages[0].paragraphNumber, 2);

  const nope = answerQuestionLocally(doc, 'What is the mass of Jupiter in kilograms?');
  assert.equal(nope.found, false);
  assert.equal(nope.passages.length, 0);

  const qs = generateRevisionQuestions(doc);
  assert.ok(qs.length >= 1);
});

test('contentDiagnostics: scanned PDF, garbled legacy text, long dense doc, missing captions', () => {
  assert.equal(detectGarbledText('Normal English sentence with clean text and numbers 123.'), false);
  assert.equal(detectGarbledText('¤§¦¨ª«¬®¯°±²³µ¶·¹º»¼½¾¿×÷¤§¦¨ª«¬®¯°±²³µ¶· sample'), true);

  const scanned = diagnoseDocumentContent({ text: '   ', isPdf: true, pageCount: 2 });
  assert.equal(scanned[0].id, 'doc-scanned');

  const longText = Array(300).fill('accessibility').join(' ');
  const longDiag = diagnoseDocumentContent({ text: longText, isPdf: false, pageCount: null });
  assert.ok(longDiag.some((d) => d.id === 'doc-long'));
  assert.ok(longDiag.some((d) => d.id === 'doc-dense'));

  const vidDiag = diagnoseMediaCaptions({ hasMedia: true, cueCount: 0, isAudioOnly: false });
  assert.equal(vidDiag[0].id, 'vid-no-captions');
});

test('accessibleExport: XSS escaping & semantic HTML5 structure', () => {
  const malicious = '<script>alert("xss")</script>\n\nSafe Heading\n\nParagraph with <img src=x onerror=alert(1)> content.';
  const html = buildAccessibleDocumentHtml({
    title: '<b>Test</b>',
    text: malicious,
    lang: 'en',
    sourceNote: 'Unit test',
    summaryBullets: ['Bullet with <script>bad()</script>'],
  });
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(!html.includes('<script>alert'));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('<b>Test</b>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('aria-labelledby="summary-heading"'));
  assert.ok(html.includes('href="#main-content"'));

  const tHtml = buildAccessibleTranscriptHtml({
    title: 'Lecture',
    cues: [{ id: '1', start: 0, end: 3, text: '<b>Cue</b>', bookmarked: true }],
    lang: 'hi',
    sourceNote: 'Test',
  });
  assert.ok(tHtml.includes('lang="hi"'));
  assert.ok(!tHtml.includes('<b>Cue</b>'));
  assert.ok(tHtml.includes('&lt;b&gt;Cue&lt;/b&gt;'));
});

console.log(`\nALL ${passed} UNIT TESTS PASSED!`);
