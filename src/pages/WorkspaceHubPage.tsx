import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  Camera,
  ClipboardPaste,
  Compass,
  FileCode2,
  FileScan,
  FileText,
  Image as ImageIcon,
  Mic,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { FileInspection, ToolId } from '../types';
import {
  createSamplePdfFile,
  createSamplePosterImageFile,
  createSampleVttFile,
} from '../utils/demoAssets';
import { SystemReadinessPanel } from '../components/SystemReadinessPanel';
import { inspectFile, SUPPORTED_ACCEPT } from '../utils/fileRouter';

const TOOL_CARDS: {
  id: ToolId;
  icon: React.ComponentType<{ className?: string }>;
  summary: string;
  engine: string;
}[] = [
  {
    id: 'agent',
    icon: Bot,
    summary: 'Flagship multi-step orchestrator chaining OCR, summary, RAG, audit & speech.',
    engine: 'Allowlisted Agent',
  },
  {
    id: 'auditor',
    icon: FileCode2,
    summary: 'Audit uploaded/exported HTML safely inside a script-disabled axe-core iframe.',
    engine: 'axe-core (Offline)',
  },
  {
    id: 'camera',
    icon: Camera,
    summary: 'Capture webcam or mobile camera frames for scene summary + OCR reading aid.',
    engine: 'Camera + Local AI',
  },
  {
    id: 'captions',
    icon: Mic,
    summary: 'Real-time microphone speech-to-text with live audio meter & .VTT export.',
    engine: 'Web Speech API',
  },
  {
    id: 'tts',
    icon: Volume2,
    summary: 'Listen to any text in English, Hindi, or Marathi with sentence highlight.',
    engine: 'Speech Synthesis',
  },
  {
    id: 'image-ai',
    icon: ImageIcon,
    summary: 'Spoken accessibility descriptions via local Vision AI & visual metrics.',
    engine: 'ONNX Vision + CV',
  },
  {
    id: 'ocr',
    icon: FileScan,
    summary: 'Extract printed text from scans and posters in EN, HI, and MR.',
    engine: 'Tesseract.js WASM',
  },
  {
    id: 'reader',
    icon: BookOpen,
    summary: 'PDF/DOCX reader with Bionic Focus & auto-OCR for scanned PDFs.',
    engine: 'PDF.js + Mammoth',
  },
  {
    id: 'video',
    icon: Video,
    summary: 'Generate timestamped captions for uploaded videos/audio & export SRT/VTT.',
    engine: 'Local Whisper AI',
  },
];

