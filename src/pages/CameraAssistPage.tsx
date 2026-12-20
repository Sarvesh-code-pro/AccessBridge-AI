import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CameraOff,
  FileScan,
  Loader2,
  RefreshCw,
  Square,
  Upload,
  Volume2,
} from 'lucide-react';
import { createWorker } from 'tesseract.js';
import { ProcessingDisclosure } from '../components/ProcessingDisclosure';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { analyzeImageCanvas, preprocessImageForOcr, type ImageVisualReport } from '../utils/imageAnalysis';
import { cleanCaptionText, cleanOcrData, mergeOcrPasses } from '../utils/ocrCleanup';
import type { DetectedObject } from '../types';
import {
  cancelActiveMlTasks,
  formatMlProgress,
  runLocalImageCaption,
  runLocalObjectDetection,
} from '../utils/mlClient';
import { describeImageWithOptionalGemini } from '../utils/optionalGemini';

type AssistMode = 'scene' | 'text' | 'both' | 'objects';

export const CameraAssistPage: React.FC = () => {
  const { settings, geminiApiKey, announce } = useAccessibility();
  const { navigate, speakText, addRecentItem } = useWorkspace();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastObjectUrlRef = useRef<string | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [mode, setMode] = useState<AssistMode>('both');
  const [autoRead, setAutoRead] = useState(true);

  const [analyzing, setAnalyzing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [engineLabel, setEngineLabel] = useState('');
  const [resultText, setResultText] = useState('');
  const [visualReport, setVisualReport] = useState<ImageVisualReport | null>(null);
  const [detections, setDetections] = useState<DetectedObject[]>([]);
  const [autoScan, setAutoScan] = useState(false);
  const [scanIntervalSec, setScanIntervalSec] = useState<2 | 3 | 5>(
    settings.toolDefaults.cameraIntervalSeconds || 3
  );
  const lastSpokenSummaryRef = useRef<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cameraSupported =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(list.filter((d) => d.kind === 'videoinput'));
    } catch {
      // ignore
    }
  }, []);

  const startCamera = useCallback(
    async (deviceId?: string) => {
      if (!cameraSupported) {
        setCameraError('Live camera streaming is not supported in this browser. Use "Capture / Upload Photo" below instead.');
        return;
      }
      stopCamera();
      setCameraError(null);
      try {
        const constraints: MediaStreamConstraints = {
          video: deviceId
            ? { deviceId: { exact: deviceId } }
            : { facingMode: { ideal: 'environment' } },
          audio: false,
        };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);
        void refreshDevices();
        announce('Camera started. Point toward an object or text and press Capture Frame.');
      } catch (err: any) {
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          setCameraError(
            'Camera permission denied. Allow camera access in your browser address bar, or use "Capture / Upload Photo" below.'
          );
        } else if (err?.name === 'NotFoundError') {
          setCameraError('No camera device found. You can still upload a photo below.');
        } else {
          setCameraError(err?.message || 'Could not start camera stream.');
        }
      }
    },
    [announce, cameraSupported, refreshDevices, stopCamera]
  );

  useEffect(() => {
    return () => {
      stopCamera();
      if (lastObjectUrlRef.current) URL.revokeObjectURL(lastObjectUrlRef.current);
    };
  }, [stopCamera]);

  const setCapturedMedia = (file: File): string => {
    if (lastObjectUrlRef.current) URL.revokeObjectURL(lastObjectUrlRef.current);
    const url = URL.createObjectURL(file);
    lastObjectUrlRef.current = url;
    setCapturedFile(file);
    setCapturedUrl(url);
    setResultText('');
    setVisualReport(null);
    setDetections([]);
    setEngineLabel('');
    setErrorMsg(null);
    return url;
  };

  const captureFrame = async () => {
    const video = videoRef.current;
    if (!video || !cameraActive) return;
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) {
      setErrorMsg('Failed to capture frame from camera.');
      return;
    }
    const file = new File([blob], `camera-capture-${Date.now()}.jpg`, { type: 'image/jpeg' });
    const url = setCapturedMedia(file);
    announce('Frame captured. Starting accessibility analysis.');
    void analyzeCaptured(file, url);
  };

  const analyzeCaptured = async (file: File, previewUrl: string) => {
    setAnalyzing(true);
    setErrorMsg(null);
    setProgress(8);
    setResultText('');

    try {
      setStatusMsg('Checking lighting, contrast, and color layout locally…');
      const report = await analyzeImageCanvas(previewUrl);
      setVisualReport(report);

      // Optional Gemini (user-supplied key in memory/session only)
      if (geminiApiKey.trim()) {
        try {
          setStatusMsg(`Analyzing via optional Google Gemini (${settings.geminiModel})…`);
          setProgress(55);
          const aiText = await describeImageWithOptionalGemini(
            geminiApiKey,
            settings.geminiModel,
            file,
            mode === 'text' ? 'text' : 'accessibility',
            settings.language
          );
          setResultText(aiText);
          setEngineLabel(`Optional Gemini (${settings.geminiModel})`);
          setProgress(100);
          if (autoRead || settings.autoSpeakOutputs) speakText(aiText, 'Camera Assist');
          addRecentItem({
            fileName: file.name,
            kind: 'image',
            tool: 'camera',
            source: 'camera',
            summary: 'Gemini external analysis',
          });
          return;
        } catch (gemErr: any) {
          setErrorMsg(`${gemErr?.message || 'Gemini failed'} — Falling back to local analysis.`);
        }
      }

      const sections: string[] = [];

      if (mode === 'objects') {
        const detRes = await runLocalObjectDetection(previewUrl, 0.45, (ev) => {
          setStatusMsg(formatMlProgress(ev));
          if (typeof ev.progress === 'number') setProgress(ev.progress);
        });
        setDetections(detRes.detections);
        const summary =
          detRes.detections.length > 0
            ? `Visible objects detected (yolos-tiny estimate, ~80 everyday classes only): ${detRes.detections
                .map((d) => `${d.label} on ${d.position}`)
                .join(', ')}.`
            : 'No common objects detected above the threshold. Improve lighting or move closer.';
        setResultText(summary);
        setEngineLabel('Local Object Detection (yolos-tiny ONNX)');
        setProgress(100);
        // Prevent repeating identical announcements during interval scanning
        if ((autoRead || settings.autoSpeakOutputs) && summary !== lastSpokenSummaryRef.current) {
          lastSpokenSummaryRef.current = summary;
          speakText(summary, 'Camera Object Detection');
        }
        return;
      }

      if (mode === 'scene' || mode === 'both') {
        try {
          const capRes = await runLocalImageCaption(previewUrl, (ev) => {
            setStatusMsg(formatMlProgress(ev));
            if (typeof ev.progress === 'number') setProgress(ev.progress);
          });
          if (capRes.caption) {
            const cap = cleanCaptionText(capRes.caption);
            if (cap) {
              sections.push(`Possible scene description (may miss fine details): ${cap}.`);
            }
          }
        } catch (mlErr: any) {
          setErrorMsg(
            `Local Vision AI could not complete (${mlErr?.message || 'cancelled/offline'}). Showing deterministic visual metrics.`
          );
        }
      }

      if (mode === 'text' || mode === 'both') {
        try {
          const lang = settings.language === 'hi' ? 'hin' : settings.language === 'mr' ? 'mar' : 'eng';
          setStatusMsg(`Enhancing image & extracting readable text via OCR (${lang})…`);
          const normalUrl = await preprocessImageForOcr(previewUrl, {
            upscale: true,
            grayscale: true,
            highContrast: true,
          });

          const worker = await createWorker(lang, 1, {
            logger: (m: { progress?: number }) => {
              if (typeof m.progress === 'number') setProgress(Math.max(20, Math.round(m.progress * 100)));
            },
          });

          const normalRun = await worker.recognize(normalUrl);
          let cleaned = cleanOcrData(normalRun.data as any);

          // For dark/mixed-polarity screenshots, run an inverted pass and keep the cleanest unique lines
          if (report.brightness === 'dark' || report.brightness === 'very dark') {
            setStatusMsg('Dark scene detected — running second inverted OCR pass for light-on-dark text…');
            const invertedUrl = await preprocessImageForOcr(previewUrl, {
              upscale: true,
              grayscale: true,
              highContrast: true,
              invert: true,
            });
            const invertedRun = await worker.recognize(invertedUrl);
            cleaned = mergeOcrPasses(cleaned, cleanOcrData(invertedRun.data as any));
          }

          await worker.terminate().catch(() => {});

          if (cleaned.text) {
            const note =
              cleaned.droppedCount > 0
                ? ` (${cleaned.droppedCount} noisy icon/symbol fragment${cleaned.droppedCount === 1 ? '' : 's'} filtered)`
                : '';
            sections.push(`Detected readable text${note}:\n${cleaned.text}`);
          } else if (mode === 'text') {
            sections.push('No clear readable printed text was detected. Try improving lighting or holding the camera steadier.');
          }
        } catch {
          if (mode === 'text') sections.push('OCR engine could not run (check connection for first-time language pack).');
        }
      }

      sections.push(report.summarySentence);
      const output = sections.join('\n\n');
      setResultText(output);
      setEngineLabel('Local On-Device (Canvas CV + ONNX Vision / OCR)');
      setProgress(100);
      announce('Camera analysis ready.');
      if (autoRead || settings.autoSpeakOutputs) speakText(output, 'Camera Assist');
      addRecentItem({
        fileName: file.name,
        kind: 'image',
        tool: 'camera',
        source: 'camera',
        summary: `Mode: ${mode}`,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not analyze captured image.');
    } finally {
      setAnalyzing(false);
      setStatusMsg('');
    }
  };

  const captureFrameRef = useRef<() => Promise<void>>(async () => {});
  captureFrameRef.current = captureFrame;

  // Interval auto-scan for object detection mode
  useEffect(() => {
    if (!autoScan || !cameraActive || mode !== 'objects' || analyzing) return;
    const id = window.setInterval(() => {
      void captureFrameRef.current();
    }, scanIntervalSec * 1000);
    return () => window.clearInterval(id);
  }, [autoScan, cameraActive, mode, analyzing, scanIntervalSec]);

  const stopAutoScanAndCamera = () => {
    setAutoScan(false);
    stopCamera();
  };

  return (
    <div className="space-y-6">
      <header>
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          <ProcessingDisclosure mode={geminiApiKey.trim() ? 'external' : 'local'} />
          <span className="rounded-full border border-line bg-elevated px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
            Live Camera • Vision AI + OCR
          </span>
        </div>
        <h1 className="font-display text-2xl font-extrabold text-ink sm:text-3xl">
          Camera Assist
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
          Capture a frame from your desktop webcam or mobile camera to get a spoken scene summary and extract printed text.
        </p>
      </header>

      {/* Mandatory Safety Disclaimer */}
      <div
        role="note"
        className="flex items-start gap-3 rounded-2xl border border-warning bg-warning-soft p-4 text-sm text-warning"
      >
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <p>
          <strong>Safety &amp; Accuracy Notice:</strong> Camera Assist is an educational and everyday reading aid only. AI scene descriptions can miss details or misidentify objects. <strong>Do not rely on it for street navigation, obstacle detection, medical decisions, medication labels without human verification, or emergency assistance.</strong>
        </p>
      </div>

      {cameraError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-danger bg-danger-soft p-4 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <p>{cameraError}</p>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-warning bg-warning-soft p-4 text-sm text-warning"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <p>{errorMsg}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Camera Controls & Live Preview */}
        <section className="ab-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center gap-2.5">
            {cameraActive ? (
              <button
                type="button"
                onClick={stopAutoScanAndCamera}
                className="touch-target inline-flex items-center gap-2 rounded-xl bg-danger px-4 py-2.5 text-sm font-bold text-white hover:opacity-90"
              >
                <CameraOff className="h-4 w-4" aria-hidden="true" />
                <span>Stop Camera</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startCamera(selectedDeviceId || undefined)}
                className="touch-target inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accent-ink hover:bg-accent-hover"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>Start Live Camera</span>
              </button>
            )}

            <label className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-bold text-ink hover:bg-elevated">
              <Upload className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Capture / Upload Photo</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const url = setCapturedMedia(f);
                    void analyzeCaptured(f, url);
                  }
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {devices.length > 1 && (
            <select
              aria-label="Select camera device"
              value={selectedDeviceId}
              onChange={(e) => {
                setSelectedDeviceId(e.target.value);
                if (cameraActive) void startCamera(e.target.value);
              }}
              className="touch-target w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
            >
              {devices.map((d, idx) => (
                <option key={d.deviceId || idx} value={d.deviceId}>
                  {d.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          )}

          <div className="relative overflow-hidden rounded-xl border border-line bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`aspect-video w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
            />
            {!cameraActive && (
              <div className="relative flex aspect-video items-center justify-center bg-elevated p-6 text-center text-sm text-ink-muted">
                {capturedUrl ? (
                  <img
                    src={capturedUrl}
                    alt="Captured camera frame"
                    className="max-h-full w-auto rounded-lg object-contain"
                  />
                ) : (
                  <div>
                    <Camera className="mx-auto mb-2 h-10 w-10 opacity-50" aria-hidden="true" />
                    <p>Press “Start Live Camera” or use “Capture / Upload Photo” on mobile.</p>
                  </div>
                )}
              </div>
            )}
            {/* High-contrast bounding box overlay for object detection (coords from transformers.js are normalized 0..1) */}
            {mode === 'objects' && detections.length > 0 && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                {detections.map((d, idx) => {
                  const leftPct = Math.max(0, Math.min(96, d.box.xmin * 100));
                  const topPct = Math.max(0, Math.min(96, d.box.ymin * 100));
                  const widthPct = Math.max(4, Math.min(100 - leftPct, (d.box.xmax - d.box.xmin) * 100));
                  const heightPct = Math.max(4, Math.min(100 - topPct, (d.box.ymax - d.box.ymin) * 100));
                  return (
                    <div
                      key={`${d.label}-${idx}`}
                      style={{
                        left: `${leftPct}%`,
                        top: `${topPct}%`,
                        width: `${widthPct}%`,
                        height: `${heightPct}%`,
                      }}
                      className="absolute border-2 border-[#ffe600] bg-[#ffe600]/10"
                    >
                      <span className="inline-block bg-black/85 px-1.5 py-0.5 text-[10px] font-bold text-[#ffe600]">
                        {d.label} ({d.position})
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'both', label: 'Scene + Text' },
                { id: 'objects', label: 'Detect Objects' },
                { id: 'scene', label: 'Scene Only' },
                { id: 'text', label: 'Read Text (OCR)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={mode === opt.id}
                onClick={() => setMode(opt.id)}
                className={`touch-target rounded-xl border px-3 py-2 text-xs font-bold ${
                  mode === opt.id
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-line bg-surface text-ink-secondary'
                }`}
              >
                {opt.label}
              </button>
            ))}

            {mode === 'objects' && (
              <div className="flex flex-wrap items-center gap-2 w-full pt-1 text-xs">
                <label className="flex cursor-pointer items-center gap-1.5 font-bold text-ink">
                  <input
                    type="checkbox"
                    checked={autoScan}
                    disabled={!cameraActive}
                    onChange={(e) => setAutoScan(e.target.checked)}
                    className="h-4 w-4 accent-accent"
                  />
                  <span>Interval Scan</span>
                </label>
                <select
                  aria-label="Object detection interval"
                  value={scanIntervalSec}
                  onChange={(e) => setScanIntervalSec(Number(e.target.value) as 2 | 3 | 5)}
                  className="rounded-lg border border-line bg-surface px-2 py-1 font-semibold text-ink"
                >
                  <option value={2}>Every 2s</option>
                  <option value={3}>Every 3s</option>
                  <option value={5}>Every 5s</option>
                </select>
              </div>
            )}

            <label className="ml-auto flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
              <input
                type="checkbox"
                checked={autoRead}
                onChange={(e) => setAutoRead(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
              <span>Auto-read aloud</span>
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!cameraActive || analyzing}
              onClick={() => void captureFrame()}
              className="touch-target flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-45"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>Capture &amp; Analyze Frame</span>
            </button>

            {analyzing && (
              <button
                type="button"
                onClick={() => cancelActiveMlTasks('Camera analysis cancelled.')}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-danger bg-danger-soft px-4 py-3 text-sm font-bold text-danger"
              >
                <Square className="h-4 w-4" />
                <span>Cancel</span>
              </button>
            )}

            {capturedFile && capturedUrl && !analyzing && (
              <button
                type="button"
                onClick={() => void analyzeCaptured(capturedFile, capturedUrl)}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-3 text-sm font-bold text-ink hover:bg-elevated"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Retry</span>
              </button>
            )}
          </div>

          {analyzing && (
            <div className="space-y-1.5 rounded-xl border border-accent bg-accent-soft p-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-ink">
                <Loader2 className="h-4 w-4 animate-spin text-accent" />
                <span>{statusMsg || 'Analyzing captured frame…'}</span>
              </div>
              {progress !== null && (
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                  <div className="h-full bg-accent transition-all" style={{ width: `${progress}%` }} />
                </div>
              )}
            </div>
          )}
        </section>

        {/* Results */}
        <section className="ab-card flex flex-col gap-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-ink">Assistive Description</h2>
            {engineLabel && (
              <span className="rounded-full border border-line bg-elevated px-2.5 py-0.5 text-[11px] font-bold text-ink-secondary">
                {engineLabel}
              </span>
            )}
          </div>

          <div
            aria-live="polite"
            className="min-h-[200px] flex-1 whitespace-pre-wrap rounded-xl border border-line bg-elevated p-4 text-sm leading-relaxed text-ink"
          >
            {resultText ||
              'Captured descriptions and extracted text will appear here. Enable "Auto-read aloud" to hear results automatically.'}
          </div>

          {visualReport && (
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg border border-line bg-surface p-2">
                <div className="text-ink-muted">Lighting</div>
                <div className="font-bold capitalize text-ink">{visualReport.brightness}</div>
              </div>
              <div className="rounded-lg border border-line bg-surface p-2">
                <div className="text-ink-muted">Contrast</div>
                <div className="font-bold capitalize text-ink">{visualReport.contrast}</div>
              </div>
              <div className="rounded-lg border border-line bg-surface p-2">
                <div className="text-ink-muted">Text Likely</div>
                <div className="font-bold text-ink">{visualReport.likelyDocumentOrText ? 'Yes' : 'Low'}</div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!resultText}
              onClick={() => speakText(resultText, 'Camera Assist')}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-sm font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-40"
            >
              <Volume2 className="h-4 w-4" />
              <span>Read Aloud</span>
            </button>
            <button
              type="button"
              disabled={!capturedFile}
              onClick={() => {
                if (!capturedFile) return;
                navigate('ocr', {
                  id: `cam-ocr-${Date.now()}`,
                  source: 'camera',
                  sourceTool: 'camera',
                  fileName: capturedFile.name,
                  mimeType: capturedFile.type,
                  kind: 'image',
                  file: capturedFile,
                  createdAt: Date.now(),
                });
              }}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-sm font-semibold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <FileScan className="h-4 w-4 text-accent" />
              <span>Open in OCR Scanner</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
