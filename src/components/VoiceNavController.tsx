import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Volume2 } from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { matchVoiceCommand } from '../utils/voiceCommands';

function getSpeechRecognitionCtor(): any {
  if (typeof window === 'undefined') return null;
  return (
    (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null
  );
}

export const VoiceNavButton: React.FC = () => {
  const {
    settings,
    setTheme,
    setLanguage,
    updateSettings,
    setIsSettingsOpen,
    setIsShortcutsOpen,
    announce,
    t,
  } = useAccessibility();
  const {
    navigate,
    stopSpeech,
    pauseSpeech,
    resumeSpeech,
    startDemo,
    micOwner,
    setMicOwner,
    showToast,
  } = useWorkspace();

  const [listening, setListening] = useState(false);
  const [lastHeard, setLastHeard] = useState('');
  const recognitionRef = useRef<any>(null);
  const supported = Boolean(getSpeechRecognitionCtor());

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setListening(false);
    if (micOwner === 'voice-nav') setMicOwner('none');
  }, [micOwner, setMicOwner]);

  const executeCommand = useCallback(
    (transcript: string) => {
      setLastHeard(transcript);
      const action = matchVoiceCommand(transcript);
      if (!action) {
        showToast(`Voice heard "${transcript}" — no matching command. Press ? for commands.`);
        announce(`Unrecognized voice command: ${transcript}`);
        return;
      }

      showToast(`Voice: ${action.label}`);
      announce(`Executed voice command: ${action.label}`);

      switch (action.type) {
        case 'navigate':
          navigate(action.tool);
          break;
        case 'theme':
          setTheme(action.theme);
          break;
        case 'font-scale':
          updateSettings({
            fontScale: Math.max(0.85, Math.min(1.75, Number((settings.fontScale + action.delta).toFixed(2)))),
          });
          break;
        case 'language':
          setLanguage(action.language);
          break;
        case 'tts-stop':
          stopSpeech();
          break;
        case 'tts-pause':
          pauseSpeech();
          break;
        case 'tts-resume':
          resumeSpeech();
          break;
        case 'open-a11y':
          setIsSettingsOpen(true);
          break;
        case 'open-shortcuts':
          setIsShortcutsOpen(true);
          break;
        case 'start-demo':
          startDemo();
          break;
      }
    },
    [
      announce,
      navigate,
      pauseSpeech,
      resumeSpeech,
      setIsSettingsOpen,
      setIsShortcutsOpen,
      setLanguage,
      setTheme,
      settings.fontScale,
      showToast,
      startDemo,
      stopSpeech,
      updateSettings,
    ]
  );

  const toggleListening = useCallback(() => {
    if (listening) {
      stopListening();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      showToast('Voice navigation requires Chrome or Edge (Web Speech API).');
      return;
    }
    if (micOwner !== 'none' && micOwner !== 'voice-nav') {
      showToast('Microphone is currently in use by Live Captions or Video Narration. Stop that first.');
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = settings.language === 'hi' ? 'hi-IN' : settings.language === 'mr' ? 'mr-IN' : 'en-IN';
      rec.continuous = false;
      rec.interimResults = false;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setListening(true);
        setMicOwner('voice-nav');
        announce('Voice navigation listening. Say a command such as open reader or high contrast.');
      };

      rec.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        if (transcript) executeCommand(transcript);
      };

      rec.onerror = (event: any) => {
        if (event.error === 'not-allowed') {
          showToast('Microphone permission denied. Allow mic access in your browser bar.');
        } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
          showToast(`Voice navigation error: ${event.error}`);
        }
        setListening(false);
        setMicOwner('none');
      };

      rec.onend = () => {
        setListening(false);
        setMicOwner('none');
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setListening(false);
      setMicOwner('none');
      showToast('Could not start voice navigation microphone.');
    }
  }, [announce, executeCommand, listening, micOwner, setMicOwner, settings.language, showToast, stopListening]);

  // Global Alt+V shortcut for voice navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        toggleListening();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleListening]);

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        onClick={toggleListening}
        title={supported ? t('common.voiceHint') : 'Requires Chrome/Edge Web Speech API'}
        aria-label={listening ? 'Stop voice navigation' : 'Start voice navigation'}
        aria-pressed={listening}
        className={`touch-target inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
          listening
            ? 'border-danger bg-danger-soft text-danger'
            : 'border-line bg-surface text-ink hover:bg-elevated'
        }`}
      >
        {listening ? (
          <>
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-danger mic-pulse" aria-hidden="true" />
            <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden 2xl:inline">Listening…</span>
          </>
        ) : supported ? (
          <>
            <Mic className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <span className="hidden 2xl:inline">{t('nav.voice')}</span>
          </>
        ) : (
          <>
            <MicOff className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            <span className="hidden 2xl:inline">{t('nav.voice')}</span>
          </>
        )}
      </button>

      {lastHeard && listening && (
        <div
          role="status"
          className="ab-card absolute right-0 top-12 z-40 flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs text-ink"
        >
          <Volume2 className="h-3.5 w-3.5 text-accent" />
          <span>Heard: {lastHeard}</span>
        </div>
      )}
    </div>
  );
};
