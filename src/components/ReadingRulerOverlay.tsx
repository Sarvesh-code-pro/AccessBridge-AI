import React, { useEffect, useState } from 'react';
import { useAccessibility } from '../context/AccessibilityContext';
import type { ColorTintMode } from '../types';

const TINT_COLORS: Record<ColorTintMode, string> = {
  none: 'transparent',
  cream: 'rgba(255, 241, 214, 0.22)',
  yellow: 'rgba(255, 247, 153, 0.18)',
  blue: 'rgba(191, 219, 254, 0.18)',
  rose: 'rgba(254, 205, 211, 0.18)',
};

export const ReadingRulerOverlay: React.FC = () => {
  const { settings } = useAccessibility();
  const [mouseY, setMouseY] = useState<number>(280);

  useEffect(() => {
    if (!settings.readingRuler) return;
    const onMove = (e: MouseEvent) => setMouseY(e.clientY);
    const onTouch = (e: TouchEvent) => {
      if (e.touches?.[0]) setMouseY(e.touches[0].clientY);
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('touchmove', onTouch, { passive: true });
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('touchmove', onTouch);
    };
  }, [settings.readingRuler]);

  const bandHeight = settings.readingRulerHeight || 54;
  const topHeight = Math.max(0, mouseY - bandHeight / 2);
  const bottomTop = mouseY + bandHeight / 2;

  return (
    <>
      {/* Subtle Color Tint Overlay (Visual Stress / Irlen Comfort) */}
      {settings.colorTint !== 'none' && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[55]"
          style={{
            backgroundColor: TINT_COLORS[settings.colorTint],
            mixBlendMode: 'multiply',
          }}
        />
      )}

      {/* Horizontal Reading Ruler */}
      {settings.readingRuler && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[56]">
          <div
            style={{
              position: 'fixed',
              left: 0,
              right: 0,
              top: 0,
              height: `${topHeight}px`,
              backgroundColor: 'rgba(15, 23, 42, 0.36)',
            }}
          />
          <div
            style={{
              position: 'fixed',
              left: 0,
              right: 0,
              top: `${topHeight}px`,
              height: `${bandHeight}px`,
              borderTop: '2px solid var(--accent)',
              borderBottom: '2px solid var(--accent)',
              backgroundColor: 'transparent',
            }}
          />
          <div
            style={{
              position: 'fixed',
              left: 0,
              right: 0,
              top: `${bottomTop}px`,
              bottom: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.36)',
            }}
          />
        </div>
      )}
    </>
  );
};
