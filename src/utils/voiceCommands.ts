import type { LanguageCode, ThemeMode, ToolId } from '../types';

export type VoiceAction =
  | { type: 'navigate'; tool: ToolId; label: string }
  | { type: 'theme'; theme: ThemeMode; label: string }
  | { type: 'font-scale'; delta: number; label: string }
  | { type: 'language'; language: LanguageCode; label: string }
  | { type: 'tts-stop'; label: string }
  | { type: 'tts-pause'; label: string }
  | { type: 'tts-resume'; label: string }
  | { type: 'open-a11y'; label: string }
  | { type: 'open-shortcuts'; label: string }
  | { type: 'start-demo'; label: string };

interface CommandRule {
  patterns: string[];
  action: VoiceAction;
}

const COMMAND_RULES: CommandRule[] = [
  // Navigation
  {
    patterns: ['bridge agent', 'agent', 'workflow', 'orchestrate', 'एजेंट', 'ब्रिज एजेंट', 'एजंट'],
    action: { type: 'navigate', tool: 'agent', label: 'Bridge Agent' },
  },
  {
    patterns: ['auditor', 'html audit', 'axe', 'audit html', 'ऑडिटर', 'ऑडिट'],
    action: { type: 'navigate', tool: 'auditor', label: 'HTML Accessibility Auditor' },
  },
  {
    patterns: ['home', 'workspace', 'dashboard', 'hub', 'होम', 'वर्कस्पेस', 'मुख्यपृष्ठ', 'मुख्य'],
    action: { type: 'navigate', tool: 'workspace', label: 'Unified Workspace' },
  },
  {
    patterns: ['camera', 'camera assist', 'webcam', 'take photo', 'कैमरा', 'कॅमेरा'],
    action: { type: 'navigate', tool: 'camera', label: 'Camera Assist' },
  },
  {
    patterns: ['live caption', 'captions', 'microphone', 'subtitle', 'कैप्शन', 'लाइव कैप्शन', 'मथळे', 'कॅप्शन'],
    action: { type: 'navigate', tool: 'captions', label: 'Live Captions' },
  },
  {
    patterns: ['text to speech', 'read aloud', 'tts', 'speech studio', 'बोलकर सुनाओ', 'वाचून दाखव', 'स्पीच'],
    action: { type: 'navigate', tool: 'tts', label: 'Text-to-Speech' },
  },
  {
    patterns: ['image description', 'describe image', 'image ai', 'vision', 'छवि वर्णन', 'इमेज वर्णन', 'प्रतिमा वर्णन', 'इमेज'],
    action: { type: 'navigate', tool: 'image-ai', label: 'AI Image Descriptions' },
  },
  {
    patterns: ['ocr', 'scan', 'scanner', 'extract text', 'स्कैन', 'स्कॅन', 'टेक्स्ट निकालो', 'मजकूर काढा'],
    action: { type: 'navigate', tool: 'ocr', label: 'OCR Scanner' },
  },
  {
    patterns: ['document', 'pdf', 'reader', 'read document', 'दस्तावेज', 'पीडीएफ', 'रीडर', 'दस्तऐवज'],
    action: { type: 'navigate', tool: 'reader', label: 'Document Reader' },
  },
  {
    patterns: ['video', 'transcribe', 'वीडियो', 'व्हिडिओ', 'विडिओ'],
    action: { type: 'navigate', tool: 'video', label: 'Video Accessibility' },
  },
  // Themes
  {
    patterns: ['high contrast', 'yellow contrast', 'contrast mode', 'हाई कॉन्ट्रास्ट', 'उच्च कॉन्ट्रास्ट', 'अधिक कॉन्ट्रास्ट'],
    action: { type: 'theme', theme: 'hc-yellow', label: 'High Contrast (Yellow/Black)' },
  },
  {
    patterns: ['white contrast', 'black and white', 'श्वेत कॉन्ट्रास्ट'],
    action: { type: 'theme', theme: 'hc-white', label: 'High Contrast (White/Black)' },
  },
  {
    patterns: ['dark mode', 'night mode', 'डार्क मोड', 'गडद मोड'],
    action: { type: 'theme', theme: 'dark', label: 'Midnight Dark Theme' },
  },
  {
    patterns: ['light mode', 'day mode', 'normal mode', 'लाइट मोड', 'हलका मोड'],
    action: { type: 'theme', theme: 'light', label: 'Daylight Light Theme' },
  },
  // Font size
  {
    patterns: ['bigger text', 'increase font', 'larger text', 'zoom in', 'बड़ा टेक्स्ट', 'फॉन्ट बढ़ाओ', 'मोठा मजकूर'],
    action: { type: 'font-scale', delta: 0.15, label: 'Increase Font Size' },
  },
  {
    patterns: ['smaller text', 'decrease font', 'zoom out', 'छोटा टेक्स्ट', 'फॉन्ट घटाओ', 'लहान मजकूर'],
    action: { type: 'font-scale', delta: -0.15, label: 'Decrease Font Size' },
  },
  // Language
  {
    patterns: ['switch to hindi', 'hindi mode', 'हिंदी', 'हिन्दी'],
    action: { type: 'language', language: 'hi', label: 'Language: Hindi' },
  },
  {
    patterns: ['switch to marathi', 'marathi mode', 'मराठी'],
    action: { type: 'language', language: 'mr', label: 'Language: Marathi' },
  },
  {
    patterns: ['switch to english', 'english mode', 'अंग्रेजी', 'इंग्रजी'],
    action: { type: 'language', language: 'en', label: 'Language: English' },
  },
  // Speech control
  {
    patterns: ['stop speaking', 'stop reading', 'quiet', 'silence', 'रोको', 'बंद करो', 'थांबवा', 'बंद करा'],
    action: { type: 'tts-stop', label: 'Stop Speech' },
  },
  {
    patterns: ['pause speaking', 'pause reading', 'पॉज़', 'विराम'],
    action: { type: 'tts-pause', label: 'Pause Speech' },
  },
  {
    patterns: ['resume speaking', 'continue reading', 'जारी रखो', 'पुढे सुरू करा'],
    action: { type: 'tts-resume', label: 'Resume Speech' },
  },
  // Panels & Demo
  {
    patterns: ['accessibility settings', 'open settings', 'settings', 'सेटिंग्स', 'सेटिंग्ज'],
    action: { type: 'open-a11y', label: 'Open Accessibility Controls' },
  },
  {
    patterns: ['shortcuts', 'keyboard help', 'help', 'शॉर्टकट', 'मदद', 'मदत'],
    action: { type: 'open-shortcuts', label: 'Keyboard Shortcuts' },
  },
  {
    patterns: ['start demo', 'guided demo', 'demo mode', 'डेमो'],
    action: { type: 'start-demo', label: 'Guided Demo Mode' },
  },
];

export function matchVoiceCommand(transcript: string): VoiceAction | null {
  const normalized = transcript.toLowerCase().trim();
  if (!normalized) return null;

  for (const rule of COMMAND_RULES) {
    for (const pattern of rule.patterns) {
      if (normalized.includes(pattern.toLowerCase())) {
        return rule.action;
      }
    }
  }
  return null;
}

export const SAMPLE_VOICE_COMMANDS: { phrase: string; meaning: string }[] = [
  { phrase: 'Open captions', meaning: 'Go to Live Captions' },
  { phrase: 'Open reader / Open PDF', meaning: 'Go to Document Reader' },
  { phrase: 'Open scanner / OCR', meaning: 'Go to OCR Scanner' },
  { phrase: 'High contrast', meaning: 'Enable Yellow/Black AAA theme' },
  { phrase: 'Bigger text / Smaller text', meaning: 'Adjust global font scale' },
  { phrase: 'Switch to Hindi / Marathi', meaning: 'Change app language' },
  { phrase: 'Stop speaking', meaning: 'Stop Text-to-Speech output' },
  { phrase: 'Start demo', meaning: 'Launch guided evaluator tour' },
];
