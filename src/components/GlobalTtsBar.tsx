import React from 'react';
import { Pause, Play, Square, Volume2 } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';

export const GlobalTtsBar: React.FC = () => {
  const { speech, pauseSpeech, resumeSpeech, stopSpeech, setSpeechRate } = useWorkspace();

  if (speech.status === 'idle') return null;

  const currentSentence = speech.sentences[speech.currentIndex] || '';
  const progressPct =
    speech.sentences.length > 0
      ? Math.round(((speech.currentIndex + 1) / speech.sentences.length) * 100)
      : 0;

  return (
    <aside
      aria-label="Active speech playback controls"
      className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2"
    >
      <div className="ab-card rounded-2xl border-2 border-accent p-3.5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-accent">
                <span>{speech.title}</span>
                <span className="font-mono text-ink-muted">{progressPct}%</span>
              </div>
              <p className="truncate text-sm text-ink">{currentSentence}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="hidden items-center gap-1.5 text-xs font-semibold text-ink-muted sm:flex">
              <span>{speech.rate.toFixed(1)}×</span>
              <input
                type="range"
                aria-label="Speech speed"
                min={0.6}
                max={2}
                step={0.1}
                value={speech.rate}
                onChange={(e) => setSpeechRate(Number(e.target.value))}
                className="w-20 accent-accent"
              />
            </label>

            {speech.status === 'speaking' ? (
              <button
                type="button"
                onClick={pauseSpeech}
                aria-label="Pause reading"
                className="touch-target inline-flex items-center justify-center rounded-xl bg-elevated px-3 text-ink hover:border-accent border border-line"
              >
                <Pause className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={resumeSpeech}
                aria-label="Resume reading"
                className="touch-target inline-flex items-center justify-center rounded-xl bg-accent px-3 text-accent-ink hover:bg-accent-hover"
              >
                <Play className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={stopSpeech}
              aria-label="Stop reading"
              className="touch-target inline-flex items-center justify-center rounded-xl border border-danger bg-danger-soft px-3 text-danger"
            >
              <Square className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-elevated">
          <div
            className="h-full bg-accent transition-all"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </aside>
  );
};
