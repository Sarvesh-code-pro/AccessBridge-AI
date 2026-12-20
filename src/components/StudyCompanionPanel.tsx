import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Download,
  Eye,
  GraduationCap,
  MessageSquare,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import type { FlashcardItem, GroundedCollectionQuestion } from '../utils/learningPackage';
import {
  buildAdaptiveCards,
  computeTopicMastery,
  loadStudyProgress,
  recordCardReview,
  resetStudyProgress,
  saveStudyProgress,
  selectNextAdaptiveCard,
  type StudyProgressStore,
} from '../utils/studyCompanion';
import { downloadTextFile } from '../utils/subtitleFormat';

interface StudyCompanionPanelProps {
  questions: GroundedCollectionQuestion[];
  flashcards: FlashcardItem[];
  language: 'en' | 'hi' | 'mr';
  onSpeak?: (text: string, title?: string) => void;
  onAskCopilot?: (prompt: string) => void;
  onWeakTopicsChange?: (topics: string[]) => void;
}

const LABELS = {
  en: {
    title: 'Adaptive AI Study Companion',
    reveal: 'Show Answer & Source',
    again: 'Needs Practice (1)',
    good: 'Got It (2)',
    easy: 'Easy (3)',
    weakHeading: 'Weak Concepts to Reinforce',
    masteryHeading: 'Topic Mastery',
    note: 'Interface labels match your chosen language. Source questions remain in their original document language unless translated externally with consent.',
  },
  hi: {
    title: 'अनुकूली AI अध्ययन साथी',
    reveal: 'उत्तर और स्रोत दिखाएँ',
    again: 'अभ्यास चाहिए (1)',
    good: 'समझ आया (2)',
    easy: 'आसान (3)',
    weakHeading: 'कमज़ोर विषय (पहले अभ्यास करें)',
    masteryHeading: 'विषय निपुणता',
    note: 'शीर्षक हिंदी में हैं। मूल प्रश्न और उत्तर दस्तावेज़ की मूल भाषा में रहते हैं।',
  },
  mr: {
    title: 'अनुकूल AI अभ्यास सहकारी',
    reveal: 'उत्तर आणि स्रोत पहा',
    again: 'सराव आवश्यक (1)',
    good: 'समजले (2)',
    easy: 'सोपे (3)',
    weakHeading: 'कमकुवत संकल्पना (आधी उजळणी करा)',
    masteryHeading: 'विषय प्रावीण्य',
    note: 'शीर्षके मराठीत आहेत. मूळ प्रश्न व उत्तरे दस्तऐवजाच्या मूळ भाषेतच राहतात.',
  },
};

