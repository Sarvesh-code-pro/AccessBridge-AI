import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Download,
  FileCode2,
  FileScan,
  Loader2,
  Printer,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { AskDocumentPanel } from '../components/AskDocumentPanel';
import { ProcessingDisclosure } from '../components/ProcessingDisclosure';
import { buildAccessibleDocumentHtml } from '../utils/accessibleExport';
import { diagnoseDocumentContent } from '../utils/contentDiagnostics';
import { analyzeTextIntelligence } from '../utils/textIntelligence';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';
import { createWorker } from 'tesseract.js';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  createSamplePdfFile,
  SAMPLE_DOCUMENT_EN,
  SAMPLE_DOCUMENT_HI,
  SAMPLE_DOCUMENT_MR,
} from '../utils/demoAssets';
import { downloadTextFile } from '../utils/subtitleFormat';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function renderBionicWord(word: string, key: number) {
  // Keep Devanagari / non-ASCII scripts intact to avoid splitting combining marks (matras)
  if (/[^\u0000-\u007F]/.test(word)) {
    return <span key={key}>{word}</span>;
  }
  if (word.length <= 2) return <strong key={key}>{word}</strong>;
  const split = Math.ceil(word.length * 0.45);
  return (
    <span key={key}>
      <strong className="font-extrabold">{word.slice(0, split)}</strong>
      {word.slice(split)}
    </span>
  );
}

function splitSentences(text: string): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const parts = cleaned.match(/[^.!?।]+[.!?।]+|[^.!?।]+$/g);
  return parts ? parts.map((s) => s.trim()).filter(Boolean) : [cleaned];
}

