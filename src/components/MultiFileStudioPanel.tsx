import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Database,
  Download,
  FileArchive,
  FileCode2,
  FileText,
  FolderOpen,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { ProcessingDisclosure } from './ProcessingDisclosure';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  createBatchItemsFromFiles,
  retrySingleBatchItem,
  runMultiFileOrchestration,
  synthesizeCollectionResult,
  type CollectionWorkspaceResult,
  type MultiFileItemState,
  type OrchestrationPhase,
} from '../agent/multiFileOrchestrator';
import {
  createSamplePdfFile,
  createSamplePosterImageFile,
  createSampleVttFile,
} from '../utils/demoAssets';
import { SUPPORTED_ACCEPT } from '../utils/fileRouter';
import { runAxeAuditOnHtml } from '../utils/htmlAuditor';
import type { LearningPreferences } from '../utils/learningPackage';
import { cancelActiveMlTasks, formatMlProgress, runLocalEmbeddings } from '../utils/mlClient';
import { askDocumentWithOptionalGemini } from '../utils/optionalGemini';
import { downloadTextFile } from '../utils/subtitleFormat';
import {
  clearAllVectors,
  deleteCollection,
  getCollectionChunks,
  listCollections,
  rankChunksRrfMmr,
  type CollectionMeta,
  type HybridMatch,
  type VectorChunk,
} from '../utils/vectorStore';
import { buildZipArchive, downloadBlobFile } from '../utils/zipBuilder';

const KnowledgeGraphPanel = lazy(() =>
  import('./KnowledgeGraphPanel').then((m) => ({ default: m.KnowledgeGraphPanel }))
);
const StudyCompanionPanel = lazy(() =>
  import('./StudyCompanionPanel').then((m) => ({ default: m.StudyCompanionPanel }))
);
const CopilotPanel = lazy(() =>
  import('./CopilotPanel').then((m) => ({ default: m.CopilotPanel }))
);

const DEFAULT_MULTI_GOAL =
  'Transform all these materials into an accessible learning package, explain the important concepts, generate revision questions and read the summary aloud.';

function statusBadgeClasses(status: string): string {
  if (status === 'done') return 'border-success bg-success-soft text-success';
  if (status === 'failed') return 'border-danger bg-danger-soft text-danger';
  if (status === 'partial' || status === 'skipped') return 'border-warning bg-warning-soft text-warning';
  if (status === 'running' || status === 'processing') return 'border-accent bg-accent-soft text-accent';
  return 'border-line bg-elevated text-ink-secondary';
}

