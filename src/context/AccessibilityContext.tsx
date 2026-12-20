import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AccessibilitySettings,
  CustomProfile,
  FontFamilyMode,
  LanguageCode,
  PersonaPreset,
  ThemeMode,
} from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { getThemeContrastReport } from '../utils/contrast';

const STORAGE_KEY = 'accessbridge_a11y_settings_v2';
const LEGACY_STORAGE_KEY = 'accessbridge_a11y_settings_v1';
const SESSION_API_KEY = 'accessbridge_optional_gemini_key_session';

const DEFAULT_SETTINGS: AccessibilitySettings = {
  theme: 'light',
  fontScale: 1,
  lineHeight: 1.6,
  letterSpacing: 0,
  fontFamily: 'atkinson',
  reducedMotion:
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  enhancedFocus: false,
  readingRuler: false,
  readingRulerHeight: 58,
  colorTint: 'none',
  language: 'en',
  persona: 'standard',
  autoSpeakOutputs: false,
  geminiModel: 'gemini-2.0-flash',
  persistKeyInSession: false,
  onboardingCompleted: false,
  toolDefaults: {
    ocrFilterNoise: true,
    ocrDefaultLang: 'eng',
    readerBionicDefault: false,
    readerWidthDefault: 'comfortable',
    videoCaptionLangDefault: 'en',
    cameraIntervalSeconds: 3,
  },
  customProfiles: [],
};

const PERSONA_CONFIGS: Record<PersonaPreset, Partial<AccessibilitySettings>> = {
  standard: {
    theme: 'light',
    fontScale: 1,
    lineHeight: 1.6,
    letterSpacing: 0,
    fontFamily: 'atkinson',
    enhancedFocus: false,
    readingRuler: false,
    colorTint: 'none',
    autoSpeakOutputs: false,
  },
  'low-vision': {
    theme: 'hc-yellow',
    fontScale: 1.35,
    lineHeight: 1.8,
    letterSpacing: 0.03,
    fontFamily: 'atkinson',
    enhancedFocus: true,
    autoSpeakOutputs: false,
  },
  'screen-reader': {
    theme: 'hc-white',
    fontScale: 1.15,
    lineHeight: 1.7,
    letterSpacing: 0.02,
    fontFamily: 'atkinson',
    enhancedFocus: true,
    autoSpeakOutputs: true,
    reducedMotion: true,
  },
  deaf: {
    theme: 'dark',
    fontScale: 1.1,
    lineHeight: 1.7,
    letterSpacing: 0.01,
    fontFamily: 'inter',
    enhancedFocus: true,
    autoSpeakOutputs: false,
  },
  dyslexia: {
    theme: 'light',
    fontScale: 1.2,
    lineHeight: 1.95,
    letterSpacing: 0.05,
    fontFamily: 'dyslexic',
    enhancedFocus: true,
    readingRuler: true,
    colorTint: 'cream',
    reducedMotion: true,
    autoSpeakOutputs: false,
  },
};

function sanitizePersistedSettings(raw: any): AccessibilitySettings {
  const merged = {
    ...DEFAULT_SETTINGS,
    ...(raw && typeof raw === 'object' ? raw : {}),
    toolDefaults: {
      ...DEFAULT_SETTINGS.toolDefaults,
      ...(raw?.toolDefaults && typeof raw.toolDefaults === 'object' ? raw.toolDefaults : {}),
    },
    customProfiles: Array.isArray(raw?.customProfiles) ? raw.customProfiles : [],
  };
  // Never persist any API key in localStorage
  delete (merged as any).optionalGeminiKey;
  return merged;
}