export const StudyCompanionPanel: React.FC<StudyCompanionPanelProps> = ({
  questions,
  flashcards,
  language,
  onSpeak,
  onAskCopilot,
  onWeakTopicsChange,
}) => {
  const L = LABELS[language];
  const [store, setStore] = useState<StudyProgressStore>(() => loadStudyProgress());
  const [revealed, setRevealed] = useState(false);
  const [lastCardId, setLastCardId] = useState<string | undefined>(undefined);
  const [feedback, setFeedback] = useState('');

  const cards = useMemo(() => buildAdaptiveCards(questions, flashcards), [questions, flashcards]);
  const mastery = useMemo(() => computeTopicMastery(cards, store), [cards, store]);
  const weakTopics = useMemo(
    () => mastery.filter((m) => m.status === 'weak').map((m) => m.topic),
    [mastery]
  );

  const selection = useMemo(
    () => selectNextAdaptiveCard(cards, store, Date.now(), lastCardId),
    [cards, store, lastCardId]
  );

  const handleRate = (rating: 'again' | 'good' | 'easy') => {
    if (!selection) return;
    const next = recordCardReview(store, selection.card, rating);
    setStore(next);
    saveStudyProgress(next);
    setRevealed(false);
    setLastCardId(selection.card.id);
    const updatedMastery = computeTopicMastery(cards, next);
    const topicNow = updatedMastery.find((m) => m.topic === selection.card.topic);
    onWeakTopicsChange?.(updatedMastery.filter((m) => m.status === 'weak').map((m) => m.topic));
    setFeedback(
      rating === 'again'
        ? `Marked "${selection.card.topic}" for immediate practice (accuracy: ${topicNow?.accuracyPercent ?? 0}%).`
        : `Great! Updated "${selection.card.topic}" mastery to ${topicNow?.accuracyPercent ?? 0}% (${rating}).`
    );
  };

  if (cards.length === 0) {
    return (
      <section className="ab-card rounded-2xl p-6 text-center">
        <GraduationCap className="mx-auto mb-2 h-8 w-8 text-accent opacity-75" aria-hidden="true" />
        <h2 className="font-display text-lg font-extrabold text-ink">{L.title}</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-ink-secondary">
          Run <strong>Multi-File Learning Package</strong> (or click <strong>Load 4-File Demo Pack</strong>) to launch an adaptive spaced-repetition session with mastery tracking and weak-concept detection.
        </p>
      </section>
    );
  }

  const overallAcc =
    store.totalReviews > 0 ? Math.round((store.totalCorrect / store.totalReviews) * 100) : 0;

  return (
    <div className="space-y-4">
      <section className="ab-card space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-ink">
              <Brain className="h-5 w-5 text-accent" aria-hidden="true" />
              <span>{L.title}</span>
            </h2>
            <p className="text-xs text-ink-secondary">
              {cards.length} source-grounded card(s) • {store.totalReviews} review(s) • Overall accuracy: <strong>{overallAcc}%</strong> • Target difficulty: <strong className="uppercase">{selection?.targetDifficulty || 'medium'}</strong>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                downloadTextFile('study-progress.json', JSON.stringify(store, null, 2), 'application/json');
              }}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-bold text-ink hover:bg-elevated"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const empty = resetStudyProgress();
                setStore(empty);
                setRevealed(false);
                setLastCardId(undefined);
                setFeedback('Reset all local study progress.');
                onWeakTopicsChange?.([]);
              }}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-bold text-danger hover:bg-danger-soft"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <p className="text-[11px] text-ink-muted">{L.note}</p>

        {feedback && (
          <div role="status" aria-live="polite" className="rounded-xl border border-accent bg-accent-soft px-3.5 py-2 text-xs font-semibold text-ink">
            {feedback}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-3">
          {/* Active Adaptive Card */}
          <div className="lg:col-span-2">
            {selection && (
              <div
                tabIndex={0}
                onKeyDown={(e) => {
                  if (!revealed && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    setRevealed(true);
                  } else if (revealed && e.key === '1') handleRate('again');
                  else if (revealed && e.key === '2') handleRate('good');
                  else if (revealed && e.key === '3') handleRate('easy');
                }}
                className="flex min-h-[280px] flex-col gap-4 rounded-2xl border-2 border-accent bg-surface p-5 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-accent px-2.5 py-0.5 font-bold uppercase text-accent-ink">
                      {selection.card.difficulty}
                    </span>
                    <span className="rounded-full border border-line bg-elevated px-2.5 py-0.5 font-bold text-ink">
                      Topic: {selection.card.topic}
                    </span>
                  </div>
                  <span className="font-semibold text-ink-muted">
                    [{selection.card.sourceFile} • ¶{selection.card.sourceParagraph}]
                  </span>
                </div>

                <p className="text-[11px] font-semibold text-accent">{selection.reason}</p>

                <p className="text-base font-bold leading-relaxed text-ink">
                  {selection.card.prompt}
                </p>

                {revealed ? (
                  <div className="space-y-3 rounded-xl border border-line bg-elevated p-4">
                    <p className="text-sm leading-relaxed text-ink">{selection.card.answer}</p>
                    <p className="text-[11px] text-ink-muted">
                      Grounded citation: [{selection.card.sourceFile} • ¶{selection.card.sourceParagraph}]
                    </p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRevealed(true)}
                    className="touch-target mt-auto inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-bold text-accent-ink hover:bg-accent-hover"
                  >
                    <Eye className="h-4 w-4" aria-hidden="true" />
                    <span>{L.reveal}</span>
                  </button>
                )}

                <div className="mt-auto flex flex-wrap items-center gap-2">
                  {revealed && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleRate('again')}
                        className="touch-target flex-1 rounded-xl border border-danger bg-danger-soft px-3 py-2.5 text-xs font-bold text-danger"
                      >
                        {L.again}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRate('good')}
                        className="touch-target flex-1 rounded-xl border border-warning bg-warning-soft px-3 py-2.5 text-xs font-bold text-warning"
                      >
                        {L.good}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRate('easy')}
                        className="touch-target flex-1 rounded-xl border border-success bg-success-soft px-3 py-2.5 text-xs font-bold text-success"
                      >
                        {L.easy}
                      </button>
                    </>
                  )}
                  {onSpeak && (
                    <button
                      type="button"
                      onClick={() =>
                        onSpeak(
                          revealed ? `${selection.card.prompt}. Answer: ${selection.card.answer}` : selection.card.prompt,
                          'Study Companion'
                        )
                      }
                      aria-label="Read card aloud"
                      className="touch-target rounded-xl border border-line bg-elevated px-3 py-2.5 text-xs font-bold text-ink hover:border-accent"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Mastery & Weak Concepts Sidebar */}
          <aside className="space-y-3 rounded-2xl border border-line bg-surface p-4">
            {weakTopics.length > 0 && (
              <div className="rounded-xl border border-danger bg-danger-soft p-3 text-xs">
                <h3 className="flex items-center gap-1.5 font-bold text-danger">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  <span>{L.weakHeading}</span>
                </h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {weakTopics.map((wt) => (
                    <span key={wt} className="rounded-full bg-surface px-2 py-0.5 font-bold text-danger">
                      {wt}
                    </span>
                  ))}
                </div>
                {onAskCopilot && (
                  <button
                    type="button"
                    onClick={() =>
                      onAskCopilot(`Help me understand my weak topics: ${weakTopics.join(', ')}.`)
                    }
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-accent underline"
                  >
                    <MessageSquare className="h-3 w-3" aria-hidden="true" />
                    <span>Ask Copilot to reinforce</span>
                  </button>
                )}
              </div>
            )}

            <div>
              <h3 className="mb-2 text-xs font-bold uppercase text-ink-muted">{L.masteryHeading}</h3>
              <ul className="max-h-64 space-y-2 overflow-auto text-xs">
                {mastery.map((m) => (
                  <li key={m.topic} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-bold text-ink">{m.topic}</span>
                      <span className="shrink-0 font-semibold text-ink-secondary">
                        {m.status === 'new' ? 'New' : `${m.accuracyPercent}%`}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                      <div
                        className={`h-full transition-all ${
                          m.status === 'weak'
                            ? 'bg-danger'
                            : m.status === 'strong'
                              ? 'bg-success'
                              : m.status === 'learning'
                                ? 'bg-warning'
                                : 'bg-line'
                        }`}
                        style={{ width: `${m.status === 'new' ? 12 : Math.max(8, m.accuracyPercent)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
              {mastery.every((m) => m.status === 'strong') && (
                <p className="mt-2 flex items-center gap-1 text-xs font-bold text-success">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> All topics currently strong!
                </p>
              )}
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
};