export const MultiFileStudioPanel: React.FC = () => {
  const { settings, geminiApiKey, announce } = useAccessibility();
  const { navigate, speakText, showToast, addRecentItem } = useWorkspace();

  const [collectionName, setCollectionName] = useState('Inclusive Learning Study Pack');
  const [goal, setGoal] = useState(DEFAULT_MULTI_GOAL);
  const [items, setItems] = useState<MultiFileItemState[]>([]);
  const [isDemoPack, setIsDemoPack] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [prefs, setPrefs] = useState<LearningPreferences>(() => ({
    language: settings.language,
    explanationDepth: 'simple',
    summaryLength: 'short',
    presentationMode: settings.persona === 'screen-reader' ? 'audio-first' : 'text-first',
    dyslexiaFriendly: settings.persona === 'dyslexia',
    lowVision: settings.persona === 'low-vision' || settings.theme === 'hc-yellow',
    revisionFocused: false,
  }));
  const [enableSemantic, setEnableSemantic] = useState(true);
  const [includeObjects, setIncludeObjects] = useState(false);

  const [running, setRunning] = useState(false);
  const [awaitingGeminiConfirm, setAwaitingGeminiConfirm] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [phases, setPhases] = useState<OrchestrationPhase[]>([]);
  const [result, setResult] = useState<CollectionWorkspaceResult | null>(null);

  // Cross-document search & Q&A state
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<HybridMatch[]>([]);
  const [searchAnswer, setSearchAnswer] = useState('');
  const [searchModeUsed, setSearchModeUsed] = useState('');
  const [activeChunks, setActiveChunks] = useState<VectorChunk[]>([]);
  const [activeCollectionLabel, setActiveCollectionLabel] = useState('');

  // Saved IndexedDB collections
  const [savedCollections, setSavedCollections] = useState<CollectionMeta[]>([]);

  // V4 sub-tabs & cross-panel state (lazy-loaded & preserved across switches)
  const [activeSubtab, setActiveSubtab] = useState<'package' | 'graph' | 'study' | 'copilot'>('package');
  const [weakTopics, setWeakTopics] = useState<string[]>([]);
  const [pendingCopilotPrompt, setPendingCopilotPrompt] = useState<string | null>(null);

  const cancelRef = useRef(false);

  const refreshCollections = useCallback(async () => {
    try {
      const list = await listCollections();
      setSavedCollections(list);
    } catch {
      // IndexedDB unavailable in private/restricted context
    }
  }, []);

  useEffect(() => {
    void refreshCollections();
  }, [refreshCollections]);

  useEffect(() => {
    setPrefs((prev) => ({ ...prev, language: settings.language }));
  }, [settings.language]);

  const addFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;
    const { items: created, rejected } = createBatchItemsFromFiles(incoming);
    if (rejected.length > 0) {
      setErrorMsg(rejected.join(' '));
    } else {
      setErrorMsg(null);
    }
    setItems((prev) => [...prev, ...created].slice(0, 12));
    setIsDemoPack(false);
    showToast(`Added ${created.length} file(s) to the transformation queue.`);
  };

  const loadMultiModalDemoPack = async () => {
    setErrorMsg(null);
    try {
      const pdfFile = await createSamplePdfFile();
      const posterFile = await createSamplePosterImageFile();
      const vttFile = await createSampleVttFile();
      const notesText = [
        'Digital Accessibility Study Notes — Inclusive Design Principles',
        '',
        'Universal Design ensures digital products are usable by the widest possible range of learners without needing separate workarounds.',
        '',
        'Semantic HTML5 landmarks such as header, nav, main, article, and footer allow screen reader users to jump directly between sections.',
        '',
        'Live captions and WebVTT transcripts support deaf and hard-of-hearing learners while improving comprehension in noisy environments.',
        '',
        'High-contrast palettes (WCAG 4.5:1 minimum for normal text) and adjustable Atkinson Hyperlegible typography reduce eye strain for low-vision and dyslexic readers.',
        '',
        'Always verify automated accessibility audits with real keyboard navigation and screen reader testing before claiming compliance.',
      ].join('\n');
      const txtFile = new File([notesText], 'inclusive-design-notes.txt', { type: 'text/plain' });

      const { items: created } = createBatchItemsFromFiles([pdfFile, posterFile, vttFile, txtFile]);
      setItems(created);
      setCollectionName('ATLAS Multi-Modal Demo Pack');
      setGoal(DEFAULT_MULTI_GOAL);
      setIsDemoPack(true);
      setResult(null);
      setPhases([]);
      showToast('Loaded 4-file Demo Pack (PDF + PNG Poster + VTT Transcript + TXT Notes).');
      announce('Loaded 4 sample educational files ready for transformation.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not generate demo pack files.');
    }
  };

  const runPipeline = async (skipExternalGate = false) => {
    if (items.length === 0) {
      setErrorMsg('Upload one or more files (or click "Load 4-File Demo Pack") to begin.');
      return;
    }
    const willUseExternal = Boolean(geminiApiKey.trim()) && items.some((i) => i.kind === 'image');
    if (willUseExternal && !skipExternalGate) {
      setAwaitingGeminiConfirm(true);
      return;
    }
    setAwaitingGeminiConfirm(false);
    cancelRef.current = false;
    setRunning(true);
    setErrorMsg(null);
    setSearchResults([]);
    setSearchAnswer('');
    announce('Starting multi-file accessibility transformation.');

    try {
      const res = await runMultiFileOrchestration(items, {
        collectionName: collectionName.trim() || 'Accessible Learning Package',
        goal: goal.trim() || DEFAULT_MULTI_GOAL,
        preferences: prefs,
        enableSemanticEmbeddings: enableSemantic,
        includeObjectDetection: includeObjects,
        geminiApiKey: skipExternalGate ? geminiApiKey : undefined,
        geminiModel: settings.geminiModel,
        shouldCancel: () => cancelRef.current,
        onStatus: setStatusMsg,
        onItemsUpdate: setItems,
        onPhasesUpdate: setPhases,
      });
      setResult(res);
      setActiveChunks(res.chunks);
      setActiveCollectionLabel(res.collectionName);
      setSourceFilter('all');
      await refreshCollections();
      addRecentItem({
        fileName: res.collectionName,
        kind: 'document',
        tool: 'agent',
        source: isDemoPack ? 'demo' : 'upload',
        summary: `${res.items.length} files → Learning Package (${res.embeddingModel})`,
      });

      if (!cancelRef.current && /read .*aloud|aloud|speak|listen|सुनाओ|ऐक/i.test(goal)) {
        const bullets = res.summaryReport.summaryBullets.slice(0, prefs.summaryLength === 'short' ? 3 : 6);
        const spoken = bullets.join('. ') || 'Accessible learning package is ready.';
        speakText(spoken, res.collectionName);
      }
      showToast(
        res.partialFailure
          ? 'Learning package completed with partial warnings — review individual file cards.'
          : 'Accessible learning package built and audited!'
      );
      announce('Accessible learning package is ready for review and download.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Multi-file transformation failed.');
    } finally {
      setRunning(false);
      setStatusMsg('');
    }
  };

  const retrySingleItem = async (target: MultiFileItemState) => {
    if (running) return;
    setRunning(true);
    setStatusMsg(`Retrying ${target.fileName}…`);
    try {
      const updated = await retrySingleBatchItem(target, {
        collectionName,
        goal,
        preferences: prefs,
        enableSemanticEmbeddings: false,
        includeObjectDetection: includeObjects,
        geminiApiKey: undefined,
        shouldCancel: () => false,
        onStatus: setStatusMsg,
      });
      const nextItems = items.map((it) => (it.id === updated.id ? updated : it));
      setItems(nextItems);
      if (result) {
        const rebuilt = synthesizeCollectionResult(
          result.collectionId,
          result.collectionName,
          result.goal,
          nextItems,
          result.embeddingModel,
          result.chunks,
          result.auditReport,
          prefs,
          phases
        );
        setResult(rebuilt);
      }
      showToast(`Retried ${target.fileName}: ${updated.status.toUpperCase()}`);
    } finally {
      setRunning(false);
      setStatusMsg('');
    }
  };

  const handleCrossDocSearch = async () => {
    const q = searchQuery.trim();
    if (!q || activeChunks.length === 0) return;
    setSearching(true);
    setSearchAnswer('');
    setSearchResults([]);
    setSearchModeUsed('');

    try {
      const hasSemanticVectors = activeChunks.some((c) => c.vector && c.vector.length > 0);
      let queryVec: number[] | null = null;

      if (hasSemanticVectors) {
        try {
          setStatusMsg('Embedding query with multilingual-e5-small…');
          // multilingual-e5-small REQUIRES "query: " prefix for queries
          const res = await runLocalEmbeddings([`query: ${q}`], (ev) => setStatusMsg(formatMlProgress(ev)));
          if (res.vectors?.[0]) queryVec = res.vectors[0];
        } catch {
          queryVec = null;
        }
      }

      const ranked = rankChunksRrfMmr(q, queryVec, activeChunks, 4, { sourceFilter });
      const qTermCount = (q.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []).filter((t) => t.length >= 2).length;
      const filtered = queryVec
        ? ranked.filter((m) => m.rrfScore >= 0.45 && (m.semanticScore >= 0.35 || m.lexicalScore > 0))
        : ranked.filter((m) =>
            qTermCount >= 2 ? m.lexicalScore >= 0.5 || m.matchedTerms.length >= 2 : m.lexicalScore > 0
          );
      setSearchResults(filtered);
      setSearchModeUsed(
        queryVec
          ? 'RRF (k=60) + MMR (λ=0.72) Hybrid Semantic + Lexical'
          : 'RRF + MMR Offline Lexical Retrieval'
      );

      if (filtered.length === 0) {
        setSearchAnswer(
          'Insufficient information found in the selected source(s). Try broader keywords or switch Source Filter to "All sources".'
        );
        return;
      }

      if (geminiApiKey.trim()) {
        try {
          const contextText = filtered
            .map((m) => `[Source: ${m.fileName || 'Doc'} • ¶${m.paragraphNumber}]\n${m.text}`)
            .join('\n\n');
          const ai = await askDocumentWithOptionalGemini(
            geminiApiKey,
            settings.geminiModel,
            contextText,
            q,
            settings.language
          );
          setSearchAnswer(ai);
          setSearchModeUsed((prev) => `${prev} + Optional Gemini RAG`);
          return;
        } catch {
          // Fall back cleanly to extractive citations
        }
      }

      setSearchAnswer(
        `Found ${filtered.length} grounded passage(s) across ${new Set(filtered.map((f) => f.fileName)).size} file(s).`
      );
    } finally {
      setSearching(false);
      setStatusMsg('');
    }
  };

  const handleLoadSavedCollection = async (col: CollectionMeta) => {
    try {
      const chunks = await getCollectionChunks(col.collectionId);
      setActiveChunks(chunks);
      setActiveCollectionLabel(col.name);
      setSourceFilter('all');
      setSearchResults([]);
      setSearchAnswer('');
      showToast(`Loaded "${col.name}" (${chunks.length} passages) for cross-document search.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load saved collection.');
    }
  };

  const handleDeleteCollection = async (colId: string) => {
    await deleteCollection(colId);
    if (result?.collectionId === colId) setActiveChunks([]);
    await refreshCollections();
    showToast('Deleted collection and its IndexedDB embeddings.');
  };

  const handleReAuditPackage = async () => {
    if (!result) return;
    setStatusMsg('Running axe-core on generated learning package…');
    try {
      const audit = await runAxeAuditOnHtml(result.packageHtml, result.collectionName);
      const rebuilt = synthesizeCollectionResult(
        result.collectionId,
        result.collectionName,
        result.goal,
        result.items,
        result.embeddingModel,
        result.chunks,
        audit,
        prefs,
        result.phases
      );
      setResult(rebuilt);
      showToast(`Audit finished: ${audit.violationCount} violation(s), ${audit.passCount} passed rules.`);
    } finally {
      setStatusMsg('');
    }
  };

  const availableSourceNames = Array.from(
    new Set(activeChunks.map((c) => c.fileName || c.docId))
  );

  const graphSources = useMemo(() => {
    if (result) {
      return result.items
        .filter((it) => (it.status === 'done' || it.status === 'partial') && it.extractedText.trim())
        .map((it) => ({ fileName: it.fileName, text: it.extractedText }));
    }
    const grouped = new Map<string, string[]>();
    for (const ch of activeChunks) {
      const fn = ch.fileName || ch.docId;
      if (!grouped.has(fn)) grouped.set(fn, []);
      grouped.get(fn)!.push(ch.text);
    }
    return Array.from(grouped.entries()).map(([fileName, parts]) => ({
      fileName,
      text: parts.join('\n\n'),
    }));
  }, [result, activeChunks]);

  const askCopilot = (prompt: string) => {
    setPendingCopilotPrompt(prompt);
    setActiveSubtab('copilot');
  };

  const handleDeleteAllCollections = async () => {
    await clearAllVectors();
    setActiveChunks([]);
    setActiveCollectionLabel('');
    await refreshCollections();
    showToast('Deleted all local collections and vector embeddings.');
  };

  return (
    <div className="space-y-5">
      {/* V4 Studio Sub-Navigation */}
      <nav
        aria-label="Multi-file accessibility workspace views"
        className="flex flex-wrap gap-1.5 rounded-2xl border border-line bg-elevated p-1.5"
      >
        {(
          [
            { id: 'package', label: 'Pipeline & Exports' },
            { id: 'graph', label: 'Knowledge Graph' },
            { id: 'study', label: 'Study Companion' },
            { id: 'copilot', label: 'Copilot' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={activeSubtab === tab.id}
            onClick={() => setActiveSubtab(tab.id)}
            className={`touch-target rounded-xl px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm ${
              activeSubtab === tab.id
                ? 'bg-accent text-accent-ink shadow-sm'
                : 'text-ink-secondary hover:bg-surface hover:text-ink'
            }`}
          >
            {tab.label}
            {tab.id === 'study' && weakTopics.length > 0 && (
              <span className="ml-1.5 rounded-full bg-danger px-1.5 py-0.5 text-[10px] text-white">
                {weakTopics.length}
              </span>
            )}
          </button>
        ))}
      </nav>

      {/* V4 Lazy Panels (mounted conditionally once opened, state preserved via hidden) */}
      <div className={activeSubtab === 'graph' ? 'block' : 'hidden'}>
        <Suspense fallback={<div className="ab-card rounded-2xl p-6 text-sm text-ink-secondary">Loading AI Knowledge Graph…</div>}>
          <KnowledgeGraphPanel
            sources={graphSources}
            chunks={activeChunks}
            onSpeak={speakText}
            onAskCopilot={askCopilot}
          />
        </Suspense>
      </div>

      <div className={activeSubtab === 'study' ? 'block' : 'hidden'}>
        <Suspense fallback={<div className="ab-card rounded-2xl p-6 text-sm text-ink-secondary">Loading Adaptive Study Companion…</div>}>
          <StudyCompanionPanel
            questions={result?.questions || []}
            flashcards={result?.flashcards || []}
            language={settings.language}
            onSpeak={speakText}
            onAskCopilot={askCopilot}
            onWeakTopicsChange={setWeakTopics}
          />
        </Suspense>
      </div>

      <div className={activeSubtab === 'copilot' ? 'block' : 'hidden'}>
        <Suspense fallback={<div className="ab-card rounded-2xl p-6 text-sm text-ink-secondary">Loading Accessibility Copilot…</div>}>
          <CopilotPanel
            contextSnapshot={{
              collectionName: activeCollectionLabel || result?.collectionName || '',
              sourceNames: availableSourceNames,
              summaryBullets: result?.summaryReport.summaryBullets || [],
              weakTopics,
              chunks: activeChunks,
              language: settings.language,
              hasGeminiKey: Boolean(geminiApiKey.trim()),
              auditSummary: result?.auditReport
                ? `${result.auditReport.violationCount} violation(s), ${result.auditReport.passCount} passed rules (Critical: ${result.auditReport.countsByImpact.critical})`
                : undefined,
            }}
            externalPrompt={pendingCopilotPrompt}
            onConsumeExternalPrompt={() => setPendingCopilotPrompt(null)}
            onSpeak={speakText}
            onNavigateSubtab={(tab) => setActiveSubtab(tab)}
            onDeleteAllCollections={handleDeleteAllCollections}
          />
        </Suspense>
      </div>

      <div className={activeSubtab === 'package' ? 'space-y-6' : 'hidden'}>
      {/* Multi-File Dropzone & Goal */}
      <section className="ab-card space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-extrabold text-ink">
              Universal Multi-File Transformation Engine
            </h2>
            <p className="text-xs text-ink-secondary">
              Combine PDFs, scanned docs, images, DOCX, audio, video, VTT/SRT subtitles, and TXT notes into one accessible, audited, searchable learning package.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isDemoPack && (
              <span className="rounded-full border border-warning bg-warning-soft px-2.5 py-0.5 text-xs font-bold text-warning">
                DEMO SAMPLE
              </span>
            )}
            <ProcessingDisclosure mode={geminiApiKey.trim() ? 'external' : 'local'} />
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label htmlFor="mf-collection-name" className="mb-1 block text-xs font-bold uppercase text-ink-muted">
              Collection Name
            </label>
            <input
              id="mf-collection-name"
              type="text"
              value={collectionName}
              onChange={(e) => setCollectionName(e.target.value)}
              className="touch-target w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="mf-goal" className="mb-1 block text-xs font-bold uppercase text-ink-muted">
              Natural-Language Instruction
            </label>
            <input
              id="mf-goal"
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className="touch-target w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink"
            />
          </div>
        </div>

        {/* Drag & Drop Upload Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
          }}
          className={`flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
            isDragging ? 'border-accent bg-accent-soft' : 'border-line bg-elevated'
          }`}
        >
          <Upload className="h-7 w-7 text-accent" aria-hidden="true" />
          <p className="text-sm font-semibold text-ink">
            Drag &amp; drop up to 12 files here (max 25 MB/file, 60 MB total)
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <label className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accent-ink hover:bg-accent-hover">
              <FolderOpen className="h-4 w-4" aria-hidden="true" />
              <span>Add Files</span>
              <input
                type="file"
                multiple
                accept={SUPPORTED_ACCEPT}
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files?.length) addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => void loadMultiModalDemoPack()}
              className="touch-target inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-bold text-ink hover:border-accent"
            >
              <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Load 4-File Demo Pack</span>
            </button>
            {items.length > 0 && (
              <button
                type="button"
                disabled={running}
                onClick={() => {
                  setItems([]);
                  setResult(null);
                  setPhases([]);
                  setIsDemoPack(false);
                }}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs font-bold text-danger hover:bg-danger-soft disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear Queue</span>
              </button>
            )}
          </div>
        </div>

        {/* File Queue Cards */}
        {items.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-ink-muted">
              <span>Queued Files ({items.length}/12)</span>
              <span>
                {items.filter((i) => i.status === 'done').length} done •{' '}
                {items.filter((i) => i.status === 'failed').length} failed
              </span>
            </div>
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-1.5 rounded-xl border border-line bg-surface p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">{item.fileName}</p>
                      <p className="text-[11px] text-ink-muted">
                        {item.kind.toUpperCase()} • {item.sizeLabel}
                        {item.durationMs !== undefined ? ` • ${item.durationMs}ms` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${statusBadgeClasses(
                          item.status
                        )}`}
                      >
                        {item.status}
                      </span>
                      {item.status === 'failed' && !running && (
                        <button
                          type="button"
                          onClick={() => void retrySingleItem(item)}
                          aria-label={`Retry ${item.fileName}`}
                          className="rounded-lg border border-line bg-elevated p-1 text-accent hover:border-accent"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {!running && (
                        <button
                          type="button"
                          onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                          aria-label={`Remove ${item.fileName}`}
                          className="rounded-lg p-1 text-ink-muted hover:bg-elevated hover:text-danger"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-ink-secondary">{item.stageLabel}</p>
                  {item.error && (
                    <p className="text-xs font-semibold text-danger">{item.error}</p>
                  )}
                  {item.warnings.length > 0 && (
                    <p className="text-[11px] text-warning">{item.warnings.join(' ')}</p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Personalized Learning Preferences */}
        <details className="rounded-xl border border-line bg-elevated p-3.5">
          <summary className="cursor-pointer text-sm font-bold text-ink">
            Personalized Learning Package Preferences &amp; Local AI Options
          </summary>
          <div className="mt-3 space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-xs font-bold text-ink-secondary">
                Explanation Depth
                <select
                  value={prefs.explanationDepth}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, explanationDepth: e.target.value as 'simple' | 'detailed' }))
                  }
                  className="mt-1 block w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs text-ink"
                >
                  <option value="simple">Simple &amp; Concise</option>
                  <option value="detailed">Detailed</option>
                </select>
              </label>
              <label className="text-xs font-bold text-ink-secondary">
                Summary Length
                <select
                  value={prefs.summaryLength}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, summaryLength: e.target.value as 'short' | 'comprehensive' }))
                  }
                  className="mt-1 block w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs text-ink"
                >
                  <option value="short">Short (3 key bullets)</option>
                  <option value="comprehensive">Comprehensive (up to 6)</option>
                </select>
              </label>
              <label className="text-xs font-bold text-ink-secondary">
                Presentation Order
                <select
                  value={prefs.presentationMode}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, presentationMode: e.target.value as 'text-first' | 'audio-first' }))
                  }
                  className="mt-1 block w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs text-ink"
                >
                  <option value="text-first">Text-First</option>
                  <option value="audio-first">Audio-First (Summary &amp; Qs first)</option>
                </select>
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                { key: 'dyslexiaFriendly', label: 'Dyslexia-friendly export', checked: prefs.dyslexiaFriendly, set: (v: boolean) => setPrefs((p) => ({ ...p, dyslexiaFriendly: v })) },
                { key: 'lowVision', label: 'Low-vision export (20px HC)', checked: prefs.lowVision, set: (v: boolean) => setPrefs((p) => ({ ...p, lowVision: v })) },
                { key: 'revisionFocused', label: 'Revision-focused ordering', checked: prefs.revisionFocused, set: (v: boolean) => setPrefs((p) => ({ ...p, revisionFocused: v })) },
                { key: 'sem', label: 'Semantic index (multilingual-e5-small, ~118 MB)', checked: enableSemantic, set: setEnableSemantic },
                { key: 'obj', label: 'YOLOS object detection on images (~28 MB)', checked: includeObjects, set: setIncludeObjects },
              ].map((opt) => (
                <label
                  key={opt.key}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink"
                >
                  <input
                    type="checkbox"
                    checked={opt.checked}
                    onChange={(e) => opt.set(e.target.checked)}
                    className="h-4 w-4 accent-accent"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
            <p className="text-[11px] text-ink-muted">
              Language ({prefs.language.toUpperCase()}): section headings localize to your chosen language. Uploaded content stays in its original language—no offline translation is claimed.
            </p>
          </div>
        </details>

        {awaitingGeminiConfirm && (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-xl border border-warning bg-warning-soft p-4 text-sm text-warning sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                You have an optional Gemini key active. Send uploaded image(s) to Google Gemini ({settings.geminiModel}) for richer descriptions, or run 100% locally?
              </span>
            </p>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => void runPipeline(true)}
                className="touch-target rounded-xl bg-accent px-3.5 py-2 text-xs font-bold text-accent-ink"
              >
                Allow Gemini
              </button>
              <button
                type="button"
                onClick={() => setAwaitingGeminiConfirm(false)}
                className="touch-target rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-danger bg-danger-soft p-3 text-xs font-semibold text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={running || items.length === 0}
            onClick={() => void runPipeline(false)}
            className="touch-target inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-45"
          >
            {running ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{running ? 'Transforming Collection…' : 'Transform All Files'}</span>
          </button>

          {running && (
            <button
              type="button"
              onClick={() => {
                cancelRef.current = true;
                cancelActiveMlTasks('Multi-file orchestration cancelled by user.');
                showToast('Cancelling workflow…');
              }}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-danger bg-danger-soft px-4 py-3 text-sm font-bold text-danger"
            >
              <Square className="h-4 w-4" aria-hidden="true" />
              <span>Cancel</span>
            </button>
          )}

          {statusMsg && (
            <span className="text-xs font-semibold text-ink-secondary">{statusMsg}</span>
          )}
        </div>
      </section>

      {/* Workflow Execution Timeline */}
      {phases.length > 0 && (
        <section className="ab-card rounded-2xl p-5" aria-label="Workflow execution timeline">
          <h3 className="mb-3 font-display text-base font-bold text-ink">
            Workflow Execution Timeline
          </h3>
          <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {phases.map((p) => (
              <li key={p.id} className="rounded-xl border border-line bg-surface p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
                    {p.status === 'done' && <CheckCircle2 className="h-4 w-4 text-success" />}
                    {p.status === 'running' && <Loader2 className="h-4 w-4 animate-spin text-accent" />}
                    {p.status === 'failed' && <XCircle className="h-4 w-4 text-danger" />}
                    {(p.status === 'partial' || p.status === 'skipped' || p.status === 'cancelled') && (
                      <AlertTriangle className="h-4 w-4 text-warning" />
                    )}
                    {p.status === 'queued' && <Clock className="h-4 w-4 text-ink-muted" />}
                    <span>{p.label}</span>
                  </span>
                  {p.durationMs !== undefined && (
                    <span className="text-[10px] font-semibold text-ink-muted">{p.durationMs}ms</span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-ink-secondary">{p.detail}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Generated Learning Package Output */}
      {result && (
        <section className="ab-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-extrabold text-ink">
                {result.collectionName}
              </h3>
              <p className="text-xs text-ink-secondary">
                {result.items.filter((i) => i.status === 'done' || i.status === 'partial').length}/{result.items.length} sources processed •{' '}
                {result.topics.length} cross-doc topics • {result.flashcards.length} flashcards • {result.questions.length} quiz questions • Index: {result.embeddingModel}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const text = result.summaryReport.summaryBullets.join('. ') || 'Learning package ready.';
                  speakText(text, result.collectionName);
                }}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-bold text-accent-ink hover:bg-accent-hover"
              >
                <Volume2 className="h-4 w-4" aria-hidden="true" />
                <span>Read Summary</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const blob = buildZipArchive(result.zipEntries);
                  downloadBlobFile(`${result.collectionName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'learning-package'}.zip`, blob);
                  showToast('Downloaded complete Accessible Learning Package (.zip).');
                }}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-accent bg-accent-soft px-3.5 py-2 text-xs font-bold text-accent hover:bg-accent hover:text-accent-ink"
              >
                <FileArchive className="h-4 w-4" aria-hidden="true" />
                <span>Download ZIP Package</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  downloadTextFile('accessible-learning-package.html', result.packageHtml, 'text/html;charset=utf-8');
                  showToast('Downloaded standalone accessible HTML5 package.');
                }}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-bold text-ink hover:bg-elevated"
              >
                <FileCode2 className="h-4 w-4 text-accent" aria-hidden="true" />
                <span>HTML</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  downloadTextFile('accessible-learning-package.txt', result.packageText);
                  showToast('Downloaded plain-text learning package.');
                }}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-bold text-ink hover:bg-elevated"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>TXT</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  navigate('auditor', {
                    id: `pkg-audit-${Date.now()}`,
                    source: 'handoff',
                    sourceTool: 'agent',
                    fileName: 'accessible-learning-package.html',
                    mimeType: 'text/html',
                    kind: 'html',
                    text: result.packageHtml,
                    createdAt: Date.now(),
                    label: 'Audit Learning Package HTML',
                  })
                }
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-bold text-ink hover:bg-elevated"
              >
                <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
                <span>Open in Auditor</span>
              </button>
            </div>
          </div>

          {result.duplicates.length > 0 && (
            <div role="note" className="rounded-xl border border-warning bg-warning-soft p-3 text-xs text-warning">
              <strong>Duplicate / Overlapping Content Detected:</strong>{' '}
              {result.duplicates.map((d) => `${d.fileA} ↔ ${d.fileB} (~${d.overlapPercent}% ${d.reason})`).join(' • ')}
            </div>
          )}

          {/* Expandable Sections */}
          <div className="space-y-2">
            <details open className="rounded-xl border border-line bg-surface p-3.5">
              <summary className="cursor-pointer text-sm font-bold text-ink">
                Consolidated Summary ({result.summaryReport.readabilityLabel} • {result.summaryReport.gradeLevel})
              </summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-secondary">
                {result.summaryReport.summaryBullets.map((b, idx) => (
                  <li key={idx}>{b}</li>
                ))}
              </ul>
            </details>

            <details className="rounded-xl border border-line bg-surface p-3.5">
              <summary className="cursor-pointer text-sm font-bold text-ink">
                Cross-Document Topics &amp; Key Terminology ({result.topics.length})
              </summary>
              <div className="mt-2 flex flex-wrap gap-2">
                {result.topics.map((t) => (
                  <span key={t.topic} className="rounded-full border border-line bg-elevated px-3 py-1 text-xs font-semibold text-ink">
                    {t.topic} <span className="text-ink-muted">({t.sources.length} file{t.sources.length === 1 ? '' : 's'})</span>
                  </span>
                ))}
              </div>
            </details>

            <details className="rounded-xl border border-line bg-surface p-3.5">
              <summary className="cursor-pointer text-sm font-bold text-ink">
                Revision Flashcards ({result.flashcards.length}) &amp; Practice Questions ({result.questions.length})
              </summary>
              <div className="mt-3 space-y-2">
                {result.questions.map((q) => (
                  <details key={q.id} className="rounded-lg border border-line bg-elevated p-2.5 text-xs">
                    <summary className="cursor-pointer font-bold text-ink">{q.question}</summary>
                    <p className="mt-1.5 text-ink-secondary">
                      {q.answer} <span className="font-semibold text-accent">[{q.sourceFile} • ¶{q.sourceParagraph}]</span>
                    </p>
                  </details>
                ))}
                {result.questions.length === 0 && (
                  <p className="text-xs text-ink-muted">Insufficient extracted text to build grounded questions.</p>
                )}
              </div>
            </details>

            <details className="rounded-xl border border-line bg-surface p-3.5">
              <summary className="cursor-pointer text-sm font-bold text-ink">
                Accessibility Audit Report (axe-core)
              </summary>
              {result.auditReport ? (
                <div className="mt-2 space-y-1.5 text-xs text-ink-secondary">
                  <p>
                    <strong className="text-ink">Violations:</strong> {result.auditReport.violationCount} (Critical: {result.auditReport.countsByImpact.critical}, Serious: {result.auditReport.countsByImpact.serious}, Moderate: {result.auditReport.countsByImpact.moderate}, Minor: {result.auditReport.countsByImpact.minor}) •{' '}
                    <strong className="text-ink">Passed Rules:</strong> {result.auditReport.passCount} •{' '}
                    <strong className="text-ink">Manual Review:</strong> {result.auditReport.incompleteCount}
                  </p>
                  <p className="text-[11px] text-ink-muted">{result.auditReport.note}</p>
                </div>
              ) : (
                <div className="mt-2">
                  <button
                    type="button"
                    onClick={() => void handleReAuditPackage()}
                    className="touch-target rounded-lg border border-line bg-elevated px-3 py-1.5 text-xs font-bold text-ink"
                  >
                    Run axe-core Audit Now
                  </button>
                </div>
              )}
            </details>

            <details className="rounded-xl border border-line bg-surface p-3.5">
              <summary className="cursor-pointer text-sm font-bold text-ink">
                Extracted Text &amp; Source Attribution ({result.items.length} files)
              </summary>
              <div className="mt-3 space-y-3">
                {result.items.map((it) => (
                  <div key={it.id} className="rounded-lg border border-line bg-elevated p-3 text-xs">
                    <p className="font-bold text-ink">
                      <FileText className="mr-1 inline h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      {it.fileName} <span className="text-ink-muted">({it.engineLabel})</span>
                    </p>
                    <pre className="mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap font-sans text-ink-secondary">
                      {it.extractedText || it.error || 'No readable text extracted.'}
                    </pre>
                  </div>
                ))}
              </div>
            </details>
          </div>
        </section>
      )}

      {/* Cross-Document Search & Grounded Q&A */}
      <section className="ab-card space-y-3 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-ink">
              <Search className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Cross-Document Semantic Search &amp; Grounded Q&amp;A</span>
            </h3>
            <p className="text-xs text-ink-secondary">
              {activeCollectionLabel
                ? `Active collection: ${activeCollectionLabel} (${activeChunks.length} indexed passages)`
                : 'Transform a collection above or load a saved IndexedDB collection below.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            aria-label="Ask across all documents in collection"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCrossDocSearch();
            }}
            placeholder="Ask a question across all files in this collection…"
            className="touch-target min-w-[220px] flex-1 rounded-xl border border-line bg-surface px-3.5 text-sm text-ink"
          />
          <select
            aria-label="Filter by source file"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="touch-target rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink"
          >
            <option value="all">All sources ({availableSourceNames.length})</option>
            {availableSourceNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={searching || !searchQuery.trim() || activeChunks.length === 0}
            onClick={() => void handleCrossDocSearch()}
            className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-sm font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-40"
          >
            {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <BookOpen className="h-4 w-4" />}
            <span>Search</span>
          </button>
        </div>

        {searchModeUsed && (
          <p className="text-[11px] font-semibold text-accent">Retrieval Mode: {searchModeUsed}</p>
        )}
        {searchAnswer && (
          <div className="rounded-xl border border-line bg-elevated p-3 text-sm whitespace-pre-wrap text-ink">
            {searchAnswer}
          </div>
        )}
        {searchResults.length > 0 && (
          <ul className="space-y-2">
            {searchResults.map((m, idx) => (
              <li key={idx} className="rounded-xl border border-line bg-surface p-3 text-xs">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-accent">
                    [{m.fileName || 'Source'} • ¶{m.paragraphNumber}]
                  </span>
                  <span className="text-[11px] text-ink-muted">
                    Score: {m.hybridScore} (sem: {m.semanticScore}, lex: {m.lexicalScore})
                  </span>
                </div>
                <p className="text-ink-secondary">{m.text}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Saved Collections Manager (IndexedDB) */}
      <section className="ab-card space-y-3 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-ink">
            <Database className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>Saved Document Collections (Local IndexedDB)</span>
          </h3>
          {savedCollections.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                await clearAllVectors();
                setActiveChunks([]);
                setActiveCollectionLabel('');
                await refreshCollections();
                showToast('Deleted all local collections and vector embeddings.');
              }}
              className="touch-target rounded-lg border border-danger bg-danger-soft px-3 py-1.5 text-xs font-bold text-danger"
            >
              Delete All Collections
            </button>
          )}
        </div>
        {savedCollections.length === 0 ? (
          <p className="text-xs text-ink-muted">
            No multi-file collections stored locally yet. Run a transformation above to index a collection privately on your device.
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {savedCollections.map((col) => (
              <li key={col.collectionId} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface p-3 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-bold text-ink">{col.name}</p>
                  <p className="text-ink-muted">
                    {col.docCount} files • {col.chunkCount} passages • {col.model}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleLoadSavedCollection(col)}
                    className="rounded-lg border border-line bg-elevated px-2.5 py-1.5 font-bold text-accent hover:border-accent"
                  >
                    Load
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${col.name}`}
                    onClick={() => void handleDeleteCollection(col.collectionId)}
                    className="rounded-lg border border-line bg-elevated p-1.5 text-danger hover:bg-danger-soft"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
    </div>
  );
};
