import React, { useRef } from 'react';
import { Keyboard, Mic, X } from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { SAMPLE_VOICE_COMMANDS } from '../utils/voiceCommands';

const SHORTCUTS = [
  { keys: 'Alt + 1', action: 'Open Bridge Agent (Flagship)' },
  { keys: 'Alt + 2', action: 'Open Unified Workspace' },
  { keys: 'Alt + 3', action: 'Open Camera Assist' },
  { keys: 'Alt + 4', action: 'Open Live Captions' },
  { keys: 'Alt + 5', action: 'Open Text-to-Speech Studio' },
  { keys: 'Alt + 6', action: 'Open AI Image Descriptions' },
  { keys: 'Alt + 7', action: 'Open OCR Scanner' },
  { keys: 'Alt + 8', action: 'Open Document Reader' },
  { keys: 'Alt + 9', action: 'Open Video Captions Studio' },
  { keys: 'Alt + 0', action: 'Open HTML Accessibility Auditor' },
  { keys: 'Ctrl + K', action: 'Open Quick Command Palette' },
  { keys: 'Alt + V', action: 'Toggle Voice Navigation' },
  { keys: 'Alt + A', action: 'Open Accessibility Controls' },
  { keys: 'Alt + S', action: 'Stop Text-to-Speech' },
  { keys: '?', action: 'Show Keyboard & Voice Guide' },
  { keys: 'Esc', action: 'Close open dialog or panel' },
];

export const ShortcutsModal: React.FC = () => {
  const { isShortcutsOpen, setIsShortcutsOpen, t } = useAccessibility();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const trapRef = useFocusTrap<HTMLDivElement>(
    isShortcutsOpen,
    () => setIsShortcutsOpen(false),
    closeRef
  );

  if (!isShortcutsOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setIsShortcutsOpen(false);
      }}
    >
      <div
        ref={trapRef}
        className="ab-card max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6"
      >
        <div className="mb-5 flex items-center justify-between border-b border-line pb-4">
          <div className="flex items-center gap-2.5">
            <Keyboard className="h-5 w-5 text-accent" aria-hidden="true" />
            <h2 id="shortcuts-title" className="font-display text-lg font-bold text-ink">
              Keyboard Shortcuts & Voice Commands
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label={t('common.close')}
            onClick={() => setIsShortcutsOpen(false)}
            className="touch-target inline-flex items-center justify-center rounded-lg border border-line text-ink hover:bg-elevated"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <section>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
              <Keyboard className="h-4 w-4 text-accent" />
              <span>Keyboard Shortcuts</span>
            </h3>
            <ul className="space-y-2 text-sm">
              {SHORTCUTS.map((s) => (
                <li
                  key={s.keys}
                  className="flex items-center justify-between gap-2 rounded-lg border border-line bg-elevated px-3 py-2"
                >
                  <span className="text-ink-secondary">{s.action}</span>
                  <kbd className="shrink-0 rounded border border-line bg-surface px-2 py-0.5 font-mono text-xs font-bold text-ink">
                    {s.keys}
                  </kbd>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
              <Mic className="h-4 w-4 text-accent" />
              <span>Voice Commands (EN / HI / MR)</span>
            </h3>
            <ul className="space-y-2 text-sm">
              {SAMPLE_VOICE_COMMANDS.map((cmd) => (
                <li
                  key={cmd.phrase}
                  className="rounded-lg border border-line bg-elevated px-3 py-2"
                >
                  <div className="font-semibold text-ink">“{cmd.phrase}”</div>
                  <div className="text-xs text-ink-muted">{cmd.meaning}</div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
};
