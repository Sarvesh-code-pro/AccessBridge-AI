export interface TextIntelligenceReport {
  wordCount: number;
  sentenceCount: number;
  readingMinutes: number;
  avgWordsPerSentence: number;
  readabilityLabel: string;
  readabilityScore: number; // 0-100 ease proxy
  gradeLevel: string;
  summaryBullets: string[];
  keywords: { word: string; count: number }[];
  actionLines: string[];
}

const STOP_WORDS = new Set([
  // English
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were', 'have', 'has', 'had',
  'not', 'but', 'can', 'will', 'all', 'any', 'our', 'you', 'your', 'they', 'their', 'them', 'into',
  'about', 'more', 'also', 'when', 'what', 'which', 'who', 'where', 'while', 'than', 'then', 'only',
  'such', 'been', 'being', 'does', 'did', 'some', 'very', 'just', 'like', 'over', 'most', 'each',
  'both', 'must', 'should', 'could', 'would', 'make', 'made', 'using', 'used', 'there', 'here', 'these',
  'those', 'its', 'via', 'per', 'may', 'own', 'between', 'across', 'through', 'other',
  // Hindi / Marathi common stopwords
  'है', 'हैं', 'और', 'के', 'का', 'की', 'को', 'में', 'से', 'पर', 'यह', 'वह', 'भी', 'तो', 'ही',
  'कर', 'करने', 'जाता', 'होता', 'लिए', 'साथ', 'नहीं', 'या', 'कि', 'जो', 'इस', 'उस', 'अपने',
  'आहे', 'आणि', 'च्या', 'मध्ये', 'किंवा', 'त्या', 'या', 'ही', 'हे', 'ते', 'पण', 'तर', 'वरून',
  'असते', 'करून', 'होते', 'असे', 'नाही', 'सर्व', 'एका', 'होतात', 'असतात',
]);

function countEnglishSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const matches = trimmed.match(/[aeiouy]{1,2}/g);
  return matches ? Math.max(1, matches.length) : 1;
}

export function splitReadableSentences(text: string): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const parts = cleaned.match(/[^.!?।]+[.!?।]+|[^.!?।]+$/g);
  return parts ? parts.map((s) => s.trim()).filter((s) => s.length > 1) : [cleaned];
}

/**
 * Tokenize words safely across Latin and Devanagari scripts.
 */
function tokenizeWords(text: string): string[] {
  const matches = text.toLowerCase().match(/[\p{L}\p{M}\p{N}'-]+/gu);
  return matches ? matches.filter((w) => w.length >= 2) : [];
}

/**
 * 100% deterministic, zero-API extractive summarizer, keyword extractor,
 * and readability analyzer supporting English, Hindi, and Marathi.
 */
export function analyzeTextIntelligence(text: string): TextIntelligenceReport {
  const trimmed = text.trim();
  if (!trimmed) {
    return {
      wordCount: 0,
      sentenceCount: 0,
      readingMinutes: 0,
      avgWordsPerSentence: 0,
      readabilityLabel: 'No content',
      readabilityScore: 0,
      gradeLevel: '—',
      summaryBullets: [],
      keywords: [],
      actionLines: [],
    };
  }

  const sentences = splitReadableSentences(trimmed);
  const words = tokenizeWords(trimmed);
  const wordCount = words.length;
  const sentenceCount = Math.max(1, sentences.length);
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 180));
  const avgWordsPerSentence = Number((wordCount / sentenceCount).toFixed(1));

  // Frequency map excluding stop words
  const freq = new Map<string, number>();
  for (const w of words) {
    const clean = w.replace(/^['-]+|['-]+$/g, '');
    if (clean.length < 3 || /^\d+$/.test(clean) || STOP_WORDS.has(clean)) continue;
    freq.set(clean, (freq.get(clean) || 0) + 1);
  }

  const keywords = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([word, count]) => ({ word, count }));

  // Detect whether text is primarily ASCII/English for Flesch score
  const latinChars = (trimmed.match(/[A-Za-z]/g) || []).length;
  const isPrimarilyLatin = latinChars > trimmed.length * 0.35;

  let readabilityScore = 65;
  let readabilityLabel = 'Moderate';
  let gradeLevel = 'Grades 8–10';

  if (isPrimarilyLatin && wordCount > 0) {
    const totalSyllables = words.reduce((acc, w) => acc + countEnglishSyllables(w), 0);
    const fkEase = 206.835 - 1.015 * (wordCount / sentenceCount) - 84.6 * (totalSyllables / wordCount);
    readabilityScore = Math.max(0, Math.min(100, Math.round(fkEase)));

    const fkGrade = 0.39 * (wordCount / sentenceCount) + 11.8 * (totalSyllables / wordCount) - 15.59;
    const clampedGrade = Math.max(1, Math.min(16, Math.round(fkGrade)));
    gradeLevel = clampedGrade >= 13 ? 'College / Academic' : `Grade ${clampedGrade}`;
  } else {
    // Devanagari / multilingual proxy based on sentence length
    readabilityScore = Math.max(15, Math.min(95, Math.round(105 - avgWordsPerSentence * 3)));
    gradeLevel = avgWordsPerSentence <= 11 ? 'Easy / School' : avgWordsPerSentence <= 18 ? 'Standard' : 'Detailed';
  }

  readabilityLabel =
    readabilityScore >= 75
      ? 'Very Easy to Read'
      : readabilityScore >= 60
        ? 'Plain & Clear'
        : readabilityScore >= 40
          ? 'Moderately Complex'
          : 'Dense / Academic';

  // Extractive sentence scoring (keyword density + positional boost + length preference)
  const scored = sentences.map((sentence, idx) => {
    const sWords = tokenizeWords(sentence);
    if (sWords.length < 4) return { sentence, idx, score: -1 };
    let score = 0;
    for (const w of sWords) {
      if (!STOP_WORDS.has(w)) {
        score += freq.get(w) || 0;
      }
    }
    score = score / Math.sqrt(sWords.length);
    if (idx === 0) score *= 1.15;
    if (sWords.length >= 8 && sWords.length <= 28) score *= 1.15;
    if (/note:|date:|time:|deadline:|important:|key |first,|second,|third,/i.test(sentence)) {
      score *= 1.25;
    }
    return { sentence, idx, score };
  });

  const targetCount = Math.min(4, Math.max(2, Math.ceil(sentences.length / 4)));
  const summaryBullets = scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, targetCount)
    .sort((a, b) => a.idx - b.idx)
    .map((s) => s.sentence);

  // Action / important detail lines (dates, times, instructions, reminders)
  const actionLines = sentences
    .filter((s) =>
      /\b(date|time|am|pm|submit|deadline|contact|hall|room|must|should|important|step|click|upload|note|दिनांक|समय|टीप|तारीख|संपर्क)\b/i.test(
        s
      )
    )
    .slice(0, 4);

  return {
    wordCount,
    sentenceCount: sentences.length,
    readingMinutes,
    avgWordsPerSentence,
    readabilityLabel,
    readabilityScore,
    gradeLevel,
    summaryBullets: summaryBullets.length > 0 ? summaryBullets : sentences.slice(0, 2),
    keywords,
    actionLines,
  };
}
