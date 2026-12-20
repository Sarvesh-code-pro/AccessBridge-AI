import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Download,
  FileCode2,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Upload,
  Video as VideoIcon,
  Volume2,
} from 'lucide-react';
import { ProcessingDisclosure } from '../components/ProcessingDisclosure';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { CaptionCue, LanguageCode } from '../types';
import { buildAccessibleTranscriptHtml } from '../utils/accessibleExport';
import { decodeMediaTo16kMono } from '../utils/audioResampler';
import { diagnoseMediaCaptions } from '../utils/contentDiagnostics';
import { SAMPLE_VIDEO_CUES } from '../utils/demoAssets';
import {
  cancelActiveMlTasks,
  formatMlProgress,
  runLocalWhisperTranscription,
} from '../utils/mlClient';
import {
  cuesToPlainText,
  cuesToSrt,
  cuesToVtt,
  downloadTextFile,
  formatShortTime,
  parseSubtitles,
} from '../utils/subtitleFormat';

function getSpeechRec(): any {
  if (typeof window === 'undefined') return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

export const VideoAccessibilityPage: React.FC = () => {
  const { settings, t, announce } = useAccessibility();
  const { incomingPayload, clearIncomingPayload, navigate, speakText, micOwner, setMicOwner, showToast, addRecentItem } =
    useWorkspace();

  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [isAudioOnly, setIsAudioOnly] = useState(false);
  const [mediaLang, setMediaLang] = useState<LanguageCode>(settings.language);
  const [cues, setCues] = useState<CaptionCue[]>([]);
  const [sourceKind, setSourceKind] = useState<'upload' | 'demo'>('upload');
  const [currentTime, setCurrentTime] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');

  const [transcribing, setTranscribing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [narrating, setNarrating] = useState(false);

  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const narrationRef = useRef<any>(null);
  const mediaBlobRef = useRef<string | null>(null);

  const loadMedia = useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    if (mediaBlobRef.current && mediaBlobRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(mediaBlobRef.current);
    }
    mediaBlobRef.current = url;
    setMediaUrl(url);
    setMediaFile(file);
    setIsAudioOnly(file.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|flac)$/i.test(file.name));
    setSourceKind('upload');
    setErrorMsg(null);
    setCurrentTime(0);
  }, []);

  useEffect(() => {
    return () => {
      if (mediaBlobRef.current && mediaBlobRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(mediaBlobRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!incomingPayload) return;
    if (incomingPayload.file && (incomingPayload.kind === 'video' || incomingPayload.kind === 'audio')) {
      loadMedia(incomingPayload.file);
      clearIncomingPayload();
    } else if (incomingPayload.file && incomingPayload.kind === 'subtitle') {
      incomingPayload.file.text().then((txt) => {
        const parsed = parseSubtitles(txt);
        setCues(parsed);
        setSourceKind(incomingPayload.source === 'demo' ? 'demo' : 'upload');
        showToast(`Loaded ${parsed.length} caption cues from ${incomingPayload.fileName}`);
      }).catch(() => {});
      clearIncomingPayload();
    }
  }, [incomingPayload, clearIncomingPayload, loadMedia, showToast]);

  // Generate live Blob URL for <track src={vttTrackUrl} /> so captions render right on the video
  const vttTrackUrl = useMemo(() => {
    if (cues.length === 0) return null;
    const blob = new Blob([cuesToVtt(cues)], { type: 'text/vtt' });
    return URL.createObjectURL(blob);
  }, [cues]);

  useEffect(() => {
    return () => {
      if (vttTrackUrl) URL.revokeObjectURL(vttTrackUrl);
    };
  }, [vttTrackUrl]);

  const handleSubtitleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseSubtitles(text);
    if (parsed.length === 0) {
      setErrorMsg('Could not parse any valid cues from that .VTT/.SRT file.');
      return;
    }
    setCues(parsed);
    setSourceKind('upload');
    setErrorMsg(null);
    showToast(`Imported ${parsed.length} caption cues.`);
  };

  const runWhisperTranscription = async () => {
    if (!mediaFile) return;
    setTranscribing(true);
    setErrorMsg(null);
    setProgress(5);
    setStatusMsg('Decoding & resampling audio to 16 kHz mono…');

    try {
      const { audio, duration, truncated } = await decodeMediaTo16kMono(mediaFile, 180);
      if (truncated) {
        showToast('Processing first 3 minutes for reliable browser memory usage.');
      }

      const result = await runLocalWhisperTranscription(audio, mediaLang, (ev) => {
        setStatusMsg(formatMlProgress(ev));
        if (typeof ev.progress === 'number') setProgress(ev.progress);
      });

      const built: CaptionCue[] = [];
      if (result.chunks && result.chunks.length > 0) {
        result.chunks.forEach((ch, idx) => {
          const text = (ch.text || '').trim();
          if (!text) return;
          const start = ch.timestamp?.[0] ?? idx * 4;
          const end = ch.timestamp?.[1] ?? Math.max(start + 2.5, Math.min(duration, start + 5));
          built.push({
            id: `wh-${idx}-${Date.now()}`,
            start,
            end,
            text,
          });
        });
      } else if (result.text.trim()) {
        built.push({
          id: `wh-0-${Date.now()}`,
          start: 0,
          end: Math.max(3, duration),
          text: result.text.trim(),
        });
      }

      setCues(built);
      setSourceKind('upload');
      setProgress(100);
      announce(`Generated ${built.length} video caption cues.`);
      addRecentItem({
        fileName: mediaFile.name,
        kind: isAudioOnly ? 'audio' : 'video',
        tool: 'video',
        source: 'upload',
        summary: `${built.length} Whisper AI cues`,
      });
    } catch (err: any) {
      const msg = err?.message || '';
      if (/Unable to decode audio data|EncodingError/i.test(msg)) {
        setErrorMsg(
          'Could not decode audio from this file. It may be corrupted, use an unsupported codec, or contain no audio track. You can still import a .VTT/.SRT file or use Live Mic Narration.'
        );
      } else {
        setErrorMsg(
          msg ||
            'Local Whisper transcription failed. Check your connection for the first-time ~75 MB model download, or use Live Mic Narration / Import .VTT.'
        );
      }
    } finally {
      setTranscribing(false);
      setStatusMsg('');
    }
  };

  const toggleLiveNarration = () => {
    if (narrating) {
      try {
        narrationRef.current?.stop();
      } catch {
        // ignore
      }
      setNarrating(false);
      if (micOwner === 'video-narration') setMicOwner('none');
      return;
    }

    const Ctor = getSpeechRec();
    if (!Ctor) {
      setErrorMsg('Live mic narration requires Chrome or Edge Web Speech API.');
      return;
    }
    if (micOwner !== 'none' && micOwner !== 'video-narration') {
      setErrorMsg('Microphone is busy in another tool.');
      return;
    }

    const rec = new Ctor();
    rec.lang = mediaLang === 'hi' ? 'hi-IN' : mediaLang === 'mr' ? 'mr-IN' : 'en-IN';
    rec.continuous = true;
    rec.interimResults = false;
    rec.onstart = () => {
      setNarrating(true);
      setMicOwner('video-narration');
      if (mediaRef.current && mediaRef.current.paused) {
        void mediaRef.current.play().catch(() => {});
      }
    };
    rec.onresult = (event: any) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          const text = event.results[i][0]?.transcript?.trim();
          if (!text) continue;
          const nowTime = mediaRef.current?.currentTime ?? currentTime;
          setCues((prev) => [
            ...prev,
            {
              id: `nar-${Date.now()}-${i}`,
              start: Math.max(0, nowTime - 2.5),
              end: nowTime + 0.5,
              text,
            },
          ]);
        }
      }
    };
    rec.onerror = () => {
      setNarrating(false);
      setMicOwner('none');
    };
    rec.onend = () => {
      setNarrating(false);
      setMicOwner('none');
    };
    narrationRef.current = rec;
    try {
      rec.start();
    } catch {
      setNarrating(false);
      setMicOwner('none');
    }
  };

  useEffect(() => {
    return () => {
      if (narrationRef.current) {
        try {
          narrationRef.current.stop();
        } catch {
          // ignore
        }
        narrationRef.current = null;
        setMicOwner('none');
      }
    };
  }, [setMicOwner]);

  const jumpToCue = (sec: number) => {
    if (mediaRef.current) {
      mediaRef.current.currentTime = sec;
      void mediaRef.current.play().catch(() => {});
    }
    setCurrentTime(sec);
  };

  const updateCueText = (id: string, nextText: string) => {
    setCues((prev) => prev.map((c) => (c.id === id ? { ...c, text: nextText } : c)));
  };

  const filteredCues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return cues;
    return cues.filter((c) => c.text.toLowerCase().includes(q));
  }, [cues, searchQuery]);

  const activeCue = useMemo(
    () => cues.find((c) => currentTime >= c.start && currentTime <= c.end) || null,
    [cues, currentTime]
  );

  return (
    <div className="space-y-6">
      <header>
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
              sourceKind === 'demo' && cues.length > 0
                ? 'border-warning bg-warning-soft text-warning'
                : 'border-success bg-success-soft text-success'
            }`}
          >
            {sourceKind === 'demo' && cues.length > 0 ? t('badge.demo') : t('badge.free')}
          </span>
          <ProcessingDisclosure mode="local" />
          <span className="rounded-full border border-line bg-elevated px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
            In-Browser Whisper AI + VTT/SRT Studio
          </span>
        </div>
        <h1 className="font-display text-2xl font-extrabold text-ink sm:text-3xl">
          {t('video.title')}
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
          {t('video.subtitle')} Note: Direct YouTube URL scraping is intentionally excluded due to browser CORS and platform restrictions.
        </p>
      </header>

      {/* Action Bar */}
      <section className="ab-card flex flex-wrap items-center gap-2.5 rounded-2xl p-5">
        <label className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accent-ink hover:bg-accent-hover">
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>{t('video.uploadMedia')}</span>
          <input
            type="file"
            accept="video/*,audio/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) loadMedia(f);
            }}
            className="sr-only"
          />
        </label>

        <label className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-elevated">
          <Upload className="h-4 w-4 text-accent" aria-hidden="true" />
          <span>{t('video.uploadSubs')}</span>
          <input
            type="file"
            accept=".vtt,.srt"
            onChange={handleSubtitleUpload}
            className="sr-only"
          />
        </label>

        <button
          type="button"
          onClick={() => {
            setCues(SAMPLE_VIDEO_CUES);
            setSourceKind('demo');
            showToast('Loaded clearly labeled sample demonstration captions.');
          }}
          className="touch-target inline-flex items-center gap-2 rounded-xl border border-line bg-elevated px-4 py-2.5 text-sm font-bold text-ink hover:border-accent"
        >
          <Sparkles className="h-4 w-4 text-accent" />
          <span>{t('video.sampleDemo')}</span>
        </button>

        <div className="flex items-center gap-2 sm:ml-auto">
          <label htmlFor="video-lang" className="text-xs font-bold uppercase text-ink-muted">
            Lang
          </label>
          <select
            id="video-lang"
            value={mediaLang}
            onChange={(e) => setMediaLang(e.target.value as LanguageCode)}
            className="touch-target rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink"
          >
            <option value="en">English</option>
            <option value="hi">Hindi (हिन्दी)</option>
            <option value="mr">Marathi (मराठी)</option>
          </select>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-warning bg-warning-soft p-4 text-sm text-warning"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{errorMsg}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Player + Engines */}
        <section className="ab-card space-y-4 rounded-2xl p-5 lg:col-span-3">
          {mediaUrl ? (
            isAudioOnly ? (
              <div className="rounded-xl border border-line bg-elevated p-6">
                <div className="mb-3 font-bold text-ink">{mediaFile?.name}</div>
                <audio
                  ref={mediaRef as React.RefObject<HTMLAudioElement>}
                  src={mediaUrl}
                  controls
                  className="w-full"
                  onTimeUpdate={(e) => setCurrentTime((e.target as HTMLAudioElement).currentTime)}
                />
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-line bg-black">
                <video
                  ref={mediaRef as React.RefObject<HTMLVideoElement>}
                  src={mediaUrl}
                  controls
                  className="aspect-video w-full"
                  onTimeUpdate={(e) => setCurrentTime((e.target as HTMLVideoElement).currentTime)}
                >
                  {vttTrackUrl && (
                    <track
                      key={vttTrackUrl}
                      default
                      kind="captions"
                      label="AccessBridge Captions"
                      srcLang={mediaLang}
                      src={vttTrackUrl}
                    />
                  )}
                </video>
              </div>
            )
          ) : (
            <div className="flex aspect-video items-center justify-center rounded-xl border border-dashed border-line bg-elevated p-6 text-center text-sm text-ink-muted">
              <div>
                <VideoIcon className="mx-auto mb-2 h-10 w-10 opacity-50" aria-hidden="true" />
                <p>Upload any local MP4, WebM, MOV, MP3, or WAV file to play with synced captions.</p>
              </div>
            </div>
          )}

          {/* Live Caption Strip below player */}
          <div
            aria-live="polite"
            className="min-h-[60px] rounded-xl border border-line bg-elevated p-3.5 text-center text-base font-semibold text-ink"
          >
            {activeCue?.text || (cues.length > 0 ? 'Play video or click a cue on the right to preview synced captions.' : 'No captions loaded yet.')}
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={!mediaFile || transcribing}
              onClick={runWhisperTranscription}
              className="touch-target inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-45"
            >
              {transcribing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="truncate max-w-[260px]">{statusMsg || 'Transcribing…'}</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>{t('video.transcribe')}</span>
                </>
              )}
            </button>

            {transcribing && (
              <button
                type="button"
                onClick={() => cancelActiveMlTasks('Whisper transcription cancelled.')}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-danger bg-danger-soft px-4 py-2.5 text-sm font-bold text-danger"
              >
                <Square className="h-4 w-4" />
                <span>Cancel</span>
              </button>
            )}

            {!transcribing && errorMsg && mediaFile && (
              <button
                type="button"
                onClick={runWhisperTranscription}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-bold text-ink hover:bg-elevated"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Retry</span>
              </button>
            )}

            <button
              type="button"
              disabled={!mediaFile}
              onClick={toggleLiveNarration}
              className={`touch-target inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold disabled:opacity-45 ${
                narrating
                  ? 'border-danger bg-danger-soft text-danger'
                  : 'border-line bg-surface text-ink hover:bg-elevated'
              }`}
            >
              {narrating ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4 text-accent" />}
              <span>{narrating ? 'Stop Mic Narration' : t('video.narrate')}</span>
            </button>
          </div>

          {diagnoseMediaCaptions({
            hasMedia: Boolean(mediaFile),
            cueCount: cues.length,
            isAudioOnly,
          }).map((d) => (
            <div key={d.id} className="rounded-xl border border-warning bg-warning-soft px-3.5 py-2.5 text-xs text-warning">
              <strong>{d.title}:</strong> {d.detail}
            </div>
          ))}

          {transcribing && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
              <div className="h-full bg-accent transition-all" style={{ width: `${progress}%` }} />
            </div>
          )}
        </section>

        {/* Transcript Editor & Exporter */}
        <section className="ab-card flex flex-col gap-4 rounded-2xl p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-ink">
              Editable Transcript ({cues.length})
            </h2>
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('video.search')}
              aria-label={t('video.search')}
              className="touch-target w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm text-ink"
            />
          </div>

          <div className="max-h-[340px] flex-1 space-y-2 overflow-y-auto pr-1">
            {filteredCues.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-ink-muted">
                Transcribe a file, import `.vtt`/`.srt`, or load sample captions to edit and export.
              </p>
            ) : (
              filteredCues.map((cue) => {
                const isActive = activeCue?.id === cue.id;
                return (
                  <div
                    key={cue.id}
                    className={`rounded-xl border p-2.5 ${
                      isActive ? 'border-accent bg-accent-soft' : 'border-line bg-elevated'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => jumpToCue(cue.start)}
                      className="mb-1 inline-flex items-center gap-1 font-mono text-xs font-bold text-accent hover:underline"
                    >
                      [{formatShortTime(cue.start)} – {formatShortTime(cue.end)}]
                    </button>
                    <textarea
                      value={cue.text}
                      onChange={(e) => updateCueText(cue.id, e.target.value)}
                      rows={2}
                      aria-label={`Caption cue at ${formatShortTime(cue.start)}`}
                      className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                    />
                  </div>
                );
              })
            )}
          </div>

          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            <button
              type="button"
              disabled={cues.length === 0}
              onClick={() => downloadTextFile('video-captions.vtt', cuesToVtt(cues), 'text/vtt')}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t('video.exportVtt')}</span>
            </button>
            <button
              type="button"
              disabled={cues.length === 0}
              onClick={() => downloadTextFile('video-captions.srt', cuesToSrt(cues))}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t('video.exportSrt')}</span>
            </button>
            <button
              type="button"
              disabled={cues.length === 0}
              onClick={() => downloadTextFile('video-transcript.txt', cuesToPlainText(cues))}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t('video.exportTxt')}</span>
            </button>
            <button
              type="button"
              disabled={cues.length === 0}
              onClick={() => {
                const html = buildAccessibleTranscriptHtml({
                  title: mediaFile?.name || 'Video Transcript',
                  cues,
                  lang: mediaLang,
                  sourceNote: sourceKind === 'demo' ? 'DEMO SAMPLE captions' : 'Uploaded media transcript',
                });
                downloadTextFile('video-transcript-accessible.html', html, 'text/html;charset=utf-8');
                showToast('Exported accessible semantic HTML5 transcript.');
              }}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <FileCode2 className="h-3.5 w-3.5 text-accent" />
              <span>HTML</span>
            </button>
            <button
              type="button"
              disabled={cues.length === 0}
              onClick={() => speakText(cues.map((c) => c.text).join(' '), 'Video Transcript')}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <Volume2 className="h-3.5 w-3.5 text-accent" />
              <span>Listen</span>
            </button>
            <button
              type="button"
              disabled={cues.length === 0}
              onClick={() =>
                navigate('reader', {
                  id: `vid-doc-${Date.now()}`,
                  source: 'handoff',
                  sourceTool: 'video',
                  fileName: `${mediaFile?.name || 'video'}-transcript.txt`,
                  mimeType: 'text/plain',
                  kind: 'text',
                  text: cuesToPlainText(cues),
                  createdAt: Date.now(),
                })
              }
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink hover:bg-elevated disabled:opacity-40"
            >
              <BookOpen className="h-3.5 w-3.5 text-accent" />
              <span>Reader</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
