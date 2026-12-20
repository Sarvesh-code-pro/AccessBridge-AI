import React, { useMemo, useState } from 'react';
import { CheckCircle2, Palette, ShieldCheck, XCircle } from 'lucide-react';
import { contrastRatio, wcagLevel } from '../utils/contrast';

const PRESETS = [
  { label: 'White / Navy', fg: '#0f172a', bg: '#ffffff' },
  { label: 'Yellow / Black', fg: '#ffe600', bg: '#000000' },
  { label: 'Low Contrast', fg: '#94a3b8', bg: '#e2e8f0' },
];

export const CustomContrastChecker: React.FC = () => {
  const [fg, setFg] = useState('#0f172a');
  const [bg, setBg] = useState('#ffffff');

  const ratio = useMemo(() => {
    try {
      return contrastRatio(fg, bg);
    } catch {
      return 1;
    }
  }, [fg, bg]);

  const level = wcagLevel(ratio);
  const aaPass = ratio >= 4.5;
  const aaaPass = ratio >= 7;

  return (
    <div className="space-y-3 rounded-xl border border-line bg-elevated p-4">
      <div className="flex items-center gap-2 text-sm font-bold text-ink">
        <Palette className="h-4 w-4 text-accent" aria-hidden="true" />
        <span>Custom WCAG Color Checker</span>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <label className="space-y-1">
          <span className="font-semibold text-ink-muted">Text Color</span>
          <div className="flex items-center gap-2 rounded-lg border border-line bg-surface p-1.5">
            <input
              type="color"
              value={fg}
              onChange={(e) => setFg(e.target.value)}
              aria-label="Foreground text color"
              className="h-7 w-8 cursor-pointer rounded border-0 bg-transparent"
            />
            <span className="font-mono font-bold text-ink">{fg.toUpperCase()}</span>
          </div>
        </label>

        <label className="space-y-1">
          <span className="font-semibold text-ink-muted">Background</span>
          <div className="flex items-center gap-2 rounded-lg border border-line bg-surface p-1.5">
            <input
              type="color"
              value={bg}
              onChange={(e) => setBg(e.target.value)}
              aria-label="Background color"
              className="h-7 w-8 cursor-pointer rounded border-0 bg-transparent"
            />
            <span className="font-mono font-bold text-ink">{bg.toUpperCase()}</span>
          </div>
        </label>
      </div>

      <div
        className="rounded-lg border border-line p-2.5 text-center text-sm font-bold"
        style={{ color: fg, backgroundColor: bg }}
      >
        Preview Text — {ratio}:1 ({level})
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
        <span className={`inline-flex items-center gap-1 ${aaPass ? 'text-success' : 'text-danger'}`}>
          {aaPass ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
          AA Normal (4.5:1)
        </span>
        <span className={`inline-flex items-center gap-1 ${aaaPass ? 'text-success' : 'text-danger'}`}>
          {aaaPass ? <ShieldCheck className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
          AAA (7:1)
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              setFg(p.fg);
              setBg(p.bg);
            }}
            className="rounded-md border border-line bg-surface px-2 py-1 text-[10px] font-semibold text-ink-secondary hover:border-accent"
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
};
