import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { RecentItem, SharedPayload, SpeechState, ToolId } from '../types';
import { useAccessibility } from './AccessibilityContext';

const RECENT_KEY = 'accessbridge_recent_v1';

function splitSentences(text: string): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  // Handles English '.', '!', '?', Hindi/Marathi danda '।'
  const parts = cleaned.match(/[^.!?।]+[.!?।]+|[^.!?।]+$/g);
  return parts ? parts.map((s) => s.trim()).filter(Boolean) : [cleaned];
}

interface WorkspaceContextValue {
  activeTool: ToolId;
  navigate: (tool: ToolId, payload?: SharedPayload) => void;
  incomingPayload: SharedPayload | null;
  consumePayload: (tool: ToolId) => SharedPayload | null;
  clearIncomingPayload: () => void;
  recentItems: RecentItem[];
  addRecentItem: (item: Omit<RecentItem, 'id' | 'timestamp'>) => void;
  // Guided demo mode
  isDemoActive: boolean;
  demoStepIndex: number;
  startDemo: () => void;
  stopDemo: () => void;
  setDemoStepIndex: (idx: number) => void;
  // Global TTS engine
  ttsSupported: boolean;
  voices: SpeechSynthesisVoice[];
  speech: SpeechState;
  speakText: (text: string, title?: string) => void;
  pauseSpeech: () => void;
  resumeSpeech: () => void;
  stopSpeech: () => void;
  setSpeechRate: (rate: number) => void;
  setSpeechPitch: (pitch: number) => void;
  setSpeechVoice: (voiceURI: string) => void;
  // Shared mic coordinator (prevents Voice Nav and Live Captions fighting over mic)
  micOwner: 'none' | 'captions' | 'voice-nav' | 'video-narration';
  setMicOwner: (owner: 'none' | 'captions' | 'voice-nav' | 'video-narration') => void;
  // Toast notification
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { settings, announce } = useAccessibility();
  const [activeTool, setActiveTool] = useState<ToolId>('workspace');
  const [incomingPayload, setIncomingPayload] = useState<SharedPayload | null>(null);
  const [recentItems, setRecentItems] = useState<RecentItem[]>(() => {
    try {
      const saved = localStorage.getItem(RECENT_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [isDemoActive, setIsDemoActive] = useState(false);
  const [demoStepIndex, setDemoStepIndex] = useState(0);
  const [micOwner, setMicOwnerState] = useState<'none' | 'captions' | 'voice-nav' | 'video-narration'>('none');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  // Global TTS State
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speech, setSpeech] = useState<SpeechState>({
    status: 'idle',
    text: '',
    title: '',
    sentences: [],
    currentIndex: -1,
    rate: 1,
    pitch: 1,
    voiceURI: '',
  });
  const speechSessionRef = useRef(0);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const rateRef = useRef(1);
  const pitchRef = useRef(1);
  const voiceURIRef = useRef('');

  useEffect(() => {
    rateRef.current = speech.rate;
    pitchRef.current = speech.pitch;
    voiceURIRef.current = speech.voiceURI;
  }, [speech.rate, speech.pitch, speech.voiceURI]);

  useEffect(() => {
    if (!ttsSupported) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      if (list.length > 0) {
        setVoices(list);
      }
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [ttsSupported]);

  // Cancel speech on unmount
  useEffect(() => {
    return () => {
      if (ttsSupported) window.speechSynthesis.cancel();
    };
  }, [ttsSupported]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMessage(null), 3200);
  }, []);

  const addRecentItem = useCallback((item: Omit<RecentItem, 'id' | 'timestamp'>) => {
    setRecentItems((prev) => {
      const next: RecentItem[] = [
        { ...item, id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: Date.now() },
        ...prev.filter((r) => !(r.fileName === item.fileName && r.tool === item.tool)),
      ].slice(0, 8);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const navigate = useCallback(
    (tool: ToolId, payload?: SharedPayload) => {
      if (payload) {
        setIncomingPayload(payload);
        addRecentItem({
          fileName: payload.fileName,
          kind: payload.kind,
          tool,
          source: payload.source,
          summary: payload.label,
        });
      }
      setActiveTool(tool);
      window.scrollTo({ top: 0, behavior: settings.reducedMotion ? 'auto' : 'smooth' });
      announce(`Opened ${tool.replace('-', ' ')}`);
    },
    [addRecentItem, announce, settings.reducedMotion]
  );

  const consumePayload = useCallback(
    (tool: ToolId) => {
      if (!incomingPayload) return null;
      const payload = incomingPayload;
      // Keep simple handoff clean: consumers clear right after storing in local component state
      void tool;
      return payload;
    },
    [incomingPayload]
  );

  const clearIncomingPayload = useCallback(() => setIncomingPayload(null), []);

  const startDemo = useCallback(() => {
    setIsDemoActive(true);
    setDemoStepIndex(0);
    setActiveTool('workspace');
    announce('Guided Evaluator Demo Mode started.');
  }, [announce]);

  const stopDemo = useCallback(() => {
    setIsDemoActive(false);
    announce('Guided Demo closed.');
  }, [announce]);

  const stopSpeech = useCallback(() => {
    speechSessionRef.current += 1;
    activeUtteranceRef.current = null;
    if (ttsSupported) {
      window.speechSynthesis.cancel();
    }
    setSpeech((prev) => ({ ...prev, status: 'idle', currentIndex: -1 }));
  }, [ttsSupported]);

  // Prevent speaker TTS audio from feeding back into microphone tools
  const setMicOwner = useCallback(
    (owner: 'none' | 'captions' | 'voice-nav' | 'video-narration') => {
      if (owner !== 'none' && ttsSupported && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
        stopSpeech();
        showToast('Paused Text-to-Speech automatically to avoid microphone feedback.');
      }
      setMicOwnerState(owner);
    },
    [ttsSupported, stopSpeech, showToast]
  );

  const pickBestVoice = useCallback((): SpeechSynthesisVoice | undefined => {
    if (voices.length === 0) return undefined;
    if (voiceURIRef.current) {
      const exact = voices.find((v) => v.voiceURI === voiceURIRef.current);
      if (exact) return exact;
    }
    const langPrefix = settings.language === 'hi' ? 'hi' : settings.language === 'mr' ? 'mr' : 'en';
    return (
      voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en-in')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
      voices[0]
    );
  }, [voices, settings.language]);

  const speakSentenceAt = useCallback(
    (sentences: string[], idx: number, sessionId: number) => {
      if (!ttsSupported) return;
      if (sessionId !== speechSessionRef.current) return;
      if (idx >= sentences.length) {
        setSpeech((prev) => ({ ...prev, status: 'idle', currentIndex: -1 }));
        return;
      }

      const utterance = new SpeechSynthesisUtterance(sentences[idx]);
      // Prevent Chromium garbage collection of active utterance mid-speech
      activeUtteranceRef.current = utterance;
      utterance.rate = rateRef.current;
      utterance.pitch = pitchRef.current;
      const chosenVoice = pickBestVoice();
      if (chosenVoice) {
        utterance.voice = chosenVoice;
        utterance.lang = chosenVoice.lang;
      } else {
        utterance.lang =
          settings.language === 'hi' ? 'hi-IN' : settings.language === 'mr' ? 'mr-IN' : 'en-IN';
      }

      setSpeech((prev) => ({ ...prev, status: 'speaking', currentIndex: idx }));

      utterance.onend = () => {
        if (sessionId !== speechSessionRef.current) return;
        activeUtteranceRef.current = null;
        speakSentenceAt(sentences, idx + 1, sessionId);
      };
      utterance.onerror = (event: SpeechSynthesisErrorEvent) => {
        if (sessionId !== speechSessionRef.current) return;
        activeUtteranceRef.current = null;
        if (event.error === 'canceled' || event.error === 'interrupted') return;
        showToast(`Speech playback error: ${event.error || 'audio output unavailable'}`);
        setSpeech((prev) => ({ ...prev, status: 'idle', currentIndex: -1 }));
      };

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        activeUtteranceRef.current = null;
        showToast('Could not start speech synthesis on this device.');
        setSpeech((prev) => ({ ...prev, status: 'idle', currentIndex: -1 }));
      }
    },
    [ttsSupported, pickBestVoice, settings.language, showToast]
  );

  const speakText = useCallback(
    (text: string, title = 'Reading Aloud') => {
      if (!ttsSupported) {
        showToast('Speech synthesis is not supported in this browser.');
        return;
      }
      const trimmed = text.trim();
      if (!trimmed) {
        showToast('No text available to read aloud.');
        return;
      }
      speechSessionRef.current += 1;
      const sessionId = speechSessionRef.current;
      const wasBusy = window.speechSynthesis.speaking || window.speechSynthesis.pending;
      window.speechSynthesis.cancel();

      const sentences = splitSentences(trimmed);
      setSpeech((prev) => ({
        ...prev,
        status: 'speaking',
        text: trimmed,
        title,
        sentences,
        currentIndex: 0,
      }));

      // Chromium on Windows can swallow speak() called in the same tick as cancel()
      if (wasBusy) {
        window.setTimeout(() => {
          if (sessionId === speechSessionRef.current) {
            speakSentenceAt(sentences, 0, sessionId);
          }
        }, 60);
      } else {
        speakSentenceAt(sentences, 0, sessionId);
      }
    },
    [ttsSupported, speakSentenceAt, showToast]
  );

  const pauseSpeech = useCallback(() => {
    if (!ttsSupported) return;
    window.speechSynthesis.pause();
    setSpeech((prev) => ({ ...prev, status: 'paused' }));
  }, [ttsSupported]);

  const resumeSpeech = useCallback(() => {
    if (!ttsSupported) return;
    window.speechSynthesis.resume();
    setSpeech((prev) => ({ ...prev, status: 'speaking' }));
  }, [ttsSupported]);

  const setSpeechRate = useCallback((rate: number) => {
    setSpeech((prev) => ({ ...prev, rate }));
  }, []);

  const setSpeechPitch = useCallback((pitch: number) => {
    setSpeech((prev) => ({ ...prev, pitch }));
  }, []);

  const setSpeechVoice = useCallback((voiceURI: string) => {
    setSpeech((prev) => ({ ...prev, voiceURI }));
  }, []);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      activeTool,
      navigate,
      incomingPayload,
      consumePayload,
      clearIncomingPayload,
      recentItems,
      addRecentItem,
      isDemoActive,
      demoStepIndex,
      startDemo,
      stopDemo,
      setDemoStepIndex,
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
      micOwner,
      setMicOwner,
      toastMessage,
      showToast,
    }),
    [
      activeTool,
      navigate,
      incomingPayload,
      consumePayload,
      clearIncomingPayload,
      recentItems,
      addRecentItem,
      isDemoActive,
      demoStepIndex,
      startDemo,
      stopDemo,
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
      micOwner,
      setMicOwner,
      toastMessage,
      showToast,
    ]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
};

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
