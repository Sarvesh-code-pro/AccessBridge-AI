import type { FlashcardItem, GroundedCollectionQuestion } from './learningPackage';

export type DifficultyLevel = 'easy' | 'medium' | 'hard';

export interface AdaptiveStudyCard {
  id: string;
  topic: string;
  difficulty: DifficultyLevel;
  prompt: string;
  answer: string;
  sourceFile: string;
  sourceParagraph: number;
}

export interface CardMasteryState {
  cardId: string;
  topic: string;
  attempts: number;
  correct: number;
  streak: number;
  easeFactor: number; // SM-2 ease (1.3 .. 2.8)
  intervalDays: number;
  nextReviewAt: number;
  lastResult: 'again' | 'good' | 'easy';
  lastReviewedAt: number;
}

export interface StudyProgressStore {
  version: 1;
  updatedAt: number;
  totalReviews: number;
  totalCorrect: number;
  cards: Record<string, CardMasteryState>;
}

const PROGRESS_KEY = 'accessbridge_study_progress_v1';

export function createEmptyProgress(): StudyProgressStore {
  return {
    version: 1,
    updatedAt: Date.now(),
    totalReviews: 0,
    totalCorrect: 0,
    cards: {},
  };
}

export function loadStudyProgress(): StudyProgressStore {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return createEmptyProgress();
    const parsed = JSON.parse(raw) as StudyProgressStore;
    if (parsed && parsed.version === 1 && parsed.cards && typeof parsed.cards === 'object') {
      return parsed;
    }
  } catch {
    // ignore corrupted storage
  }
  return createEmptyProgress();
}

export function saveStudyProgress(store: StudyProgressStore): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ ...store, updatedAt: Date.now() }));
  } catch {
    // ignore quota errors
  }
}

export function resetStudyProgress(): StudyProgressStore {
  try {
    localStorage.removeItem(PROGRESS_KEY);
  } catch {
    // ignore
  }
  return createEmptyProgress();
}

function inferTopicFromText(text: string): string {
  const stop = new Set([
    'according', 'blank', 'fill', 'what', 'does', 'mean', 'summarize', 'main', 'idea',
    'explained', 'paragraph', 'from', 'this', 'that', 'with', 'into', 'have', 'your',
    'about', 'more', 'also', 'when', 'where', 'while', 'they', 'their', 'them', 'used',
    'using', 'helps', 'help', 'makes', 'make', 'every', 'most', 'very',
    'sample', 'guide', 'document', 'notes', 'files', 'source', 'study',
  ]);
  const tokens = (text.toLowerCase().match(/[\p{L}\p{M}]{5,}/gu) || []).filter(
    (t) => !stop.has(t)
  );
  const pick = tokens[0] || 'general';
  return /[^\u0000-\u007F]/.test(pick) ? pick : pick.charAt(0).toUpperCase() + pick.slice(1);
}

function inferDifficulty(prompt: string, answer: string): DifficultyLevel {
  if (/fill in the blank|________/i.test(prompt) || answer.length < 90) return 'easy';
  if (/compare|summarize|explain why|according to/i.test(prompt) || answer.length > 165) return 'hard';
  return 'medium';
}

export function buildAdaptiveCards(
  questions: GroundedCollectionQuestion[],
  flashcards: FlashcardItem[]
): AdaptiveStudyCard[] {
  const out: AdaptiveStudyCard[] = [];
  const seenPrompts = new Set<string>();

  for (const q of questions) {
    const key = q.question.toLowerCase().slice(0, 64);
    if (seenPrompts.has(key)) continue;
    seenPrompts.add(key);
    out.push({
      id: `sc-q-${q.id}`,
      topic: inferTopicFromText(`${q.question} ${q.answer}`),
      difficulty: inferDifficulty(q.question, q.answer),
      prompt: q.question,
      answer: q.answer,
      sourceFile: q.sourceFile,
      sourceParagraph: q.sourceParagraph,
    });
  }

  for (const fc of flashcards) {
    const key = fc.front.toLowerCase().slice(0, 64);
    if (seenPrompts.has(key)) continue;
    seenPrompts.add(key);
    out.push({
      id: `sc-f-${fc.id}`,
      topic: inferTopicFromText(`${fc.front} ${fc.back}`),
      difficulty: inferDifficulty(fc.front, fc.back),
      prompt: fc.front,
      answer: fc.back,
      sourceFile: fc.sourceFile,
      sourceParagraph: fc.sourceParagraph,
    });
  }

  return out;
}

/**
 * SM-2-inspired spaced-repetition update. Pure deterministic math — zero fake AI.
 * rating: 'again' (missed / weak), 'good' (recalled), 'easy' (instant recall)
 */
