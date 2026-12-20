import React, { useEffect, useState } from 'react';
import {
  Accessibility,
  BookOpen,
  Bot,
  Camera,
  Compass,
  Eye,
  FileCode2,
  FileScan,
  Image as ImageIcon,
  Keyboard,
  LayoutGrid,
  Menu,
  Mic,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { LanguageCode, ToolId } from '../types';
import { AccessibilityDrawer } from './AccessibilityDrawer';
import { CommandPalette } from './CommandPalette';
import { GlobalTtsBar } from './GlobalTtsBar';
import { GuidedDemoBar } from './GuidedDemoBar';
import { OnboardingModal } from './OnboardingModal';
import { ReadingRulerOverlay } from './ReadingRulerOverlay';
import { ShortcutsModal } from './ShortcutsModal';
import { VoiceNavButton } from './VoiceNavController';

type NavEntry = {
  id: ToolId;
  icon: React.ComponentType<{ className?: string }>;
  shortcut: string;
  flagship?: boolean;
};

export const CORE_NAV_ITEMS: NavEntry[] = [
  { id: 'agent', icon: Bot, shortcut: 'Alt+1', flagship: true },
  { id: 'workspace', icon: LayoutGrid, shortcut: 'Alt+2' },
  { id: 'camera', icon: Camera, shortcut: 'Alt+3' },
  { id: 'captions', icon: Mic, shortcut: 'Alt+4' },
  { id: 'tts', icon: Volume2, shortcut: 'Alt+5' },
];

export const SMART_NAV_ITEMS: NavEntry[] = [
  { id: 'image-ai', icon: ImageIcon, shortcut: 'Alt+6' },
  { id: 'ocr', icon: FileScan, shortcut: 'Alt+7' },
  { id: 'reader', icon: BookOpen, shortcut: 'Alt+8' },
  { id: 'video', icon: Video, shortcut: 'Alt+9' },
  { id: 'auditor', icon: FileCode2, shortcut: 'Alt+0' },
];

export const NAV_ITEMS: NavEntry[] = [...CORE_NAV_ITEMS, ...SMART_NAV_ITEMS];

const LANGUAGES: { code: LanguageCode; short: string; label: string }[] = [
  { code: 'en', short: 'EN', label: 'English' },
  { code: 'hi', short: 'हिं', label: 'हिन्दी (Hindi)' },
  { code: 'mr', short: 'मरा', label: 'मराठी (Marathi)' },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    settings,
    setLanguage,
    t,
    contrastReport,
    announcement,
    setIsSettingsOpen,
    setIsShortcutsOpen,
    setIsCommandPaletteOpen,
  } = useAccessibility();
  const { activeTool, navigate, startDemo, isDemoActive, stopSpeech, toastMessage } = useWorkspace();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.altKey) {
        const key = e.key.toLowerCase();
        if (key === '0') {
          e.preventDefault();
          navigate(NAV_ITEMS[9].id);
          return;
        }
        const num = Number(key);
        if (num >= 1 && num <= 9) {
          e.preventDefault();
          navigate(NAV_ITEMS[num - 1].id);
          return;
        }
        if (key === 'a') {
          e.preventDefault();
          setIsSettingsOpen(true);
          return;
        }
        if (key === 's') {
          e.preventDefault();
          stopSpeech();
          return;
        }
      }

      if (!isTyping && e.key === '?') {
        e.preventDefault();
        setIsShortcutsOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, setIsSettingsOpen, setIsShortcutsOpen, stopSpeech]);

  const handleNavClick = (id: ToolId) => {
    navigate(id);
    setMobileMenuOpen(false);
  };

  // Close mobile navigation drawer on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      {/* Skip to content link */}
      <a href="#main-content" className="skip-link">
        {t('app.skip')}
      </a>

      {/* Live region for screen readers */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      {/* Top Utility Header */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex min-h-[4rem] max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:flex-nowrap sm:px-5">
          {/* Left: Mobile menu + Brand */}
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t('nav.menu')}
              className="touch-target inline-flex shrink-0 items-center justify-center rounded-xl border border-line text-ink hover:bg-elevated lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => navigate('workspace')}
              className="flex min-w-0 items-center gap-2 rounded-xl px-1 py-1 text-left"
            >
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-ink shadow-sm">
                <Accessibility className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="hidden min-w-0 sm:block">
                <span className="block truncate font-display text-sm font-extrabold leading-tight text-ink md:text-base">
                  {t('app.name')}
                </span>
                <span className="hidden truncate text-[11px] font-medium text-ink-muted xl:block">
                  {t('app.tagline')}
                </span>
              </span>
            </button>
          </div>

          {/* Right: Live Controls */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Live WCAG Contrast Pill */}
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              title="Open Accessibility Controls"
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-success bg-success-soft px-2.5 py-1 text-xs font-bold text-success xl:inline-flex"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="font-mono">
                {contrastReport.bodyRatio}:1 {contrastReport.bodyLevel}
              </span>
            </button>

            {/* Language Switcher */}
            <div
              role="group"
              aria-label="Language selector"
              className="inline-flex shrink-0 rounded-xl border border-line bg-elevated p-0.5"
            >
              {LANGUAGES.map((lang) => {
                const active = settings.language === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    aria-pressed={active}
                    aria-label={lang.label}
                    onClick={() => setLanguage(lang.code)}
                    className={`min-h-[36px] whitespace-nowrap rounded-lg px-2 text-xs font-bold transition ${
                      active
                        ? 'bg-accent text-accent-ink shadow-sm'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {lang.short}
                  </button>
                );
              })}
            </div>

            {/* Guided Demo Button */}
            <button
              type="button"
              onClick={startDemo}
              aria-label={t('nav.demo')}
              aria-pressed={isDemoActive}
              title={t('nav.demo')}
              className={`touch-target hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 py-2 text-xs font-semibold sm:inline-flex ${
                isDemoActive
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line bg-surface text-ink hover:bg-elevated'
              }`}
            >
              <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden 2xl:inline">{t('nav.demo')}</span>
            </button>

            {/* Quick Command Palette (Ctrl+K) */}
            <button
              type="button"
              onClick={() => setIsCommandPaletteOpen(true)}
              aria-label="Open command palette (Ctrl+K)"
              title="Quick Command Palette (Ctrl+K)"
              className="touch-target hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-line bg-surface px-2.5 py-2 text-xs font-semibold text-ink hover:bg-elevated md:inline-flex"
            >
              <Search className="h-4 w-4 text-accent" aria-hidden="true" />
              <kbd className="hidden rounded bg-elevated px-1 py-0.5 font-mono text-[10px] text-ink-muted 2xl:inline">
                Ctrl+K
              </kbd>
            </button>

            {/* Voice Nav */}
            <VoiceNavButton />

            {/* Keyboard Shortcuts */}
            <button
              type="button"
              onClick={() => setIsShortcutsOpen(true)}
              aria-label={t('nav.shortcuts')}
              title="Keyboard Shortcuts (?)"
              className="touch-target hidden shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink hover:bg-elevated md:inline-flex"
            >
              <Keyboard className="h-4 w-4" />
            </button>

            {/* Accessibility Settings */}
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              aria-label={t('a11y.title')}
              title="Accessibility Controls (Alt+A)"
              className="touch-target inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-accent px-2.5 py-2 text-xs font-bold text-accent-ink hover:bg-accent-hover sm:px-3"
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline">{t('nav.a11y')}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Layout */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 gap-6 px-3 py-5 sm:px-5 lg:py-6">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 lg:block">
          <nav
            aria-label="Primary accessibility tools"
            className="sticky top-[5.25rem] flex flex-col gap-4"
          >
            {[
              { labelKey: 'nav.groupCore', items: CORE_NAV_ITEMS },
              { labelKey: 'nav.groupSmart', items: SMART_NAV_ITEMS },
            ].map((group) => (
              <div key={group.labelKey} className="space-y-1">
                <div className="px-3 text-[10px] font-extrabold uppercase tracking-wider text-ink-muted">
                  {t(group.labelKey)}
                </div>
                {group.items.map(({ id, icon: Icon, shortcut, flagship }) => {
                  const active = activeTool === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => handleNavClick(id)}
                      className={`touch-target flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-left text-sm font-semibold transition ${
                        active
                          ? 'border-accent bg-accent text-accent-ink shadow-sm'
                          : flagship
                            ? 'border-accent/40 bg-accent-soft text-ink hover:border-accent'
                            : 'border-transparent text-ink-secondary hover:border-line hover:bg-surface hover:text-ink'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">{t(`nav.${id}`)}</span>
                      </span>
                      <kbd
                        className={`hidden shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] xl:inline ${
                          active ? 'bg-black/20 text-accent-ink' : 'bg-elevated text-ink-muted'
                        }`}
                      >
                        {shortcut}
                      </kbd>
                    </button>
                  );
                })}
              </div>
            ))}

            {/* Trust Badge Footer inside Sidebar */}
            <div className="ab-card mt-1 rounded-2xl p-4">
              <div className="mb-1.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-success">
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('badge.free')}</span>
              </div>
              <p className="text-xs leading-relaxed text-ink-muted">
                {t('sidebar.trustNote')}
              </p>
            </div>
          </nav>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-50 flex bg-black/50 backdrop-blur-sm lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileMenuOpen(false);
            }}
          >
            <div className="ab-card flex h-full w-72 flex-col p-5">
              <div className="mb-5 flex items-center justify-between border-b border-line pb-3">
                <span className="font-display text-base font-extrabold text-ink">
                  {t('app.name')}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label={t('nav.close')}
                  className="touch-target inline-flex items-center justify-center rounded-xl border border-line text-ink"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav aria-label="Mobile accessibility tools" className="flex flex-col gap-3 overflow-y-auto">
                {[
                  { labelKey: 'nav.groupCore', items: CORE_NAV_ITEMS },
                  { labelKey: 'nav.groupSmart', items: SMART_NAV_ITEMS },
                ].map((group) => (
                  <div key={group.labelKey} className="space-y-1">
                    <div className="px-3 text-[10px] font-extrabold uppercase tracking-wider text-ink-muted">
                      {t(group.labelKey)}
                    </div>
                    {group.items.map(({ id, icon: Icon }) => {
                      const active = activeTool === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          aria-current={active ? 'page' : undefined}
                          onClick={() => handleNavClick(id)}
                          className={`touch-target flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold ${
                            active
                              ? 'bg-accent text-accent-ink'
                              : 'text-ink-secondary hover:bg-elevated hover:text-ink'
                          }`}
                        >
                          <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                          <span>{t(`nav.${id}`)}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    startDemo();
                    setMobileMenuOpen(false);
                  }}
                  className="touch-target mt-1 flex items-center gap-3 rounded-xl border border-accent bg-accent-soft px-3.5 py-3 text-sm font-bold text-accent"
                >
                  <Compass className="h-5 w-5" aria-hidden="true" />
                  <span>{t('nav.demo')}</span>
                </button>
              </nav>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 pb-24 outline-none">
          <GuidedDemoBar />
          {children}
        </main>
      </div>

      {/* Footer */}
      <footer className="border-t border-line bg-surface py-4 text-center text-xs text-ink-muted">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-5">
          <span>
            <strong className="text-ink">AccessBridge AI</strong> — ATLAS Hackathon TC3: Accessible Everything
          </span>
          <span>
            Local-first processing • Zero mandatory paid APIs • English, Hindi &amp; Marathi
          </span>
        </div>
      </footer>

      {/* Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 right-4 z-50 max-w-sm rounded-xl border border-accent bg-surface px-4 py-3 text-sm font-semibold text-ink shadow-xl"
        >
          {toastMessage}
        </div>
      )}

      {/* Global Overlays */}
      <ReadingRulerOverlay />
      <CommandPalette />
      <OnboardingModal />
      <AccessibilityDrawer />
      <ShortcutsModal />
      <GlobalTtsBar />
    </div>
  );
};
