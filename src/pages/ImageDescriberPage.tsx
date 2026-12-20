import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Copy,
  FileScan,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Sparkles,
  Square,
  Upload,
  Volume2,
} from 'lucide-react';
import { createWorker } from 'tesseract.js';
import { ProcessingDisclosure } from '../components/ProcessingDisclosure';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { diagnoseImageVisuals, type SmartDiagnostic } from '../utils/contentDiagnostics';
import { createSamplePosterImageFile } from '../utils/demoAssets';
import { analyzeImageCanvas, preprocessImageForOcr, type ImageVisualReport } from '../utils/imageAnalysis';
import { cleanCaptionText, cleanOcrData, mergeOcrPasses } from '../utils/ocrCleanup';
import {
  cancelActiveMlTasks,
  formatMlProgress,
  runLocalImageCaption,
} from '../utils/mlClient';
import { describeImageWithOptionalGemini } from '../utils/optionalGemini';

type PurposeMode = 'summary' | 'accessibility' | 'text';

export const ImageDescriberPage: React.FC = () => {
  const { settings, geminiApiKey, t, announce, setIsSettingsOpen } = useAccessibility();
  const { incomingPayload, clearIncomingPayload, navigate, speakText, showToast, addRecentItem } =
    useWorkspace();
  const blobUrlRef = useRef<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [sourceKind, setSourceKind] = useState<'upload' | 'demo'>('upload');
  const [mode, setMode] = useState<PurposeMode>('accessibility');

  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [engineUsed, setEngineUsed] = useState<string>('');
  const [description, setDescription] = useState('');
  const [visualReport, setVisualReport] = useState<ImageVisualReport | null>(null);
  const [diagnostics, setDiagnostics] = useState<SmartDiagnostic[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadFile = useCallback((nextFile: File, src: 'upload' | 'demo' = 'upload') => {
    const url = URL.createObjectURL(nextFile);
    if (blobUrlRef.current && blobUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(blobUrlRef.current);
    }
    blobUrlRef.current = url;
    setImageUrl(url);
    setFile(nextFile);
    setSourceKind(src);
    setDescription('');
    setVisualReport(null);
    setDiagnostics([]);
    setEngineUsed('');
    setErrorMsg(null);
    setProgress(null);
  }, []);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current && blobUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (incomingPayload?.file && incomingPayload.kind === 'image') {
      loadFile(incomingPayload.file, incomingPayload.source === 'demo' ? 'demo' : 'upload');
      clearIncomingPayload();
    }
  }, [incomingPayload, clearIncomingPayload, loadFile]);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    loadFile(f, 'upload');
  };

  const handleSample = async () => {
    const poster = await createSamplePosterImageFile();
    loadFile(poster, 'demo');
    showToast('Loaded sample campus notice poster.');
  };

  const runDescription = async () => {
    if (!imageUrl || !file) return;
    setLoading(true);
    setErrorMsg(null);
    setProgress(10);
    setDescription('');

    try {
      // Step 1: Always run instant deterministic Canvas visual analysis (100% offline)
      setStatusMsg('Analyzing composition, lighting, and color palette…');
      const report = await analyzeImageCanvas(imageUrl);
      setVisualReport(report);
      setDiagnostics(diagnoseImageVisuals(report));

      // Step 2: Optional user-supplied Gemini API key (memory/session only — never localStorage)
      if (geminiApiKey.trim()) {
        try {
          setStatusMsg(`Generating description via optional Gemini (${settings.geminiModel})…`);
          setProgress(55);
          const aiText = await describeImageWithOptionalGemini(
            geminiApiKey,
            settings.geminiModel,
            file,
            mode,
            settings.language
          );
          setDescription(aiText);
          setEngineUsed(`Optional Gemini (${settings.geminiModel}, external API)`);
          setProgress(100);
          announce('Image description generated.');
          if (settings.autoSpeakOutputs) speakText(aiText, 'Image Description');
          addRecentItem({
            fileName: file.name,
            kind: 'image',
            tool: 'image-ai',
            source: sourceKind,
            summary: 'Described via Gemini API',
          });
          setLoading(false);
          return;
        } catch (gemErr: any) {
          setErrorMsg(
            `Optional Gemini call failed (${gemErr?.message || 'error'}). Falling back cleanly to local analysis.`
          );
        }
      }

      // Step 3: Text & Signs OCR mode (Upscaled + Dual-Pass on dark images + noise filtering)
      if (mode === 'text') {
        setStatusMsg('Enhancing image & scanning readable text via Tesseract.js OCR…');
        const lang = settings.language === 'hi' ? 'hin' : settings.language === 'mr' ? 'mar' : 'eng';
        const normalUrl = await preprocessImageForOcr(imageUrl, {
          upscale: true,
          grayscale: true,
          highContrast: true,
        });
        const worker = await createWorker(lang, 1, {
          logger: (m: { progress?: number }) => {
            if (typeof m.progress === 'number') setProgress(Math.max(15, Math.round(m.progress * 100)));
          },
        });
        const normalRun = await worker.recognize(normalUrl);
        let cleaned = cleanOcrData(normalRun.data as any);

        if (report.brightness === 'dark' || report.brightness === 'very dark') {
          setStatusMsg('Dark image detected — running inverted pass for light text…');
          const invUrl = await preprocessImageForOcr(imageUrl, {
            upscale: true,
            grayscale: true,
            highContrast: true,
            invert: true,
          });
          const invRun = await worker.recognize(invUrl);
          cleaned = mergeOcrPasses(cleaned, cleanOcrData(invRun.data as any));
        }

        await worker.terminate().catch(() => {});
        const foundText = cleaned.text;
        const note =
          cleaned.droppedCount > 0
            ? ` (${cleaned.droppedCount} noisy icon/symbol fragments filtered)`
            : '';
        const combined = foundText
          ? `Visible readable text${note}:\n\n${foundText}\n\nVisual context: ${report.summarySentence}`
          : `No clear printed text was detected. Visual context: ${report.summarySentence}`;
        setDescription(combined);
        setEngineUsed(`Local OCR (${lang}, filtered) + Canvas Visual Analyzer`);
        setProgress(100);
        if (settings.autoSpeakOutputs) speakText(combined, 'Image Text Description');
        setLoading(false);
        return;
      }

      // Step 4: Zero-Cost Local Neural Vision AI (Transformers.js Web Worker)
      let neuralCaption = '';
      try {
        const res = await runLocalImageCaption(imageUrl, (ev) => {
          setStatusMsg(formatMlProgress(ev));
          if (typeof ev.progress === 'number') setProgress(ev.progress);
        });
        neuralCaption = res.caption;
      } catch (mlErr: any) {
        setStatusMsg('Neural model unavailable offline — using deterministic visual report.');
        setErrorMsg(
          `Local neural vision model could not load (${mlErr?.message || 'network/cache unavailable'}). Showing real deterministic visual analysis below.`
        );
      }

      let ocrSnippet = '';
      if (mode === 'accessibility' && report.likelyDocumentOrText) {
        try {
          setStatusMsg('High text density detected — extracting clean readable text…');
          const lang = settings.language === 'hi' ? 'hin' : settings.language === 'mr' ? 'mar' : 'eng';
          const normalUrl = await preprocessImageForOcr(imageUrl, {
            upscale: true,
            grayscale: true,
            highContrast: true,
          });
          const worker = await createWorker(lang);
          const normalRun = await worker.recognize(normalUrl);
          let cleaned = cleanOcrData(normalRun.data as any);
          if (report.brightness === 'dark' || report.brightness === 'very dark') {
            const invUrl = await preprocessImageForOcr(imageUrl, {
              upscale: true,
              grayscale: true,
              highContrast: true,
              invert: true,
            });
            const invRun = await worker.recognize(invUrl);
            cleaned = mergeOcrPasses(cleaned, cleanOcrData(invRun.data as any));
          }
          await worker.terminate().catch(() => {});
          if (cleaned.text.length > 5) ocrSnippet = cleaned.text.slice(0, 480);
        } catch {
          // Non-fatal
        }
      }

      const parts: string[] = [];
      if (neuralCaption) {
        const cap = cleanCaptionText(neuralCaption);
        if (cap) {
          parts.push(`Scene summary (AI estimate — may miss fine details): ${cap}.`);
        }
      }
      if (mode === 'accessibility' || !neuralCaption) {
        parts.push(report.summarySentence);
      }
      if (ocrSnippet) {
        parts.push(`Detected embedded text: "${ocrSnippet}${ocrSnippet.length >= 420 ? '…' : ''}"`);
      }

      const finalDescription = parts.join('\n\n');
      setDescription(finalDescription);
      setEngineUsed(
        neuralCaption
          ? `Local Vision AI (vit-gpt2 ONNX)${ocrSnippet ? ' + OCR' : ''} + Canvas Analyzer`
          : 'Offline Canvas Visual Analyzer'
      );
      setProgress(100);
      announce('Image description ready.');

      addRecentItem({
        fileName: file.name,
        kind: 'image',
        tool: 'image-ai',
        source: sourceKind,
        summary: neuralCaption ? `Local Vision AI` : 'Visual Analysis',
      });

      if (settings.autoSpeakOutputs && finalDescription) {
        speakText(finalDescription, 'Image Description');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to analyze image.');
    } finally {
      setLoading(false);
      setStatusMsg('');
    }
  };

  return (
    <div className="space-y-6">
      <header>
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
              sourceKind === 'demo' && imageUrl
                ? 'border-warning bg-warning-soft text-warning'
                : 'border-success bg-success-soft text-success'
            }`}
          >
            {sourceKind === 'demo' && imageUrl ? t('badge.demo') : t('badge.free')}
          </span>
          <ProcessingDisclosure mode={geminiApiKey.trim() ? 'external' : 'local'} />
          <span className="rounded-full border border-line bg-elevated px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
            Local ONNX Vision AI + Canvas CV {geminiApiKey.trim() ? `+ ${settings.geminiModel}` : ''}
          </span>
        </div>
        <h1 className="font-display text-2xl font-extrabold text-ink sm:text-3xl">
          {t('img.title')}
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-secondary">{t('img.subtitle')}</p>
      </header>

      <section className="ab-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accent-ink hover:bg-accent-hover">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{t('img.upload')}</span>
            <input type="file" accept="image/*" onChange={handleUpload} className="sr-only" />
          </label>
          <button
            type="button"
            onClick={handleSample}
            className="touch-target inline-flex items-center gap-2 rounded-xl border border-line bg-elevated px-4 py-2.5 text-sm font-bold text-ink hover:border-accent"
          >
            <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{t('img.sample')}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setIsSettingsOpen(true)}
          className="text-xs font-semibold text-accent underline underline-offset-2"
        >
          {geminiApiKey.trim()
            ? 'Optional Gemini key active (memory/session only — Manage)'
            : 'Optional: add free Gemini key for EN/HI/MR diagrams'}
        </button>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-warning bg-warning-soft p-4 text-sm text-warning"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{errorMsg}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left: Preview & Purpose Mode */}
        <section className="ab-card flex flex-col gap-4 rounded-2xl p-5">
          <div className="flex min-h-[260px] items-center justify-center overflow-hidden rounded-xl border border-dashed border-line bg-elevated p-3">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={description ? description.slice(0, 140) : `Uploaded image ${file?.name || ''}`}
                className="max-h-[360px] w-auto rounded-lg object-contain"
              />
            ) : (
              <div className="text-center text-sm text-ink-muted">
                <ImageIcon className="mx-auto mb-2 h-10 w-10 opacity-50" aria-hidden="true" />
                <p>Upload any photo, diagram, poster, or screenshot to generate a spoken description.</p>
              </div>
            )}
          </div>

          <fieldset>
            <legend className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
              Description Mode
            </legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  { id: 'summary', label: t('img.mode.summary') },
                  { id: 'accessibility', label: t('img.mode.accessibility') },
                  { id: 'text', label: t('img.mode.text') },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={mode === m.id}
                  onClick={() => setMode(m.id)}
                  className={`touch-target rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    mode === m.id
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-surface text-ink-secondary hover:bg-elevated'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!imageUrl || loading}
              onClick={runDescription}
              className="touch-target flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-45"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="truncate">{statusMsg || 'Analyzing…'}</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>{t('img.analyze')}</span>
                </>
              )}
            </button>

            {loading && (
              <button
                type="button"
                onClick={() => cancelActiveMlTasks('Image description cancelled.')}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-danger bg-danger-soft px-4 py-3 text-sm font-bold text-danger"
              >
                <Square className="h-4 w-4" />
                <span>Cancel</span>
              </button>
            )}

            {!loading && errorMsg && imageUrl && (
              <button
                type="button"
                onClick={runDescription}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-3 text-sm font-bold text-ink hover:bg-elevated"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Retry</span>
              </button>
            )}
          </div>

          {loading && progress !== null && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
              <div className="h-full bg-accent transition-all" style={{ width: `${progress}%` }} />
            </div>
          )}
        </section>

        {/* Right: Generated Description & Visual Metadata */}
        <section className="ab-card flex flex-col gap-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-ink">Generated Description</h2>
            {engineUsed && (
              <span className="rounded-full border border-line bg-elevated px-2.5 py-0.5 text-[11px] font-bold text-ink-secondary">
                {engineUsed}
              </span>
            )}
          </div>

          <div
            aria-live="polite"
            className="min-h-[160px] flex-1 whitespace-pre-wrap rounded-xl border border-line bg-elevated p-4 text-sm leading-relaxed text-ink"
          >
            {description ||
              'Upload an image and click "Generate Description". First run of local Vision AI downloads a free ~151 MB ONNX model into your browser cache (no paid API required).'}
          </div>

          {diagnostics.length > 0 && (
            <div className="space-y-2 rounded-xl border border-line bg-surface p-3.5 text-xs">
              <div className="font-bold text-ink">Smart Accessibility Suggestions</div>
              {diagnostics.map((d) => (
                <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-elevated px-3 py-2">
                  <div>
                    <div className="font-bold text-ink">{d.title}</div>
                    <div className="text-ink-muted">{d.detail}</div>
                  </div>
                  {d.suggestedTool && file && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(d.suggestedTool!, {
                          id: `diag-img-${Date.now()}`,
                          source: 'handoff',
                          sourceTool: 'image-ai',
                          fileName: file.name,
                          mimeType: file.type,
                          kind: 'image',
                          file,
                          createdAt: Date.now(),
                        })
                      }
                      className="rounded-lg bg-accent px-2.5 py-1.5 font-bold text-accent-ink"
                    >
                      {d.actionLabel || 'Open'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {visualReport && (
            <div className="space-y-2.5 rounded-xl border border-line bg-surface p-4 text-xs">
              <div className="font-bold text-ink">Visual Accessibility Metrics</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg bg-elevated p-2">
                  <div className="text-ink-muted">Size</div>
                  <div className="font-mono font-bold text-ink">
                    {visualReport.width}×{visualReport.height}
                  </div>
                </div>
                <div className="rounded-lg bg-elevated p-2">
                  <div className="text-ink-muted">Lighting</div>
                  <div className="font-bold capitalize text-ink">{visualReport.brightness}</div>
                </div>
                <div className="rounded-lg bg-elevated p-2">
                  <div className="text-ink-muted">Contrast</div>
                  <div className="font-bold capitalize text-ink">{visualReport.contrast}</div>
                </div>
                <div className="rounded-lg bg-elevated p-2">
                  <div className="text-ink-muted">Text Likely</div>
                  <div className="font-bold text-ink">
                    {visualReport.likelyDocumentOrText ? 'Yes' : 'Low'}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {visualReport.dominantColors.map((c) => (
                  <span
                    key={c.name}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-elevated px-2.5 py-1 text-[11px] font-semibold text-ink"
                  >
                    <span
                      className="h-3 w-3 rounded-full border border-black/20"
                      style={{ backgroundColor: c.hex }}
                      aria-hidden="true"
                    />
                    {c.name} ({c.percent}%)
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!description}
              onClick={() => speakText(description, 'Image Description')}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-sm font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-40"
            >
              <Volume2 className="h-4 w-4" />
              <span>{t('img.speak')}</span>
            </button>

            <button
              type="button"
              disabled={!file}
              onClick={() => {
                if (!file) return;
                navigate('ocr', {
                  id: `img-ocr-${Date.now()}`,
                  source: 'handoff',
                  sourceTool: 'image-ai',
                  fileName: file.name,
                  mimeType: file.type,
                  kind: 'image',
                  file,
                  createdAt: Date.now(),
                  label: 'Sent from Image Describer',
                });
              }}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-sm font-semibold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <FileScan className="h-4 w-4 text-accent" />
              <span>{t('img.sendOcr')}</span>
            </button>

            <button
              type="button"
              disabled={!description}
              onClick={async () => {
                await navigator.clipboard.writeText(description).catch(() => {});
                showToast(t('common.copied'));
              }}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-sm font-semibold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <Copy className="h-4 w-4" />
              <span>Copy</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
