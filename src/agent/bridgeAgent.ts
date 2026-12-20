import type { CaptionCue, ContentKind, DetectedObject, LanguageCode } from '../types';
import { classifyContent } from '../utils/fileRouter';
import type { ImageVisualReport } from '../utils/imageAnalysis';
import type { TextIntelligenceReport } from '../utils/textIntelligence';
import type { StudyQuestion } from '../utils/documentQa';
import type { PlannedStep } from './geminiAgent';
import { AGENT_TOOL_REGISTRY, type AgentToolId } from './toolRegistry';

export type StepStatus = 'queued' | 'running' | 'done' | 'failed' | 'skipped' | 'cancelled';

export interface AgentStepState extends PlannedStep {
  status: StepStatus;
  outputSummary?: string;
  error?: string;
  durationMs?: number;
}

export interface AgentWorkingContext {
  file?: File;
  fileName?: string;
  fileKind?: ContentKind;
  inspectionText?: string;
  extractedText?: string;
  sceneCaption?: string;
  visualReport?: ImageVisualReport;
  ocrText?: string;
  objects?: DetectedObject[];
  cues?: CaptionCue[];
  summaryReport?: TextIntelligenceReport;
  qaAnswer?: string;
  qaSources?: { paragraphNumber: number; text: string }[];
  revisionQuestions?: StudyQuestion[];
  accessibleHtml?: string;
  vttExport?: string;
  srtExport?: string;
  auditSummary?: string;
  combinedReport?: string;
  settingApplied?: string;
}

export interface AgentHistoryEntry {
  id: string;
  timestamp: number;
  goal: string;
  planner: 'local' | 'gemini';
  fileName?: string;
  stepsCompleted: number;
  totalSteps: number;
  status: 'completed' | 'partial' | 'cancelled' | 'failed';
  summary: string;
}

const HISTORY_KEY = 'accessbridge_agent_history_v1';

export function loadAgentHistory(): AgentHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveAgentHistory(entries: AgentHistoryEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 15)));
  } catch {
    // ignore storage errors
  }
}

export function clearAgentHistory(): void {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore
  }
}

export const WORKFLOW_TEMPLATES: {
  id: string;
  title: string;
  goal: string;
  recommendedKind: string;
}[] = [
  {
    id: 'tpl-pdf',
    title: 'Document → Summary → HTML → Speak',
    goal: 'Extract text from this document, summarize key points, build accessible HTML, audit it, and read the summary aloud.',
    recommendedKind: 'PDF / DOCX / TXT',
  },
  {
    id: 'tpl-img',
    title: 'Image → Scene + OCR → Accessible Report',
    goal: 'Describe this image, extract readable text using OCR, combine into an accessible report, and build accessible HTML.',
    recommendedKind: 'PNG / JPG / Screenshot',
  },
  {
    id: 'tpl-vid',
    title: 'Video / Audio → Transcript → Summary → VTT',
    goal: 'Transcribe this media file, summarize the transcript, and export VTT subtitles.',
    recommendedKind: 'MP4 / WebM / MP3 / WAV',
  },
  {
    id: 'tpl-qa',
    title: 'Document → Grounded Answer → Revision Quiz',
    goal: 'Extract this document, answer what are the main principles, and generate revision questions.',
    recommendedKind: 'PDF / DOCX / TXT',
  },
];

function extractQuestionFromGoal(goal: string): string {
  const qMatch = goal.match(/(?:answer|ask|question[:\s]+|what|how|why|who|where|when)\s+.{6,}/i);
  if (qMatch) return qMatch[0].replace(/^(?:answer|ask|question)[:\s]+/i, '').trim();
  return goal.trim();
}

/**
 * Deterministic, offline, multilingual (EN / HI / MR) multi-step workflow planner.
 * Zero fake AI — maps explicit user goals and attached content types to real allowlisted tools.
 */
