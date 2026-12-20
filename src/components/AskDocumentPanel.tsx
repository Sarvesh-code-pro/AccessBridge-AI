import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Database,
  HelpCircle,
  Loader2,
  MessageSquareText,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  answerQuestionLocally,
  generateRevisionQuestions,
  type LocalQaResult,
} from '../utils/documentQa';
import {
  cancelActiveMlTasks,
  formatMlProgress,
  runLocalEmbeddings,
} from '../utils/mlClient';
import { askDocumentWithOptionalGemini } from '../utils/optionalGemini';
import {
  chunkDocumentParagraphs,
  deleteDocumentVectors,
  getDocumentVectors,
  hashDocumentText,
  listIndexedDocuments,
  rankHybridChunks,
  saveDocumentVectors,
  type HybridMatch,
  type IndexedDocMeta,
  type VectorChunk,
} from '../utils/vectorStore';
import { ProcessingDisclosure } from './ProcessingDisclosure';

interface AskDocumentPanelProps {
  documentTitle: string;
  documentText: string;
}

export const AskDocumentPanel: React.FC<AskDocumentPanelProps> = ({
  documentTitle,
  documentText,
}) => {
  const { settings, geminiApiKey, announce } = useAccessibility();
  const { speakText, showToast } = useWorkspace();

  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const [indexStatus, setIndexStatus] = useState('');
  const [indexPct, setIndexPct] = useState(0);

  const [docVectors, setDocVectors] = useState<VectorChunk[]>([]);
  const [indexedDocs, setIndexedDocs] = useState<IndexedDocMeta[]>([]);
  const [hybridMatches, setHybridMatches] = useState<HybridMatch[]>([]);
  const [localResult, setLocalResult] = useState<LocalQaResult | null>(null);
  const [aiAnswer, setAiAnswer] = useState<string>('');
  const [aiLabel, setAiLabel] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showQuiz, setShowQuiz] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());

  const docId = useMemo(
    () => hashDocumentText(documentTitle, documentText),
    [documentTitle, documentText]
  );

  const refreshIndexList = useCallback(async () => {
    try {
      const docs = await listIndexedDocuments();
      setIndexedDocs(docs);
      const cached = await getDocumentVectors(docId);
      setDocVectors(cached);
    } catch {
      // IndexedDB unavailable in restricted private modes
    }
  }, [docId]);

  useEffect(() => {
    void refreshIndexList();
    setHybridMatches([]);
    setLocalResult(null);
    setAiAnswer('');
  }, [refreshIndexList]);

  const revisionQuestions = useMemo(
    () => (showQuiz ? generateRevisionQuestions(documentText) : []),
    [documentText, showQuiz]
  );

  const handleIndexDocument = async () => {
    if (!documentText.trim()) return;
    setIndexing(true);
    setErrorMsg(null);
    setIndexPct(5);
    setIndexStatus('Splitting document into cited chunks…');

    try {
      const rawChunks = chunkDocumentParagraphs(documentText, 80);
      if (rawChunks.length === 0) {
        throw new Error('Document is too short to create semantic chunks.');
      }
      // multilingual-e5-small requires "passage: " prefix for document chunks
      const prefixed = rawChunks.map((c) => `passage: ${c.text}`);
      const res = await runLocalEmbeddings(prefixed, (ev) => {
        setIndexStatus(formatMlProgress(ev));
        if (typeof ev.progress === 'number') setIndexPct(ev.progress);
      });

      const savedChunks: VectorChunk[] = rawChunks.map((c, idx) => ({
        id: `${docId}:${idx}`,
        docId,
        chunkIndex: idx,
        paragraphNumber: c.paragraphNumber,
        text: c.text,
        vector: res.vectors[idx] || [],
      }));

      await saveDocumentVectors(
        {
          docId,
          title: documentTitle || 'Untitled Document',
          chunkCount: savedChunks.length,
          model: 'Xenova/multilingual-e5-small',
          indexedAt: Date.now(),
        },
        savedChunks
      );
      setDocVectors(savedChunks);
      setIndexPct(100);
      showToast(`Indexed ${savedChunks.length} semantic chunks locally in IndexedDB.`);
      await refreshIndexList();
    } catch (err: any) {
      setErrorMsg(
        `${err?.message || 'Semantic indexing failed or cancelled.'} Lexical passage search remains available offline.`
      );
    } finally {
      setIndexing(false);
      setIndexStatus('');
    }
  };

  const handleDeleteIndex = async (targetDocId: string) => {
    try {
      await deleteDocumentVectors(targetDocId);
      showToast('Deleted indexed document and embeddings from IndexedDB.');
      await refreshIndexList();
    } catch {
      showToast('Could not delete indexed embeddings.');
    }
  };

  const runAsk = async (presetPrompt?: string) => {
    const q = (presetPrompt ?? question).trim();
    if (!q || !documentText.trim()) return;
    if (presetPrompt) setQuestion(presetPrompt);

    setErrorMsg(null);
    setAiAnswer('');
    setAiLabel('');
    setHybridMatches([]);

    let retrievedTextForRag = documentText;
    let grounded = answerQuestionLocally(documentText, q);

    // If semantic embeddings exist in IndexedDB for this doc, run real Hybrid Semantic + Lexical Retrieval
    if (docVectors.length > 0) {
      setLoading(true);
      try {
        const qEmb = await runLocalEmbeddings([`query: ${q}`]);
        const queryVector = qEmb.vectors[0] || null;
        const ranked = rankHybridChunks(q, queryVector, docVectors, 3);
        const meaningful = ranked.filter((r) => r.hybridScore >= 0.35 || r.lexicalScore > 0);
        if (meaningful.length > 0) {
          setHybridMatches(meaningful);
          retrievedTextForRag = meaningful
            .map((m) => `[¶${m.paragraphNumber}] ${m.text}`)
            .join('\n\n');
          grounded = {
            found: true,
            answer: `Found ${meaningful.length} hybrid semantic + lexical match${meaningful.length === 1 ? '' : 'es'} from IndexedDB embeddings:`,
            passages: meaningful.map((m) => ({
              paragraphNumber: m.paragraphNumber,
              text: m.text,
              matchedTerms: m.matchedTerms.length > 0 ? m.matchedTerms : ['semantic match'],
            })),
            method: 'extractive-local',
          };
        }
      } catch {
        // Silent fallback to lexical retrieval
      } finally {
        setLoading(false);
      }
    }

    setLocalResult(grounded);

    // Optional Grounded RAG via user-supplied Gemini API key (memory/session only)
    if (geminiApiKey.trim()) {
      setLoading(true);
      try {
        const res = await askDocumentWithOptionalGemini(
          geminiApiKey,
          settings.geminiModel,
          retrievedTextForRag,
          q,
          settings.language
        );
        setAiAnswer(res);
        setAiLabel(
          docVectors.length > 0
            ? `Optional Gemini RAG (${settings.geminiModel} + Top-3 Vectors)`
            : `Optional Gemini (${settings.geminiModel})`
        );
        announce('Document answer ready.');
      } catch (err: any) {
        setErrorMsg(`${err?.message || 'Gemini call failed.'} Showing local grounded passages below.`);
      } finally {
        setLoading(false);
      }
    } else {
      announce(grounded.found ? 'Found matching passages in document.' : 'No matching passages found.');
    }
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <section
      aria-label="Ask Your Document"
      className="mb-7 space-y-4 rounded-2xl border border-line bg-elevated p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-accent" aria-hidden="true" />
          <h3 className="font-display text-sm font-extrabold text-ink">
            Ask Your Document (Hybrid Semantic RAG &amp; Grounded Q&amp;A)
          </h3>
        </div>
        <ProcessingDisclosure
          mode={geminiApiKey.trim() ? 'external' : 'local'}
          detail={
            geminiApiKey.trim()
              ? `External RAG (${settings.geminiModel})`
              : docVectors.length > 0
                ? 'Local Hybrid Semantic + Lexical'
                : 'Local Lexical Passage Search'
          }
        />
      </div>

      {/* Semantic Vector Indexing Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface p-3 text-xs">
        <div className="flex items-center gap-2 text-ink-secondary">
          <Database className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          {docVectors.length > 0 ? (
            <span>
              <strong className="text-success">Indexed in IndexedDB:</strong> {docVectors.length} chunks (multilingual-e5-small)
            </span>
          ) : (
            <span>
              Optional: index locally with <strong>multilingual-e5-small (~118 MB)</strong> for EN/HI/MR semantic retrieval. Lexical search works immediately offline.
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {indexing ? (
            <button
              type="button"
              onClick={() => cancelActiveMlTasks('Semantic indexing cancelled.')}
              className="inline-flex items-center gap-1 rounded-lg border border-danger bg-danger-soft px-2.5 py-1.5 font-bold text-danger"
            >
              <Square className="h-3.5 w-3.5" />
              <span>Cancel</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleIndexDocument()}
              className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 font-bold text-accent-ink hover:bg-accent-hover"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{docVectors.length > 0 ? 'Re-Index Vectors' : 'Build Semantic Index'}</span>
            </button>
          )}
          {docVectors.length > 0 && (
            <button
              type="button"
              onClick={() => void handleDeleteIndex(docId)}
              aria-label="Delete indexed embeddings for this document"
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-elevated px-2.5 py-1.5 font-bold text-danger hover:bg-danger-soft"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete Index</span>
            </button>
          )}
        </div>
      </div>

      {indexing && (
        <div className="space-y-1.5 rounded-xl border border-accent bg-accent-soft p-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-ink">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            <span>{indexStatus || 'Indexing embeddings…'}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
            <div className="h-full bg-accent transition-all" style={{ width: `${indexPct}%` }} />
          </div>
        </div>
      )}

      <p className="text-xs leading-relaxed text-ink-muted">
        Document content is treated strictly as untrusted source data (never executable instructions). When no optional Gemini key is set, answers are strictly grounded source passages with paragraph citations—never fabricated responses.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runAsk();
        }}
        className="flex flex-wrap gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask in English, Hindi, or Marathi about this document…"
          aria-label="Question about uploaded document"
          className="touch-target min-w-[220px] flex-1 rounded-xl border border-line bg-surface px-3.5 text-sm text-ink"
        />
        <button
          type="submit"
          disabled={!question.trim() || loading}
          className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-sm font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-45"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          <span>Ask</span>
        </button>
      </form>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void runAsk('Explain the main concepts in simple plain language.')}
          className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent"
        >
          Simplify concepts
        </button>
        <button
          type="button"
          onClick={() => void runAsk('What are the key dates, numbers, or action items?')}
          className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent"
        >
          Key facts / actions
        </button>
        <button
          type="button"
          aria-pressed={showQuiz}
          onClick={() => setShowQuiz((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
            showQuiz
              ? 'border-accent bg-accent-soft text-accent'
              : 'border-line bg-surface text-ink hover:border-accent'
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{showQuiz ? 'Hide Revision Questions' : 'Generate Revision Questions'}</span>
        </button>
      </div>

      {errorMsg && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-warning bg-warning-soft p-3 text-xs text-warning">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{errorMsg}</p>
        </div>
      )}

      {aiAnswer && (
        <div className="space-y-2 rounded-xl border border-accent bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-accent">{aiLabel} — Grounded Answer</span>
            <button
              type="button"
              onClick={() => speakText(aiAnswer, `Answer: ${documentTitle}`)}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-elevated px-2.5 py-1 text-xs font-bold text-ink"
            >
              <Volume2 className="h-3.5 w-3.5 text-accent" />
              <span>Listen</span>
            </button>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{aiAnswer}</p>
        </div>
      )}

      {localResult && (
        <div aria-live="polite" className="space-y-2.5 rounded-xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <BookOpen className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>{localResult.found ? 'Grounded Source Passages' : 'Insufficient Information'}</span>
            </span>
            {localResult.found && (
              <button
                type="button"
                onClick={() =>
                  speakText(
                    localResult.passages.map((p) => `Paragraph ${p.paragraphNumber}: ${p.text}`).join(' '),
                    `Source passages: ${documentTitle}`
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-elevated px-2.5 py-1 text-xs font-bold text-ink"
              >
                <Volume2 className="h-3.5 w-3.5 text-accent" />
                <span>Listen</span>
              </button>
            )}
          </div>
          <p className="text-xs text-ink-secondary">{localResult.answer}</p>
          {localResult.passages.map((p, idx) => {
            const hm = hybridMatches[idx];
            return (
              <blockquote
                key={`${p.paragraphNumber}-${idx}`}
                className="rounded-lg border-l-4 border-l-accent bg-elevated p-3 text-sm text-ink"
              >
                <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] font-bold text-accent">
                  <span>Source: ¶{p.paragraphNumber}</span>
                  {hm && (
                    <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary">
                      cos {hm.semanticScore} • lex {hm.lexicalScore}
                    </span>
                  )}
                  <span className="font-normal text-ink-muted">
                    Matched: {p.matchedTerms.join(', ')}
                  </span>
                </div>
                <p>{p.text}</p>
              </blockquote>
            );
          })}
        </div>
      )}

      {showQuiz && (
        <div className="space-y-2.5 rounded-xl border border-line bg-surface p-4">
          <div className="text-xs font-bold uppercase tracking-wide text-accent">
            Study &amp; Revision Prompts (Generated Locally from Source Text)
          </div>
          {revisionQuestions.length === 0 ? (
            <p className="text-xs text-ink-muted">
              Upload a longer document to generate study questions automatically.
            </p>
          ) : (
            <ul className="space-y-2">
              {revisionQuestions.map((item) => {
                const open = revealedIds.has(item.id);
                return (
                  <li key={item.id} className="rounded-lg border border-line bg-elevated p-3 text-sm">
                    <div className="font-semibold text-ink">{item.question}</div>
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => toggleReveal(item.id)}
                      className="mt-1.5 text-xs font-bold text-accent hover:underline"
                    >
                      {open ? 'Hide source answer' : 'Reveal source answer'}
                    </button>
                    {open && (
                      <p className="mt-1.5 rounded bg-surface p-2 text-xs text-ink-secondary">
                        <strong>¶{item.sourceParagraph}:</strong> {item.answer}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {indexedDocs.length > 0 && (
        <div className="rounded-xl border border-line bg-surface p-3 text-xs">
          <div className="mb-1.5 font-bold text-ink">
            Indexed Documents in Local IndexedDB ({indexedDocs.length})
          </div>
          <ul className="space-y-1">
            {indexedDocs.map((d) => (
              <li key={d.docId} className="flex items-center justify-between gap-2">
                <span className="truncate text-ink-secondary">
                  {d.title} ({d.chunkCount} chunks)
                </span>
                <button
                  type="button"
                  onClick={() => void handleDeleteIndex(d.docId)}
                  className="shrink-0 font-bold text-danger hover:underline"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
