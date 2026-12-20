import type { CaptionCue } from '../types';

function pad(n: number, size = 2): string {
  return String(Math.floor(Math.max(0, n))).padStart(size, '0');
}

export function formatTimestamp(seconds: number, separator: '.' | ',' = '.'): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.floor((safe - Math.floor(safe)) * 1000);
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}${separator}${pad(ms, 3)}`;
}

export function formatShortTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${pad(mins)}:${pad(secs)}`;
}

export function cuesToVtt(cues: CaptionCue[]): string {
  const body = cues
    .map((c, idx) => {
      const start = formatTimestamp(c.start, '.');
      const end = formatTimestamp(Math.max(c.end, c.start + 0.5), '.');
      return `${idx + 1}\n${start} --> ${end}\n${c.text.trim()}`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${body}\n`;
}

export function cuesToSrt(cues: CaptionCue[]): string {
  return (
    cues
      .map((c, idx) => {
        const start = formatTimestamp(c.start, ',');
        const end = formatTimestamp(Math.max(c.end, c.start + 0.5), ',');
        return `${idx + 1}\n${start} --> ${end}\n${c.text.trim()}`;
      })
      .join('\n\n') + '\n'
  );
}

export function cuesToPlainText(cues: CaptionCue[]): string {
  return cues
    .map((c) => `[${formatShortTime(c.start)}] ${c.bookmarked ? '★ ' : ''}${c.text.trim()}`)
    .join('\n');
}

function parseTimestamp(str: string): number {
  const cleaned = str.trim().replace(',', '.');
  const parts = cleaned.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return Number(cleaned) || 0;
}

export function parseSubtitles(content: string): CaptionCue[] {
  const normalized = content.replace(/\r\n/g, '\n').replace(/^WEBVTT[^\n]*\n+/i, '').trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const cues: CaptionCue[] = [];

  blocks.forEach((block, index) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return;

    const timeLineIndex = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIndex === -1) return;

    const [startRaw, endRaw] = lines[timeLineIndex].split('-->');
    if (!startRaw || !endRaw) return;
    const text = lines.slice(timeLineIndex + 1).join(' ').replace(/<[^>]+>/g, '').trim();
    if (!text) return;

    const start = parseTimestamp(startRaw);
    const endToken = endRaw.trim().split(/\s+/)[0];
    const end = parseTimestamp(endToken);

    cues.push({
      id: `cue-${index}-${Date.now()}`,
      start,
      end: Math.max(end, start + 0.5),
      text,
    });
  });

  return cues;
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
