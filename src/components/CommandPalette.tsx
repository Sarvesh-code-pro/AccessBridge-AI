import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  Camera,
  Compass,
  Contrast,
  FileCode2,
  FileScan,
  Image as ImageIcon,
  Languages,
  LayoutGrid,
  Mic,
  Ruler,
  Search,
  SlidersHorizontal,
  Square,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useWorkspace } from '../context/WorkspaceContext';

interface PaletteAction {
  id: string;
  label: string;
  group: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

export const CommandPalette: React.FC = () => {
  const {
    settings,
    updateSettings,
    applyPersona,
    setTheme,
    setLanguage,
    setIsSettingsOpen,
    setIsOnboardingOpen,
    isCommandPaletteOpen,
    setIsCommandPaletteOpen,
    announce,
  } = useAccessibility();
  const { navigate, startDemo, stopSpeech, showToast } = useWorkspace();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const trapRef = useFocusTrap<HTMLDivElement>(
    isCommandPaletteOpen,
    () => setIsCommandPaletteOpen(false),
    inputRef
  );

  const actions = useMemo<PaletteAction[]>(
    () => [
      { id: 'nav-agent', label: 'Go to Bridge Agent (Flagship Orchestrator)', group: 'Navigate', keywords: 'agent workflow multi step automate orchestrate', icon: Bot, run: () => navigate('agent') },
      { id: 'nav-ws', label: 'Go to Unified Workspace', group: 'Navigate', keywords: 'home hub dropzone', icon: LayoutGrid, run: () => navigate('workspace') },
      { id: 'nav-cam', label: 'Go to Camera Assist', group: 'Navigate', keywords: 'camera webcam live capture photo objects', icon: Camera, run: () => navigate('camera') },
      { id: 'nav-cap', label: 'Go to Live Captions', group: 'Navigate', keywords: 'mic speech subtitles', icon: Mic, run: () => navigate('captions') },
      { id: 'nav-tts', label: 'Go to Text-to-Speech Studio', group: 'Navigate', keywords: 'read aloud voice speak', icon: Volume2, run: () => navigate('tts') },
      { id: 'nav-img', label: 'Go to AI Image Descriptions', group: 'Navigate', keywords: 'vision caption alt text', icon: ImageIcon, run: () => navigate('image-ai') },
      { id: 'nav-ocr', label: 'Go to OCR Text Scanner', group: 'Navigate', keywords: 'scan extract poster', icon: FileScan, run: () => navigate('ocr') },
      { id: 'nav-reader', label: 'Go to Accessible Document Reader', group: 'Navigate', keywords: 'pdf docx summary bionic', icon: BookOpen, run: () => navigate('reader') },
      { id: 'nav-vid', label: 'Go to Video Accessibility Studio', group: 'Navigate', keywords: 'video whisper srt vtt', icon: Video, run: () => navigate('video') },
      { id: 'nav-aud', label: 'Go to HTML Accessibility Auditor (axe-core)', group: 'Navigate', keywords: 'audit html axe wcag check', icon: FileCode2, run: () => navigate('auditor') },

      { id: 'act-ruler', label: `${settings.readingRuler ? 'Disable' : 'Enable'} Reading Ruler Focus Band`, group: 'Tools', keywords: 'dyslexia focus guide line', icon: Ruler, run: () => {
        updateSettings({ readingRuler: !settings.readingRuler });
        showToast(`Reading Ruler ${settings.readingRuler ? 'disabled' : 'enabled'}.`);
      } },
      { id: 'act-demo', label: 'Start Guided 3-Min Evaluator Demo', group: 'Tools', keywords: 'tour sample hackathon', icon: Compass, run: () => startDemo() },
      { id: 'act-onboard', label: 'Open First-Time Setup Guide', group: 'Tools', keywords: 'onboarding welcome language profile', icon: SlidersHorizontal, run: () => setIsOnboardingOpen(true) },
      { id: 'act-settings', label: 'Open Accessibility Controls', group: 'Tools', keywords: 'font spacing contrast key', icon: SlidersHorizontal, run: () => setIsSettingsOpen(true) },
      { id: 'act-stop-tts', label: 'Stop Text-to-Speech Playback', group: 'Tools', keywords: 'quiet silence pause', icon: Square, run: () => stopSpeech() },

      { id: 'th-light', label: 'Theme: Daylight (Light)', group: 'Theme', keywords: 'normal bright', icon: Contrast, run: () => setTheme('light') },
      { id: 'th-dark', label: 'Theme: Midnight (Dark)', group: 'Theme', keywords: 'night dark', icon: Contrast, run: () => setTheme('dark') },
      { id: 'th-hcy', label: 'Theme: High Contrast Yellow/Black', group: 'Theme', keywords: 'aaa low vision yellow', icon: Contrast, run: () => setTheme('hc-yellow') },
      { id: 'th-hcw', label: 'Theme: High Contrast White/Black (21:1)', group: 'Theme', keywords: 'aaa maximum contrast', icon: Contrast, run: () => setTheme('hc-white') },

      { id: 'pr-lv', label: 'Profile: Low Vision (135% + Yellow AAA)', group: 'Profiles', keywords: 'persona zoom big', icon: SlidersHorizontal, run: () => applyPersona('low-vision') },
      { id: 'pr-dys', label: 'Profile: Dyslexia Focus (Ruler + Spacing)', group: 'Profiles', keywords: 'persona reading comfort', icon: Ruler, run: () => applyPersona('dyslexia') },
      { id: 'pr-deaf', label: 'Profile: Deaf / Hard of Hearing', group: 'Profiles', keywords: 'persona captions visual', icon: Mic, run: () => applyPersona('deaf') },

      { id: 'lg-en', label: 'Switch Language to English', group: 'Language', keywords: 'english en', icon: Languages, run: () => setLanguage('en') },
      { id: 'lg-hi', label: 'Switch Language to Hindi (हिन्दी)', group: 'Language', keywords: 'hindi hi devanagari', icon: Languages, run: () => setLanguage('hi') },
      { id: 'lg-mr', label: 'Switch Language to Marathi (मराठी)', group: 'Language', keywords: 'marathi mr devanagari', icon: Languages, run: () => setLanguage('mr') },
    ],
    [
      applyPersona,
      navigate,
      setIsSettingsOpen,
      setIsOnboardingOpen,
      setLanguage,
      setTheme,
      settings.readingRuler,
      showToast,
      startDemo,
      stopSpeech,
      updateSettings,
    ]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q)
    );
  }, [actions, query]);

  useEffect(() => {
    if (isCommandPaletteOpen) {
      setQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isCommandPaletteOpen]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen(!isCommandPaletteOpen);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [isCommandPaletteOpen, setIsCommandPaletteOpen]);

  if (!isCommandPaletteOpen) return null;

  const execute = (action: PaletteAction) => {
    setIsCommandPaletteOpen(false);
    action.run();
    announce(action.label);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/55 p-4 pt-20 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Command Palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) setIsCommandPaletteOpen(false);
      }}
    >
      <div ref={trapRef} className="ab-card w-full max-w-xl overflow-hidden rounded-2xl shadow-2xl">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Search className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setIsCommandPaletteOpen(false);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((prev) => (prev - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length));
              } else if (e.key === 'Enter' && filtered[selectedIndex]) {
                e.preventDefault();
                execute(filtered[selectedIndex]);
              }
            }}
            placeholder="Type a tool, theme, language, or command…"
            aria-label="Search commands"
            className="min-w-0 flex-1 bg-transparent text-sm font-medium text-ink outline-none placeholder:text-ink-muted"
          />
          <button
            type="button"
            onClick={() => setIsCommandPaletteOpen(false)}
            aria-label="Close command palette"
            className="rounded-lg border border-line p-1.5 text-ink hover:bg-elevated"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul role="listbox" className="max-h-[360px] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <li className="px-4 py-8 text-center text-sm text-ink-muted">
              No matching commands for “{query}”.
            </li>
          ) : (
            filtered.map((action, idx) => {
              const Icon = action.icon;
              const selected = idx === selectedIndex;
              return (
                <li key={action.id} role="option" aria-selected={selected}>
                  <button
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => execute(action)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                      selected
                        ? 'bg-accent text-accent-ink font-bold'
                        : 'text-ink hover:bg-elevated'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{action.label}</span>
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        selected ? 'bg-black/20 text-accent-ink' : 'bg-elevated text-ink-muted'
                      }`}
                    >
                      {action.group}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>

        <div className="flex items-center justify-between border-t border-line bg-elevated px-4 py-2 text-[11px] font-semibold text-ink-muted">
          <span>↑↓ Navigate • Enter to run</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
};
