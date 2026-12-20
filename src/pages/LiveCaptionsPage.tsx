import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  BookOpen,
  Download,
  Maximize2,
  Minimize2,
  Mic,
  MicOff,
  Search,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { analyzeTextIntelligence } from '../utils/textIntelligence';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { CaptionCue, LanguageCode } from '../types';
import {
  cuesToPlainText,
  cuesToVtt,
  downloadTextFile,
  formatShortTime,
} from '../utils/subtitleFormat';

const LANG_BCP47: Record<LanguageCode, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
};

function getSpeechRec(): any {
  if (typeof window === 'undefined') return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

export const LiveCaptionsPage: React.FC = () => {
  const { settings, t, announce } = useAccessibility();
  const { navigate, speakText, micOwner, setMicOwner, showToast } = useWorkspace();

  const [speechLang, setSpeechLang] = useState<LanguageCode>(settings.language);
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [cues, setCues] = useState<CaptionCue[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [volumeLevel, setVolumeLevel] = useState(0); // 0 to 100
  const [largeCaptionView, setLargeCaptionView] = useState(true);
  const [stageFontRem, setStageFontRem] = useState(1.75);
  const [stageExpanded, setStageExpanded] = useState(false);

  const shouldRunRef = useRef(false);
  const recognitionRef = useRef<any>(null);
  const sessionStartRef = useRef<number>(Date.now());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const supported = Boolean(getSpeechRec());

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setVolumeLevel(0);
  }, []);

  const startAudioMeter = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);

      const buffer = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!shouldRunRef.current) return;
        analyser.getByteFrequencyData(buffer);
        let sum = 0;
        for (let i = 0; i < buffer.length; i++) sum += buffer[i];
        const avg = sum / buffer.length;
        setVolumeLevel(Math.min(100, Math.round(avg * 1.8)));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // SpeechRecognition itself handles permission messaging cleanly
    }
  }, []);

  const stopCaptions = useCallback(() => {
    shouldRunRef.current = false;
    setIsListening(false);
    setInterimText('');
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    stopAudioMeter();
    if (micOwner === 'captions') setMicOwner('none');
    announce('Live captions stopped.');
  }, [announce, micOwner, setMicOwner, stopAudioMeter]);

  const startCaptions = useCallback(() => {
    const Ctor = getSpeechRec();
    if (!Ctor) {
      setErrorMsg(t('captions.unsupported'));
      return;
    }
    if (micOwner !== 'none' && micOwner !== 'captions') {
      setErrorMsg('Microphone is currently busy with another tool. Please stop that first.');
      return;
    }

    setErrorMsg(null);
    shouldRunRef.current = true;
    if (cues.length === 0) sessionStartRef.current = Date.now();
    setMicOwner('captions');

    const launchRecognizer = () => {
      if (!shouldRunRef.current) return;
      const rec = new Ctor();
      rec.lang = LANG_BCP47[speechLang];
      rec.continuous = true;
      rec.interimResults = true;

      rec.onstart = () => {
        setIsListening(true);
        announce(`Live captions listening in ${speechLang.toUpperCase()}`);
      };

      rec.onresult = (event: any) => {
        let liveInterim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript?.trim() || '';
          if (!text) continue;
          if (result.isFinal) {
            const elapsed = Math.max(0, (Date.now() - sessionStartRef.current) / 1000);
            const estDuration = Math.max(2, Math.min(8, text.split(/\s+/).length * 0.45));
            setCues((prev) => [
              ...prev,
              {
                id: `cap-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                start: Math.max(0, elapsed - estDuration),
                end: elapsed,
                text,
              },
            ]);
          } else {
            liveInterim += `${text} `;
          }
        }
        setInterimText(liveInterim.trim());
      };

      rec.onerror = (event: any) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setErrorMsg(
            'Microphone access was denied. Click the lock/site-info icon in your browser address bar to allow microphone access.'
          );
          stopCaptions();
        } else if (event.error === 'audio-capture') {
          setErrorMsg('No working microphone was detected on this device.');
          stopCaptions();
        } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
          setErrorMsg(`Speech recognition notice: ${event.error}. Trying to keep listening…`);
        }
      };

      rec.onend = () => {
        if (shouldRunRef.current) {
          // Auto-restart after browser silence timeouts
          setTimeout(() => {
            if (shouldRunRef.current) {
              try {
                launchRecognizer();
              } catch {
                stopCaptions();
              }
            }
          }, 250);
        } else {
          setIsListening(false);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch {
        setErrorMsg('Could not start microphone recognition. Please try again.');
        stopCaptions();
      }
    };

    launchRecognizer();
    void startAudioMeter();
  }, [announce, cues.length, micOwner, setMicOwner, speechLang, startAudioMeter, stopCaptions, t]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      const wasActive = shouldRunRef.current || Boolean(recognitionRef.current);
      shouldRunRef.current = false;
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      stopAudioMeter();
      if (wasActive) setMicOwner('none');
    };
  }, [setMicOwner, stopAudioMeter]);

  const toggleBookmark = (id: string) => {
    setCues((prev) => prev.map((c) => (c.id === id ? { ...c, bookmarked: !c.bookmarked } : c)));
  };

  const filteredCues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return cues;
    return cues.filter((c) => c.text.toLowerCase().includes(q));
  }, [cues, searchQuery]);

  const fullTranscript = useMemo(() => cues.map((c) => c.text).join(' '), [cues]);
  const sessionInsights = useMemo(
    () => (cues.length >= 2 ? analyzeTextIntelligence(fullTranscript) : null),
    [cues.length, fullTranscript]
  );

  const sendToReader = () => {
    if (!fullTranscript.trim()) return;
    navigate('reader', {
      id: `cap-doc-${Date.now()}`,
      source: 'handoff',
      sourceTool: 'captions',
      fileName: `Live-Captions-${speechLang.toUpperCase()}.txt`,
      mimeType: 'text/plain',
      kind: 'text',
      text: cuesToPlainText(cues),
      createdAt: Date.now(),
      label: `${cues.length} caption segments`,
    });
  };

  const activityState =
    !isListening ? 'Idle' : volumeLevel > 35 ? 'Speech detected' : volumeLevel > 10 ? 'Ambient sound' : 'Quiet';

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-success bg-success-soft px-2.5 py-0.5 text-xs font-bold text-success">
              {t('badge.live')}
            </span>
            <span className="rounded-full border border-line bg-elevated px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
              Web Speech API • Chrome / Edge
            </span>
          </div>
          <h1 className="font-display text-2xl font-extrabold text-ink sm:text-3xl">
            {t('captions.title')}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-secondary">{t('captions.subtitle')}</p>
        </div>
      </header>

      {!supported && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-warning bg-warning-soft p-4 text-sm text-warning"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-bold">Browser Limitation Detected</p>
            <p className="mt-0.5">{t('captions.unsupported')}</p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-danger bg-danger-soft p-4 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{errorMsg}</p>
        </div>
      )}

      {/* Control Deck */}
      <section className="ab-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {isListening ? (
              <button
                type="button"
                onClick={stopCaptions}
                className="touch-target inline-flex items-center gap-2 rounded-xl bg-danger px-5 py-3 text-sm font-bold text-white hover:opacity-90"
              >
                <MicOff className="h-5 w-5" aria-hidden="true" />
                <span>{t('captions.stop')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startCaptions}
                disabled={!supported}
                className="touch-target inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-45"
              >
                <Mic className="h-5 w-5" aria-hidden="true" />
                <span>{t('captions.start')}</span>
              </button>
            )}

            <div className="flex items-center gap-2">
              <label htmlFor="caption-lang" className="text-xs font-bold uppercase text-ink-muted">
                {t('captions.language')}
              </label>
              <select
                id="caption-lang"
                value={speechLang}
                disabled={isListening}
                onChange={(e) => setSpeechLang(e.target.value as LanguageCode)}
                className="touch-target rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink disabled:opacity-60"
              >
                <option value="en">English (en-IN)</option>
                <option value="hi">हिन्दी — Hindi (hi-IN)</option>
                <option value="mr">मराठी — Marathi (mr-IN)</option>
              </select>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
            <input
              type="checkbox"
              checked={largeCaptionView}
              onChange={(e) => setLargeCaptionView(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            <span>Large Stage Caption View</span>
          </label>
        </div>

        {/* Visual Audio Level Indicator (for Deaf/HoH users) */}
        <div className="mt-4 rounded-xl border border-line bg-elevated p-3">
          <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
            <span className="flex items-center gap-2 text-ink">
              {isListening && (
                <span className="h-2.5 w-2.5 rounded-full bg-danger mic-pulse" aria-hidden="true" />
              )}
              <span>{isListening ? t('captions.listening') : t('captions.paused')}</span>
            </span>
            <span className="font-mono text-ink-muted">
              {activityState} {isListening ? `(${volumeLevel}%)` : ''}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface border border-line">
            <div
              className="h-full bg-accent transition-all duration-100"
              style={{ width: `${isListening ? Math.max(4, volumeLevel) : 0}%` }}
            />
          </div>
        </div>
      </section>

      {/* Live Caption Stage */}
      <section
        aria-live="polite"
        aria-label="Current live caption"
        className={`ab-card rounded-2xl p-6 ${
          stageExpanded
            ? 'fixed inset-4 z-50 flex flex-col justify-between shadow-2xl'
            : largeCaptionView
              ? 'min-h-[150px]'
              : 'min-h-[96px]'
        }`}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold uppercase tracking-wider text-accent">
            Live Output {stageExpanded ? '• Presentation Stage' : ''}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStageFontRem((s) => Math.max(1.1, Number((s - 0.2).toFixed(2))))}
              aria-label="Decrease live caption font size"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-elevated text-xs font-bold text-ink hover:border-accent"
            >
              A−
            </button>
            <button
              type="button"
              onClick={() => setStageFontRem((s) => Math.min(3.5, Number((s + 0.2).toFixed(2))))}
              aria-label="Increase live caption font size"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-elevated text-xs font-bold text-ink hover:border-accent"
            >
              A+
            </button>
            <button
              type="button"
              onClick={() => setStageExpanded((v) => !v)}
              aria-label={stageExpanded ? 'Exit full-screen caption stage' : 'Expand caption stage'}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-elevated px-2.5 text-xs font-bold text-ink hover:border-accent"
            >
              {stageExpanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{stageExpanded ? 'Exit Stage' : 'Full Stage'}</span>
            </button>
          </div>
        </div>
        <p
          className="my-auto font-semibold leading-relaxed text-ink"
          style={{
            fontSize: largeCaptionView || stageExpanded ? `${stageFontRem}rem` : '1.05rem',
          }}
        >
          {interimText ||
            (cues.length > 0
              ? cues[cues.length - 1].text
              : isListening
                ? 'Listening… start speaking clearly into your microphone.'
                : t('captions.empty'))}
        </p>
        {stageExpanded && (
          <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs text-ink-muted">
            <span>{isListening ? '● Listening live' : 'Paused'} • {cues.length} finalized segments</span>
            <button
              type="button"
              onClick={() => setStageExpanded(false)}
              className="font-bold text-accent hover:underline"
            >
              Close Full Stage
            </button>
          </div>
        )}
      </section>

      {/* Auto Session Summary & Keywords */}
      {sessionInsights && sessionInsights.keywords.length > 0 && (
        <section className="ab-card rounded-2xl border-l-4 border-l-accent p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-accent">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Live Session Topics &amp; Key Points</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {sessionInsights.keywords.map((kw) => (
              <button
                key={kw.word}
                type="button"
                onClick={() => setSearchQuery(kw.word)}
                className="rounded-full border border-line bg-elevated px-2.5 py-1 text-xs font-semibold text-ink hover:border-accent"
              >
                {kw.word} ({kw.count})
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Transcript Toolbar & Feed */}
      <section className="ab-card rounded-2xl p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('captions.searchPlaceholder')}
              aria-label={t('captions.searchPlaceholder')}
              className="touch-target w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm text-ink"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={cues.length === 0}
              onClick={() => speakText(fullTranscript, 'Live Captions')}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <Volume2 className="h-4 w-4 text-accent" />
              <span>{t('captions.readAloud')}</span>
            </button>
            <button
              type="button"
              disabled={cues.length === 0}
              onClick={sendToReader}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <BookOpen className="h-4 w-4 text-accent" />
              <span>{t('captions.sendReader')}</span>
            </button>
            <button
              type="button"
              disabled={cues.length === 0}
              onClick={() => {
                downloadTextFile('live-captions.vtt', cuesToVtt(cues), 'text/vtt');
                showToast('Downloaded live-captions.vtt');
              }}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <Download className="h-4 w-4" />
              <span>{t('captions.exportVtt')}</span>
            </button>
            <button
              type="button"
              disabled={cues.length === 0}
              onClick={() => {
                downloadTextFile('live-captions.txt', cuesToPlainText(cues));
                showToast('Downloaded live-captions.txt');
              }}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <Download className="h-4 w-4" />
              <span>{t('captions.exportTxt')}</span>
            </button>
            <button
              type="button"
              disabled={cues.length === 0}
              onClick={() => setCues([])}
              aria-label={t('captions.clear')}
              className="touch-target inline-flex items-center justify-center rounded-xl border border-line bg-surface px-3 text-danger hover:bg-danger-soft disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {filteredCues.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-ink-muted">
            {cues.length === 0
              ? 'No finalized captions yet. Start speaking to build a live transcript.'
              : 'No captions match your search query.'}
          </p>
        ) : (
          <ul className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
            {filteredCues.map((cue) => (
              <li
                key={cue.id}
                className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 ${
                  cue.bookmarked
                    ? 'border-accent bg-accent-soft'
                    : 'border-line bg-elevated'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <span className="mr-2 font-mono text-xs font-bold text-accent">
                    [{formatShortTime(cue.start)}]
                  </span>
                  <span className="text-sm font-medium text-ink">{cue.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleBookmark(cue.id)}
                  aria-label={cue.bookmarked ? 'Remove bookmark' : 'Bookmark caption'}
                  aria-pressed={Boolean(cue.bookmarked)}
                  className={`touch-target inline-flex shrink-0 items-center justify-center rounded-lg border px-2 ${
                    cue.bookmarked
                      ? 'border-accent bg-accent text-accent-ink'
                      : 'border-line bg-surface text-ink-muted hover:text-ink'
                  }`}
                >
                  <Bookmark className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
