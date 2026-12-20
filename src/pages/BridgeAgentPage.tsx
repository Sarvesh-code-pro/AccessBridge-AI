import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileCode2,
  History,
  Loader2,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  XCircle,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';
import { createWorker } from 'tesseract.js';
import { MultiFileStudioPanel } from '../components/MultiFileStudioPanel';
import { ProcessingDisclosure } from '../components/ProcessingDisclosure';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  clearAgentHistory,
  loadAgentHistory,
  planGoalLocally,
  saveAgentHistory,
  WORKFLOW_TEMPLATES,
  type AgentHistoryEntry,
  type AgentStepState,
  type AgentWorkingContext,
} from '../agent/bridgeAgent';
import { planWithOptionalGemini } from '../agent/geminiAgent';
import { AGENT_TOOL_REGISTRY } from '../agent/toolRegistry';
import { buildAccessibleDocumentHtml } from '../utils/accessibleExport';
import { decodeMediaTo16kMono } from '../utils/audioResampler';
import {
  createSamplePdfFile,
  createSamplePosterImageFile,
  createSampleVttFile,
} from '../utils/demoAssets';
import { answerQuestionLocally, generateRevisionQuestions } from '../utils/documentQa';
import { inspectFile, SUPPORTED_ACCEPT } from '../utils/fileRouter';
import { runAxeAuditOnHtml } from '../utils/htmlAuditor';
import { analyzeImageCanvas, preprocessImageForOcr } from '../utils/imageAnalysis';
import {
  cancelActiveMlTasks,
  formatMlProgress,
  runLocalImageCaption,
  runLocalObjectDetection,
  runLocalWhisperTranscription,
} from '../utils/mlClient';
import { cleanCaptionText, cleanOcrData, mergeOcrPasses } from '../utils/ocrCleanup';
import { describeImageWithOptionalGemini, askDocumentWithOptionalGemini } from '../utils/optionalGemini';
import { cuesToSrt, cuesToVtt, downloadTextFile, parseSubtitles } from '../utils/subtitleFormat';
import { analyzeTextIntelligence } from '../utils/textIntelligence';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function getSpeechRec(): any {
  if (typeof window === 'undefined') return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

export const BridgeAgentPage: React.FC = () => {
  const {
    settings,
    geminiApiKey,
    setTheme,
    setLanguage,
    applyPersona,
    updateSettings,
    announce,
  } = useAccessibility();
  const { navigate, speakText, micOwner, setMicOwner, showToast, addRecentItem } = useWorkspace();

  const [goal, setGoal] = useState('');
  const [agentMode, setAgentMode] = useState<'multi' | 'single'>('multi');
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [sourceKind, setSourceKind] = useState<'upload' | 'demo'>('upload');
  const [useGeminiPlanner, setUseGeminiPlanner] = useState(false);

  const [plannerUsed, setPlannerUsed] = useState<'local' | 'gemini'>('local');
  const [steps, setSteps] = useState<AgentStepState[]>([]);
  const [context, setContext] = useState<AgentWorkingContext>({});
  const [running, setRunning] = useState(false);
  const [awaitingExternalConfirm, setAwaitingExternalConfirm] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<AgentHistoryEntry[]>(() => loadAgentHistory());
  const [listeningGoal, setListeningGoal] = useState(false);

  const cancelRef = useRef(false);
  const voiceRecRef = useRef<any>(null);

  useEffect(() => {
    return () => {
      cancelRef.current = true;
      try {
        voiceRecRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const toggleVoiceGoal = () => {
    if (listeningGoal) {
      try {
        voiceRecRef.current?.stop();
      } catch {
        // ignore
      }
      setListeningGoal(false);
      if (micOwner === 'voice-nav') setMicOwner('none');
      return;
    }
    const Ctor = getSpeechRec();
    if (!Ctor) {
      showToast('Voice goal input requires Chrome or Edge Web Speech API.');
      return;
    }
    if (micOwner !== 'none') {
      showToast('Microphone is currently busy in another tool.');
      return;
    }
    const rec = new Ctor();
    rec.lang = settings.language === 'hi' ? 'hi-IN' : settings.language === 'mr' ? 'mr-IN' : 'en-IN';
    rec.continuous = false;
    rec.interimResults = false;
    rec.onstart = () => {
      setListeningGoal(true);
      setMicOwner('voice-nav');
    };
    rec.onresult = (e: any) => {
      const txt = e.results?.[0]?.[0]?.transcript || '';
      if (txt) setGoal(txt);
    };
    rec.onerror = () => {
      setListeningGoal(false);
      setMicOwner('none');
    };
    rec.onend = () => {
      setListeningGoal(false);
      setMicOwner('none');
    };
    voiceRecRef.current = rec;
    try {
      rec.start();
    } catch {
      setListeningGoal(false);
      setMicOwner('none');
    }
  };

  const buildPlan = useCallback(
    async (goalOverride?: string, fileOverride?: File | null) => {
      const activeGoal = (goalOverride ?? goal).trim();
      const activeFile = fileOverride !== undefined ? fileOverride : attachedFile;
      if (!activeGoal && !activeFile) {
        setErrorMsg('Enter a goal or attach a file so the Bridge Agent can build a plan.');
        return null;
      }

      setErrorMsg(null);
      const effectiveGoal = activeGoal || 'Make this file accessible and summarize the key points.';
      if (!activeGoal) setGoal(effectiveGoal);

      if (useGeminiPlanner && geminiApiKey.trim()) {
        try {
          setLiveStatus(`Planning workflow with optional Gemini (${settings.geminiModel})…`);
          const info = activeFile ? inspectFile(activeFile) : null;
          const planned = await planWithOptionalGemini({
            apiKey: geminiApiKey,
            model: settings.geminiModel,
            goal: effectiveGoal,
            fileKind: info?.kind || null,
            fileName: activeFile?.name || null,
          });
          setPlannerUsed('gemini');
          const states: AgentStepState[] = planned.map((p) => ({ ...p, status: 'queued' }));
          setSteps(states);
          setLiveStatus('');
          return { states, planner: 'gemini' as const };
        } catch (err: any) {
          setErrorMsg(`${err?.message || 'Gemini planner failed.'} Falling back to local deterministic planner.`);
        }
      }

      const localSteps = planGoalLocally(effectiveGoal, activeFile, settings.language);
      if (localSteps.length === 0) {
        setErrorMsg(
          'Could not map this goal to an allowlisted workflow. Try attaching a file or clicking one of the workflow templates below.'
        );
        return null;
      }
      setPlannerUsed('local');
      const states: AgentStepState[] = localSteps.map((p) => ({ ...p, status: 'queued' }));
      setSteps(states);
      setLiveStatus('');
      return { states, planner: 'local' as const };
    },
    [attachedFile, geminiApiKey, goal, settings.geminiModel, settings.language, useGeminiPlanner]
  );

  const executePlan = useCallback(
    async (planSteps: AgentStepState[], planner: 'local' | 'gemini', skipExternalGate = false) => {
      // Human-in-the-loop confirmation before sending content to external Gemini API
      const hasExternalTool = planSteps.some((s) => AGENT_TOOL_REGISTRY[s.toolId]?.canUseExternalApi);
      if (geminiApiKey.trim() && hasExternalTool && !skipExternalGate) {
        setAwaitingExternalConfirm(true);
        return;
      }
      setAwaitingExternalConfirm(false);

      cancelRef.current = false;
      setRunning(true);
      setErrorMsg(null);

      const working: AgentWorkingContext = {
        file: attachedFile || undefined,
        fileName: attachedFile?.name,
        fileKind: attachedFile ? inspectFile(attachedFile).kind : undefined,
      };
      setContext({ ...working });

      let completed = 0;
      let failed = false;
      let tempUrl: string | null = null;
      const updatedSteps: AgentStepState[] = planSteps.map((s) => ({
        ...s,
        status: 'queued',
        error: undefined,
        outputSummary: undefined,
      }));
      setSteps([...updatedSteps]);

      try {
        for (let i = 0; i < updatedSteps.length; i++) {
          if (cancelRef.current) {
            updatedSteps[i].status = 'cancelled';
            setSteps([...updatedSteps]);
            break;
          }

          const step = updatedSteps[i];
          const t0 = performance.now();
          step.status = 'running';
          setSteps([...updatedSteps]);
          setLiveStatus(`Running step ${i + 1}/${updatedSteps.length}: ${AGENT_TOOL_REGISTRY[step.toolId].label}…`);

          try {
            switch (step.toolId) {
              case 'inspect_file': {
                if (!working.file) throw new Error('No file attached.');
                const info = inspectFile(working.file);
                working.fileKind = info.kind;
                working.inspectionText = `${info.fileName} • ${info.kind.toUpperCase()} • ${info.sizeLabel}`;
                step.outputSummary = working.inspectionText;
                break;
              }
              case 'extract_document': {
                if (!working.file) throw new Error('No document attached.');
                const lower = working.file.name.toLowerCase();
                if (lower.endsWith('.pdf') || working.file.type === 'application/pdf') {
                  const buf = await working.file.arrayBuffer();
                  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
                  const pages: string[] = [];
                  for (let p = 1; p <= pdf.numPages; p++) {
                    const page = await pdf.getPage(p);
                    const content = await page.getTextContent();
                    const text = content.items.map((it: any) => (typeof it.str === 'string' ? it.str : '')).join(' ').trim();
                    if (text) pages.push(text);
                  }
                  const joined = pages.join('\n\n').trim();
                  working.extractedText = joined;
                  step.outputSummary =
                    joined.length < 30
                      ? `Scanned PDF detected (${pdf.numPages} page(s), minimal text)`
                      : `Extracted ${joined.split(/\s+/).length} words from ${pdf.numPages} PDF page(s)`;
                } else if (lower.endsWith('.docx')) {
                  const buf = await working.file.arrayBuffer();
                  const res = await mammoth.extractRawText({ arrayBuffer: buf });
                  working.extractedText = (res.value || '').trim();
                  step.outputSummary = `Extracted ${working.extractedText.split(/\s+/).length} words from DOCX`;
                } else {
                  working.extractedText = (await working.file.text()).trim();
                  step.outputSummary = `Loaded ${working.extractedText.split(/\s+/).length} words`;
                }
                break;
              }
              case 'run_ocr': {
                if (!working.file) throw new Error('No image or PDF attached.');
                const ocrLang = step.args?.language || (settings.language === 'hi' ? 'hin' : settings.language === 'mr' ? 'mar' : 'eng');
                const worker = await createWorker(ocrLang);
                try {
                  if (working.fileKind === 'document' && working.file.name.toLowerCase().endsWith('.pdf')) {
                    const buf = await working.file.arrayBuffer();
                    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
                    const maxP = Math.min(pdf.numPages, 3);
                    const outPages: string[] = [];
                    for (let p = 1; p <= maxP; p++) {
                      const page = await pdf.getPage(p);
                      const vp = page.getViewport({ scale: 1.7 });
                      const c = document.createElement('canvas');
                      c.width = vp.width;
                      c.height = vp.height;
                      const ctx = c.getContext('2d');
                      if (!ctx) continue;
                      await page.render({ canvasContext: ctx, viewport: vp }).promise;
                      const run = await worker.recognize(c);
                      const cleaned = cleanOcrData(run.data as any);
                      if (cleaned.text) outPages.push(cleaned.text);
                    }
                    working.ocrText = outPages.join('\n\n');
                    working.extractedText = working.ocrText || working.extractedText;
                  } else {
                    if (!tempUrl) tempUrl = URL.createObjectURL(working.file);
                    const report = working.visualReport || (await analyzeImageCanvas(tempUrl));
                    working.visualReport = report;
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
                    working.ocrText = cleaned.text;
                    working.extractedText = [working.sceneCaption, cleaned.text].filter(Boolean).join('\n\n');
                  }
                } finally {
                  await worker.terminate().catch(() => {});
                }
                step.outputSummary = working.ocrText
                  ? `Extracted ${working.ocrText.split(/\s+/).length} clean words (${ocrLang})`
                  : 'No readable printed text found';
                break;
              }
              case 'describe_image': {
                if (!working.file) throw new Error('No image attached.');
                if (!tempUrl) tempUrl = URL.createObjectURL(working.file);
                const report = await analyzeImageCanvas(tempUrl);
                working.visualReport = report;
                if (geminiApiKey.trim()) {
                  const aiText = await describeImageWithOptionalGemini(
                    geminiApiKey,
                    settings.geminiModel,
                    working.file,
                    'accessibility',
                    settings.language
                  );
                  working.sceneCaption = aiText;
                  step.outputSummary = `Gemini description ready (${settings.geminiModel})`;
                } else {
                  let neural = '';
                  try {
                    const res = await runLocalImageCaption(tempUrl, (ev) => {
                      setLiveStatus(formatMlProgress(ev));
                    });
                    neural = cleanCaptionText(res.caption);
                  } catch {
                    neural = '';
                  }
                  working.sceneCaption = neural
                    ? `Possible scene (AI estimate): ${neural}. ${report.summarySentence}`
                    : report.summarySentence;
                  step.outputSummary = neural ? `Local Vision AI + Canvas CV complete` : 'Canvas CV visual summary ready';
                }
                break;
              }
              case 'detect_objects': {
                if (!working.file) throw new Error('No image attached.');
                if (!tempUrl) tempUrl = URL.createObjectURL(working.file);
                const res = await runLocalObjectDetection(tempUrl, 0.45, (ev) => setLiveStatus(formatMlProgress(ev)));
                working.objects = res.detections;
                step.outputSummary =
                  res.detections.length > 0
                    ? res.detections.map((d) => `${d.label} (${d.position})`).join(', ')
                    : 'No COCO objects detected above threshold';
                break;
              }
              case 'transcribe_media': {
                if (!working.file) throw new Error('No media attached.');
                if (working.fileKind === 'subtitle') {
                  const parsed = parseSubtitles(await working.file.text());
                  working.cues = parsed;
                  working.extractedText = parsed.map((c) => c.text).join('\n');
                  step.outputSummary = `Parsed ${parsed.length} subtitle cues`;
                } else {
                  const { audio, duration } = await decodeMediaTo16kMono(working.file, 180);
                  const res = await runLocalWhisperTranscription(audio, settings.language, (ev) =>
                    setLiveStatus(formatMlProgress(ev))
                  );
                  const built = (res.chunks || [])
                    .map((ch, idx) => ({
                      id: `ag-cue-${idx}`,
                      start: ch.timestamp?.[0] ?? idx * 4,
                      end: ch.timestamp?.[1] ?? Math.min(duration, (ch.timestamp?.[0] ?? idx * 4) + 4),
                      text: (ch.text || '').trim(),
                    }))
                    .filter((c) => c.text);
                  working.cues = built;
                  working.extractedText = built.map((c) => c.text).join('\n');
                  step.outputSummary = `Transcribed ${built.length} caption cues via Whisper Tiny`;
                }
                break;
              }
              case 'summarize_text': {
                const body = (working.extractedText || working.ocrText || working.sceneCaption || '').trim();
                if (!body) throw new Error('No text available yet to summarize.');
                working.summaryReport = analyzeTextIntelligence(body);
                step.outputSummary = `${working.summaryReport.summaryBullets.length} key points • ${working.summaryReport.readabilityLabel}`;
                break;
              }
              case 'retrieve_and_answer': {
                const body = (working.extractedText || working.ocrText || '').trim();
                if (!body) throw new Error('No document text available for Q&A.');
                const q = step.args?.question || goal;
                const local = answerQuestionLocally(body, q);
                working.qaSources = local.passages.map((p) => ({ paragraphNumber: p.paragraphNumber, text: p.text }));
                if (geminiApiKey.trim()) {
                  working.qaAnswer = await askDocumentWithOptionalGemini(
                    geminiApiKey,
                    settings.geminiModel,
                    body,
                    q,
                    settings.language
                  );
                  step.outputSummary = `Grounded Gemini answer ready`;
                } else {
                  working.qaAnswer = local.found
                    ? local.passages.map((p) => `[¶${p.paragraphNumber}] ${p.text}`).join('\n\n')
                    : local.answer;
                  step.outputSummary = local.found
                    ? `Matched ${local.passages.length} source paragraph(s)`
                    : 'Insufficient information in document';
                }
                break;
              }
              case 'generate_quiz': {
                const body = (working.extractedText || working.ocrText || '').trim();
                if (!body) throw new Error('No document text available for quiz generation.');
                working.revisionQuestions = generateRevisionQuestions(body);
                step.outputSummary = `Generated ${working.revisionQuestions.length} source-cited revision questions`;
                break;
              }
              case 'export_accessible_html': {
                const parts: string[] = [];
                if (working.sceneCaption) parts.push(`Scene Description\n\n${working.sceneCaption}`);
                if (working.objects && working.objects.length > 0) {
                  parts.push(`Detected Objects\n\n${working.objects.map((o) => `- ${o.label} (${o.position})`).join('\n')}`);
                }
                if (working.ocrText) parts.push(`Extracted Text\n\n${working.ocrText}`);
                else if (working.extractedText) parts.push(working.extractedText);
                const textForHtml = parts.join('\n\n') || 'AccessBridge AI — Sample Accessible Notice\n\nStructured HTML5 output ready for axe-core verification.';
                working.combinedReport = textForHtml;
                working.accessibleHtml = buildAccessibleDocumentHtml({
                  title: working.fileName ? `Accessible Report — ${working.fileName}` : 'AccessBridge AI Report',
                  text: textForHtml,
                  lang: settings.language,
                  sourceNote: `Bridge Agent workflow (${planner})`,
                  summaryBullets: working.summaryReport?.summaryBullets,
                });
                step.outputSummary = `Built semantic HTML5 (${working.accessibleHtml.length} bytes)`;
                break;
              }
              case 'export_subtitles': {
                if (!working.cues || working.cues.length === 0) throw new Error('No caption cues available.');
                working.vttExport = cuesToVtt(working.cues);
                working.srtExport = cuesToSrt(working.cues);
                step.outputSummary = `Prepared VTT & SRT (${working.cues.length} cues)`;
                break;
              }
              case 'audit_html_export': {
                const html = working.accessibleHtml;
                if (!html) throw new Error('No HTML output available to audit.');
                const audit = await runAxeAuditOnHtml(html, 'Bridge Agent Export');
                working.auditSummary = `${audit.violationCount} violation(s), ${audit.passCount} passed rules (Critical: ${audit.countsByImpact.critical})`;
                step.outputSummary = working.auditSummary;
                break;
              }
              case 'read_aloud': {
                const spoken =
                  working.summaryReport?.summaryBullets.join('. ') ||
                  working.qaAnswer ||
                  working.sceneCaption ||
                  working.ocrText ||
                  working.extractedText ||
                  'Workflow completed.';
                speakText(spoken.slice(0, 1200), 'Bridge Agent Output');
                step.outputSummary = 'Started Text-to-Speech playback';
                break;
              }
              case 'apply_accessibility_setting': {
                const setting = step.args?.setting || '';
                if (setting === 'high-contrast') setTheme('hc-yellow');
                else if (setting === 'dark') setTheme('dark');
                else if (setting === 'light') setTheme('light');
                else if (setting === 'hindi') setLanguage('hi');
                else if (setting === 'marathi') setLanguage('mr');
                else if (setting === 'english') setLanguage('en');
                else if (setting === 'dyslexia') applyPersona('dyslexia');
                else if (setting === 'low-vision') applyPersona('low-vision');
                else if (setting === 'reading-ruler') updateSettings({ readingRuler: true });
                working.settingApplied = setting;
                step.outputSummary = `Applied: ${setting}`;
                break;
              }
            }

            step.status = 'done';
            step.durationMs = Math.round(performance.now() - t0);
            completed += 1;
          } catch (stepErr: any) {
            step.status = cancelRef.current ? 'cancelled' : 'failed';
            step.error = stepErr?.message || String(stepErr);
            step.durationMs = Math.round(performance.now() - t0);
            if (!cancelRef.current) failed = true;
          }

          setSteps([...updatedSteps]);
          setContext({ ...working });
        }

        const entry: AgentHistoryEntry = {
          id: `ag-${Date.now()}`,
          timestamp: Date.now(),
          goal: goal || 'Multi-step workflow',
          planner,
          fileName: working.fileName,
          stepsCompleted: completed,
          totalSteps: updatedSteps.length,
          status: cancelRef.current
            ? 'cancelled'
            : failed
              ? completed > 0
                ? 'partial'
                : 'failed'
              : 'completed',
          summary: updatedSteps
            .filter((s) => s.status === 'done')
            .map((s) => AGENT_TOOL_REGISTRY[s.toolId].label)
            .join(' → ') || 'No steps completed',
        };
        const nextHistory = [entry, ...history].slice(0, 15);
        setHistory(nextHistory);
        saveAgentHistory(nextHistory);

        if (working.fileName) {
          addRecentItem({
            fileName: working.fileName,
            kind: working.fileKind || 'unknown',
            tool: 'agent',
            source: sourceKind === 'demo' ? 'demo' : 'agent',
            summary: `${completed}/${updatedSteps.length} agent steps`,
          });
        }
        announce(`Bridge Agent finished: ${completed} of ${updatedSteps.length} steps completed.`);
      } finally {
        if (tempUrl) URL.revokeObjectURL(tempUrl);
        setRunning(false);
        setLiveStatus('');
      }
    },
    [
      addRecentItem,
      announce,
      applyPersona,
      attachedFile,
      geminiApiKey,
      goal,
      history,
      setLanguage,
      setTheme,
      settings.geminiModel,
      settings.language,
      sourceKind,
      speakText,
      updateSettings,
    ]
  );

  const handlePlanAndRun = async (templateGoal?: string, templateFile?: File | null) => {
    const planned = await buildPlan(templateGoal, templateFile);
    if (planned) {
      await executePlan(planned.states, planned.planner);
    }
  };

  const handleCancel = () => {
    cancelRef.current = true;
    cancelActiveMlTasks('Bridge Agent cancelled by user.');
    setAwaitingExternalConfirm(false);
    setLiveStatus('Cancelling active step…');
  };

  return (
    <div className="space-y-6">
      <header>
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-accent-ink">
            FLAGSHIP • AGENTIC ORCHESTRATOR
          </span>
          <ProcessingDisclosure
            mode={geminiApiKey.trim() && useGeminiPlanner ? 'external' : 'local'}
            detail={
              geminiApiKey.trim() && useGeminiPlanner
                ? `Gemini Function Calling (${settings.geminiModel})`
                : 'Local Deterministic Planner'
            }
          />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-ink sm:text-3xl">
          Bridge Agent
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-secondary">
          Transform single files or entire multi-modal study collections with one natural-language goal across 16 allowlisted local accessibility tools—with full source citations, IndexedDB semantic search, and real axe-core HTML auditing.
        </p>
        <div
          role="tablist"
          aria-label="Bridge Agent workflow mode"
          className="mt-4 inline-flex flex-wrap gap-1.5 rounded-2xl border border-line bg-elevated p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={agentMode === 'multi'}
            onClick={() => setAgentMode('multi')}
            className={`touch-target rounded-xl px-4 py-2 text-sm font-bold transition-colors ${
              agentMode === 'multi'
                ? 'bg-accent text-accent-ink shadow-sm'
                : 'text-ink-secondary hover:bg-surface hover:text-ink'
            }`}
          >
            Multi-File Learning Package
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={agentMode === 'single'}
            onClick={() => setAgentMode('single')}
            className={`touch-target rounded-xl px-4 py-2 text-sm font-bold transition-colors ${
              agentMode === 'single'
                ? 'bg-accent text-accent-ink shadow-sm'
                : 'text-ink-secondary hover:bg-surface hover:text-ink'
            }`}
          >
            Single-File Workflow
          </button>
        </div>
      </header>

      <div className={agentMode === 'multi' ? 'block' : 'hidden'}>
        <MultiFileStudioPanel />
      </div>
      <div className={agentMode === 'single' ? 'space-y-6' : 'hidden'}>

      {/* Goal Composer */}
      <section className="ab-card space-y-4 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start gap-2.5">
          <textarea
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            rows={2}
            aria-label="Natural language goal for Bridge Agent"
            placeholder="Describe what you want done (e.g., Extract text from this poster, summarize it, export accessible HTML, and read it aloud)…"
            className="min-w-[240px] flex-1 rounded-xl border border-line bg-surface p-3.5 text-sm text-ink"
          />
          <button
            type="button"
            onClick={toggleVoiceGoal}
            aria-label={listeningGoal ? 'Stop voice goal input' : 'Speak goal with microphone'}
            className={`touch-target inline-flex items-center justify-center rounded-xl border px-3.5 py-3 ${
              listeningGoal
                ? 'border-danger bg-danger-soft text-danger'
                : 'border-line bg-elevated text-ink hover:border-accent'
            }`}
          >
            {listeningGoal ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5 text-accent" />}
          </button>
        </div>

        {/* File Attachment + Sample Chips */}
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink hover:border-accent">
            <Upload className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{attachedFile ? attachedFile.name : 'Attach File'}</span>
            <input
              type="file"
              accept={SUPPORTED_ACCEPT}
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setAttachedFile(f);
                  setSourceKind('upload');
                }
              }}
            />
          </label>
          {attachedFile && (
            <button
              type="button"
              onClick={() => setAttachedFile(null)}
              className="text-xs font-bold text-danger hover:underline"
            >
              Remove
            </button>
          )}
          <span className="text-xs text-ink-muted">Samples:</span>
          <button
            type="button"
            onClick={async () => {
              const f = await createSamplePosterImageFile();
              setAttachedFile(f);
              setSourceKind('demo');
              showToast('Attached sample campus poster (DEMO SAMPLE).');
            }}
            className="rounded-lg border border-line bg-elevated px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent"
          >
            Poster (PNG)
          </button>
          <button
            type="button"
            onClick={() => {
              setAttachedFile(createSamplePdfFile());
              setSourceKind('demo');
              showToast('Attached sample real PDF (DEMO SAMPLE).');
            }}
            className="rounded-lg border border-line bg-elevated px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent"
          >
            Guide (PDF)
          </button>
          <button
            type="button"
            onClick={() => {
              setAttachedFile(createSampleVttFile());
              setSourceKind('demo');
              showToast('Attached sample captions (DEMO SAMPLE).');
            }}
            className="rounded-lg border border-line bg-elevated px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent"
          >
            Subtitles (VTT)
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
            <input
              type="checkbox"
              disabled={!geminiApiKey.trim()}
              checked={useGeminiPlanner && Boolean(geminiApiKey.trim())}
              onChange={(e) => setUseGeminiPlanner(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            <span>
              Use optional Gemini function calling {geminiApiKey.trim() ? '' : '(add key in Accessibility Controls)'}
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={running}
              onClick={() => void buildPlan()}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-bold text-ink hover:bg-elevated disabled:opacity-45"
            >
              <Sparkles className="h-4 w-4 text-accent" />
              <span>Preview Plan</span>
            </button>
            {running ? (
              <button
                type="button"
                onClick={handleCancel}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-danger px-4 py-2 text-sm font-bold text-white"
              >
                <Square className="h-4 w-4" />
                <span>Cancel Run</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handlePlanAndRun()}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 py-2 text-sm font-bold text-accent-ink hover:bg-accent-hover"
              >
                <Play className="h-4 w-4" />
                <span>Plan &amp; Run Workflow</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Human-in-the-Loop Confirmation for External API Calls */}
      {awaitingExternalConfirm && (
        <div
          role="alertdialog"
          aria-label="Confirm external API processing"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-warning bg-warning-soft p-4 text-sm text-warning"
        >
          <p className="max-w-2xl">
            <strong>External Processing Confirmation:</strong> Your optional Gemini key is active, and this plan includes steps that send content directly from your browser to Google Gemini ({settings.geminiModel}). Continue?
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setAwaitingExternalConfirm(false)}
              className="rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void executePlan(steps, plannerUsed, true)}
              className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-ink"
            >
              Approve &amp; Run
            </button>
          </div>
        </div>
      )}

      {/* One-Click Flagship Workflow Templates */}
      <section>
        <h2 className="mb-3 font-display text-sm font-extrabold uppercase tracking-wide text-ink-muted">
          Quick Multi-Step Workflows
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={async () => {
                let sample: File | null = attachedFile;
                if (!sample) {
                  if (tpl.id === 'tpl-img') {
                    sample = await createSamplePosterImageFile();
                    setSourceKind('demo');
                  } else if (tpl.id === 'tpl-pdf' || tpl.id === 'tpl-qa') {
                    sample = createSamplePdfFile();
                    setSourceKind('demo');
                  } else if (tpl.id === 'tpl-vid') {
                    sample = createSampleVttFile();
                    setSourceKind('demo');
                  }
                  if (sample) setAttachedFile(sample);
                }
                setGoal(tpl.goal);
                void buildPlan(tpl.goal, sample);
              }}
              className="ab-card rounded-2xl p-4 text-left transition hover:border-accent"
            >
              <div className="text-[10px] font-bold uppercase tracking-wide text-accent">
                {tpl.recommendedKind}
              </div>
              <div className="mt-1 font-display text-sm font-extrabold text-ink">{tpl.title}</div>
              <p className="mt-1 line-clamp-2 text-xs text-ink-muted">{tpl.goal}</p>
            </button>
          ))}
        </div>
      </section>

      {errorMsg && (
        <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-danger bg-danger-soft p-4 text-sm text-danger">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{errorMsg}</p>
        </div>
      )}

      {/* Live Execution Plan & Step Trace */}
      {steps.length > 0 && (
        <section className="ab-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-extrabold text-ink">
                Execution Plan &amp; Live Trace ({steps.filter((s) => s.status === 'done').length}/{steps.length})
              </h2>
              <p className="text-xs text-ink-muted">
                Planner: <strong>{plannerUsed === 'gemini' ? `Gemini (${settings.geminiModel})` : 'Local Allowlisted Planner'}</strong>
                {liveStatus ? ` • ${liveStatus}` : ''}
              </p>
            </div>
            {!running && (
              <button
                type="button"
                onClick={() => void executePlan(steps, plannerUsed)}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-ink hover:bg-accent-hover"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Run This Plan</span>
              </button>
            )}
          </div>

          <ol className="space-y-2.5">
            {steps.map((s, idx) => {
              const spec = AGENT_TOOL_REGISTRY[s.toolId];
              return (
                <li
                  key={s.id}
                  className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border p-3.5 text-sm ${
                    s.status === 'running'
                      ? 'border-accent bg-accent-soft'
                      : s.status === 'done'
                        ? 'border-success bg-success-soft/40'
                        : s.status === 'failed'
                          ? 'border-danger bg-danger-soft/50'
                          : 'border-line bg-elevated'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className="mt-0.5 shrink-0">
                      {s.status === 'running' && <Loader2 className="h-4 w-4 animate-spin text-accent" />}
                      {s.status === 'done' && <CheckCircle2 className="h-4 w-4 text-success" />}
                      {s.status === 'failed' && <XCircle className="h-4 w-4 text-danger" />}
                      {(s.status === 'queued' || s.status === 'cancelled' || s.status === 'skipped') && (
                        <Clock className="h-4 w-4 text-ink-muted" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-bold text-ink">
                        <span>{idx + 1}. {spec.label}</span>
                        <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                          {s.toolId}
                        </span>
                      </div>
                      <div className="text-xs text-ink-secondary">{s.reason}</div>
                      {s.outputSummary && (
                        <div className="mt-1 text-xs font-semibold text-success">{s.outputSummary}</div>
                      )}
                      {s.error && <div className="mt-1 text-xs font-semibold text-danger">{s.error}</div>}
                    </div>
                  </div>
                  {s.durationMs !== undefined && (
                    <span className="font-mono text-[11px] text-ink-muted">{s.durationMs}ms</span>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* Shared Context Outputs */}
      {(context.summaryReport || context.sceneCaption || context.ocrText || context.qaAnswer || context.accessibleHtml || context.vttExport) && (
        <section className="ab-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-extrabold text-ink">Shared Agent Outputs</h2>
            <div className="flex flex-wrap gap-2">
              {context.accessibleHtml && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile('agent-accessible-report.html', context.accessibleHtml!, 'text/html;charset=utf-8')
                    }
                    className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-bold text-accent-ink"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download HTML</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigate('auditor', {
                        id: `ag-aud-${Date.now()}`,
                        source: 'agent',
                        sourceTool: 'agent',
                        fileName: 'agent-accessible-report.html',
                        mimeType: 'text/html',
                        kind: 'html',
                        text: context.accessibleHtml,
                        createdAt: Date.now(),
                      })
                    }
                    className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink hover:border-accent"
                  >
                    <FileCode2 className="h-3.5 w-3.5 text-accent" />
                    <span>Audit HTML Export</span>
                  </button>
                </>
              )}
              {context.vttExport && (
                <button
                  type="button"
                  onClick={() => downloadTextFile('agent-subtitles.vtt', context.vttExport!, 'text/vtt')}
                  className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download .VTT</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const text =
                    context.summaryReport?.summaryBullets.join('. ') ||
                    context.qaAnswer ||
                    context.sceneCaption ||
                    context.ocrText ||
                    '';
                  if (text) speakText(text, 'Bridge Agent Output');
                }}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-ink"
              >
                <Volume2 className="h-3.5 w-3.5 text-accent" />
                <span>Read Aloud</span>
              </button>
            </div>
          </div>

          {context.sceneCaption && (
            <div className="rounded-xl border border-line bg-elevated p-3.5 text-sm text-ink">
              <div className="mb-1 text-xs font-bold uppercase text-accent">Image Description</div>
              <p>{context.sceneCaption}</p>
            </div>
          )}
          {context.objects && context.objects.length > 0 && (
            <div className="rounded-xl border border-line bg-elevated p-3.5 text-sm text-ink">
              <div className="mb-1 text-xs font-bold uppercase text-accent">Detected Objects</div>
              <div className="flex flex-wrap gap-1.5">
                {context.objects.map((o, i) => (
                  <span key={`${o.label}-${i}`} className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-semibold">
                    {o.label} ({o.position})
                  </span>
                ))}
              </div>
            </div>
          )}
          {context.summaryReport && (
            <div className="rounded-xl border border-line bg-elevated p-3.5 text-sm text-ink">
              <div className="mb-1.5 text-xs font-bold uppercase text-accent">
                Summary ({context.summaryReport.readabilityLabel} • {context.summaryReport.gradeLevel})
              </div>
              <ul className="list-disc space-y-1 pl-5">
                {context.summaryReport.summaryBullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          )}
          {context.qaAnswer && (
            <div className="rounded-xl border border-line bg-elevated p-3.5 text-sm text-ink">
              <div className="mb-1 text-xs font-bold uppercase text-accent">Grounded Q&amp;A Result</div>
              <p className="whitespace-pre-wrap">{context.qaAnswer}</p>
            </div>
          )}
          {context.revisionQuestions && context.revisionQuestions.length > 0 && (
            <div className="rounded-xl border border-line bg-elevated p-3.5 text-sm text-ink">
              <div className="mb-1.5 text-xs font-bold uppercase text-accent">Revision Questions</div>
              <ul className="space-y-1.5 text-xs">
                {context.revisionQuestions.map((q) => (
                  <li key={q.id} className="rounded-lg bg-surface p-2">
                    <strong>{q.question}</strong>
                    <div className="mt-0.5 text-ink-muted">Answer (¶{q.sourceParagraph}): {q.answer}</div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {context.auditSummary && (
            <div className="flex items-center gap-2 rounded-xl border border-success bg-success-soft p-3 text-xs font-bold text-success">
              <ShieldCheck className="h-4 w-4" />
              <span>axe-core HTML Audit: {context.auditSummary}</span>
            </div>
          )}
        </section>
      )}

      {/* Execution History (Privacy Controlled) */}
      <section className="ab-card rounded-2xl p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-ink">
            <History className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>Execution History (Stored Locally, No API Keys)</span>
          </h2>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearAgentHistory();
                setHistory([]);
                showToast('Agent history cleared.');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-bold text-danger hover:bg-danger-soft"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear History</span>
            </button>
          )}
        </div>
        {history.length === 0 ? (
          <p className="text-sm text-ink-muted">No workflow runs recorded yet.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {history.map((h) => (
              <li key={h.id} className="py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-ink">{h.goal}</span>
                  <span className="rounded-full bg-elevated px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink-secondary">
                    {h.status} • {h.stepsCompleted}/{h.totalSteps}
                  </span>
                </div>
                <div className="mt-0.5 text-xs text-ink-muted">{h.summary}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
    </div>
  );
};
