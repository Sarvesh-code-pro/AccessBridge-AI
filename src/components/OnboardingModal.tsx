import React from 'react';
import { Check, Eye, Globe, ShieldCheck, X } from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useFocusTrap } from '../hooks/useFocusTrap';
import type { LanguageCode, PersonaPreset } from '../types';

const LANG_OPTIONS: { code: LanguageCode; label: string; native: string }[] = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'mr', label: 'Marathi', native: 'मराठी' },
];

const PROFILE_OPTIONS: { id: PersonaPreset; title: string; detail: string }[] = [
  { id: 'standard', title: 'Standard', detail: 'Balanced daylight theme & default spacing' },
  { id: 'low-vision', title: 'Low Vision', detail: 'Yellow/Black high contrast + 135% text size' },
  { id: 'screen-reader', title: 'Screen Reader Focus', detail: 'White/Black 21:1 + auto-speak outputs' },
  { id: 'deaf', title: 'Deaf / Hard of Hearing', detail: 'Calm dark UI + visual focus cues' },
  { id: 'dyslexia', title: 'Dyslexia Comfort', detail: 'Cream tint, Reading Ruler & wide spacing' },
];

export const OnboardingModal: React.FC = () => {
  const {
    settings,
    setLanguage,
    applyPersona,
    isOnboardingOpen,
    completeOnboarding,
  } = useAccessibility();

  const dialogRef = useFocusTrap<HTMLDivElement>(isOnboardingOpen, completeOnboarding);

  if (!isOnboardingOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) completeOnboarding();
      }}
    >
      <div
        ref={dialogRef}
        className="ab-card max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl p-6 sm:p-7"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-success bg-success-soft px-2.5 py-0.5 text-xs font-bold text-success">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              No Login • Free &amp; Local-First
            </span>
            <h2 id="onboarding-title" className="mt-2 font-display text-xl font-extrabold text-ink sm:text-2xl">
              Welcome to AccessBridge AI
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Optional quick setup: choose your language and accessibility profile. You can skip this or change settings anytime with <kbd className="rounded border border-line bg-elevated px-1.5 py-0.5 font-mono text-xs">Alt+A</kbd>.
            </p>
          </div>
          <button
            type="button"
            onClick={completeOnboarding}
            aria-label="Skip setup"
            className="touch-target inline-flex shrink-0 items-center justify-center rounded-xl border border-line text-ink hover:bg-elevated"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Step 1: Language */}
        <section className="mb-5">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink">
            <Globe className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>Preferred Language</span>
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {LANG_OPTIONS.map((lang) => {
              const active = settings.language === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLanguage(lang.code)}
                  className={`touch-target rounded-xl border px-3 py-2.5 text-center text-sm font-bold transition ${
                    active
                      ? 'border-accent bg-accent text-accent-ink'
                      : 'border-line bg-surface text-ink hover:bg-elevated'
                  }`}
                >
                  <div className="text-base">{lang.native}</div>
                  <div className={`text-[11px] font-medium ${active ? 'text-accent-ink/90' : 'text-ink-muted'}`}>
                    {lang.label}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Step 2: Profile */}
        <section className="mb-6">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink">
            <Eye className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>Accessibility Profile</span>
          </h3>
          <div className="grid gap-2">
            {PROFILE_OPTIONS.map((p) => {
              const active = settings.persona === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applyPersona(p.id)}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                    active
                      ? 'border-accent bg-accent-soft text-ink'
                      : 'border-line bg-surface text-ink hover:bg-elevated'
                  }`}
                >
                  <div>
                    <div className="text-sm font-bold">{p.title}</div>
                    <div className="text-xs text-ink-muted">{p.detail}</div>
                  </div>
                  {active && <Check className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <button
            type="button"
            onClick={completeOnboarding}
            className="touch-target rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-elevated"
          >
            Skip for now
          </button>
          <button
            type="button"
            onClick={completeOnboarding}
            className="touch-target inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-bold text-accent-ink hover:bg-accent-hover"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            <span>Continue to AccessBridge AI</span>
          </button>
        </div>
      </div>
    </div>
  );
};
