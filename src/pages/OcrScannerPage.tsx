import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  Download,
  FileCode2,
  FileScan,
  Loader2,
  Sparkles,
  Upload,
  Volume2,
} from 'lucide-react';
import { createWorker } from 'tesseract.js';
import { ProcessingDisclosure } from '../components/ProcessingDisclosure';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { buildAccessibleDocumentHtml } from '../utils/accessibleExport';
import { createSamplePosterImageFile } from '../utils/demoAssets';
import { preprocessImageForOcr } from '../utils/imageAnalysis';
import { cleanOcrData } from '../utils/ocrCleanup';
import { downloadTextFile } from '../utils/subtitleFormat';

const OCR_LANGS = [
  { value: 'eng', label: 'English (eng)' },
  { value: 'hin', label: 'Hindi — हिन्दी (hin)' },
  { value: 'mar', label: 'Marathi — मराठी (mar)' },
  { value: 'eng+hin', label: 'English + Hindi' },
  { value: 'eng+mar', label: 'English + Marathi' },
];

export const OcrScannerPage: React.FC = () => {
  const { settings, t, announce } = useAccessibility();
  const { incomingPayload, clearIncomingPayload, navigate, speakText, showToast, addRecentItem } =
    useWorkspace();

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [sourceKind, setSourceKind] = useState<'upload' | 'demo'>('upload');
  const [ocrLang, setOcrLang] = useState<string>(
    settings.language === 'hi' ? 'hin' : settings.language === 'mr' ? 'mar' : 'eng'
  );
  const [grayscale, setGrayscale] = useState(true);
  const [highContrast, setHighContrast] = useState(true);
  const [invert, setInvert] = useState(false);
  const [appendMode, setAppendMode] = useState(false);
  const [filterNoise, setFilterNoise] = useState(true);
  const [scanCount, setScanCount] = useState(0);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [extractedText, setExtractedText] = useState('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const blobUrlRef = useRef<string | null>(null);

  const loadImageFile = useCallback((file: File, src: 'upload' | 'demo' = 'upload') => {
    const url = URL.createObjectURL(file);
    if (blobUrlRef.current && blobUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(blobUrlRef.current);
    }
    blobUrlRef.current = url;
    setImageUrl(url);
    setFileName(file.name);
    setSourceKind(src);
    if (!appendMode) {
      setExtractedText('');
      setScanCount(0);
    }
    setConfidence(null);
    setErrorMsg(null);
    setProgress(0);
  }, [appendMode]);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current && blobUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (incomingPayload?.file && incomingPayload.kind === 'image') {
      loadImageFile(incomingPayload.file, incomingPayload.source === 'demo' ? 'demo' : 'upload');
      clearIncomingPayload();
    } else if (incomingPayload?.objectUrl && incomingPayload.kind === 'image') {
      setImageUrl(incomingPayload.objectUrl);
      setFileName(incomingPayload.fileName);
      setSourceKind(incomingPayload.source === 'demo' ? 'demo' : 'upload');
      clearIncomingPayload();
    }
  }, [incomingPayload, clearIncomingPayload, loadImageFile]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    loadImageFile(file, 'upload');
  };

  const handleLoadSample = async () => {
    try {
      const sample = await createSamplePosterImageFile();
      setOcrLang('eng');
      loadImageFile(sample, 'demo');
      showToast('Loaded sample campus notice poster (runs real Tesseract OCR).');
    } catch {
      setErrorMsg('Could not generate sample poster image.');
    }
  };

  const runOcr = async () => {
    if (!imageUrl) return;
    setProcessing(true);
    setErrorMsg(null);
    setProgress(5);
    setStatusLabel('Preparing image enhancement…');

    let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
    try {
      const processedUrl = await preprocessImageForOcr(imageUrl, {
        upscale: true,
        grayscale,
        highContrast,
        invert,
      });

      setStatusLabel(`Loading Tesseract OCR engine (${ocrLang})…`);
      worker = await createWorker(ocrLang, 1, {
        logger: (m: { status?: string; progress?: number }) => {
          if (m.status) {
            setStatusLabel(m.status.replace(/_/g, ' '));
          }
          if (typeof m.progress === 'number') {
            setProgress(Math.max(10, Math.round(m.progress * 100)));
          }
        },
      });

      const { data } = await worker.recognize(processedUrl);
      const cleanedResult = filterNoise ? cleanOcrData(data as any) : null;
      const text = filterNoise ? cleanedResult!.text : (data.text || '').trim();
      const nextPageNum = scanCount + 1;
      if (appendMode && extractedText.trim() && text) {
        setExtractedText((prev) => `${prev.trim()}\n\n--- Page ${nextPageNum}: ${fileName || 'Scan'} ---\n${text}`);
        setScanCount(nextPageNum);
      } else {
        setExtractedText(text);
        setScanCount(text ? 1 : 0);
      }
      setConfidence(Math.round(data.confidence || 0));
      setProgress(100);
      setStatusLabel(
        cleanedResult && cleanedResult.droppedCount > 0
          ? `OCR completed (${cleanedResult.droppedCount} noisy fragments filtered)`
          : 'OCR completed'
      );
      announce(`Text extraction complete. Confidence ${Math.round(data.confidence || 0)} percent.`);

      addRecentItem({
        fileName: fileName || 'Scanned Image',
        kind: 'image',
        tool: 'ocr',
        source: sourceKind,
        summary: `${text.length} chars extracted (${ocrLang})`,
      });

      if (settings.autoSpeakOutputs && text) {
        speakText(text, `OCR: ${fileName}`);
      }
      if (!text) {
        setErrorMsg(
          'No readable text was detected. Try toggling High Contrast, Invert (for dark backgrounds), or switching language pack.'
        );
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          'OCR failed. First-time language packs need an internet connection to download into browser cache.'
      );
    } finally {
      if (worker) await worker.terminate().catch(() => {});
      setProcessing(false);
    }
  };

  const copyText = async () => {
    if (!extractedText) return;
    try {
      await navigator.clipboard.writeText(extractedText);
      setCopied(true);
      showToast(t('common.copied'));
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('Clipboard blocked by browser.');
    }
  };

  const sendToReader = () => {
    if (!extractedText.trim()) return;
    navigate('reader', {
      id: `ocr-doc-${Date.now()}`,
      source: 'handoff',
      sourceTool: 'ocr',
      fileName: `${fileName || 'scanned'}-ocr.txt`,
      mimeType: 'text/plain',
      kind: 'text',
      text: extractedText,
      createdAt: Date.now(),
      label: 'Extracted via Tesseract OCR',
    });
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
            {sourceKind === 'demo' && imageUrl ? t('badge.demo') : t('badge.offline')}
          </span>
          <ProcessingDisclosure mode="local" />
          <span className="rounded-full border border-line bg-elevated px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
            Tesseract.js WASM • EN / HI / MR
          </span>
        </div>
        <h1 className="font-display text-2xl font-extrabold text-ink sm:text-3xl">
          {t('ocr.title')}
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-secondary">{t('ocr.subtitle')}</p>
      </header>

      {/* Upload Controls */}
      <section className="ab-card flex flex-wrap items-center gap-3 rounded-2xl p-5">
        <label className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accent-ink hover:bg-accent-hover">
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>{t('ocr.upload')}</span>
          <input
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        <button
          type="button"
          onClick={handleLoadSample}
          className="touch-target inline-flex items-center gap-2 rounded-xl border border-line bg-elevated px-4 py-2.5 text-sm font-bold text-ink hover:border-accent"
        >
          <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
          <span>{t('ocr.sample')}</span>
        </button>

        <div className="flex items-center gap-2 sm:ml-auto">
          <label htmlFor="ocr-lang" className="text-xs font-bold uppercase text-ink-muted">
            {t('ocr.language')}
          </label>
          <select
            id="ocr-lang"
            value={ocrLang}
            onChange={(e) => setOcrLang(e.target.value)}
            className="touch-target rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink"
          >
            {OCR_LANGS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-danger bg-danger-soft p-4 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{errorMsg}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Image Preview & Preprocessing */}
        <section className="ab-card flex flex-col gap-4 rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-ink">
              {fileName || 'Input Image'}
            </h2>
            {imageUrl && (
              <span className="text-xs font-semibold text-ink-muted">
                {sourceKind === 'demo' ? 'Generated Sample Poster' : 'User Upload'}
              </span>
            )}
          </div>

          <div className="flex min-h-[260px] items-center justify-center overflow-hidden rounded-xl border border-dashed border-line bg-elevated p-3">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={`Preview of ${fileName || 'uploaded scan'}`}
                className="max-h-[380px] w-auto rounded-lg object-contain"
                style={{
                  filter: `${grayscale ? 'grayscale(1) ' : ''}${highContrast ? 'contrast(1.4) ' : ''}${invert ? 'invert(1)' : ''}`,
                }}
              />
            ) : (
              <div className="text-center text-sm text-ink-muted">
                <FileScan className="mx-auto mb-2 h-10 w-10 opacity-50" aria-hidden="true" />
                <p>Upload a screenshot, photo, or scanned page—or click “{t('ocr.sample')}”.</p>
              </div>
            )}
          </div>

          {/* Preprocessing toggles */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'gray', label: t('ocr.grayscale'), checked: grayscale, onChange: setGrayscale },
              { id: 'hc', label: t('ocr.contrast'), checked: highContrast, onChange: setHighContrast },
              { id: 'inv', label: t('ocr.invert'), checked: invert, onChange: setInvert },
              { id: 'app', label: 'Append multi-page scan', checked: appendMode, onChange: setAppendMode },
              { id: 'flt', label: 'Filter UI/icon noise', checked: filterNoise, onChange: setFilterNoise },
            ].map((opt) => (
              <label
                key={opt.id}
                className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink"
              >
                <input
                  type="checkbox"
                  checked={opt.checked}
                  onChange={(e) => opt.onChange(e.target.checked)}
                  className="h-4 w-4 accent-accent"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>

          <button
            type="button"
            disabled={!imageUrl || processing}
            onClick={runOcr}
            className="touch-target inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-45"
          >
            {processing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>{statusLabel || 'Extracting…'} ({progress}%)</span>
              </>
            ) : (
              <>
                <FileScan className="h-4 w-4" aria-hidden="true" />
                <span>{t('ocr.extract')}</span>
              </>
            )}
          </button>

          {processing && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
              <div
                className="h-full bg-accent transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          )}
        </section>

        {/* Extracted Text Result */}
        <section className="ab-card flex flex-col gap-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-ink">Extracted Text</h2>
            {confidence !== null && (
              <span className="rounded-full border border-success bg-success-soft px-2.5 py-0.5 text-xs font-bold text-success">
                Confidence: {confidence}%
              </span>
            )}
          </div>

          <textarea
            value={extractedText}
            onChange={(e) => setExtractedText(e.target.value)}
            rows={13}
            aria-label="Extracted OCR text (editable)"
            placeholder="Recognized text will appear here. You can edit any OCR mistakes before listening or exporting."
            className="min-h-[260px] w-full flex-1 rounded-xl border border-line bg-surface p-4 text-sm leading-relaxed text-ink"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!extractedText.trim()}
              onClick={() => speakText(extractedText, `OCR: ${fileName}`)}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-sm font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-40"
            >
              <Volume2 className="h-4 w-4" />
              <span>{t('ocr.readAloud')}</span>
            </button>

            <button
              type="button"
              disabled={!extractedText.trim()}
              onClick={sendToReader}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-sm font-semibold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <BookOpen className="h-4 w-4 text-accent" />
              <span>{t('ocr.sendReader')}</span>
            </button>

            <button
              type="button"
              disabled={!extractedText.trim()}
              onClick={copyText}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-sm font-semibold text-ink hover:bg-elevated disabled:opacity-40"
            >
              {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
              <span>{t('ocr.copy')}</span>
            </button>

            <button
              type="button"
              disabled={!extractedText.trim()}
              onClick={() => {
                downloadTextFile(`${fileName || 'ocr'}-text.txt`, extractedText);
                showToast('Downloaded extracted text file.');
              }}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-sm font-semibold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <Download className="h-4 w-4" />
              <span>{t('ocr.download')}</span>
            </button>

            <button
              type="button"
              disabled={!extractedText.trim()}
              onClick={() => {
                const html = buildAccessibleDocumentHtml({
                  title: fileName ? `OCR Export — ${fileName}` : 'OCR Scan Export',
                  text: extractedText,
                  lang: settings.language,
                  sourceNote: `Tesseract.js OCR (${ocrLang}) — verify critical numbers or names against original image`,
                });
                downloadTextFile(`${fileName || 'ocr'}-accessible.html`, html, 'text/html;charset=utf-8');
                showToast('Exported accessible semantic HTML5 file.');
              }}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-sm font-semibold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <FileCode2 className="h-4 w-4 text-accent" />
              <span>Export HTML</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
