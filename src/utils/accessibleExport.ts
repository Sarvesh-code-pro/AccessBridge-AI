import type { CaptionCue, LanguageCode } from '../types';
import { formatShortTime } from './subtitleFormat';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildHtmlShell(
  title: string,
  lang: LanguageCode,
  sourceNote: string,
  bodyHtml: string
): string {
  const safeTitle = escapeHtml(title || 'Accessible Document');
  const safeSource = escapeHtml(sourceNote);
  const generatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle} — AccessBridge AI Export</title>
  <style>
    :root { color-scheme: light dark; }
    body {
      font-family: 'Atkinson Hyperlegible', 'Noto Sans Devanagari', system-ui, -apple-system, sans-serif;
      line-height: 1.75;
      max-width: 72ch;
      margin: 0 auto;
      padding: 2rem 1.25rem;
      color: #0f172a;
      background: #ffffff;
    }
    @media (prefers-color-scheme: dark) {
      body { color: #f8fafc; background: #0b1120; }
      header, footer { border-color: #334155 !important; }
      .meta { color: #cbd5e1 !important; }
      .cue-time { color: #93c5fd !important; }
      .summary-box { background: #1e293b !important; border-color: #60a5fa !important; }
    }
    .skip-link {
      position: fixed; top: -100px; left: 1rem;
      background: #1d4ed8; color: #fff; padding: 0.6rem 1rem; border-radius: 0.4rem;
      font-weight: 700; text-decoration: none;
    }
    .skip-link:focus { top: 1rem; }
    header { border-bottom: 2px solid #cbd5e1; padding-bottom: 1rem; margin-bottom: 1.75rem; }
    h1 { font-size: 1.85rem; line-height: 1.25; margin: 0 0 0.4rem; }
    h2 { font-size: 1.3rem; margin: 1.8rem 0 0.6rem; }
    p { margin: 0 0 1rem; }
    .meta { font-size: 0.875rem; color: #475569; margin: 0; }
    .summary-box {
      background: #eef2ff; border-left: 4px solid #1d4ed8;
      padding: 1rem 1.25rem; border-radius: 0.5rem; margin-bottom: 1.5rem;
    }
    .cue-list { list-style: none; padding: 0; margin: 0; }
    .cue-list li { padding: 0.6rem 0; border-bottom: 1px solid #cbd5e1; }
    .cue-time { font-family: ui-monospace, monospace; font-weight: 700; color: #1d4ed8; margin-right: 0.6rem; }
    footer {
      border-top: 1px solid #cbd5e1; margin-top: 2.5rem; padding-top: 1rem;
      font-size: 0.8rem; color: #64748b;
    }
    @media print {
      .skip-link { display: none; }
      body { max-width: none; padding: 0.5in; color: #000 !important; background: #fff !important; }
    }
  </style>
</head>
<body>
  <a href="#main-content" class="skip-link">Skip to main content</a>
  <header>
    <h1>${safeTitle}</h1>
    <p class="meta">Source: ${safeSource} • Exported ${generatedAt} UTC via AccessBridge AI</p>
  </header>
  <main id="main-content">
    ${bodyHtml}
  </main>
  <footer>
    <p>Generated locally as structured, semantic HTML5 for screen readers, browsers, and print.</p>
  </footer>
</body>
</html>`;
}

function isLikelyHeading(paragraph: string): boolean {
  const trimmed = paragraph.trim();
  if (trimmed.length < 3 || trimmed.length > 90) return false;
  if (/[.!?।]$/.test(trimmed)) return false;
  if (trimmed.includes('\n')) return false;
  return true;
}

export function buildAccessibleDocumentHtml(options: {
  title: string;
  text: string;
  lang: LanguageCode;
  sourceNote: string;
  summaryBullets?: string[];
}): string {
  const blocks = options.text
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const summaryHtml =
    options.summaryBullets && options.summaryBullets.length > 0
      ? `<section class="summary-box" aria-labelledby="summary-heading">
  <h2 id="summary-heading" style="margin-top:0">Key Summary Points</h2>
  <ul>${options.summaryBullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>
</section>`
      : '';

  const contentHtml = blocks
    .map((block) => {
      if (isLikelyHeading(block)) {
        return `<h2>${escapeHtml(block)}</h2>`;
      }
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      const isBulletList = lines.length >= 2 && lines.every((l) => /^([-•*]|\d+[.)])\s+/.test(l));
      if (isBulletList) {
        return `<ul>${lines
          .map((l) => `<li>${escapeHtml(l.replace(/^([-•*]|\d+[.)])\s+/, ''))}</li>`)
          .join('')}</ul>`;
      }
      return `<p>${lines.map(escapeHtml).join('<br />')}</p>`;
    })
    .join('\n');

  return buildHtmlShell(options.title, options.lang, options.sourceNote, `${summaryHtml}\n<article>${contentHtml}</article>`);
}

export function buildAccessibleTranscriptHtml(options: {
  title: string;
  cues: CaptionCue[];
  lang: LanguageCode;
  sourceNote: string;
}): string {
  const items = options.cues
    .map(
      (cue) =>
        `<li><span class="cue-time">[${formatShortTime(cue.start)} – ${formatShortTime(
          cue.end
        )}]</span><span>${cue.bookmarked ? '★ ' : ''}${escapeHtml(cue.text)}</span></li>`
    )
    .join('\n');

  const body = `<article><h2>Timestamped Transcript (${options.cues.length} segments)</h2><ol class="cue-list">${items}</ol></article>`;
  return buildHtmlShell(options.title, options.lang, options.sourceNote, body);
}
