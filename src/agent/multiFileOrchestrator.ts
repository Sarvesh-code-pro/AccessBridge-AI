import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';
import { createWorker } from 'tesseract.js';
import type { CaptionCue, ContentKind, DetectedObject, GeminiModelId, LanguageCode } from '../types';
import { decodeMediaTo16kMono } from '../utils/audioResampler';
import { generateRevisionQuestions } from '../utils/documentQa';
import { inspectFile } from '../utils/fileRouter';
import { runAxeAuditOnHtml, type HtmlAuditReport } from '../utils/htmlAuditor';
import { analyzeImageCanvas, preprocessImageForOcr } from '../utils/imageAnalysis';
import {
  buildLearningPackageHtml,
  buildLearningPackageText,
  buildLearningPackageZipEntries,
  type FlashcardItem,
  type GroundedCollectionQuestion,
  type LearningPackageInput,
  type LearningPreferences,
  type PackageSourceRecord,
} from '../utils/learningPackage';
import {
  formatMlProgress,
  runLocalEmbeddings,
  runLocalImageCaption,
  runLocalObjectDetection,
  runLocalWhisperTranscription,
} from '../utils/mlClient';
import { cleanCaptionText, cleanOcrData, mergeOcrPasses } from '../utils/ocrCleanup';
import { describeImageWithOptionalGemini } from '../utils/optionalGemini';
import { parseSubtitles } from '../utils/subtitleFormat';
import { analyzeTextIntelligence, type TextIntelligenceReport } from '../utils/textIntelligence';
import {
  chunkDocumentParagraphs,
  detectDuplicateContent,
  hashDocumentText,
  identifyCrossDocTopics,
  saveCollection,
  type CollectionMeta,
  type CrossDocTopic,
  type DuplicatePair,
  type IndexedDocMeta,
  type VectorChunk,
} from '../utils/vectorStore';
import type { ZipEntry } from '../utils/zipBuilder';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_COLLECTION_FILES = 12;
export const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file
export const MAX_TOTAL_BYTES = 60 * 1024 * 1024; // 60 MB total batch

export type FileItemStatus = 'queued' | 'processing' | 'done' | 'partial' | 'failed' | 'skipped';
export type PhaseStatus = 'queued' | 'running' | 'done' | 'partial' | 'failed' | 'skipped' | 'cancelled';

export interface MultiFileItemState {
  id: string;
  file: File;
  fileName: string;
  kind: ContentKind;
  sizeBytes: number;
  sizeLabel: string;
  status: FileItemStatus;
  stageLabel: string;
  durationMs?: number;
  error?: string;
  warnings: string[];
  engineLabel: string;
  extractedText: string;
  sceneCaption?: string;
  ocrText?: string;
  objects?: DetectedObject[];
  cues?: CaptionCue[];
}

export interface OrchestrationPhase {
  id:
    | 'classify'
    | 'extract_light'
    | 'process_heavy'
    | 'synthesize'
    | 'index'
    | 'package_audit';
  label: string;
  status: PhaseStatus;
  detail: string;
  durationMs?: number;
}

export interface CollectionWorkspaceResult {
  collectionId: string;
  collectionName: string;
  goal: string;
  createdAt: number;
  items: MultiFileItemState[];
  summaryReport: TextIntelligenceReport;
  topics: CrossDocTopic[];
  duplicates: DuplicatePair[];
  questions: GroundedCollectionQuestion[];
  flashcards: FlashcardItem[];
  chunks: VectorChunk[];
  embeddingModel: 'multilingual-e5-small' | 'lexical-only';
  auditReport: HtmlAuditReport | null;
  packageHtml: string;
  packageText: string;
  zipEntries: ZipEntry[];
  preferences: LearningPreferences;
  phases: OrchestrationPhase[];
  partialFailure: boolean;
}

export interface OrchestrationOptions {
  collectionName: string;
  goal: string;
  preferences: LearningPreferences;
  enableSemanticEmbeddings: boolean;
  includeObjectDetection: boolean;
  geminiApiKey?: string;
  geminiModel?: GeminiModelId;
  shouldCancel: () => boolean;
  onStatus?: (msg: string) => void;
  onItemsUpdate?: (items: MultiFileItemState[]) => void;
  onPhasesUpdate?: (phases: OrchestrationPhase[]) => void;
}