export function planGoalLocally(
  goal: string,
  file: File | null,
  language: LanguageCode
): PlannedStep[] {
  const g = goal.toLowerCase();
  const kind: ContentKind | null = file ? classifyContent(file) : null;
  const steps: PlannedStep[] = [];
  const push = (toolId: AgentToolId, reason: string, args?: Record<string, string>) => {
    if (steps.some((s) => s.toolId === toolId)) return;
    steps.push({ id: `step-${steps.length}-${toolId}`, toolId, reason, args });
  };

  // Explicit accessibility settings commands
  if (/high contrast|yellow contrast|उच्च कॉन्ट्रास्ट|हाई कॉन्ट्रास्ट/.test(g)) {
    push('apply_accessibility_setting', 'Requested high-contrast theme', { setting: 'high-contrast' });
  } else if (/dark mode|night mode|डार्क मोड|गडद/.test(g)) {
    push('apply_accessibility_setting', 'Requested dark theme', { setting: 'dark' });
  } else if (/dyslexia|डिस्लेक्सिया/.test(g)) {
    push('apply_accessibility_setting', 'Requested dyslexia comfort profile', { setting: 'dyslexia' });
  } else if (/low vision|कम दृष्टि/.test(g)) {
    push('apply_accessibility_setting', 'Requested low-vision profile', { setting: 'low-vision' });
  } else if (/reading ruler|रूलर/.test(g)) {
    push('apply_accessibility_setting', 'Requested Reading Ruler overlay', { setting: 'reading-ruler' });
  }
  if (/switch to hindi|in hindi|हिंदी|हिन्दी/.test(g)) {
    push('apply_accessibility_setting', 'Requested Hindi interface', { setting: 'hindi' });
  } else if (/switch to marathi|in marathi|मराठी/.test(g)) {
    push('apply_accessibility_setting', 'Requested Marathi interface', { setting: 'marathi' });
  } else if (/switch to english|english mode/.test(g)) {
    push('apply_accessibility_setting', 'Requested English interface', { setting: 'english' });
  }

  // Content-driven workflows
  if (file && kind) {
    push('inspect_file', `Identify uploaded ${kind} file (${file.name})`);

    if (kind === 'image') {
      const wantsObjects = /object|detect|what is in|left|right|वस्तू|वस्तु/.test(g);
      const wantsOcr = /ocr|text|read|extract|scan|notice|poster|टेक्स्ट|मजकूर|पढ़|वाच/.test(g) || !wantsObjects;
      const wantsDescribe = /describe|scene|explain|report|accessible|वर्णन/.test(g) || !/only ocr/.test(g);

      if (wantsDescribe) push('describe_image', 'Generate visual scene & color/lighting description');
      if (wantsObjects) push('detect_objects', 'Detect visible objects with left/center/right position');
      if (wantsOcr) {
        const ocrLang = language === 'hi' ? 'hin' : language === 'mr' ? 'mar' : 'eng';
        push('run_ocr', `Extract clean printed text (${ocrLang})`, { language: ocrLang });
      }
      if (/summar|सारांश/.test(g)) push('summarize_text', 'Summarize extracted text');
      if (/html|export|report|audit/.test(g)) push('export_accessible_html', 'Build semantic Accessible HTML5 report');
      if (/audit|axe|wcag/.test(g)) push('audit_html_export', 'Verify exported HTML with axe-core');
      if (/read aloud|speak|listen|audio|सुनाओ|ऐक|बोल/.test(g)) push('read_aloud', 'Speak final accessible report aloud');
    } else if (kind === 'document' || kind === 'text' || kind === 'html') {
      push('extract_document', 'Extract readable text locally (with scanned-PDF detection)');
      if (/ocr|scan|स्कैन|स्कॅन/.test(g)) {
        const ocrLang = language === 'hi' ? 'hin' : language === 'mr' ? 'mar' : 'eng';
        push('run_ocr', 'Run OCR fallback on PDF pages', { language: ocrLang });
      }
      if (/summar|key point|study|easy|simple|सारांश|समझा/.test(g) || steps.length === 2) {
        push('summarize_text', 'Generate extractive summary & readability score');
      }
      if (/question|answer|ask|explain|what|how|why|find|search|retrieval|semantic|प्रश्न|उत्तर/.test(g)) {
        push('retrieve_and_answer', 'Find grounded source passages matching your question', {
          question: extractQuestionFromGoal(goal),
        });
      }
      if (/quiz|revision|flashcard|test|study|प्रश्न/.test(g)) {
        push('generate_quiz', 'Generate grounded revision questions from document');
      }
      if (/html|export|accessible|audit/.test(g)) {
        push('export_accessible_html', 'Build semantic Accessible HTML5 document');
      }
      if (/audit|axe|wcag/.test(g)) {
        push('audit_html_export', 'Run axe-core automated audit on exported HTML');
      }
      if (/read .*aloud|aloud|speak|listen|voice|सुनाओ|ऐक|वाचून/.test(g)) {
        push('read_aloud', 'Speak summary/result aloud');
      }
    } else if (kind === 'video' || kind === 'audio' || kind === 'subtitle') {
      push('transcribe_media', kind === 'subtitle' ? 'Parse subtitle cues' : 'Transcribe media using local Whisper Tiny ONNX');
      if (/summar|key point|study|notes|सारांश/.test(g) || true) {
        push('summarize_text', 'Summarize transcript key points');
      }
      if (/vtt|srt|subtitle|caption|export/.test(g) || true) {
        push('export_subtitles', 'Serialize downloadable VTT & SRT subtitles');
      }
      if (/html|audit/.test(g)) push('export_accessible_html', 'Export accessible HTML transcript');
      if (/audit|axe/.test(g)) push('audit_html_export', 'Audit HTML transcript with axe-core');
      if (/read aloud|speak|listen|सुनाओ|ऐक/.test(g)) push('read_aloud', 'Read summary aloud');
    }
  } else if (steps.length === 0) {
    // No file attached: check if user asked for a helpful workspace action
    if (/html|audit|axe/.test(g)) {
      push('export_accessible_html', 'Prepare sample accessible HTML notice');
      push('audit_html_export', 'Run axe-core automated audit');
    }
  }

  // Cap at 7 steps cleanly and validate descriptions exist
  return steps.slice(0, 7).filter((s) => Boolean(AGENT_TOOL_REGISTRY[s.toolId]));
}
