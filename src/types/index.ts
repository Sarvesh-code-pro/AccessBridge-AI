export type ToolId =
  | 'agent'
  | 'workspace'
  | 'camera'
  | 'captions'
  | 'tts'
  | 'image-ai'
  | 'ocr'
  | 'reader'
  | 'video'
  | 'auditor';

export type LanguageCode = 'en' | 'hi' | 'mr';

export type ThemeMode = 'light' | 'dark' | 'hc-yellow' | 'hc-white';

export type FontFamilyMode = 'atkinson' | 'inter' | 'dyslexic' | 'mono';

export type PersonaPreset =
  | 'standard'
  | 'low-vision'
  | 'screen-reader'
  | 'deaf'
  | 'dyslexia';

export type ColorTintMode = 'none' | 'cream' | 'yellow' | 'blue' | 'rose';

export type GeminiModelId = 'gemini-2.0-flash' | 'gemini-2.5-flash';

export interface PerToolDefaults {
  ocrFilterNoise: boolean;
  ocrDefaultLang: 'eng' | 'hin' | 'mar' | 'eng+hin' | 'eng+mar';
  readerBionicDefault: boolean;
  readerWidthDefault: 'narrow' | 'comfortable' | 'wide';
  videoCaptionLangDefault: LanguageCode;
  cameraIntervalSeconds: 2 | 3 | 5;
}

export interface CustomProfile {
  id: string;
  name: string;
  createdAt: number;
  theme: ThemeMode;
  fontScale: number;
  lineHeight: number;
  letterSpacing: number;
  fontFamily: FontFamilyMode;
  reducedMotion: boolean;
  enhancedFocus: boolean;
  readingRuler: boolean;
  readingRulerHeight: number;
  colorTint: ColorTintMode;
  language: LanguageCode;
  autoSpeakOutputs: boolean;
}

export interface AccessibilitySettings {
  theme: ThemeMode;
  fontScale: number; // 0.85 to 1.75
  lineHeight: number; // 1.4 to 2.2
  letterSpacing: number; // 0 to 0.12 em
  fontFamily: FontFamilyMode;
  reducedMotion: boolean;
  enhancedFocus: boolean;
  readingRuler: boolean;
  readingRulerHeight: number; // 36 to 110 px
  colorTint: ColorTintMode;
  language: LanguageCode;
  persona: PersonaPreset;
  autoSpeakOutputs: boolean;
  geminiModel: GeminiModelId;
  persistKeyInSession: boolean; // opt-in sessionStorage only (never localStorage)
  onboardingCompleted: boolean;
  toolDefaults: PerToolDefaults;
  customProfiles: CustomProfile[];
}

export type ContentKind = 'document' | 'image' | 'video' | 'audio' | 'subtitle' | 'text' | 'html' | 'unknown';

export interface SharedPayload {
  id: string;
  source: 'upload' | 'demo' | 'handoff' | 'camera' | 'agent';
  sourceTool?: ToolId;
  fileName: string;
  mimeType: string;
  kind: ContentKind;
  file?: File;
  objectUrl?: string;
  text?: string;
  createdAt: number;
  label?: string;
}

export interface RecentItem {
  id: string;
  fileName: string;
  kind: ContentKind;
  tool: ToolId;
  source: 'upload' | 'demo' | 'handoff' | 'camera' | 'agent';
  timestamp: number;
  summary?: string;
}

export interface CaptionCue {
  id: string;
  start: number; // seconds
  end: number; // seconds
  text: string;
  bookmarked?: boolean;
}

export interface SpeechState {
  status: 'idle' | 'speaking' | 'paused';
  text: string;
  title: string;
  sentences: string[];
  currentIndex: number;
  rate: number;
  pitch: number;
  voiceURI: string;
}

export interface RouteRecommendation {
  tool: ToolId;
  score: number;
  reasonKey: string;
  primary?: boolean;
}

export interface FileInspection {
  kind: ContentKind;
  fileName: string;
  sizeBytes: number;
  sizeLabel: string;
  mimeType: string;
  extension: string;
  recommendations: RouteRecommendation[];
}

export interface DetectedObject {
  label: string;
  score: number;
  box: {
    xmin: number;
    ymin: number;
    xmax: number;
    ymax: number;
  };
  position: 'left' | 'center' | 'right';
}
