import React, { useRef, useState } from 'react';
import {
  Check,
  Eye,
  KeyRound,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useFocusTrap } from '../hooks/useFocusTrap';
import type { ColorTintMode, FontFamilyMode, GeminiModelId, PersonaPreset, ThemeMode } from '../types';
import { CustomContrastChecker } from './CustomContrastChecker';

const PERSONAS: { id: PersonaPreset; desc: string }[] = [
  { id: 'standard', desc: 'Balanced daylight UI' },
  { id: 'low-vision', desc: 'Yellow/Black AAA + 135% text' },
  { id: 'screen-reader', desc: 'High contrast + auto-speak' },
  { id: 'deaf', desc: 'Dark calm UI + focus cues' },
  { id: 'dyslexia', desc: 'Wide spacing + calm motion' },
];

const THEMES: { id: ThemeMode; swatchBg: string; swatchFg: string }[] = [
  { id: 'light', swatchBg: '#ffffff', swatchFg: '#0f172a' },
  { id: 'dark', swatchBg: '#0b1120', swatchFg: '#f8fafc' },
  { id: 'hc-yellow', swatchBg: '#000000', swatchFg: '#ffe600' },
  { id: 'hc-white', swatchBg: '#000000', swatchFg: '#ffffff' },
];

const FONTS: { id: FontFamilyMode; label: string }[] = [
  { id: 'atkinson', label: 'Atkinson Hyperlegible' },
  { id: 'inter', label: 'Inter Clean Sans' },
  { id: 'dyslexic', label: 'Dyslexia Friendly' },
  { id: 'mono', label: 'Monospace' },
];

