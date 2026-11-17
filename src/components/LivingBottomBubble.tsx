import React, { useEffect } from 'react';

/**
 * Lightweight Desktop Luminous Edge Glow Tracker
 * - Vertical swipe-up/swipe-down rubber-band bounce has been removed for calm, pure native scrolling.
 * - Tracks fine-pointer desktop cursor coordinates cleanly at 60fps on `.coloros-folder-card`.
 */
export const LivingBottomBubble: React.FC = () => {
  useEffect(() => {
    const el =
      document.getElementById('coloros-spring-viewport') ||
      document.getElementById('main-content-area');
    if (el) {
      el.style.transform = '';
      el.style.transformOrigin = '';
    }

    const isFinePointer = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
    if (!isFinePointer) return;

    let pendingCausticRaf: number | null = null;
    const updateCausticCoordinates = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (!(e.target instanceof Element)) return;
      const card = e.target.closest('.coloros-folder-card');
      if (!(card instanceof HTMLElement)) return;
      if (pendingCausticRaf !== null) return;

      const clientX = e.clientX;
      const clientY = e.clientY;
      pendingCausticRaf = requestAnimationFrame(() => {
        pendingCausticRaf = null;
        const rect = card.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const lx = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
          const ly = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
          card.style.setProperty('--lx', `${lx.toFixed(1)}%`);
          card.style.setProperty('--ly', `${ly.toFixed(1)}%`);
        }
      });
    };

    window.addEventListener('pointermove', updateCausticCoordinates, { passive: true });

    return () => {
      window.removeEventListener('pointermove', updateCausticCoordinates);
      if (pendingCausticRaf !== null) cancelAnimationFrame(pendingCausticRaf);
    };
  }, []);

  return null;
};