export function recordCardReview(
  store: StudyProgressStore,
  card: AdaptiveStudyCard,
  rating: 'again' | 'good' | 'easy',
  now = Date.now()
): StudyProgressStore {
  const prev = store.cards[card.id];
  const attempts = (prev?.attempts || 0) + 1;
  const isCorrect = rating !== 'again';
  const correct = (prev?.correct || 0) + (isCorrect ? 1 : 0);
  const streak = isCorrect ? (prev?.streak || 0) + 1 : 0;

  let ease = prev?.easeFactor ?? 2.5;
  let intervalDays = prev?.intervalDays ?? 0;

  if (rating === 'again') {
    ease = Math.max(1.3, Number((ease - 0.2).toFixed(2)));
    intervalDays = 0; // review again immediately in session
  } else if (rating === 'good') {
    ease = Math.max(1.3, Math.min(2.8, Number((ease + 0.02).toFixed(2))));
    intervalDays = intervalDays === 0 ? 1 : Math.round(intervalDays * ease);
  } else {
    ease = Math.max(1.3, Math.min(2.8, Number((ease + 0.15).toFixed(2))));
    intervalDays = intervalDays === 0 ? 3 : Math.max(3, Math.round(intervalDays * ease * 1.3));
  }

  const nextReviewAt = now + intervalDays * 24 * 60 * 60 * 1000;
  const updatedCard: CardMasteryState = {
    cardId: card.id,
    topic: card.topic,
    attempts,
    correct,
    streak,
    easeFactor: ease,
    intervalDays,
    nextReviewAt,
    lastResult: rating,
    lastReviewedAt: now,
  };

  return {
    version: 1,
    updatedAt: now,
    totalReviews: store.totalReviews + 1,
    totalCorrect: store.totalCorrect + (isCorrect ? 1 : 0),
    cards: {
      ...store.cards,
      [card.id]: updatedCard,
    },
  };
}

export interface TopicMasterySummary {
  topic: string;
  attempts: number;
  correct: number;
  accuracyPercent: number;
  status: 'weak' | 'learning' | 'strong' | 'new';
}

export function computeTopicMastery(
  cards: AdaptiveStudyCard[],
  store: StudyProgressStore
): TopicMasterySummary[] {
  const map = new Map<string, { attempts: number; correct: number; missedLast: boolean }>();
  for (const c of cards) {
    if (!map.has(c.topic)) map.set(c.topic, { attempts: 0, correct: 0, missedLast: false });
    const st = store.cards[c.id];
    if (st) {
      const entry = map.get(c.topic)!;
      entry.attempts += st.attempts;
      entry.correct += st.correct;
      if (st.lastResult === 'again') entry.missedLast = true;
    }
  }

  return Array.from(map.entries())
    .map(([topic, val]) => {
      const accuracyPercent = val.attempts > 0 ? Math.round((val.correct / val.attempts) * 100) : 0;
      const status: TopicMasterySummary['status'] =
        val.attempts === 0
          ? 'new'
          : accuracyPercent < 60 || val.missedLast
            ? 'weak'
            : accuracyPercent >= 80
              ? 'strong'
              : 'learning';
      return { topic, attempts: val.attempts, correct: val.correct, accuracyPercent, status };
    })
    .sort((a, b) => {
      const rank = { weak: 0, learning: 1, new: 2, strong: 3 };
      return rank[a.status] - rank[b.status] || a.accuracyPercent - b.accuracyPercent;
    });
}

/**
 * Selects the next best card: prioritizes missed/due weak cards first, then matches
 * adaptive difficulty target based on overall recent accuracy.
 */
export function selectNextAdaptiveCard(
  cards: AdaptiveStudyCard[],
  store: StudyProgressStore,
  now = Date.now(),
  excludeCardId?: string
): { card: AdaptiveStudyCard; reason: string; targetDifficulty: DifficultyLevel } | null {
  if (cards.length === 0) return null;
  const pool = cards.length > 1 && excludeCardId ? cards.filter((c) => c.id !== excludeCardId) : cards;

  const recentAcc =
    store.totalReviews > 0 ? store.totalCorrect / store.totalReviews : 0.5;
  const targetDifficulty: DifficultyLevel =
    recentAcc >= 0.8 ? 'hard' : recentAcc < 0.55 ? 'easy' : 'medium';

  // 1. Weak or missed cards due immediately
  const weakDue = pool.find((c) => {
    const st = store.cards[c.id];
    return st && (st.lastResult === 'again' || st.nextReviewAt <= now) && st.correct / Math.max(1, st.attempts) < 0.7;
  });
  if (weakDue) {
    return {
      card: weakDue,
      reason: `Prioritized weak concept ("${weakDue.topic}") for immediate reinforcement`,
      targetDifficulty,
    };
  }

  // 2. Unseen card matching adaptive target difficulty
  const unseenMatch = pool.find((c) => !store.cards[c.id] && c.difficulty === targetDifficulty);
  if (unseenMatch) {
    return {
      card: unseenMatch,
      reason: `Adaptive ${targetDifficulty} card selected based on your ${Math.round(recentAcc * 100)}% accuracy`,
      targetDifficulty,
    };
  }

  // 3. Any unseen card
  const anyUnseen = pool.find((c) => !store.cards[c.id]);
  if (anyUnseen) {
    return {
      card: anyUnseen,
      reason: `New source-grounded card from "${anyUnseen.sourceFile}"`,
      targetDifficulty,
    };
  }

  // 4. Oldest reviewed card
  const sorted = [...pool].sort(
    (a, b) => (store.cards[a.id]?.nextReviewAt || 0) - (store.cards[b.id]?.nextReviewAt || 0)
  );
  return {
    card: sorted[0],
    reason: `Scheduled spaced-repetition review for "${sorted[0].topic}"`,
    targetDifficulty,
  };
}
