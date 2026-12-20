import type { ToolId } from '../types';
import type { ImageVisualReport } from './imageAnalysis';

export interface SmartDiagnostic {
  id: string;
  severity: 'info' | 'warning' | 'action';
  title: string;
  detail: string;
  suggestedTool?: ToolId;
  actionLabel?: string;
}

/**
 * Heuristic check for garbled legacy PDF font encodings (e.g., Kruti Dev Devanagari
 * or broken cmap tables) so users know to fall back to OCR Pages.
 */
export function detectGarbledText(text: string): boolean {
  const sample = text.trim();
  if (sample.length < 40) return false;
  const replacementChars = (sample.match(/\uFFFD/g) || []).length;
  const controlOrOddSymbols = (sample.match(/[\u0000-\u0008\u000E-\u001F\u007F-\u009F]/g) || []).length;
  const weirdPunct = (sample.match(/[¤§¦¨ª«¬®¯°±²³µ¶·¹º»¼½¾¿×÷]/g) || []).length;

  const badRatio = (replacementChars + controlOrOddSymbols + weirdPunct) / sample.length;
  return badRatio > 0.035;
}

export function diagnoseDocumentContent(options: {
  text: string;
  isPdf: boolean;
  pageCount: number | null;
}): SmartDiagnostic[] {
  const out: SmartDiagnostic[] = [];
  const trimmed = options.text.trim();

  if (options.isPdf && trimmed.length < 30) {
    out.push({
      id: 'doc-scanned',
      severity: 'warning',
      title: 'Likely Scanned / Image-Only PDF Detected',
      detail:
        'Almost no selectable text was found inside this PDF. Run Tesseract.js OCR on the rendered pages to extract readable text.',
      actionLabel: 'Run OCR on Scanned PDF',
    });
    return out;
  }

  if (detectGarbledText(trimmed)) {
    out.push({
      id: 'doc-garbled',
      severity: 'warning',
      title: 'Unusual or Legacy Font Encoding Detected',
      detail:
        'This document contains unusual characters (common in legacy non-Unicode Devanagari PDFs like Kruti Dev). OCR Pages usually reads these cleanly.',
      actionLabel: 'Try OCR Pages',
    });
  }

  const words = trimmed.split(/\s+/).filter(Boolean).length;
  if (words >= 280) {
    out.push({
      id: 'doc-long',
      severity: 'info',
      title: 'Long Document — Study Tools Recommended',
      detail: `This file has ~${words} words. Use Smart Summary, Ask Your Document, Bionic Focus, or Read Aloud to reduce reading fatigue.`,
    });
  }

  const longParas = trimmed.split(/\n{2,}/).filter((p) => p.split(/\s+/).length > 110).length;
  if (longParas > 0) {
    out.push({
      id: 'doc-dense',
      severity: 'info',
      title: `${longParas} Dense Paragraph${longParas === 1 ? '' : 's'} Found`,
      detail: 'Try toggling Bionic Focus, increasing line spacing in Accessibility Controls, or using Reading Ruler (Ctrl+K).',
    });
  }

  return out;
}

export function diagnoseImageVisuals(report: ImageVisualReport): SmartDiagnostic[] {
  const out: SmartDiagnostic[] = [];

  if (report.brightness === 'very dark' || report.brightness === 'dark') {
    out.push({
      id: 'img-dark',
      severity: 'warning',
      title: 'Low-Light / Dark Image',
      detail: 'Dark scenes reduce OCR and Vision AI accuracy. For slides or whiteboards with white text on dark backgrounds, enable Invert in OCR Scanner.',
      suggestedTool: 'ocr',
      actionLabel: 'Open in OCR Scanner',
    });
  }

  if (report.contrast === 'low') {
    out.push({
      id: 'img-contrast',
      severity: 'warning',
      title: 'Low Visual Contrast',
      detail: 'Enable Grayscale + High Contrast preprocessing in OCR Scanner if this image contains printed text.',
      suggestedTool: 'ocr',
      actionLabel: 'Enhance in OCR',
    });
  }

  if (report.likelyDocumentOrText) {
    out.push({
      id: 'img-text-heavy',
      severity: 'action',
      title: 'Printed Text / Notice Likely Detected',
      detail: 'High edge density suggests this may be a poster, slide, screenshot, or scanned page. Extract text in OCR Scanner or open in Document Reader.',
      suggestedTool: 'ocr',
      actionLabel: 'Extract Text with OCR',
    });
  }

  return out;
}

export function diagnoseMediaCaptions(options: {
  hasMedia: boolean;
  cueCount: number;
  isAudioOnly: boolean;
}): SmartDiagnostic[] {
  const out: SmartDiagnostic[] = [];
  if (options.hasMedia && options.cueCount === 0) {
    out.push({
      id: 'vid-no-captions',
      severity: 'warning',
      title: options.isAudioOnly ? 'No Transcript Attached' : 'Missing Captions Detected',
      detail:
        'This media file currently has no captions or transcript. Run Local Whisper AI, import a .VTT/.SRT file, or capture live microphone narration.',
    });
  }
  return out;
}