export const DocumentReaderPage: React.FC = () => {
  const { settings, t, announce } = useAccessibility();
  const { incomingPayload, clearIncomingPayload, navigate, speech, speakText, showToast, addRecentItem } =
    useWorkspace();

  const [docTitle, setDocTitle] = useState('');
  const [docText, setDocText] = useState('');
  const [sourceKind, setSourceKind] = useState<'upload' | 'demo' | 'handoff' | 'camera' | 'agent'>('upload');
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [looksScanned, setLooksScanned] = useState(false);

  const [bionicMode, setBionicMode] = useState(false);
  const [readerWidth, setReaderWidth] = useState<'narrow' | 'comfortable' | 'wide'>('comfortable');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const parseFile = useCallback(
    async (file: File, src: 'upload' | 'demo' = 'upload') => {
      setLoading(true);
      setErrorMsg(null);
      setLooksScanned(false);
      setPageCount(null);
      setPdfFile(null);
      setDocTitle(file.name);
      setSourceKind(src);

      try {
        const lower = file.name.toLowerCase();

        if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
          setStatusMsg('Extracting text from PDF pages…');
          setPdfFile(file);
          const buffer = await file.arrayBuffer();
          const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
          setPageCount(pdf.numPages);

          const pages: string[] = [];
          for (let i = 1; i <= pdf.numPages; i++) {
            setStatusMsg(`Reading page ${i} of ${pdf.numPages}…`);
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();
            const text = content.items
              .map((item: any) => (typeof item.str === 'string' ? item.str : ''))
              .join(' ')
              .replace(/\s+/g, ' ')
              .trim();
            if (text) pages.push(text);
          }

          const combined = pages.join('\n\n').trim();
          setDocText(combined);

          if (combined.length < 30) {
            setLooksScanned(true);
            setErrorMsg(
              'This PDF appears to be scanned/image-only (almost no selectable text). Click "Run OCR on Scanned PDF" below to extract text with Tesseract.js!'
            );
          } else {
            announce(`Loaded PDF ${file.name} with ${pdf.numPages} pages.`);
            addRecentItem({
              fileName: file.name,
              kind: 'document',
              tool: 'reader',
              source: src,
              summary: `${pdf.numPages} page(s)`,
            });
          }
        } else if (lower.endsWith('.docx')) {
          setStatusMsg('Parsing Word (.docx) document…');
          const buffer = await file.arrayBuffer();
          const result = await mammoth.extractRawText({ arrayBuffer: buffer });
          const text = (result.value || '').trim();
          setDocText(text);
          announce(`Loaded DOCX document ${file.name}`);
          addRecentItem({
            fileName: file.name,
            kind: 'document',
            tool: 'reader',
            source: src,
            summary: `${text.split(/\s+/).length} words`,
          });
        } else {
          setStatusMsg('Reading text file…');
          const text = await file.text();
          setDocText(text.trim());
          announce(`Loaded text document ${file.name}`);
          addRecentItem({
            fileName: file.name,
            kind: 'text',
            tool: 'reader',
            source: src,
            summary: `${text.trim().split(/\s+/).length} words`,
          });
        }
      } catch (err: any) {
        setErrorMsg(err?.message || 'Could not read document file.');
      } finally {
        setLoading(false);
        setStatusMsg('');
      }
    },
    [addRecentItem, announce]
  );

  useEffect(() => {
    if (!incomingPayload) return;
    if (incomingPayload.text) {
      setDocTitle(incomingPayload.fileName);
      setDocText(incomingPayload.text);
      setSourceKind(incomingPayload.source);
      setPageCount(null);
      setLooksScanned(false);
      clearIncomingPayload();
    } else if (
      incomingPayload.file &&
      (incomingPayload.kind === 'document' || incomingPayload.kind === 'text' || incomingPayload.kind === 'subtitle')
    ) {
      void parseFile(incomingPayload.file, incomingPayload.source === 'demo' ? 'demo' : 'upload');
      clearIncomingPayload();
    }
  }, [incomingPayload, clearIncomingPayload, parseFile]);

  const runScannedPdfOcr = async () => {
    if (!pdfFile) return;
    setLoading(true);
    setErrorMsg(null);
    let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
    try {
      const buffer = await pdfFile.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
      const maxPages = Math.min(pdf.numPages, 5);
      const lang = settings.language === 'hi' ? 'hin' : settings.language === 'mr' ? 'mar' : 'eng';
      setStatusMsg(`Loading Tesseract OCR (${lang}) for scanned PDF…`);
      worker = await createWorker(lang);

      const pageTexts: string[] = [];
      for (let i = 1; i <= maxPages; i++) {
        setStatusMsg(`OCR scanning page ${i} of ${maxPages}…`);
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: 1.8 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        await page.render({ canvasContext: ctx, viewport }).promise;
        const { data } = await worker.recognize(canvas);
        const t = (data.text || '').trim();
        if (t) pageTexts.push(`--- Page ${i} ---\n${t}`);
      }

      const full = pageTexts.join('\n\n').trim();
      setDocText(full);
      setLooksScanned(false);
      if (pdf.numPages > maxPages) {
        showToast(`OCR scanned first ${maxPages} of ${pdf.numPages} pages for fast browser performance.`);
      }
      announce('Scanned PDF OCR finished.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Scanned PDF OCR failed.');
    } finally {
      if (worker) await worker.terminate().catch(() => {});
      setLoading(false);
      setStatusMsg('');
    }
  };

  const loadSampleGuide = () => {
    const sample =
      settings.language === 'hi'
        ? SAMPLE_DOCUMENT_HI
        : settings.language === 'mr'
          ? SAMPLE_DOCUMENT_MR
          : SAMPLE_DOCUMENT_EN;
    setDocTitle(sample.title);
    setDocText(sample.text);
    setSourceKind('demo');
    setPageCount(null);
    setLooksScanned(false);
    setErrorMsg(null);
  };

  const handleRealSamplePdf = async () => {
    const file = createSamplePdfFile();
    await parseFile(file, 'demo');
    showToast('Parsed a real generated PDF using PDF.js!');
  };

  const paragraphs = useMemo(
    () =>
      docText
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean),
    [docText]
  );

  const isReadingThisDoc =
    speech.status !== 'idle' && speech.title === (docTitle || 'Document Reader');
  const activeSentenceText = isReadingThisDoc ? speech.sentences[speech.currentIndex] || '' : '';

  const wordCount = docText.trim() ? docText.trim().split(/\s+/).length : 0;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 180));
  const intelligence = useMemo(() => analyzeTextIntelligence(docText), [docText]);
  const contentDiagnostics = useMemo(
    () => (docText ? diagnoseDocumentContent({ text: docText, isPdf: Boolean(pdfFile), pageCount }) : []),
    [docText, pdfFile, pageCount]
  );
  const [showSummaryPanel, setShowSummaryPanel] = useState(true);

  const maxWidthClass =
    readerWidth === 'narrow' ? 'max-w-xl' : readerWidth === 'wide' ? 'max-w-5xl' : 'max-w-3xl';

  return (
    <div className="space-y-6">
      <header>
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
              sourceKind === 'demo' && docText
                ? 'border-warning bg-warning-soft text-warning'
                : 'border-success bg-success-soft text-success'
            }`}
          >
            {sourceKind === 'demo' && docText ? t('badge.demo') : t('badge.offline')}
          </span>
          <ProcessingDisclosure mode="local" />
          <span className="rounded-full border border-line bg-elevated px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
            PDF.js + Mammoth DOCX + Scanned OCR Fallback
          </span>
        </div>
        <h1 className="font-display text-2xl font-extrabold text-ink sm:text-3xl">
          {t('reader.title')}
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-secondary">{t('reader.subtitle')}</p>
      </header>

      {/* Toolbar */}
      <section className="ab-card flex flex-wrap items-center gap-2.5 rounded-2xl p-5">
        <label className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accent-ink hover:bg-accent-hover">
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>{t('reader.upload')}</span>
          <input
            type="file"
            accept=".pdf,.docx,.txt,.md,.csv,.vtt,.srt"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void parseFile(f, 'upload');
            }}
            className="sr-only"
          />
        </label>

        <button
          type="button"
          onClick={loadSampleGuide}
          className="touch-target inline-flex items-center gap-2 rounded-xl border border-line bg-elevated px-4 py-2.5 text-sm font-bold text-ink hover:border-accent"
        >
          <Sparkles className="h-4 w-4 text-accent" />
          <span>{t('reader.sample')}</span>
        </button>

        <button
          type="button"
          onClick={handleRealSamplePdf}
          className="touch-target inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-elevated"
        >
          <BookOpen className="h-4 w-4 text-accent" />
          <span>{t('reader.samplePdf')}</span>
        </button>

        {docText && (
          <button
            type="button"
            onClick={() => {
              setDocText('');
              setDocTitle('');
              setPageCount(null);
              setPdfFile(null);
              setLooksScanned(false);
              setErrorMsg(null);
              setStatusMsg('');
              showToast('Cleared loaded document.');
            }}
            className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-semibold text-danger hover:bg-danger-soft"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}

        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-bold text-ink">
            <input
              type="checkbox"
              checked={bionicMode}
              onChange={(e) => setBionicMode(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            <span>{t('reader.bionic')}</span>
          </label>

          <select
            aria-label="Reading column width"
            value={readerWidth}
            onChange={(e) => setReaderWidth(e.target.value as any)}
            className="touch-target rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink"
          >
            <option value="narrow">Narrow Column</option>
            <option value="comfortable">Comfortable</option>
            <option value="wide">Wide</option>
          </select>
        </div>
      </section>

      {loading && (
        <div className="ab-card flex items-center gap-3 rounded-2xl p-5 text-sm font-semibold text-ink">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          <span>{statusMsg || t('common.loading')}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning bg-warning-soft p-4 text-sm text-warning"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <p>{errorMsg}</p>
          </div>
          {looksScanned && pdfFile && (
            <button
              type="button"
              onClick={runScannedPdfOcr}
              className="touch-target inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-bold text-accent-ink hover:bg-accent-hover"
            >
              <FileScan className="h-4 w-4" />
              <span>{t('reader.ocrPage')}</span>
            </button>
          )}
        </div>
      )}

      {/* Document Display */}
      {docText ? (
        <article className="ab-card rounded-2xl p-6 sm:p-8">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
            <div>
              <h2 className="font-display text-xl font-extrabold text-ink">{docTitle}</h2>
              <div className="mt-1 flex flex-wrap gap-3 text-xs font-semibold text-ink-muted">
                <span>{wordCount} words</span>
                <span>~{readingMinutes} min read</span>
                {pageCount && <span>{pageCount} page(s)</span>}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => speakText(docText, docTitle || 'Document Reader')}
                className="touch-target inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accent-ink hover:bg-accent-hover"
              >
                <Volume2 className="h-4 w-4" />
                <span>{t('reader.listen')}</span>
              </button>
              {pdfFile && (
                <button
                  type="button"
                  onClick={runScannedPdfOcr}
                  className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs font-bold text-ink hover:bg-elevated"
                >
                  <FileScan className="h-4 w-4 text-accent" />
                  <span>OCR Pages</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  downloadTextFile(`${docTitle || 'document'}.txt`, docText);
                  showToast('Downloaded accessible text copy.');
                }}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs font-bold text-ink hover:bg-elevated"
              >
                <Download className="h-4 w-4" />
                <span>{t('reader.downloadTxt')}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSummaryPanel((s) => !s)}
                aria-pressed={showSummaryPanel}
                className={`touch-target inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                  showSummaryPanel
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-line bg-surface text-ink hover:bg-elevated'
                }`}
              >
                <Sparkles className="h-4 w-4" />
                <span>Smart Summary</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const html = buildAccessibleDocumentHtml({
                    title: docTitle || 'Accessible Document',
                    text: docText,
                    lang: settings.language,
                    sourceNote: `Document Reader (${sourceKind})`,
                    summaryBullets: intelligence.summaryBullets,
                  });
                  downloadTextFile(`${docTitle || 'document'}-accessible.html`, html, 'text/html;charset=utf-8');
                  showToast('Exported accessible semantic HTML5 file.');
                }}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs font-bold text-ink hover:bg-elevated"
              >
                <FileCode2 className="h-4 w-4 text-accent" />
                <span>Export HTML</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const html = buildAccessibleDocumentHtml({
                    title: docTitle || 'Accessible Document',
                    text: docText,
                    lang: settings.language,
                    sourceNote: `Document Reader (${sourceKind})`,
                    summaryBullets: intelligence.summaryBullets,
                  });
                  navigate('auditor', {
                    id: `doc-aud-${Date.now()}`,
                    source: 'handoff',
                    sourceTool: 'reader',
                    fileName: `${docTitle || 'document'}-accessible.html`,
                    mimeType: 'text/html',
                    kind: 'html',
                    text: html,
                    createdAt: Date.now(),
                  });
                }}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs font-bold text-ink hover:border-accent"
              >
                <FileCode2 className="h-4 w-4 text-accent" />
                <span>Audit HTML</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2.5 text-xs font-bold text-ink hover:bg-elevated"
              >
                <Printer className="h-4 w-4" />
                <span className="hidden sm:inline">Print</span>
              </button>
            </div>
          </div>

          {/* Smart Accessibility Engine Diagnostics */}
          {contentDiagnostics.length > 0 && (
            <div className="mb-5 space-y-2 rounded-xl border border-line bg-elevated p-4 text-xs">
              <div className="font-bold text-ink">Smart Accessibility Diagnostics</div>
              {contentDiagnostics.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2"
                >
                  <div>
                    <div className="font-bold text-ink">{d.title}</div>
                    <div className="text-ink-muted">{d.detail}</div>
                  </div>
                  {d.actionLabel && pdfFile && (
                    <button
                      type="button"
                      onClick={runScannedPdfOcr}
                      className="rounded-lg bg-accent px-2.5 py-1.5 font-bold text-accent-ink"
                    >
                      {d.actionLabel}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Ask Your Document (Grounded Q&A & Study Questions) */}
          <AskDocumentPanel documentTitle={docTitle || 'Document'} documentText={docText} />

          {/* Smart Reading Assistant (Zero-API NLP) */}
          {showSummaryPanel && intelligence.summaryBullets.length > 0 && (
            <section
              aria-label="Smart Reading Assistant Summary"
              className="mb-7 space-y-4 rounded-2xl border border-accent bg-accent-soft p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
                  <h3 className="font-display text-sm font-extrabold text-ink">
                    Smart Reading Assistant (Offline NLP)
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      speakText(
                        intelligence.summaryBullets.join('. '),
                        `Summary: ${docTitle || 'Document'}`
                      )
                    }
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-accent-ink hover:bg-accent-hover"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>Listen to Summary</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const md = [
                        `# Study Summary — ${docTitle}`,
                        `Readability: ${intelligence.readabilityLabel} (${intelligence.gradeLevel}, score ${intelligence.readabilityScore}/100)`,
                        '',
                        '## Key Points',
                        ...intelligence.summaryBullets.map((b) => `- ${b}`),
                        '',
                        '## Key Terms',
                        intelligence.keywords.map((k) => `${k.word} (${k.count})`).join(', '),
                      ].join('\n');
                      downloadTextFile(`${docTitle || 'document'}-summary.txt`, md);
                      showToast('Downloaded study summary.');
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink hover:bg-elevated"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Save Summary</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                <div className="rounded-xl border border-line bg-surface p-2.5">
                  <div className="text-ink-muted">Readability</div>
                  <div className="font-bold text-ink">{intelligence.readabilityLabel}</div>
                </div>
                <div className="rounded-xl border border-line bg-surface p-2.5">
                  <div className="text-ink-muted">Reading Level</div>
                  <div className="font-bold text-ink">{intelligence.gradeLevel}</div>
                </div>
                <div className="rounded-xl border border-line bg-surface p-2.5">
                  <div className="text-ink-muted">Ease Score</div>
                  <div className="font-mono font-bold text-accent">
                    {intelligence.readabilityScore} / 100
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-surface p-2.5">
                  <div className="text-ink-muted">Avg Sentence</div>
                  <div className="font-mono font-bold text-ink">
                    {intelligence.avgWordsPerSentence} words
                  </div>
                </div>
              </div>

              <ul className="space-y-1.5 text-sm text-ink">
                {intelligence.summaryBullets.map((bullet, idx) => (
                  <li key={idx} className="flex items-start gap-2 rounded-lg bg-surface/80 px-3 py-2">
                    <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>

              {intelligence.keywords.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-ink-secondary">Key Topics:</span>
                  {intelligence.keywords.map((kw) => (
                    <span
                      key={kw.word}
                      className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-semibold text-ink"
                    >
                      {kw.word} <span className="font-mono text-ink-muted">×{kw.count}</span>
                    </span>
                  ))}
                </div>
              )}
            </section>
          )}

          <div className={`mx-auto space-y-5 text-base leading-loose text-ink ${maxWidthClass}`}>
            {paragraphs.map((para, pIdx) => {
              const sentences = splitSentences(para);
              return (
                <p key={pIdx} className="whitespace-pre-line">
                  {sentences.map((s, sIdx) => {
                    const isHighlighted =
                      isReadingThisDoc &&
                      activeSentenceText &&
                      s.trim() === activeSentenceText.trim();
                    return (
                      <span
                        key={sIdx}
                        className={isHighlighted ? 'tts-active-sentence mr-1.5 font-bold' : 'mr-1.5'}
                      >
                        {bionicMode
                          ? s
                              .split(/(\s+)/)
                              .map((token, tIdx) =>
                                /^\s+$/.test(token) ? token : renderBionicWord(token, tIdx)
                              )
                          : s}
                      </span>
                    );
                  })}
                </p>
              );
            })}
          </div>
        </article>
      ) : (
        !loading && (
          <div className="ab-card rounded-2xl border-dashed p-12 text-center">
            <BookOpen className="mx-auto mb-3 h-10 w-10 text-ink-muted opacity-60" aria-hidden="true" />
            <p className="mx-auto max-w-md text-sm text-ink-secondary">{t('reader.empty')}</p>
          </div>
        )
      )}
    </div>
  );
};