export const WorkspaceHubPage: React.FC = () => {
  const { t, announce, contrastReport } = useAccessibility();
  const { navigate, startDemo, recentItems, showToast } = useWorkspace();

  const handlePasteQuickRead = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip || !clip.trim()) {
        showToast('Clipboard is empty. Copy any text first, then click Paste & Read.');
        return;
      }
      const trimmed = clip.trim();
      const wordCount = trimmed.split(/\s+/).length;
      navigate('reader', {
        id: `clip-${Date.now()}`,
        source: 'upload',
        sourceTool: 'workspace',
        fileName: 'Clipboard Note',
        mimeType: 'text/plain',
        kind: 'text',
        text: trimmed,
        createdAt: Date.now(),
        label: `${wordCount} words`,
      });
      showToast(`Loaded current clipboard text (${wordCount} words) into Document Reader.`);
    } catch {
      showToast('Clipboard permission denied. Use Ctrl+V inside the Reader or TTS Studio.');
    }
  };

  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [inspection, setInspection] = useState<FileInspection | null>(null);
  const [selectedSource, setSelectedSource] = useState<'upload' | 'demo'>('upload');

  const handleIncomingFile = (file: File, source: 'upload' | 'demo' = 'upload') => {
    const info = inspectFile(file);
    setSelectedFile(file);
    setInspection(info);
    setSelectedSource(source);
    announce(`Detected ${info.kind} file ${file.name}. ${info.recommendations.length} tools recommended.`);
  };

  const launchRecommended = (tool: ToolId) => {
    if (!selectedFile || !inspection) return;
    navigate(tool, {
      id: `ws-${Date.now()}`,
      source: selectedSource,
      sourceTool: 'workspace',
      fileName: selectedFile.name,
      mimeType: inspection.mimeType,
      kind: inspection.kind,
      file: selectedFile,
      createdAt: Date.now(),
      label: inspection.sizeLabel,
    });
  };

  const loadSamplePoster = async () => {
    const file = await createSamplePosterImageFile();
    handleIncomingFile(file, 'demo');
    showToast('Loaded sample campus poster — choose OCR or Image Descriptions below!');
  };

  const loadSamplePdf = () => {
    const file = createSamplePdfFile();
    handleIncomingFile(file, 'demo');
    showToast('Loaded real generated PDF — open in Document Reader to parse with PDF.js!');
  };

  const loadSampleVtt = () => {
    const file = createSampleVttFile();
    handleIncomingFile(file, 'demo');
    showToast('Loaded sample VTT subtitles — open in Video Studio or Reader!');
  };

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="ab-card relative overflow-hidden rounded-3xl p-6 sm:p-8 lg:p-10">
        <div className="max-w-3xl space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-accent-soft px-3 py-1 text-xs font-bold text-accent">
              {t('hero.eyebrow')}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-success bg-success-soft px-3 py-1 text-xs font-bold text-success">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {t('badge.free')} • {contrastReport.bodyRatio}:1 {contrastReport.bodyLevel}
            </span>
          </div>

          <h1 className="font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl lg:text-[2.65rem] lg:leading-[1.12]">
            {t('hero.title')}
          </h1>

          <p className="max-w-2xl text-base leading-relaxed text-ink-secondary">
            {t('hero.subtitle')}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => navigate('agent')}
              className="touch-target inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-accent-ink hover:bg-accent-hover"
            >
              <Bot className="h-4 w-4" aria-hidden="true" />
              <span>Open Bridge Agent</span>
            </button>
            <button
              type="button"
              onClick={startDemo}
              className="touch-target inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink hover:bg-elevated"
            >
              <Compass className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>{t('hero.tryDemo')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('captions')}
              className="touch-target inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink hover:bg-elevated"
            >
              <Mic className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>{t('nav.captions')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handlePasteQuickRead()}
              className="touch-target inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink hover:bg-elevated"
            >
              <ClipboardPaste className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Paste &amp; Read</span>
            </button>
          </div>
        </div>
      </section>

      {/* System Readiness & Offline AI Model Pre-Cache Dashboard */}
      <SystemReadinessPanel />

      {/* Unified Smart Dropzone */}
      <section aria-label="Smart content router" className="ab-card rounded-3xl p-6">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) handleIncomingFile(dropped, 'upload');
          }}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition ${
            dragActive
              ? 'border-accent bg-accent-soft'
              : 'border-line bg-elevated hover:border-accent'
          }`}
        >
          <span className="mb-3 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-surface text-accent shadow-sm border border-line">
            <UploadCloud className="h-7 w-7" aria-hidden="true" />
          </span>
          <h2 className="font-display text-lg font-extrabold text-ink">{t('hero.dropTitle')}</h2>
          <p className="mt-1 max-w-xl text-sm text-ink-muted">{t('hero.dropSub')}</p>

          <label className="touch-target mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-accent-ink hover:bg-accent-hover">
            <span>{t('hero.browse')}</span>
            <input
              type="file"
              accept={SUPPORTED_ACCEPT}
              onChange={(e) => {
                const picked = e.target.files?.[0];
                if (picked) handleIncomingFile(picked, 'upload');
              }}
              className="sr-only"
            />
          </label>
        </div>

        {/* Auto-Recommended Tools for Detected File */}
        {inspection && selectedFile && (
          <div className="mt-5 rounded-2xl border-2 border-accent bg-accent-soft p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-accent-ink">
                  <FileText className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-ink">{selectedFile.name}</h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        selectedSource === 'demo'
                          ? 'bg-warning-soft text-warning border border-warning'
                          : 'bg-success-soft text-success border border-success'
                      }`}
                    >
                      {selectedSource === 'demo' ? t('badge.demo') : t('badge.live')}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-ink-secondary">
                    Detected: <strong className="uppercase">{inspection.kind}</strong> • {inspection.sizeLabel} • {t('hero.recommended')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  setInspection(null);
                }}
                aria-label={t('hero.clearFile')}
                className="touch-target inline-flex items-center justify-center rounded-xl border border-line bg-surface px-3 text-ink hover:bg-elevated"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              {inspection.recommendations.map((rec) => (
                <button
                  key={rec.tool}
                  type="button"
                  onClick={() => launchRecommended(rec.tool)}
                  className={`flex flex-col items-start justify-between gap-2 rounded-xl border p-4 text-left transition ${
                    rec.primary
                      ? 'border-accent bg-surface shadow-sm hover:bg-elevated'
                      : 'border-line bg-surface hover:border-accent'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-extrabold text-ink">
                        {t(`nav.${rec.tool}`)}
                      </span>
                      {rec.primary && (
                        <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold text-accent-ink">
                          BEST MATCH
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                      {t(rec.reasonKey)}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-accent">
                    {t('hero.openTool')} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* One-Click Real Sample Assets */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-line pt-4">
          <span className="flex items-center gap-1.5 text-xs font-bold text-ink-muted">
            <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            {t('hero.quickSamples')}:
          </span>
          <button
            type="button"
            onClick={() => void loadSamplePoster()}
            className="touch-target rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink hover:border-accent hover:bg-elevated"
          >
            {t('hero.samplePoster')}
          </button>
          <button
            type="button"
            onClick={loadSamplePdf}
            className="touch-target rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink hover:border-accent hover:bg-elevated"
          >
            {t('hero.samplePdf')}
          </button>
          <button
            type="button"
            onClick={loadSampleVtt}
            className="touch-target rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink hover:border-accent hover:bg-elevated"
          >
            {t('hero.sampleVtt')}
          </button>
        </div>
      </section>

      {/* All Accessibility Tools Grid */}
      <section>
        <h2 className="mb-4 font-display text-xl font-extrabold text-ink">{t('hero.allTools')}</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {TOOL_CARDS.map(({ id, icon: Icon, summary, engine }) => (
            <button
              key={id}
              type="button"
              onClick={() => navigate(id)}
              className="ab-card group flex flex-col justify-between gap-4 rounded-2xl p-5 text-left transition hover:border-accent"
            >
              <div>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="rounded-full border border-line bg-elevated px-2.5 py-0.5 text-[11px] font-bold text-ink-muted">
                    {engine}
                  </span>
                </div>
                <h3 className="font-display text-base font-extrabold text-ink">
                  {t(`nav.${id}`)}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">{summary}</p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-accent group-hover:underline">
                {t('hero.openTool')} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Unified Activity */}
      <section className="ab-card rounded-2xl p-6">
        <h2 className="mb-3 font-display text-lg font-extrabold text-ink">{t('hero.recent')}</h2>
        {recentItems.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('hero.noRecent')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {recentItems.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-bold text-ink">{item.fileName}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        item.source === 'demo'
                          ? 'bg-warning-soft text-warning'
                          : 'bg-success-soft text-success'
                      }`}
                    >
                      {item.source === 'demo' ? 'DEMO' : item.source}
                    </span>
                  </div>
                  <div className="text-xs text-ink-muted">
                    {t(`nav.${item.tool}`)} {item.summary ? `• ${item.summary}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(item.tool)}
                  className="text-xs font-bold text-accent hover:underline"
                >
                  Open {t(`nav.${item.tool}`)} →
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