export const AccessibilityDrawer: React.FC = () => {
  const {
    settings,
    updateSettings,
    applyPersona,
    saveCustomProfile,
    applyCustomProfile,
    deleteCustomProfile,
    resetSettings,
    setTheme,
    setFontFamily,
    t,
    contrastReport,
    geminiApiKey,
    setGeminiApiKey,
    clearGeminiApiKey,
    setIsOnboardingOpen,
    isSettingsOpen,
    setIsSettingsOpen,
  } = useAccessibility();

  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [newProfileName, setNewProfileName] = useState('');
  const trapRef = useFocusTrap<HTMLDivElement>(
    isSettingsOpen,
    () => setIsSettingsOpen(false),
    closeBtnRef
  );

  if (!isSettingsOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="a11y-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setIsSettingsOpen(false);
      }}
    >
      <div
        ref={trapRef}
        className="ab-card relative flex h-full w-full max-w-md flex-col overflow-y-auto border-l p-6"
      >
        <div className="mb-5 flex items-center justify-between border-b border-line pb-4">
          <div className="flex items-center gap-2.5">
            <Eye className="h-5 w-5 text-accent" aria-hidden="true" />
            <h2 id="a11y-drawer-title" className="font-display text-lg font-bold text-ink">
              {t('a11y.title')}
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={() => setIsSettingsOpen(false)}
            aria-label={t('common.close')}
            className="touch-target inline-flex items-center justify-center rounded-lg border border-line text-ink hover:bg-elevated"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Live Measured Theme Contrast Pairs */}
        <section
          aria-label={t('a11y.contrastTitle')}
          className="mb-6 rounded-xl border border-line bg-elevated p-4"
        >
          <div className="mb-2 flex items-center justify-between gap-2 text-sm font-bold text-ink">
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
              <span>Checked Theme Contrast Pairs</span>
            </span>
            <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold text-success">
              {contrastReport.allPassAA ? 'All 7 Pairs ≥ AA' : 'Review Pairs'}
            </span>
          </div>
          <ul className="space-y-1.5 text-xs">
            {contrastReport.pairs.map((pair) => (
              <li
                key={pair.name}
                className="flex items-center justify-between rounded-lg border border-line bg-surface px-2.5 py-1.5"
              >
                <span className="text-ink-secondary">{pair.name}</span>
                <span className="font-mono font-bold text-ink">
                  {pair.ratio}:1 <span className="text-success">({pair.level})</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] leading-snug text-ink-muted">
            Automated token ratio check only; does not replace full manual WCAG 2.2 AA auditing with screen readers.
          </p>
        </section>

        {/* Persona Presets */}
        <section className="mb-6">
          <div className="mb-2.5 flex items-center gap-2 text-sm font-bold text-ink">
            <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{t('persona.label')}</span>
          </div>
          <div className="grid grid-cols-1 gap-2">
            {PERSONAS.map((p) => {
              const active = settings.persona === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applyPersona(p.id)}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                    active
                      ? 'border-accent bg-accent-soft text-ink font-semibold'
                      : 'border-line bg-surface text-ink hover:bg-elevated'
                  }`}
                >
                  <div>
                    <div className="text-sm font-bold">{t(`persona.${p.id}`)}</div>
                    <div className="text-xs text-ink-muted">{p.desc}</div>
                  </div>
                  {active && <Check className="h-4 w-4 text-accent" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </section>

        {/* Adaptive Explicit Personalization: Custom Profiles & Per-Tool Defaults */}
        <section className="mb-6 space-y-3 rounded-xl border border-line bg-elevated p-4">
          <div className="text-sm font-bold text-ink">
            Custom Saved Profiles &amp; Per-Tool Defaults
          </div>
          <p className="text-[11px] leading-snug text-ink-muted">
            Explicitly user-controlled only. AccessBridge AI never infers medical conditions or disabilities from behavior.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newProfileName.trim()) {
                saveCustomProfile(newProfileName);
                setNewProfileName('');
              }
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={newProfileName}
              onChange={(e) => setNewProfileName(e.target.value)}
              placeholder="Profile name (e.g., Lecture Hall)"
              aria-label="New custom profile name"
              className="touch-target min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 text-xs text-ink"
            />
            <button
              type="submit"
              disabled={!newProfileName.trim()}
              className="touch-target rounded-lg bg-accent px-3 text-xs font-bold text-accent-ink disabled:opacity-45"
            >
              Save
            </button>
          </form>

          {settings.customProfiles.length > 0 && (
            <ul className="space-y-1.5 text-xs">
              {settings.customProfiles.map((cp) => (
                <li
                  key={cp.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => applyCustomProfile(cp.id)}
                    className="min-w-0 flex-1 truncate text-left font-bold text-ink hover:text-accent"
                  >
                    {cp.name}{' '}
                    <span className="font-normal text-ink-muted">
                      ({cp.theme}, {Math.round(cp.fontScale * 100)}%)
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete profile ${cp.name}`}
                    onClick={() => deleteCustomProfile(cp.id)}
                    className="text-danger hover:opacity-80"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
            <label className="space-y-1">
              <span className="font-semibold text-ink-muted">Default OCR Lang</span>
              <select
                value={settings.toolDefaults.ocrDefaultLang}
                onChange={(e) =>
                  updateSettings({
                    toolDefaults: {
                      ...settings.toolDefaults,
                      ocrDefaultLang: e.target.value as any,
                    },
                  })
                }
                className="w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-ink"
              >
                <option value="eng">English</option>
                <option value="hin">Hindi</option>
                <option value="mar">Marathi</option>
                <option value="eng+hin">EN + HI</option>
                <option value="eng+mar">EN + MR</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-ink-muted">Camera Scan Interval</span>
              <select
                value={settings.toolDefaults.cameraIntervalSeconds}
                onChange={(e) =>
                  updateSettings({
                    toolDefaults: {
                      ...settings.toolDefaults,
                      cameraIntervalSeconds: Number(e.target.value) as 2 | 3 | 5,
                    },
                  })
                }
                className="w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-ink"
              >
                <option value={2}>2 sec</option>
                <option value={3}>3 sec</option>
                <option value={5}>5 sec</option>
              </select>
            </label>
          </div>
        </section>

        {/* Themes */}
        <section className="mb-6">
          <h3 className="mb-2.5 text-sm font-bold text-ink">{t('a11y.theme')}</h3>
          <div className="grid grid-cols-2 gap-2.5">
            {THEMES.map((th) => {
              const active = settings.theme === th.id;
              return (
                <button
                  key={th.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTheme(th.id)}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-medium ${
                    active
                      ? 'border-accent bg-accent-soft text-ink font-bold'
                      : 'border-line bg-surface text-ink hover:bg-elevated'
                  }`}
                >
                  <span
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line text-xs font-bold"
                    style={{ backgroundColor: th.swatchBg, color: th.swatchFg }}
                    aria-hidden="true"
                  >
                    A
                  </span>
                  <span className="truncate">{t(`a11y.theme.${th.id}`)}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Sliders */}
        <section className="mb-6 space-y-4">
          <div>
            <div className="mb-1 flex justify-between text-sm font-semibold text-ink">
              <label htmlFor="font-scale-range">{t('a11y.fontScale')}</label>
              <span className="font-mono">{Math.round(settings.fontScale * 100)}%</span>
            </div>
            <input
              id="font-scale-range"
              type="range"
              min={0.85}
              max={1.75}
              step={0.05}
              value={settings.fontScale}
              onChange={(e) => updateSettings({ fontScale: Number(e.target.value) })}
              className="h-2 w-full cursor-pointer accent-accent"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-sm font-semibold text-ink">
              <label htmlFor="line-height-range">{t('a11y.lineHeight')}</label>
              <span className="font-mono">{settings.lineHeight.toFixed(1)}</span>
            </div>
            <input
              id="line-height-range"
              type="range"
              min={1.4}
              max={2.2}
              step={0.1}
              value={settings.lineHeight}
              onChange={(e) => updateSettings({ lineHeight: Number(e.target.value) })}
              className="h-2 w-full cursor-pointer accent-accent"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-sm font-semibold text-ink">
              <label htmlFor="letter-spacing-range">{t('a11y.letterSpacing')}</label>
              <span className="font-mono">{settings.letterSpacing.toFixed(2)}em</span>
            </div>
            <input
              id="letter-spacing-range"
              type="range"
              min={0}
              max={0.12}
              step={0.01}
              value={settings.letterSpacing}
              onChange={(e) => updateSettings({ letterSpacing: Number(e.target.value) })}
              className="h-2 w-full cursor-pointer accent-accent"
            />
          </div>

          <div>
            <label htmlFor="font-family-select" className="mb-1 block text-sm font-semibold text-ink">
              {t('a11y.fontFamily')}
            </label>
            <select
              id="font-family-select"
              value={settings.fontFamily}
              onChange={(e) => setFontFamily(e.target.value as FontFamilyMode)}
              className="touch-target w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink"
            >
              {FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Toggles */}
        <section className="mb-6 space-y-2.5">
          {[
            { key: 'reducedMotion' as const, label: t('a11y.reducedMotion') },
            { key: 'enhancedFocus' as const, label: t('a11y.enhancedFocus') },
            { key: 'readingRuler' as const, label: 'Reading Ruler (Focus Band)' },
            { key: 'autoSpeakOutputs' as const, label: t('a11y.autoSpeak') },
          ].map((item) => (
            <label
              key={item.key}
              className="flex cursor-pointer items-center justify-between rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-semibold text-ink"
            >
              <span>{item.label}</span>
              <input
                type="checkbox"
                checked={settings[item.key]}
                onChange={(e) => updateSettings({ [item.key]: e.target.checked })}
                className="h-5 w-5 accent-accent"
              />
            </label>
          ))}

          {settings.readingRuler && (
            <div className="rounded-xl border border-line bg-elevated p-3">
              <div className="mb-1 flex justify-between text-xs font-bold text-ink">
                <label htmlFor="ruler-height-range">Ruler Band Height</label>
                <span className="font-mono">{settings.readingRulerHeight}px</span>
              </div>
              <input
                id="ruler-height-range"
                type="range"
                min={36}
                max={110}
                step={2}
                value={settings.readingRulerHeight}
                onChange={(e) => updateSettings({ readingRulerHeight: Number(e.target.value) })}
                className="h-2 w-full accent-accent"
              />
            </div>
          )}

          {/* Soft Tint Overlay for Visual Stress / Dyslexia */}
          <div className="rounded-xl border border-line bg-surface p-3.5">
            <div className="mb-2 text-xs font-bold text-ink">Reading Tint Overlay</div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'none', label: 'None', swatch: '#ffffff' },
                  { id: 'cream', label: 'Cream', swatch: '#fff1d6' },
                  { id: 'yellow', label: 'Yellow', swatch: '#fff799' },
                  { id: 'blue', label: 'Sky', swatch: '#bfdbfe' },
                  { id: 'rose', label: 'Rose', swatch: '#fecdd3' },
                ] as { id: ColorTintMode; label: string; swatch: string }[]
              ).map((tint) => {
                const active = settings.colorTint === tint.id;
                return (
                  <button
                    key={tint.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateSettings({ colorTint: tint.id })}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      active
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line bg-elevated text-ink'
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-full border border-black/20"
                      style={{ backgroundColor: tint.swatch }}
                      aria-hidden="true"
                    />
                    {tint.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Custom WCAG Color Contrast Checker */}
        <section className="mb-6">
          <CustomContrastChecker />
        </section>

        {/* Optional Free Gemini API Key (Memory-Only Default / Opt-In sessionStorage) */}
        <section className="mb-6 space-y-3 rounded-xl border border-line bg-elevated p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <KeyRound className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{t('a11y.optionalKey')}</span>
          </div>
          <p className="text-xs leading-relaxed text-ink-muted">
            <strong>Never stored in localStorage.</strong> Kept in memory only by default (cleared on refresh). When entered, only the specific image or document snippet you analyze is sent directly to Google Gemini.
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              value={geminiApiKey}
              onChange={(e) => setGeminiApiKey(e.target.value)}
              placeholder="AIza… (optional, not required)"
              aria-label={t('a11y.optionalKey')}
              autoComplete="off"
              className="touch-target min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-xs font-mono text-ink"
            />
            {geminiApiKey && (
              <button
                type="button"
                onClick={clearGeminiApiKey}
                aria-label={t('a11y.clearKey')}
                className="touch-target inline-flex items-center justify-center rounded-lg border border-line bg-surface px-3 text-danger hover:bg-danger-soft"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
            <input
              type="checkbox"
              checked={settings.persistKeyInSession}
              onChange={(e) => updateSettings({ persistKeyInSession: e.target.checked })}
              className="h-4 w-4 accent-accent"
            />
            <span>Remember for this tab only (sessionStorage)</span>
          </label>
          <div>
            <label htmlFor="gemini-model-select" className="mb-1 block text-xs font-semibold text-ink-muted">
              Optional Gemini Model
            </label>
            <select
              id="gemini-model-select"
              value={settings.geminiModel}
              onChange={(e) => updateSettings({ geminiModel: e.target.value as GeminiModelId })}
              className="touch-target w-full rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink"
            >
              <option value="gemini-2.0-flash">gemini-2.0-flash</option>
              <option value="gemini-2.5-flash">gemini-2.5-flash</option>
            </select>
          </div>
        </section>

        <div className="mt-auto space-y-2">
          <button
            type="button"
            onClick={() => {
              setIsSettingsOpen(false);
              setIsOnboardingOpen(true);
            }}
            className="touch-target inline-flex w-full items-center justify-center gap-2 rounded-xl border border-accent bg-accent-soft px-4 py-2.5 text-sm font-bold text-accent hover:bg-elevated"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>Open Setup Guide</span>
          </button>
          <button
            type="button"
            onClick={resetSettings}
            className="touch-target inline-flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-bold text-ink hover:bg-elevated"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>{t('a11y.reset')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
