import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Pause,
  Play,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  SAMPLE_DOCUMENT_EN,
  SAMPLE_DOCUMENT_HI,
  SAMPLE_DOCUMENT_MR,
} from '../utils/demoAssets';

export const TtsStudioPage: React.FC = () => {
  const { settings, t } = useAccessibility();
  const {
    incomingPayload,
    clearIncomingPayload,
    ttsSupported,
    voices,
    speech,
    speakText,
    pauseSpeech,
    resumeSpeech,
    stopSpeech,
    setSpeechRate,
    setSpeechPitch,
    setSpeechVoice,
  } = useWorkspace();

  const [text, setText] = useState(
    'Welcome to AccessBridge AI. You can type or paste any study notes, article, or extracted text here and listen at your preferred speed and voice.'
  );
  const [title, setTitle] = useState('Text-to-Speech Studio');

  useEffect(() => {
    if (incomingPayload?.text) {
      setText(incomingPayload.text);
      setTitle(incomingPayload.fileName);
      clearIncomingPayload();
    } else if (incomingPayload?.file && incomingPayload.kind === 'text') {
      incomingPayload.file.text().then((content) => {
        setText(content);
        setTitle(incomingPayload.fileName);
      }).catch(() => {});
      clearIncomingPayload();
    }
  }, [incomingPayload, clearIncomingPayload]);

  const langCoverage = useMemo(() => {
    const hasEn = voices.some((v) => v.lang.toLowerCase().startsWith('en'));
    const hasHi = voices.some((v) => v.lang.toLowerCase().startsWith('hi'));
    const hasMr = voices.some((v) => v.lang.toLowerCase().startsWith('mr'));
    return { hasEn, hasHi, hasMr };
  }, [voices]);

  const isCurrentActive = speech.status !== 'idle' && speech.text.trim() === text.trim();

  const loadSample = () => {
    if (settings.language === 'hi') {
      setText(SAMPLE_DOCUMENT_HI.text);
      setTitle(SAMPLE_DOCUMENT_HI.title);
    } else if (settings.language === 'mr') {
      setText(SAMPLE_DOCUMENT_MR.text);
      setTitle(SAMPLE_DOCUMENT_MR.title);
    } else {
      setText(SAMPLE_DOCUMENT_EN.text);
      setTitle(SAMPLE_DOCUMENT_EN.title);
    }
  };

  return (
    <div className="space-y-6">
      <header>
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-success bg-success-soft px-2.5 py-0.5 text-xs font-bold text-success">
            {t('badge.offline')}
          </span>
          <span className="rounded-full border border-line bg-elevated px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
            Web Speech Synthesis API
          </span>
        </div>
        <h1 className="font-display text-2xl font-extrabold text-ink sm:text-3xl">
          {t('tts.title')}
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-secondary">{t('tts.subtitle')}</p>
      </header>

      {!ttsSupported && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-danger bg-danger-soft p-4 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{t('common.noSpeech')}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main Input & Synced Reading Preview */}
        <section className="ab-card space-y-4 rounded-2xl p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="tts-input" className="text-sm font-bold text-ink">
              {title}
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadSample}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-elevated px-3 text-xs font-bold text-ink hover:border-accent"
              >
                <Sparkles className="h-3.5 w-3.5 text-accent" />
                <span>{t('tts.loadSample')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopSpeech();
                  setText('');
                  setTitle('Text-to-Speech Studio');
                }}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-danger hover:bg-danger-soft"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t('tts.clear')}</span>
              </button>
            </div>
          </div>

          <textarea
            id="tts-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder={t('tts.placeholder')}
            className="w-full rounded-xl border border-line bg-surface p-4 text-base leading-relaxed text-ink"
          />

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            {isCurrentActive && speech.status === 'speaking' ? (
              <button
                type="button"
                onClick={pauseSpeech}
                className="touch-target inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-accent-ink hover:bg-accent-hover"
              >
                <Pause className="h-4 w-4" />
                <span>{t('tts.pause')}</span>
              </button>
            ) : isCurrentActive && speech.status === 'paused' ? (
              <button
                type="button"
                onClick={resumeSpeech}
                className="touch-target inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-accent-ink hover:bg-accent-hover"
              >
                <Play className="h-4 w-4" />
                <span>{t('tts.resume')}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!ttsSupported || !text.trim()}
                onClick={() => speakText(text, title)}
                className="touch-target inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-45"
              >
                <Volume2 className="h-5 w-5" />
                <span>{t('tts.speak')}</span>
              </button>
            )}

            {speech.status !== 'idle' && (
              <button
                type="button"
                onClick={stopSpeech}
                className="touch-target inline-flex items-center gap-2 rounded-xl border border-danger bg-danger-soft px-4 py-3 text-sm font-bold text-danger"
              >
                <Square className="h-4 w-4" />
                <span>{t('tts.stop')}</span>
              </button>
            )}

            <span className="ml-auto font-mono text-xs text-ink-muted">
              {text.trim() ? text.trim().split(/\s+/).length : 0} words
            </span>
          </div>

          {/* Live Sentence Highlight View */}
          {isCurrentActive && speech.sentences.length > 0 && (
            <div
              aria-live="polite"
              className="rounded-xl border border-accent bg-elevated p-4 text-base leading-loose text-ink"
            >
              <div className="mb-2 text-xs font-bold uppercase tracking-wide text-accent">
                Reading Position ({speech.currentIndex + 1} / {speech.sentences.length})
              </div>
              <p>
                {speech.sentences.map((s, idx) => (
                  <span
                    key={`${idx}-${s.slice(0, 10)}`}
                    className={idx === speech.currentIndex ? 'tts-active-sentence mr-1.5 font-bold' : 'mr-1.5'}
                  >
                    {s}
                  </span>
                ))}
              </p>
            </div>
          )}
        </section>

        {/* Controls Panel */}
        <aside className="ab-card space-y-5 rounded-2xl p-5">
          <h2 className="font-display text-base font-bold text-ink">Voice &amp; Playback Controls</h2>

          <div>
            <label htmlFor="tts-voice" className="mb-1.5 block text-sm font-semibold text-ink">
              {t('tts.voice')} ({voices.length} installed)
            </label>
            <select
              id="tts-voice"
              value={speech.voiceURI}
              onChange={(e) => setSpeechVoice(e.target.value)}
              className="touch-target w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
            >
              <option value="">Auto-select best voice for language</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang}){v.localService ? ' • Offline' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-sm font-semibold text-ink">
              <label htmlFor="tts-rate">{t('tts.rate')}</label>
              <span className="font-mono">{speech.rate.toFixed(1)}×</span>
            </div>
            <input
              id="tts-rate"
              type="range"
              min={0.5}
              max={2}
              step={0.1}
              value={speech.rate}
              onChange={(e) => setSpeechRate(Number(e.target.value))}
              className="h-2 w-full accent-accent"
            />
            <div className="mt-2 flex gap-1.5">
              {[0.75, 1, 1.25, 1.5].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setSpeechRate(r)}
                  className={`flex-1 rounded-lg border py-1 text-xs font-bold ${
                    Math.abs(speech.rate - r) < 0.05
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-surface text-ink-secondary'
                  }`}
                >
                  {r}×
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-sm font-semibold text-ink">
              <label htmlFor="tts-pitch">{t('tts.pitch')}</label>
              <span className="font-mono">{speech.pitch.toFixed(1)}</span>
            </div>
            <input
              id="tts-pitch"
              type="range"
              min={0.5}
              max={1.8}
              step={0.1}
              value={speech.pitch}
              onChange={(e) => setSpeechPitch(Number(e.target.value))}
              className="h-2 w-full accent-accent"
            />
          </div>

          {/* Transparent OS Voice Availability */}
          <div className="rounded-xl border border-line bg-elevated p-3.5 text-xs space-y-1.5">
            <div className="font-bold text-ink">Device Voice Availability</div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">English (EN)</span>
              <span className={langCoverage.hasEn ? 'font-bold text-success' : 'font-bold text-warning'}>
                {langCoverage.hasEn ? 'Available' : 'Fallback'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">Hindi (HI)</span>
              <span className={langCoverage.hasHi ? 'font-bold text-success' : 'font-bold text-warning'}>
                {langCoverage.hasHi ? 'Available' : 'Not installed'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">Marathi (MR)</span>
              <span className={langCoverage.hasMr ? 'font-bold text-success' : 'font-bold text-warning'}>
                {langCoverage.hasMr ? 'Available' : 'Use Edge / OS pack'}
              </span>
            </div>
            {!langCoverage.hasMr && (
              <p className="pt-1 text-[11px] leading-snug text-ink-muted">
                Tip: Microsoft Edge provides free online neural Marathi (Aarohi/Manohar) voices automatically.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