interface AccessibilityContextValue {
  settings: AccessibilitySettings;
  updateSettings: (patch: Partial<AccessibilitySettings>) => void;
  applyPersona: (persona: PersonaPreset) => void;
  saveCustomProfile: (name: string) => void;
  applyCustomProfile: (id: string) => void;
  deleteCustomProfile: (id: string) => void;
  resetSettings: () => void;
  setTheme: (theme: ThemeMode) => void;
  setLanguage: (language: LanguageCode) => void;
  setFontFamily: (font: FontFamilyMode) => void;
  // Runtime-only API key (memory default, opt-in sessionStorage for current tab ONLY)
  geminiApiKey: string;
  setGeminiApiKey: (key: string) => void;
  clearGeminiApiKey: () => void;
  t: (key: string) => string;
  contrastReport: ReturnType<typeof getThemeContrastReport>;
  announcement: string;
  announce: (message: string) => void;
  isSettingsOpen: boolean;
  setIsSettingsOpen: (open: boolean) => void;
  isShortcutsOpen: boolean;
  setIsShortcutsOpen: (open: boolean) => void;
  isCommandPaletteOpen: boolean;
  setIsCommandPaletteOpen: (open: boolean) => void;
  isOnboardingOpen: boolean;
  setIsOnboardingOpen: (open: boolean) => void;
  completeOnboarding: () => void;
}

const AccessibilityContext = createContext<AccessibilityContextValue | null>(null);

