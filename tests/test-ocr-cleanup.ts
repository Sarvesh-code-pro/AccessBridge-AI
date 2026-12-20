import assert from 'node:assert/strict';
import { cleanCaptionText, cleanOcrData } from '../src/utils/ocrCleanup';

// Exact raw lines from the user's screenshot!
const rawScreenshotLines = [
  { text: '10:48 Pa » Na 83%m', confidence: 42 },
  { text: 'Ly |', confidence: 31 },
  { text: 'tH { |', confidence: 28 },
  { text: '14 = !', confidence: 35 },
  { text: 'fo =', confidence: 30 },
  { text: '- | -', confidence: 20 },
  { text: '--', confidence: 15 },
  { text: '“Ganesh Chaturthi', confidence: 88 },
  { text: '(64', confidence: 40 },
  { text: '@ samarpan Infotech', confidence: 82 },
  { text: 'Happy Ganesh Chaturthi 2023', confidence: 94 },
  { text: '+4 On this auspicious occasion of Ganes See more', confidence: 79 },
  { text: 'Visit site', confidence: 92 },
  { text: 'More to explore', confidence: 91 },
  { text: '@@ on', confidence: 36 },
  { text: 'so) £', confidence: 25 },
  { text: 'Ned ya) =', confidence: 33 },
  { text: 'cos (ER)', confidence: 68 },
  { text: '10:48 Pa » Na 83%m', confidence: 72 },
  { text: 'Ned ya) =', confidence: 70 },
  { text: '10:30 Meeting Room 4', confidence: 85 },
  { text: 'Room 101 (East)', confidence: 86 },
  { text: 'कॅम्पस सूचना पोस्टर', confidence: 85 },
];

const res = cleanOcrData({ lines: rawScreenshotLines });
console.log('--- CLEANED OCR OUTPUT ---');
console.log(res.text);
console.log(`Kept: ${res.keptCount} | Dropped: ${res.droppedCount} | Avg Conf: ${res.avgConfidence}%`);

assert.ok(!res.text.includes('Ly |'));
assert.ok(!res.text.includes('tH {'));
assert.ok(!res.text.includes('14 = !'));
assert.ok(!res.text.includes('fo ='));
assert.ok(!res.text.includes('so) £'));
assert.ok(!res.text.includes('Ned ya'));
assert.ok(!res.text.includes('cos (ER)'));
assert.ok(!res.text.includes('10:48'));
assert.ok(!res.text.includes('@@ on'));
assert.ok(res.text.includes('Ganesh Chaturthi'));
assert.ok(res.text.includes('Happy Ganesh Chaturthi 2023'));
assert.ok(res.text.includes('Visit site'));
assert.ok(res.text.includes('More to explore'));
assert.ok(res.text.includes('10:30 Meeting Room 4'), 'Valid time + words must be preserved!');
assert.ok(res.text.includes('Room 101 (East)'), 'Valid parenthetical label must be preserved!');
assert.ok(res.text.includes('कॅम्पस सूचना पोस्टर'), 'Devanagari must be preserved!');

const fixedCap = cleanCaptionText("a collage of a collage of a woman's face and a clock.");
console.log('\n--- CLEANED CAPTION ---');
console.log(fixedCap);
assert.equal(fixedCap, "A collage of a woman's face and a clock.");

console.log('\nALL CLEANUP REGRESSION TESTS PASSED!');
