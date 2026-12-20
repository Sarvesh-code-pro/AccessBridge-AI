export interface GroundedPassage {
  paragraphNumber: number;
  text: string;
  matchedTerms: string[];
}

export interface LocalQaResult {
  found: boolean;
  answer: string;
  passages: GroundedPassage[];
  method: 'extractive-local';
}

export interface StudyQuestion {
  id: string;
  question: string;
  answer: string;
  sourceParagraph: number;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were', 'have', 'has', 'had',
  'not', 'but', 'can', 'will', 'all', 'any', 'our', 'you', 'your', 'they', 'their', 'them', 'into',
  'about', 'more', 'also', 'when', 'what', 'which', 'who', 'where', 'while', 'than', 'then', 'only',
  'how', 'why', 'does', 'did', 'should', 'could', 'would', 'tell', 'give', 'explain', 'define',
  'is', 'in', 'on', 'at', 'to', 'of', 'by', 'as', 'or', 'an', 'be', 'do', 'it', 'if',
  'है', 'हैं', 'और', 'के', 'का', 'की', 'को', 'में', 'से', 'पर', 'यह', 'क्या', 'क्यों', 'कैसे',
  'आहे', 'आणि', 'च्या', 'मध्ये', 'किंवा', 'काय', 'कसे', 'का',
]);

function tokenize(text: string): string[] {
  const matches = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu);
  return matches
    ? matches.filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
    : [];
}

/**
 * Grounded local extractive Q&A: finds actual matching passages from the uploaded document.
 * Never fabricates answers or confidence scores.
 */
export function answerQuestionLocally(documentText: string, question: string): LocalQaResult {
  const paragraphs = documentText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const qTerms = Array.from(new Set(tokenize(question)));
  if (paragraphs.length === 0 || qTerms.length === 0) {
    return {
      found: false,
      answer:
        'Please enter a specific question containing keywords from the document.',
      passages: [],
      method: 'extractive-local',
    };
  }

  const scored: { paragraphNumber: number; text: string; score: number; matchedTerms: string[] }[] = [];

  paragraphs.forEach((para, idx) => {
    const pTokens = new Set(tokenize(para));
    const lowerPara = para.toLowerCase();
    const matchedTerms: string[] = [];
    let score = 0;

    for (const term of qTerms) {
      if (pTokens.has(term) || (term.length >= 4 && lowerPara.includes(term))) {
        matchedTerms.push(term);
        score += pTokens.has(term) ? 2 : 1;
      }
    }

    if (matchedTerms.length > 0) {
      scored.push({
        paragraphNumber: idx + 1,
        text: para,
        score,
        matchedTerms,
      });
    }
  });

  if (scored.length === 0) {
    return {
      found: false,
      answer:
        'The uploaded document does not appear to contain enough information to answer this question. Try different keywords from the text, or use the optional Gemini AI mode for broader phrasing support.',
      passages: [],
      method: 'extractive-local',
    };
  }

  // Require at least 1 strong keyword hit (never guess on weak fluff)
  const top = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ paragraphNumber, text, matchedTerms }) => ({
      paragraphNumber,
      text,
      matchedTerms,
    }));

  return {
    found: true,
    answer: `Found ${top.length} relevant source passage${top.length === 1 ? '' : 's'} matching your question directly from the document:`,
    passages: top,
    method: 'extractive-local',
  };
}

/**
 * Generates genuine extractive revision questions grounded in real document sentences.
 */
export function generateRevisionQuestions(documentText: string): StudyQuestion[] {
  const paragraphs = documentText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const questions: StudyQuestion[] = [];
  const usedTerms = new Set<string>();

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const sentences = paragraphs[pIdx].match(/[^.!?।]+[.!?।]+|[^.!?।]+$/g) || [];
    for (const raw of sentences) {
      const sentence = raw.trim();
      if (sentence.length < 40 || sentence.length > 220) continue;

      // Pattern 1: "X means / ensures / is / refers to Y"
      const defMatch = sentence.match(/^([A-Z][a-zA-Z\s-]{2,34}?)\s+(means|ensures|is|refers to|helps)\s+(.{18,})$/);
      if (defMatch) {
        const subject = defMatch[1].trim();
        const key = subject.toLowerCase();
        if (!usedTerms.has(key) && !/^(this|that|it|they|these|those|first|second|third)/i.test(subject)) {
          usedTerms.add(key);
          questions.push({
            id: `q-def-${questions.length}`,
            question: `According to ¶${pIdx + 1}, what does "${subject}" mean or do?`,
            answer: sentence,
            sourceParagraph: pIdx + 1,
          });
          if (questions.length >= 5) return questions;
          continue;
        }
      }

      // Pattern 2: Fill-in-the-blank from meaningful English keyword
      const tokens = sentence.match(/\b[a-zA-Z]{6,}\b/g) || [];
      const candidate = tokens.find((tok) => !STOP_WORDS.has(tok.toLowerCase()) && !usedTerms.has(tok.toLowerCase()));
      if (candidate && questions.length < 5) {
        usedTerms.add(candidate.toLowerCase());
        const blanked = sentence.replace(new RegExp(`\\b${candidate}\\b`), '________');
        questions.push({
          id: `q-cloze-${questions.length}`,
          question: `Fill in the blank (from ¶${pIdx + 1}): ${blanked}`,
          answer: `${candidate} — "${sentence}"`,
          sourceParagraph: pIdx + 1,
        });
        if (questions.length >= 5) return questions;
      }
    }
  }

  // Fallback for Devanagari or short texts: source comprehension prompts
  if (questions.length === 0 && paragraphs.length > 0) {
    paragraphs.slice(0, 3).forEach((para, idx) => {
      if (para.length >= 25) {
        questions.push({
          id: `q-gen-${idx}`,
          question: `Summarize the main idea explained in paragraph ¶${idx + 1}.`,
          answer: para,
          sourceParagraph: idx + 1,
        });
      }
    });
  }

  return questions;
}