export const AccessibilityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AccessibilitySettings>(() => {
    try {
      // Purge legacy v1 record that may have contained a plaintext API key
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
        const migrated = sanitizePersistedSettings(JSON.parse(legacyRaw));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return sanitizePersistedSettings(JSON.parse(saved));
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SETTINGS;
  });

  // Separate runtime-only state for optional API key (never written to localStorage)
  const [geminiApiKey, setGeminiApiKeyState] = useState<string>(() => {
    try {
      return sessionStorage.getItem(SESSION_API_KEY) || '';
    } catch {
      return '';
    }
  });

  const [announcement, setAnnouncement] = useState('');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(
    () => !settings.onboardingCompleted
  );

  useEffect(() => {
    try {
      const safeToStore = sanitizePersistedSettings(settings);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(safeToStore));
    } catch {
      // ignore storage errors
    }

    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);
    root.setAttribute('data-font-family', settings.fontFamily);
    root.setAttribute('data-reduced-motion', String(settings.reducedMotion));
    root.setAttribute('data-enhanced-focus', String(settings.enhancedFocus));
    root.setAttribute('lang', settings.language);
    root.style.setProperty('--a11y-font-scale', String(settings.fontScale));
    root.style.setProperty('--a11y-line-height', String(settings.lineHeight));
    root.style.setProperty('--a11y-letter-spacing', `${settings.letterSpacing}em`);
  }, [settings]);

  // Synchronize opt-in sessionStorage key storage
  useEffect(() => {
    try {
      if (settings.persistKeyInSession && geminiApiKey.trim()) {
        sessionStorage.setItem(SESSION_API_KEY, geminiApiKey.trim());
      } else {
        sessionStorage.removeItem(SESSION_API_KEY);
      }
    } catch {
      // ignore sessionStorage errors
    }
  }, [settings.persistKeyInSession, geminiApiKey]);

  const setGeminiApiKey = useCallback((key: string) => {
    setGeminiApiKeyState(key);
  }, []);

  const clearGeminiApiKey = useCallback(() => {
    setGeminiApiKeyState('');
    try {
      sessionStorage.removeItem(SESSION_API_KEY);
    } catch {
      // ignore
    }
  }, []);

  const announce = useCallback((message: string) => {
    setAnnouncement('');
    requestAnimationFrame(() => {
      setAnnouncement(message);
    });
  }, []);

  const updateSettings = useCallback((patch: Partial<AccessibilitySettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const applyPersona = useCallback(
    (persona: PersonaPreset) => {
      const preset = PERSONA_CONFIGS[persona];
      setSettings((prev) => ({ ...prev, ...preset, persona }));
      announce(`Applied accessibility profile: ${persona.replace('-', ' ')}`);
    },
    [announce]
  );

  const saveCustomProfile = useCallback(
    (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      setSettings((prev) => {
        const profile: CustomProfile = {
          id: `prof-${Date.now()}`,
          name: clean.slice(0, 40),
          createdAt: Date.now(),
          theme: prev.theme,
          fontScale: prev.fontScale,
          lineHeight: prev.lineHeight,
          letterSpacing: prev.letterSpacing,
          fontFamily: prev.fontFamily,
          reducedMotion: prev.reducedMotion,
          enhancedFocus: prev.enhancedFocus,
          readingRuler: prev.readingRuler,
          readingRulerHeight: prev.readingRulerHeight,
          colorTint: prev.colorTint,
          language: prev.language,
          autoSpeakOutputs: prev.autoSpeakOutputs,
        };
        return { ...prev, customProfiles: [profile, ...prev.customProfiles].slice(0, 8) };
      });
      announce(`Saved custom profile ${clean}`);
    },
    [announce]
  );

  const applyCustomProfile = useCallback(
    (id: string) => {
      setSettings((prev) => {
        const found = prev.customProfiles.find((p) => p.id === id);
        if (!found) return prev;
        return {
          ...prev,
          theme: found.theme,
          fontScale: found.fontScale,
          lineHeight: found.lineHeight,
          letterSpacing: found.letterSpacing,
          fontFamily: found.fontFamily,
          reducedMotion: found.reducedMotion,
          enhancedFocus: found.enhancedFocus,
          readingRuler: found.readingRuler,
          readingRulerHeight: found.readingRulerHeight,
          colorTint: found.colorTint,
          language: found.language,
          autoSpeakOutputs: found.autoSpeakOutputs,
        };
      });
      announce('Applied custom profile.');
    },
    [announce]
  );

  const deleteCustomProfile = useCallback((id: string) => {
    setSettings((prev) => ({
      ...prev,
      customProfiles: prev.customProfiles.filter((p) => p.id !== id),
    }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings({ ...DEFAULT_SETTINGS, onboardingCompleted: true });
    announce('Accessibility settings reset to defaults.');
  }, [announce]);

  const completeOnboarding = useCallback(() => {
    setSettings((prev) => ({ ...prev, onboardingCompleted: true }));
    setIsOnboardingOpen(false);
    announce('Preferences applied. Welcome to AccessBridge AI.');
  }, [announce]);

  const setTheme = useCallback(
    (theme: ThemeMode) => {
      updateSettings({ theme });
      announce(`Theme changed to ${theme}`);
    },
    [updateSettings, announce]
  );

  const setLanguage = useCallback(
    (language: LanguageCode) => {
      updateSettings({ language });
      const labels: Record<LanguageCode, string> = {
        en: 'English',
        hi: 'Hindi',
        mr: 'Marathi',
      };
      announce(`Language changed to ${labels[language]}`);
    },
    [updateSettings, announce]
  );

  const setFontFamily = useCallback(
    (fontFamily: FontFamilyMode) => {
      updateSettings({ fontFamily });
    },
    [updateSettings]
  );

  const t = useCallback(
    (key: string): string => {
      return TRANSLATIONS[settings.language]?.[key] ?? TRANSLATIONS.en[key] ?? key;
    },
    [settings.language]
  );

  const contrastReport = useMemo(() => getThemeContrastReport(settings.theme), [settings.theme]);

  const value = useMemo<AccessibilityContextValue>(
    () => ({
      settings,
      updateSettings,
      applyPersona,
      saveCustomProfile,
      applyCustomProfile,
      deleteCustomProfile,
      resetSettings,
      setTheme,
      setLanguage,
      setFontFamily,
      geminiApiKey,
      setGeminiApiKey,
      clearGeminiApiKey,
      t,
      contrastReport,
      announcement,
      announce,
      isSettingsOpen,
      setIsSettingsOpen,
      isShortcutsOpen,
      setIsShortcutsOpen,
      isCommandPaletteOpen,
      setIsCommandPaletteOpen,
      isOnboardingOpen,
      setIsOnboardingOpen,
      completeOnboarding,
    }),
    [
      settings,
      updateSettings,
      applyPersona,
      saveCustomProfile,
      applyCustomProfile,
      deleteCustomProfile,
      resetSettings,
      setTheme,
      setLanguage,
      setFontFamily,
      geminiApiKey,
      setGeminiApiKey,
      clearGeminiApiKey,
      t,
      contrastReport,
      announcement,
      announce,
      isSettingsOpen,
      isShortcutsOpen,
      isCommandPaletteOpen,
      isOnboardingOpen,
      completeOnboarding,
    ]
  );

  return <AccessibilityContext.Provider value={value}>{children}</AccessibilityContext.Provider>;
};

export function useAccessibility(): AccessibilityContextValue {
  const ctx = useContext(AccessibilityContext);
  if (!ctx) throw new Error('useAccessibility must be used inside AccessibilityProvider');
  return ctx;
}
