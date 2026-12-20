import React from 'react';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { GUIDED_DEMO_STEPS } from '../utils/demoAssets';

export const GuidedDemoBar: React.FC = () => {
  const { t } = useAccessibility();
  const { isDemoActive, demoStepIndex, setDemoStepIndex, stopDemo, navigate } = useWorkspace();

  if (!isDemoActive) return null;

  const step = GUIDED_DEMO_STEPS[demoStepIndex];
  const isFirst = demoStepIndex === 0;
  const isLast = demoStepIndex === GUIDED_DEMO_STEPS.length - 1;
  const TIMING_SLOTS = ['0:00–0:25', '0:25–0:50', '0:50–1:20', '1:20–1:50', '1:50–2:20', '2:20–2:40', '2:40–3:00'];
  const timingLabel = TIMING_SLOTS[demoStepIndex] || '';

  const goStep = (idx: number) => {
    setDemoStepIndex(idx);
    navigate(GUIDED_DEMO_STEPS[idx].tool);
  };

  return (
    <section
      aria-label={t('demo.banner')}
      className="mb-6 rounded-2xl border-2 border-accent bg-accent-soft p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-accent-ink">
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              {t('demo.banner')}
            </span>
            <span className="rounded-full border border-warning bg-warning-soft px-2.5 py-0.5 text-xs font-bold text-warning">
              {t('badge.demo')}
            </span>
            <span className="font-mono text-xs font-semibold text-ink-secondary">
              {demoStepIndex + 1} / {GUIDED_DEMO_STEPS.length} {timingLabel ? `• ${timingLabel}` : ''}
            </span>
          </div>
          <h2 className="font-display text-base font-bold text-ink">{t(step.titleKey)}</h2>
          <p className="mt-0.5 text-sm text-ink-secondary">{t(step.descKey)}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => goStep(demoStepIndex - 1)}
            className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink disabled:opacity-40 hover:bg-elevated"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('demo.prev')}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate(step.tool)}
            className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-accent bg-surface px-3 py-2 text-sm font-bold text-accent hover:bg-elevated"
          >
            {t(step.actionLabelKey)}
          </button>

          {!isLast && (
            <button
              type="button"
              onClick={() => goStep(demoStepIndex + 1)}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-sm font-bold text-accent-ink hover:bg-accent-hover"
            >
              <span>{t('demo.next')}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={stopDemo}
            aria-label={t('demo.exit')}
            className="touch-target inline-flex items-center justify-center rounded-xl border border-line bg-surface px-2.5 text-ink hover:bg-elevated"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
};
