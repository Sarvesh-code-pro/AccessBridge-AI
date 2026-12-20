import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  DownloadCloud,
  HardDrive,
  Loader2,
  Mic,
  RefreshCw,
  Square,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  cancelActiveMlTasks,
  formatMlProgress,
  preloadLocalModel,
  type PreloadableModel,
} from '../utils/mlClient';

interface CacheInspection {
  cacheAvailable: boolean;
  swRegistered: boolean;
  shellEntries: number;
  visionCached: boolean;
  whisperCached: boolean;
  embeddingsCached: boolean;
  detectorCached: boolean;
  ocrCached: boolean;
}

export const SystemReadinessPanel: React.FC = () => {
  const { voices, ttsSupported, showToast } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [micPermission, setMicPermission] = useState<'granted' | 'denied' | 'prompt' | 'unknown'>('unknown');
  const [webGpuState, setWebGpuState] = useState<'checking' | 'available' | 'unavailable'>('checking');
  const [cacheInfo, setCacheInfo] = useState<CacheInspection>({
    cacheAvailable: false,
    swRegistered: false,
    shellEntries: 0,
    visionCached: false,
    whisperCached: false,
    embeddingsCached: false,
    detectorCached: false,
    ocrCached: false,
  });

  const [downloadingModel, setDownloadingModel] = useState<PreloadableModel | null>(null);
  const [downloadMsg, setDownloadMsg] = useState('');
  const [downloadPct, setDownloadPct] = useState(0);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const speechRecSupported =
    typeof window !== 'undefined' &&
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  const cameraSupported =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

  const hasEn = voices.some((v) => v.lang.toLowerCase().startsWith('en'));
  const hasHi = voices.some((v) => v.lang.toLowerCase().startsWith('hi'));
  const hasMr = voices.some((v) => v.lang.toLowerCase().startsWith('mr'));

  const inspectReadiness = useCallback(async () => {
    setOnline(navigator.onLine);

    // Real WebGPU hardware probe (honest runtime note: current v2 worker runs WASM/CPU)
    if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
      try {
        const adapter = await (navigator as any).gpu.requestAdapter();
        setWebGpuState(adapter ? 'available' : 'unavailable');
      } catch {
        setWebGpuState('unavailable');
      }
    } else {
      setWebGpuState('unavailable');
    }

    if (navigator.permissions?.query) {
      try {
        const res = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        setMicPermission(res.state);
      } catch {
        setMicPermission('unknown');
      }
    }

    const cacheAvailable = 'caches' in window;
    let swRegistered = false;
    let shellEntries = 0;
    let visionCached = false;
    let whisperCached = false;
    let embeddingsCached = false;
    let detectorCached = false;
    let ocrCached = false;

    if ('serviceWorker' in navigator) {
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        swRegistered = regs.length > 0;
      } catch {
        // ignore
      }
    }

    if (cacheAvailable) {
      try {
        const keys = await caches.keys();
        for (const name of keys) {
          const cache = await caches.open(name);
          const reqs = await cache.keys();
          if (name.includes('accessbridge')) shellEntries += reqs.length;
          for (const r of reqs) {
            const url = r.url.toLowerCase();
            if (url.includes('vit-gpt2')) visionCached = true;
            if (url.includes('whisper-tiny')) whisperCached = true;
            if (url.includes('multilingual-e5')) embeddingsCached = true;
            if (url.includes('yolos-tiny')) detectorCached = true;
            if (url.includes('traineddata')) ocrCached = true;
          }
        }
      } catch {
        // ignore
      }
    }

    setCacheInfo({
      cacheAvailable,
      swRegistered,
      shellEntries,
      visionCached,
      whisperCached,
      embeddingsCached,
      detectorCached,
      ocrCached,
    });
  }, []);

  useEffect(() => {
    void inspectReadiness();
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [inspectReadiness]);

  const handlePreload = async (model: PreloadableModel) => {
    const labels: Record<PreloadableModel, string> = {
      captioner: 'Vision AI (~151 MB)',
      whisper: 'Whisper Tiny (~75 MB)',
      embeddings: 'Multilingual Embeddings (~118 MB)',
      detector: 'Object Detector (~28 MB)',
    };
    setDownloadingModel(model);
    setDownloadError(null);
    setDownloadPct(5);
    setDownloadMsg(`Starting ${labels[model]} download…`);
    try {
      await preloadLocalModel(model, (ev) => {
        setDownloadMsg(formatMlProgress(ev));
        if (typeof ev.progress === 'number') setDownloadPct(ev.progress);
      });
      setDownloadPct(100);
      showToast(`${labels[model]} cached locally for offline use!`);
      await inspectReadiness();
    } catch (err: any) {
      setDownloadError(err?.message || 'Model download failed or cancelled.');
    } finally {
      setDownloadingModel(null);
    }
  };

  return (
    <section aria-label="System Readiness Dashboard" className="ab-card rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${online ? 'border-success bg-success-soft text-success' : 'border-warning bg-warning-soft text-warning'}`}>
            {online ? <Wifi className="h-3.5 w-3.5" aria-hidden="true" /> : <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />}
            {online ? 'Online' : 'Offline Mode'}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-elevated px-2.5 py-1 text-ink">
            <Mic className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            Speech Rec: {speechRecSupported ? 'Supported' : 'Limited'}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-elevated px-2.5 py-1 text-ink">
            <Volume2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            TTS: {voices.length} voices
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-elevated px-2.5 py-1 text-ink">
            <Cpu className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            Runtime: WASM/CPU
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-elevated px-2.5 py-1 text-ink">
            <HardDrive className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            {[cacheInfo.visionCached, cacheInfo.whisperCached, cacheInfo.embeddingsCached, cacheInfo.detectorCached].filter(Boolean).length}/4 AI Cached
          </span>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink hover:bg-elevated"
        >
          <span>{expanded ? 'Hide Readiness & Models' : 'Readiness & Pre-Cache'}</span>
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-4 space-y-4 border-t border-line pt-4">
          <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-line bg-elevated p-3">
              <div className="font-bold text-ink">Microphone &amp; Camera</div>
              <div className="mt-1 text-ink-secondary">Mic: <strong className="capitalize text-ink">{micPermission}</strong></div>
              <div className="text-ink-secondary">Camera: <strong className="text-ink">{cameraSupported ? 'Available' : 'File fallback'}</strong></div>
            </div>

            <div className="rounded-xl border border-line bg-elevated p-3">
              <div className="font-bold text-ink">Speech Synthesis (EN/HI/MR)</div>
              <div className="mt-1 text-ink-secondary">Engine: <strong className="text-ink">{ttsSupported ? 'Available' : 'Unsupported'}</strong></div>
              <div className="mt-0.5 flex flex-wrap gap-2">
                <span className={hasEn ? 'font-bold text-success' : 'text-warning'}>EN {hasEn ? '✓' : '—'}</span>
                <span className={hasHi ? 'font-bold text-success' : 'text-warning'}>HI {hasHi ? '✓' : '—'}</span>
                <span className={hasMr ? 'font-bold text-success' : 'text-warning'}>MR {hasMr ? '✓' : '—'}</span>
              </div>
            </div>

            <div className="rounded-xl border border-line bg-elevated p-3">
              <div className="font-bold text-ink">Compute Runtime &amp; GPU Probe</div>
              <div className="mt-1 text-ink-secondary">
                Active: <strong className="text-ink">WASM / CPU</strong>
              </div>
              <div className="text-ink-secondary">
                WebGPU GPU:{' '}
                <strong className="capitalize text-ink">{webGpuState}</strong>
              </div>
              <div className="mt-0.5 text-[10px] text-ink-muted">
                WebGPU execution planned in Transformers.js v3 roadmap.
              </div>
            </div>

            <div className="rounded-xl border border-line bg-elevated p-3">
              <div className="font-bold text-ink">Offline Cache ({cacheInfo.shellEntries} shell)</div>
              <div className="mt-1 space-y-0.5 text-ink-secondary">
                <div>SW: <strong className="text-ink">{cacheInfo.swRegistered ? 'Active' : 'Dev / Pending'}</strong> • OCR: <strong className="text-ink">{cacheInfo.ocrCached ? 'Cached' : 'On scan'}</strong></div>
                <div>Vision: <strong className={cacheInfo.visionCached ? 'text-success' : 'text-ink'}>{cacheInfo.visionCached ? '✓' : '—'}</strong> • Whisper: <strong className={cacheInfo.whisperCached ? 'text-success' : 'text-ink'}>{cacheInfo.whisperCached ? '✓' : '—'}</strong></div>
                <div>E5 Emb: <strong className={cacheInfo.embeddingsCached ? 'text-success' : 'text-ink'}>{cacheInfo.embeddingsCached ? '✓' : '—'}</strong> • YOLOS: <strong className={cacheInfo.detectorCached ? 'text-success' : 'text-ink'}>{cacheInfo.detectorCached ? '✓' : '—'}</strong></div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'detector', label: 'Object Detector (~28 MB)', cached: cacheInfo.detectorCached },
                { id: 'whisper', label: 'Whisper Tiny (~75 MB)', cached: cacheInfo.whisperCached },
                { id: 'captioner', label: 'Vision AI (~151 MB)', cached: cacheInfo.visionCached },
                { id: 'embeddings', label: 'E5 Embeddings (~118 MB)', cached: cacheInfo.embeddingsCached },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={Boolean(downloadingModel) || !online}
                onClick={() => void handlePreload(m.id)}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-bold text-ink hover:border-accent disabled:opacity-45"
              >
                {m.cached ? <CheckCircle2 className="h-3.5 w-3.5 text-success" /> : <DownloadCloud className="h-3.5 w-3.5 text-accent" />}
                <span>{m.label}</span>
              </button>
            ))}

            {downloadingModel && (
              <button
                type="button"
                onClick={() => cancelActiveMlTasks('Model pre-download cancelled.')}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-danger bg-danger-soft px-3.5 py-2 text-xs font-bold text-danger"
              >
                <Square className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void inspectReadiness()}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-elevated sm:ml-auto"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {downloadingModel && (
            <div className="space-y-1.5 rounded-xl border border-accent bg-accent-soft p-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-ink">
                <Loader2 className="h-4 w-4 animate-spin text-accent" />
                <span>{downloadMsg}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                <div className="h-full bg-accent transition-all" style={{ width: `${downloadPct}%` }} />
              </div>
            </div>
          )}

          {downloadError && (
            <div role="alert" className="rounded-xl border border-warning bg-warning-soft px-3 py-2 text-xs font-semibold text-warning">
              {downloadError} — You can safely retry when connected.
            </div>
          )}
        </div>
      )}
    </section>
  );
};