function makeInitialPhases(): OrchestrationPhase[] {
  return [
    { id: 'classify', label: '1. Classify & Validate Files', status: 'queued', detail: 'Pending' },
    { id: 'extract_light', label: '2. Extract Text & Docs (Parallel)', status: 'queued', detail: 'Pending' },
    { id: 'process_heavy', label: '3. OCR, Vision & Media (Serialized)', status: 'queued', detail: 'Pending' },
    { id: 'synthesize', label: '4. Cross-Doc Synthesis & Quiz', status: 'queued', detail: 'Pending' },
    { id: 'index', label: '5. Semantic Collection Index (IndexedDB)', status: 'queued', detail: 'Pending' },
    { id: 'package_audit', label: '6. Learning Package + axe-core Audit', status: 'queued', detail: 'Pending' },
  ];
}

export function createBatchItemsFromFiles(files: File[]): {
  items: MultiFileItemState[];
  rejected: string[];
} {
  const items: MultiFileItemState[] = [];
  const rejected: string[] = [];
  let runningBytes = 0;

  for (const file of files) {
    if (items.length >= MAX_COLLECTION_FILES) {
      rejected.push(`${file.name} skipped (max ${MAX_COLLECTION_FILES} files per collection).`);
      continue;
    }
    if (file.size === 0) {
      rejected.push(`${file.name} skipped (file is empty).`);
      continue;
    }
    if (file.size > MAX_FILE_BYTES) {
      rejected.push(`${file.name} skipped (exceeds 25 MB per-file safety limit).`);
      continue;
    }
    if (runningBytes + file.size > MAX_TOTAL_BYTES) {
      rejected.push(`${file.name} skipped (exceeds 60 MB total batch memory limit).`);
      continue;
    }
    const info = inspectFile(file);
    runningBytes += file.size;
    items.push({
      id: `mf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      fileName: file.name,
      kind: info.kind,
      sizeBytes: file.size,
      sizeLabel: info.sizeLabel,
      status: info.kind === 'unknown' ? 'skipped' : 'queued',
      stageLabel: info.kind === 'unknown' ? 'Unsupported format' : 'Queued',
      warnings: info.kind === 'unknown' ? ['Unsupported file format; skipped cleanly.'] : [],
      engineLabel: info.kind === 'unknown' ? 'Skipped' : 'Pending',
      extractedText: '',
    });
  }

  return { items, rejected };
}

function ocrLangForUi(lang: LanguageCode): string {
  return lang === 'hi' ? 'hin' : lang === 'mr' ? 'mar' : 'eng';
}

function stripHtmlToPlainText(rawHtml: string): string {
  return rawHtml
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/<\/(p|div|h[1-6]|li|br|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function processLightweightItem(item: MultiFileItemState): Promise<{ needsPdfOcr: boolean }> {
  const t0 = performance.now();
  const lower = item.fileName.toLowerCase();
  item.status = 'processing';
  item.stageLabel = 'Extracting text…';
  item.error = undefined;

  try {
    if (item.kind === 'document' && (lower.endsWith('.pdf') || item.file.type === 'application/pdf')) {
      const buf = await item.file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
      const pages: string[] = [];
      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        const text = content.items
          .map((it: any) => (typeof it.str === 'string' ? it.str : ''))
          .join(' ')
          .trim();
        if (text) pages.push(text);
      }
      const joined = pages.join('\n\n').trim();
      item.extractedText = joined;
      item.durationMs = Math.round(performance.now() - t0);
      if (joined.length < 30) {
        item.stageLabel = `Scanned PDF detected (${pdf.numPages} p.) — queued for OCR`;
        item.engineLabel = 'PDF.js → Tesseract OCR';
        item.warnings.push('Minimal embedded text; running local OCR fallback.');
        return { needsPdfOcr: true };
      }
      item.status = 'done';
      item.engineLabel = `PDF.js (${pdf.numPages} p.)`;
      item.stageLabel = `Extracted ${joined.split(/\s+/).length} words`;
      return { needsPdfOcr: false };
    }

    if (item.kind === 'document' && lower.endsWith('.docx')) {
      const buf = await item.file.arrayBuffer();
      const res = await mammoth.extractRawText({ arrayBuffer: buf });
      item.extractedText = (res.value || '').trim();
      item.engineLabel = 'Mammoth DOCX';
      item.status = item.extractedText ? 'done' : 'partial';
      item.stageLabel = item.extractedText
        ? `Extracted ${item.extractedText.split(/\s+/).length} words`
        : 'DOCX contained minimal text';
      item.durationMs = Math.round(performance.now() - t0);
      return { needsPdfOcr: false };
    }

    if (item.kind === 'subtitle') {
      const raw = await item.file.text();
      const cues = parseSubtitles(raw);
      item.cues = cues;
      item.extractedText = cues.map((c) => c.text).join('\n\n').trim();
      item.engineLabel = 'Subtitle Parser';
      item.status = cues.length > 0 ? 'done' : 'partial';
      item.stageLabel = cues.length > 0 ? `Parsed ${cues.length} subtitle cues` : 'No cues found';
      item.durationMs = Math.round(performance.now() - t0);
      return { needsPdfOcr: false };
    }

    if (item.kind === 'html') {
      const raw = await item.file.text();
      item.extractedText = stripHtmlToPlainText(raw);
      item.engineLabel = 'Local HTML Text Extractor';
      item.status = item.extractedText ? 'done' : 'partial';
      item.stageLabel = item.extractedText
        ? `Extracted ${item.extractedText.split(/\s+/).length} words`
        : 'HTML contained minimal readable text';
      item.durationMs = Math.round(performance.now() - t0);
      return { needsPdfOcr: false };
    }

    // Plain text / markdown
    item.extractedText = (await item.file.text()).trim();
    item.engineLabel = 'Plain Text Reader';
    item.status = item.extractedText ? 'done' : 'partial';
    item.stageLabel = item.extractedText
      ? `Loaded ${item.extractedText.split(/\s+/).length} words`
      : 'Empty text content';
    item.durationMs = Math.round(performance.now() - t0);
    return { needsPdfOcr: false };
  } catch (err: any) {
    item.status = 'failed';
    item.error = err?.message || 'Could not parse document.';
    item.stageLabel = 'Extraction failed';
    item.engineLabel = 'Failed';
    item.durationMs = Math.round(performance.now() - t0);
    return { needsPdfOcr: false };
  }
}

async function processHeavyItem(
  item: MultiFileItemState,
  needsPdfOcr: boolean,
  options: OrchestrationOptions
): Promise<void> {
  const t0 = performance.now();
  item.status = 'processing';
  item.error = undefined;
  let tempUrl: string | null = null;
  const ocrLang = ocrLangForUi(options.preferences.language);

  try {
    // Case A: Scanned PDF → render up to 3 pages and run Tesseract OCR + cleanup
    if (needsPdfOcr || (item.kind === 'document' && item.fileName.toLowerCase().endsWith('.pdf'))) {
      item.stageLabel = `Running OCR on scanned PDF (${ocrLang})…`;
      options.onStatus?.(`OCR scanning ${item.fileName}…`);
      const buf = await item.file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
      const maxPages = Math.min(pdf.numPages, 3);
      if (pdf.numPages > 3) {
        item.warnings.push(`Scanned PDF truncated to first 3 of ${pdf.numPages} pages to keep browser memory safe.`);
      }
      const worker = await createWorker(ocrLang);
      const outPages: string[] = [];
      try {
        for (let p = 1; p <= maxPages; p++) {
          if (options.shouldCancel()) break;
          const page = await pdf.getPage(p);
          const vp = page.getViewport({ scale: 1.7 });
          const canvas = document.createElement('canvas');
          canvas.width = vp.width;
          canvas.height = vp.height;
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          const run = await worker.recognize(canvas);
          const cleaned = cleanOcrData(run.data as any);
          if (cleaned.text) outPages.push(cleaned.text);
        }
      } finally {
        await worker.terminate().catch(() => {});
      }
      item.ocrText = outPages.join('\n\n').trim();
      item.extractedText = item.ocrText || item.extractedText;
      item.engineLabel = `PDF.js + Tesseract OCR (${ocrLang})`;
      item.status = item.extractedText ? 'done' : 'partial';
      item.stageLabel = item.extractedText
        ? `OCR extracted ${item.extractedText.split(/\s+/).length} words`
        : 'No clear text recovered from scan';
      return;
    }

    // Case B: Image → Canvas CV + Vision AI (or consented Gemini) + optional YOLOS + dual-pass OCR
    if (item.kind === 'image') {
      tempUrl = URL.createObjectURL(item.file);
      item.stageLabel = 'Analyzing visual layout & contrast…';
      options.onStatus?.(`Analyzing image ${item.fileName}…`);
      const report = await analyzeImageCanvas(tempUrl);

      if (options.geminiApiKey?.trim() && options.geminiModel) {
        try {
          item.sceneCaption = await describeImageWithOptionalGemini(
            options.geminiApiKey,
            options.geminiModel,
            item.file,
            'accessibility',
            options.preferences.language
          );
          item.engineLabel = `Optional Gemini (${options.geminiModel})`;
        } catch (gemErr: any) {
          item.warnings.push(`Gemini failed (${gemErr?.message || 'error'}); fell back to local vision.`);
        }
      }

      if (!item.sceneCaption && !options.shouldCancel()) {
        item.stageLabel = 'Running local Vision AI (vit-gpt2)…';
        let neural = '';
        try {
          const cap = await runLocalImageCaption(tempUrl, (ev) => {
            options.onStatus?.(`${item.fileName}: ${formatMlProgress(ev)}`);
          });
          neural = cleanCaptionText(cap.caption);
        } catch {
          neural = '';
          item.warnings.push('Local Vision AI unavailable/cancelled; kept Canvas CV summary.');
        }
        item.sceneCaption = neural
          ? `Possible scene description (AI estimate, may miss details): ${neural}. ${report.summarySentence}`
          : report.summarySentence;
        item.engineLabel = neural ? 'Local Vision AI (vit-gpt2) + Canvas CV' : 'Canvas CV';
      }

      if (options.includeObjectDetection && !options.shouldCancel()) {
        item.stageLabel = 'Detecting objects (yolos-tiny)…';
        try {
          const det = await runLocalObjectDetection(tempUrl, 0.45, (ev) => {
            options.onStatus?.(`${item.fileName}: ${formatMlProgress(ev)}`);
          });
          item.objects = det.detections;
          if (det.detections.length > 0) {
            item.engineLabel += ' + yolos-tiny';
          }
        } catch {
          item.warnings.push('Object detection skipped/unavailable.');
        }
      }

      if (!options.shouldCancel()) {
        item.stageLabel = `Running OCR (${ocrLang})…`;
        options.onStatus?.(`Extracting text from ${item.fileName}…`);
        const worker = await createWorker(ocrLang);
        try {
          const normalUrl = await preprocessImageForOcr(tempUrl, {
            upscale: true,
            grayscale: true,
            highContrast: true,
          });
          const normalRun = await worker.recognize(normalUrl);
          let cleaned = cleanOcrData(normalRun.data as any);
          if (report.brightness === 'dark' || report.brightness === 'very dark') {
            const invUrl = await preprocessImageForOcr(tempUrl, {
              upscale: true,
              grayscale: true,
              highContrast: true,
              invert: true,
            });
            const invRun = await worker.recognize(invUrl);
            cleaned = mergeOcrPasses(cleaned, cleanOcrData(invRun.data as any));
          }
          item.ocrText = cleaned.text;
          if (cleaned.text) item.engineLabel += ` + OCR (${ocrLang})`;
        } catch {
          item.warnings.push('OCR pack could not load; kept visual description only.');
        } finally {
          await worker.terminate().catch(() => {});
        }
      }

      const parts: string[] = [];
      if (item.sceneCaption) parts.push(item.sceneCaption);
      if (item.objects && item.objects.length > 0) {
        parts.push(`Detected objects: ${item.objects.map((o) => `${o.label} (${o.position})`).join(', ')}.`);
      }
      if (item.ocrText) parts.push(`Visible readable text:\n${item.ocrText}`);
      item.extractedText = parts.join('\n\n').trim();
      item.status = item.warnings.length > 0 && !item.extractedText ? 'partial' : 'done';
      item.stageLabel = item.ocrText
        ? `Scene + ${item.ocrText.split(/\s+/).length} OCR words`
        : 'Visual description ready';
      return;
    }

    // Case C: Video / Audio → 16 kHz mono resampling + Whisper Tiny ONNX
    if (item.kind === 'video' || item.kind === 'audio') {
      item.stageLabel = 'Resampling audio to 16 kHz mono…';
      options.onStatus?.(`Preparing audio from ${item.fileName}…`);
      const { audio, duration } = await decodeMediaTo16kMono(item.file, 180);
      if (duration >= 179) {
        item.warnings.push('Media transcription capped at first 3 minutes to keep browser memory stable.');
      }
      item.stageLabel = 'Transcribing via Whisper Tiny ONNX…';
      const res = await runLocalWhisperTranscription(audio, options.preferences.language, (ev) => {
        options.onStatus?.(`${item.fileName}: ${formatMlProgress(ev)}`);
      });
      const cues: CaptionCue[] = (res.chunks || [])
        .map((ch, idx) => ({
          id: `${item.id}-cue-${idx}`,
          start: ch.timestamp?.[0] ?? idx * 4,
          end: Math.max(
            (ch.timestamp?.[0] ?? idx * 4) + 0.5,
            ch.timestamp?.[1] ?? Math.min(duration, (ch.timestamp?.[0] ?? idx * 4) + 4)
          ),
          text: (ch.text || '').trim(),
        }))
        .filter((c) => c.text);

      item.cues = cues;
      item.extractedText = cues.map((c) => c.text).join('\n\n').trim() || (res.text || '').trim();
      item.engineLabel = 'Whisper Tiny ONNX';
      item.status = item.extractedText ? 'done' : 'partial';
      item.stageLabel = cues.length > 0 ? `Transcribed ${cues.length} cues` : 'No speech detected';
      return;
    }
  } catch (err: any) {
    item.status = options.shouldCancel() ? 'skipped' : 'failed';
    item.error = err?.message || 'Heavy processing failed.';
    item.stageLabel = options.shouldCancel() ? 'Cancelled' : 'Failed';
    item.engineLabel = 'Failed';
  } finally {
    if (tempUrl) URL.revokeObjectURL(tempUrl);
    item.durationMs = Math.round(performance.now() - t0);
  }
}

export function synthesizeCollectionResult(
  collectionId: string,
  collectionName: string,
  goal: string,
  items: MultiFileItemState[],
  embeddingModel: 'multilingual-e5-small' | 'lexical-only',
  chunks: VectorChunk[],
  auditReport: HtmlAuditReport | null,
  preferences: LearningPreferences,
  phases: OrchestrationPhase[]
): CollectionWorkspaceResult {
  const usable = items.filter(
    (it) => (it.status === 'done' || it.status === 'partial') && it.extractedText.trim().length > 0
  );

  const combinedText = usable
    .map((it) => it.extractedText.trim())
    .join('\n\n');

  const summaryReport = analyzeTextIntelligence(combinedText);
  const duplicates = detectDuplicateContent(
    usable.map((it) => ({ fileName: it.fileName, text: it.extractedText }))
  );
  const topics = identifyCrossDocTopics(
    usable.map((it) => ({ fileName: it.fileName, text: it.extractedText })),
    10
  );

  // Source-grounded practice questions & flashcards preserving EXACT file + paragraph citations
  const questions: GroundedCollectionQuestion[] = [];
  const flashcards: FlashcardItem[] = [];

  for (const src of usable) {
    if (questions.length >= 10 && flashcards.length >= 8) break;
    const perDocQs = generateRevisionQuestions(src.extractedText);
    for (const q of perDocQs) {
      if (questions.length < 10) {
        questions.push({
          id: `${src.id}-${q.id}`,
          question: q.question,
          answer: q.answer,
          sourceFile: src.fileName,
          sourceParagraph: q.sourceParagraph,
        });
      }
      if (flashcards.length < 8) {
        flashcards.push({
          id: `fc-${src.id}-${q.id}`,
          front: q.question.replace(/^According to ¶\d+,\s*/i, '').replace(/^Fill in the blank \(from ¶\d+\):\s*/i, ''),
          back: q.answer,
          sourceFile: src.fileName,
          sourceParagraph: q.sourceParagraph,
        });
      }
    }
  }

  const sources: PackageSourceRecord[] = items.map((it) => ({
    id: it.id,
    fileName: it.fileName,
    kind: it.kind,
    sizeLabel: it.sizeLabel,
    status: it.status === 'queued' || it.status === 'processing' ? 'skipped' : it.status,
    engineLabel: it.engineLabel,
    extractedText: it.extractedText,
    sceneCaption: it.sceneCaption,
    ocrText: it.ocrText,
    objects: it.objects,
    cues: it.cues,
    warnings: it.warnings,
    error: it.error,
  }));

  const createdAt = Date.now();
  const pkgInput: LearningPackageInput = {
    collectionName,
    goal,
    createdAt,
    sources,
    summaryReport,
    topics,
    duplicates,
    questions,
    flashcards,
    embeddingModel,
    auditReport,
    preferences,
  };

  const packageHtml = buildLearningPackageHtml(pkgInput);
  const packageText = buildLearningPackageText(pkgInput);
  const zipEntries = buildLearningPackageZipEntries(pkgInput, packageHtml, packageText);
  const partialFailure = items.some((it) => it.status === 'failed' || it.status === 'partial');

  return {
    collectionId,
    collectionName,
    goal,
    createdAt,
    items: items.map((i) => ({ ...i })),
    summaryReport,
    topics,
    duplicates,
    questions,
    flashcards,
    chunks,
    embeddingModel,
    auditReport,
    packageHtml,
    packageText,
    zipEntries,
    preferences,
    phases: phases.map((p) => ({ ...p })),
    partialFailure,
  };
}

/**
 * Coordinates the complete Universal Multi-File Accessibility Transformation pipeline.
 * Lightweight extractors run in parallel (concurrency 2); heavy WASM/ONNX models serialize
 * to keep browser RAM safe. Any single-file failure is isolated without crashing the batch.
 */
export async function runMultiFileOrchestration(
  inputItems: MultiFileItemState[],
  options: OrchestrationOptions
): Promise<CollectionWorkspaceResult> {
  const items = inputItems.map((it) => ({
    ...it,
    warnings: [...it.warnings],
    status: it.kind === 'unknown' ? ('skipped' as FileItemStatus) : ('queued' as FileItemStatus),
    error: undefined,
  }));
  const phases = makeInitialPhases();
  const collectionId = `col-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const sync = () => {
    options.onItemsUpdate?.(items.map((it) => ({ ...it })));
    options.onPhasesUpdate?.(phases.map((p) => ({ ...p })));
  };

  // Phase 1: Classify & Validate
  const p1Start = performance.now();
  phases[0].status = 'running';
  sync();
  const lightQueue: MultiFileItemState[] = [];
  const heavyQueue: { item: MultiFileItemState; needsPdfOcr: boolean }[] = [];

  for (const it of items) {
    if (it.status === 'skipped') continue;
    if (it.kind === 'image' || it.kind === 'video' || it.kind === 'audio') {
      heavyQueue.push({ item: it, needsPdfOcr: false });
    } else {
      lightQueue.push(it);
    }
  }
  phases[0].status = items.some((i) => i.status === 'skipped') ? 'partial' : 'done';
  phases[0].detail = `${lightQueue.length} doc/text + ${heavyQueue.length} image/media file(s) ready`;
  phases[0].durationMs = Math.round(performance.now() - p1Start);
  sync();

  // Phase 2: Lightweight Document Extraction (bounded concurrency = 2)
  const p2Start = performance.now();
  if (lightQueue.length > 0 && !options.shouldCancel()) {
    phases[1].status = 'running';
    phases[1].detail = `Extracting ${lightQueue.length} document(s)…`;
    sync();

    let cursor = 0;
    const workerCount = Math.min(2, lightQueue.length);
    const workers = Array.from({ length: workerCount }, async () => {
      while (cursor < lightQueue.length && !options.shouldCancel()) {
        const current = lightQueue[cursor++];
        const { needsPdfOcr } = await processLightweightItem(current);
        if (needsPdfOcr) heavyQueue.push({ item: current, needsPdfOcr: true });
        sync();
      }
    });
    await Promise.all(workers);

    const lightFailed = lightQueue.filter((i) => i.status === 'failed').length;
    phases[1].status = options.shouldCancel()
      ? 'cancelled'
      : lightFailed === lightQueue.length
        ? 'failed'
        : lightFailed > 0
          ? 'partial'
          : 'done';
    phases[1].detail = `${lightQueue.length - lightFailed}/${lightQueue.length} extracted cleanly`;
    phases[1].durationMs = Math.round(performance.now() - p2Start);
  } else {
    phases[1].status = options.shouldCancel() ? 'cancelled' : 'skipped';
    phases[1].detail = options.shouldCancel() ? 'Cancelled' : 'No text/doc files';
  }
  sync();

  // Phase 3: Heavy OCR, Vision & Whisper Queue (strictly serialized for memory safety)
  const p3Start = performance.now();
  if (heavyQueue.length > 0 && !options.shouldCancel()) {
    phases[2].status = 'running';
    phases[2].detail = `Processing ${heavyQueue.length} media/scan item(s) sequentially…`;
    sync();

    for (const job of heavyQueue) {
      if (options.shouldCancel()) {
        job.item.status = 'skipped';
        job.item.stageLabel = 'Cancelled';
        continue;
      }
      await processHeavyItem(job.item, job.needsPdfOcr, options);
      sync();
    }
    const heavyFailed = heavyQueue.filter((j) => j.item.status === 'failed').length;
    phases[2].status = options.shouldCancel()
      ? 'cancelled'
      : heavyFailed === heavyQueue.length
        ? 'failed'
        : heavyFailed > 0
          ? 'partial'
          : 'done';
    phases[2].detail = `${heavyQueue.length - heavyFailed}/${heavyQueue.length} media/scan item(s) completed`;
    phases[2].durationMs = Math.round(performance.now() - p3Start);
  } else {
    phases[2].status = options.shouldCancel() ? 'cancelled' : 'skipped';
    phases[2].detail = options.shouldCancel() ? 'Cancelled' : 'No image/media/OCR tasks';
  }
  sync();

  // Phase 4: Cross-Document Synthesis & Quiz
  const p4Start = performance.now();
  phases[3].status = options.shouldCancel() ? 'cancelled' : 'running';
  sync();
  const initialSynthesized = synthesizeCollectionResult(
    collectionId,
    options.collectionName,
    options.goal,
    items,
    'lexical-only',
    [],
    null,
    options.preferences,
    phases
  );
  phases[3].status = options.shouldCancel() ? 'cancelled' : 'done';
  phases[3].detail = `${initialSynthesized.topics.length} cross-doc topic(s), ${initialSynthesized.questions.length} Qs, ${initialSynthesized.duplicates.length} overlap warning(s)`;
  phases[3].durationMs = Math.round(performance.now() - p4Start);
  sync();

  // Phase 5: Semantic Collection Indexing (IndexedDB + multilingual-e5-small or lexical fallback)
  const p5Start = performance.now();
  let embeddingModel: 'multilingual-e5-small' | 'lexical-only' = 'lexical-only';
  const allChunks: VectorChunk[] = [];
  const docBundles: { meta: IndexedDocMeta; chunks: VectorChunk[] }[] = [];

  if (!options.shouldCancel()) {
    phases[4].status = 'running';
    phases[4].detail = 'Chunking sources for unified retrieval…';
    sync();

    const usable = items.filter((it) => (it.status === 'done' || it.status === 'partial') && it.extractedText.trim());
    const pendingChunks: { docId: string; fileName: string; chunkIndex: number; paragraphNumber: number; text: string }[] = [];

    for (const src of usable) {
      const docId = hashDocumentText(src.fileName, src.extractedText);
      const sliced = chunkDocumentParagraphs(src.extractedText, 30);
      sliced.forEach((sl, idx) => {
        pendingChunks.push({
          docId,
          fileName: src.fileName,
          chunkIndex: idx,
          paragraphNumber: sl.paragraphNumber,
          text: sl.text,
        });
      });
    }

    let vectors: number[][] | null = null;
    if (options.enableSemanticEmbeddings && pendingChunks.length > 0) {
      try {
        options.onStatus?.(`Computing multilingual-e5-small embeddings for ${pendingChunks.length} passages…`);
        // multilingual-e5-small REQUIRES "passage: " prefix for indexed passages
        const prefixed = pendingChunks.map((c) => `passage: ${c.text.slice(0, 500)}`);
        const res = await runLocalEmbeddings(prefixed, (ev) => {
          options.onStatus?.(formatMlProgress(ev));
        });
        if (res.vectors.length === pendingChunks.length) {
          vectors = res.vectors;
          embeddingModel = 'multilingual-e5-small';
        }
      } catch {
        embeddingModel = 'lexical-only';
        phases[4].detail = 'Semantic model unavailable — saved lexical fallback index.';
      }
    }

    const byDoc = new Map<string, { meta: IndexedDocMeta; chunks: VectorChunk[] }>();
    pendingChunks.forEach((pc, idx) => {
      const vc: VectorChunk = {
        id: `${collectionId}:${pc.docId}:${pc.chunkIndex}`,
        docId: pc.docId,
        collectionId,
        fileName: pc.fileName,
        chunkIndex: pc.chunkIndex,
        paragraphNumber: pc.paragraphNumber,
        text: pc.text,
        vector: vectors ? vectors[idx] : [],
      };
      allChunks.push(vc);
      let entry = byDoc.get(pc.docId);
      if (!entry) {
        entry = {
          meta: {
            docId: pc.docId,
            title: pc.fileName,
            fileName: pc.fileName,
            collectionId,
            chunkCount: 0,
            model: embeddingModel,
            indexedAt: Date.now(),
          },
          chunks: [],
        };
        byDoc.set(pc.docId, entry);
      }
      entry.chunks.push(vc);
      entry.meta.chunkCount = entry.chunks.length;
    });

    byDoc.forEach((val) => docBundles.push(val));

    if (docBundles.length > 0) {
      const colMeta: CollectionMeta = {
        collectionId,
        name: options.collectionName,
        createdAt: Date.now(),
        docIds: docBundles.map((b) => b.meta.docId),
        fileNames: docBundles.map((b) => b.meta.fileName || b.meta.title),
        docCount: docBundles.length,
        chunkCount: allChunks.length,
        model: embeddingModel,
      };
      try {
        await saveCollection(colMeta, docBundles);
        phases[4].status = 'done';
        phases[4].detail = `Indexed ${allChunks.length} passage(s) (${embeddingModel})`;
      } catch (idbErr: any) {
        phases[4].status = 'partial';
        phases[4].detail = `In-memory index ready (IndexedDB blocked: ${idbErr?.message || 'quota'})`;
      }
    } else {
      phases[4].status = 'skipped';
      phases[4].detail = 'No extractable text to index';
    }
    phases[4].durationMs = Math.round(performance.now() - p5Start);
  } else {
    phases[4].status = 'cancelled';
    phases[4].detail = 'Cancelled';
  }
  sync();

  // Phase 6: Accessible Learning Package + real axe-core audit inside opaque-origin iframe
  const p6Start = performance.now();
  let auditReport: HtmlAuditReport | null = null;
  if (!options.shouldCancel()) {
    phases[5].status = 'running';
    phases[5].detail = 'Building semantic HTML5 package and running axe-core…';
    sync();

    const preAuditPkg = synthesizeCollectionResult(
      collectionId,
      options.collectionName,
      options.goal,
      items,
      embeddingModel,
      allChunks,
      null,
      options.preferences,
      phases
    );

    try {
      options.onStatus?.('Auditing generated learning package with axe-core…');
      auditReport = await runAxeAuditOnHtml(preAuditPkg.packageHtml, options.collectionName);
      phases[5].status = auditReport.countsByImpact.critical > 0 ? 'partial' : 'done';
      phases[5].detail = `${auditReport.violationCount} violation(s), ${auditReport.passCount} passed rules (Critical: ${auditReport.countsByImpact.critical})`;
    } catch (auditErr: any) {
      phases[5].status = 'partial';
      phases[5].detail = `Package built (audit skipped: ${auditErr?.message || 'error'})`;
    }
    phases[5].durationMs = Math.round(performance.now() - p6Start);
  } else {
    phases[5].status = 'cancelled';
    phases[5].detail = 'Cancelled';
  }
  sync();

  return synthesizeCollectionResult(
    collectionId,
    options.collectionName,
    options.goal,
    items,
    embeddingModel,
    allChunks,
    auditReport,
    options.preferences,
    phases
  );
}

/**
 * Retries a single failed/partial file cleanly without re-running the entire collection.
 */
export async function retrySingleBatchItem(
  target: MultiFileItemState,
  options: OrchestrationOptions
): Promise<MultiFileItemState> {
  const clone: MultiFileItemState = { ...target, warnings: [], error: undefined };
  if (clone.kind === 'image' || clone.kind === 'video' || clone.kind === 'audio') {
    await processHeavyItem(clone, false, options);
  } else {
    const { needsPdfOcr } = await processLightweightItem(clone);
    if (needsPdfOcr) {
      await processHeavyItem(clone, true, options);
    }
  }
  return clone;
}
