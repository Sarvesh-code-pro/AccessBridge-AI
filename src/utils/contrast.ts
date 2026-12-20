import type { ThemeMode } from '../types';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function channelLuminance(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function wcagLevel(ratio: number): 'AAA' | 'AA' | 'AA Large' | 'Fail' {
  if (ratio >= 7) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (ratio >= 3) return 'AA Large';
  return 'Fail';
}

export const THEME_PALETTES: Record<
  ThemeMode,
  {
    bg: string;
    surface: string;
    text: string;
    secondary: string;
    muted: string;
    accent: string;
    accentInk: string;
    success: string;
    successSoft: string;
    warning: string;
    warningSoft: string;
    danger: string;
    dangerSoft: string;
  }
> = {
  light: {
    bg: '#f5f7fb',
    surface: '#ffffff',
    text: '#0f172a',
    secondary: '#334155',
    muted: '#475569',
    accent: '#1d4ed8',
    accentInk: '#ffffff',
    success: '#0f766e',
    successSoft: '#ccfbf1',
    warning: '#9a3412',
    warningSoft: '#ffedd5',
    danger: '#b91c1c',
    dangerSoft: '#fee2e2',
  },
  dark: {
    bg: '#0b1120',
    surface: '#11192c',
    text: '#f8fafc',
    secondary: '#e2e8f0',
    muted: '#cbd5e1',
    accent: '#60a5fa',
    accentInk: '#0b1120',
    success: '#5eead4',
    successSoft: '#134e4a',
    warning: '#fdba74',
    warningSoft: '#431407',
    danger: '#fca5a5',
    dangerSoft: '#450a0a',
  },
  'hc-yellow': {
    bg: '#000000',
    surface: '#0a0a0a',
    text: '#ffe600',
    secondary: '#fff066',
    muted: '#ffe600',
    accent: '#ffe600',
    accentInk: '#000000',
    success: '#7dff7d',
    successSoft: '#002b00',
    warning: '#ffb700',
    warningSoft: '#2b1e00',
    danger: '#ff7070',
    dangerSoft: '#2b0000',
  },
  'hc-white': {
    bg: '#000000',
    surface: '#000000',
    text: '#ffffff',
    secondary: '#f1f5f9',
    muted: '#e2e8f0',
    accent: '#ffffff',
    accentInk: '#000000',
    success: '#7dffb3',
    successSoft: '#002914',
    warning: '#ffd966',
    warningSoft: '#2b2000',
    danger: '#ff9999',
    dangerSoft: '#2b0000',
  },
};

export interface ContrastPairResult {
  name: string;
  fg: string;
  bg: string;
  ratio: number;
  level: 'AAA' | 'AA' | 'AA Large' | 'Fail';
}

export function getThemeContrastReport(theme: ThemeMode) {
  const p = THEME_PALETTES[theme];
  const pairs: ContrastPairResult[] = [
    { name: 'Body / Surface', fg: p.text, bg: p.surface, ratio: contrastRatio(p.text, p.surface), level: wcagLevel(contrastRatio(p.text, p.surface)) },
    { name: 'Secondary / Surface', fg: p.secondary, bg: p.surface, ratio: contrastRatio(p.secondary, p.surface), level: wcagLevel(contrastRatio(p.secondary, p.surface)) },
    { name: 'Muted / Surface', fg: p.muted, bg: p.surface, ratio: contrastRatio(p.muted, p.surface), level: wcagLevel(contrastRatio(p.muted, p.surface)) },
    { name: 'Primary Button', fg: p.accentInk, bg: p.accent, ratio: contrastRatio(p.accentInk, p.accent), level: wcagLevel(contrastRatio(p.accentInk, p.accent)) },
    { name: 'Success Badge', fg: p.success, bg: p.successSoft, ratio: contrastRatio(p.success, p.successSoft), level: wcagLevel(contrastRatio(p.success, p.successSoft)) },
    { name: 'Warning Badge', fg: p.warning, bg: p.warningSoft, ratio: contrastRatio(p.warning, p.warningSoft), level: wcagLevel(contrastRatio(p.warning, p.warningSoft)) },
    { name: 'Danger Badge', fg: p.danger, bg: p.dangerSoft, ratio: contrastRatio(p.danger, p.dangerSoft), level: wcagLevel(contrastRatio(p.danger, p.dangerSoft)) },
  ];

  const allPassAA = pairs.every((pair) => pair.ratio >= 4.5);
  return {
    bodyRatio: pairs[0].ratio,
    bodyLevel: pairs[0].level,
    accentRatio: pairs[3].ratio,
    accentLevel: pairs[3].level,
    pairs,
    allPassAA,
  };
}
