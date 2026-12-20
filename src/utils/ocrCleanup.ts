export interface OcrWordLike {
  text: string;
  confidence: number;
}

export interface OcrLineLike {
  text: string;
  confidence: number;
  words?: OcrWordLike[];
}

export interface CleanedOcrResult {
  text: string;
  lines: string[];
  keptCount: number;
  droppedCount: number;
  avgConfidence: number;
}

function isReadableLine(rawLine: string, confidence: number): boolean {
  const line = rawLine.trim();
  if (!line || line.length < 3) return false;

  // Reject pure symbols, dashes, pipes, brackets, currency noise (include \p{M} for Devanagari matras!)
  const letterOrDigit = line.match(/[\p{L}\p{M}\p{N}]/gu) || [];
  const totalNonSpace = line.replace(/\s+/g, '').length;
  if (letterOrDigit.length < 2 || totalNonSpace === 0) return false;

  const effectiveRatio = letterOrDigit.length / totalNonSpace;
  if (effectiveRatio < 0.62) return false;

  // Reject lines with heavy OCR icon-garbage punctuation
  const junkSymbols = (line.match(/[|{}\\<>»«©®£¥§¤~`^=]/g) || []).length;
  if (junkSymbols >= 2) return false;
  if (junkSymbols === 1 && letterOrDigit.length < 10) return false;

  // Reject tiny 1-2 short nonsense tokens with low/medium confidence (e.g. "Ly |", "fo =", "Ned ya) =")
  const words = line.split(/\s+/).filter(Boolean);
  const realWords = words.filter((w) => /[\p{L}\p{M}]{3,}/u.test(w));

  // Reject phone status-bar noise like "10:48 Pa » Na 83%m" (time mixed with junk/% and no real words)
  if (
    /\b\d{1,2}:\d{2}\b/.test(line) &&
    realWords.length === 0 &&
    (junkSymbols > 0 || /%/.test(line))
  ) {
    return false;
  }

  // Reject tiny parenthetical icon fragments like "cos (ER)", "so)", "Ned ya)" even at higher confidence
  const openParens = (line.match(/\(/g) || []).length;
  const closeParens = (line.match(/\)/g) || []).length;
  if (words.length <= 2 && letterOrDigit.length <= 7) {
    if (openParens !== closeParens && realWords.length <= 1) return false;
    if (openParens > 0 && closeParens > 0 && realWords.length <= 1 && letterOrDigit.length <= 6) {
      return false;
    }
  }

  if (confidence > 0 && confidence < 52 && realWords.length < 2) {
    return false;
  }
  if (confidence > 0 && confidence < 38) {
    return false;
  }
  // Reject lone random fragment like "(64", "@@ on", "a 83%m"
  if (realWords.length === 0 && !/\b\d{1,2}:\d{2}\b|\b\d{4}\b|@/.test(line)) {
    return false;
  }
  if (words.length <= 2 && letterOrDigit.length <= 4 && confidence < 78) {
    return false;
  }

  return true;
}

function sanitizeLineEdges(line: string): string {
  return line
    // Remove leading detached noise symbols / stray icon characters
    .replace(/^[\s|»«•·+*~`^=\\/{}()[\]"“”'`]+/, '')
    // Remove stray leading "+4 " / "4 " / "@ " icon artifacts detached before a capital letter
    .replace(/^(?:@\s+|\d{1,2}\s+(?=[A-Z]))/, '')
    // Remove trailing detached noise symbols
    .replace(/[\s|»«~`^=\\/{}£¥]+$/, '')
    // Collapse multiple spaces
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Clean raw Tesseract.js output using real line confidence and character quality.
 * Safe for English, Hindi, and Marathi (Devanagari Unicode preserved).
 */
export function cleanOcrData(data: {
  text?: string;
  confidence?: number;
  lines?: OcrLineLike[];
}): CleanedOcrResult {
  const sourceLines: OcrLineLike[] =
    Array.isArray(data.lines) && data.lines.length > 0
      ? data.lines
      : (data.text || '')
          .split(/\r?\n/)
          .map((t) => ({ text: t, confidence: data.confidence ?? 60 }));

  const kept: string[] = [];
  const confidences: number[] = [];
  const seen = new Set<string>();
  let droppedCount = 0;

  for (const raw of sourceLines) {
    const cleaned = sanitizeLineEdges(raw.text || '');
    const conf = typeof raw.confidence === 'number' ? raw.confidence : 60;

    if (!isReadableLine(cleaned, conf)) {
      if ((raw.text || '').trim()) droppedCount++;
      continue;
    }

    const dedupeKey = cleaned.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    if (dedupeKey.length >= 4 && seen.has(dedupeKey)) {
      continue;
    }
    if (dedupeKey.length >= 4) seen.add(dedupeKey);

    kept.push(cleaned);
    confidences.push(conf);
  }

  const avgConfidence =
    confidences.length > 0
      ? Math.round(confidences.reduce((a, b) => a + b, 0) / confidences.length)
      : 0;

  return {
    text: kept.join('\n').trim(),
    lines: kept,
    keptCount: kept.length,
    droppedCount,
    avgConfidence,
  };
}

/**
 * Merge normal + inverted OCR passes (for dark screenshots with mixed text polarity),
 * preserving clean unique readable lines from whichever pass read them accurately.
 */
export function mergeOcrPasses(primary: CleanedOcrResult, secondary: CleanedOcrResult): CleanedOcrResult {
  const combined: string[] = [];
  const seen = new Set<string>();

  const addLines = (lines: string[]) => {
    for (const line of lines) {
      const key = line.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      if (!key || key.length < 3) continue;
      // Skip near-exact duplicate substrings
      if (seen.has(key)) continue;
      let duplicateOfExisting = false;
      for (const prevKey of seen) {
        if (prevKey.length >= 8 && key.length >= 8 && (prevKey.includes(key) || key.includes(prevKey))) {
          duplicateOfExisting = true;
          break;
        }
      }
      if (duplicateOfExisting) continue;
      seen.add(key);
      combined.push(line);
    }
  };

  // Prioritize whichever pass had higher average confidence & line count
  const first =
    primary.avgConfidence * Math.sqrt(Math.max(1, primary.keptCount)) >=
    secondary.avgConfidence * Math.sqrt(Math.max(1, secondary.keptCount))
      ? primary
      : secondary;
  const second = first === primary ? secondary : primary;

  addLines(first.lines);
  addLines(second.lines);

  return {
    text: combined.join('\n').trim(),
    lines: combined,
    keptCount: combined.length,
    droppedCount: primary.droppedCount + secondary.droppedCount,
    avgConfidence: Math.max(primary.avgConfidence, secondary.avgConfidence),
  };
}

/**
 * Strip stuttering repeated phrases commonly generated by small vit-gpt2 models,
 * e.g. "a collage of a collage of a woman's face" -> "A collage of a woman's face".
 */
export function cleanCaptionText(raw: string): string {
  let text = (raw || '').trim().replace(/\s+/g, ' ');
  if (!text) return '';

  // Remove repeated 2-4 word consecutive phrases (up to 3 passes)
  for (let pass = 0; pass < 3; pass++) {
    text = text.replace(/\b((?:\w+\s+){1,3}\w+)\s+\1\b/gi, '$1');
  }
  // Remove repeated single words like "a a" or "the the"
  text = text.replace(/\b(\w+)\s+\1\b/gi, '$1');

  // Remove trailing incomplete punctuation glitches
  text = text.replace(/[,;:\s]+$/, '').trim();
  if (!text) return '';

  return text.charAt(0).toUpperCase() + text.slice(1);
}
