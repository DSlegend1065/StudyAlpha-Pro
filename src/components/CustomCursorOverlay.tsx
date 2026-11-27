import React, { useEffect, useRef } from 'react';
import { useMotionBlur } from '../context/MotionBlurContext';
import { useStudy } from '../context/StudyContext';

/**
 * Interactive selector hooks for the 120fps Custom Cursor & Proximity Hover Glow (Varom UI only):
 * - Bringing the mouse pointer over or near (within 24px) a folder/file card triggers
 *   the big border/outline glow + downward blurred pop-up elevation (`data-pointer-glow="true"`).
 * - Strictly mouse/pen only (never fires on touch taps).
 * - Completely disabled in Old UI.
 */
const GLOW_CARD_SELECTOR =
  '.coloros-folder-card, .coloros17-note-card, .varom-os-note-card';
const CARD_TARGET_SELECTOR =
  '.coloros-folder-card, .coloros17-note-card, .varom-os-note-card, .liquid-acrylic-tile, [data-cursor-target="card"], [data-cursor-target="tile"]';
const ACTION_TARGET_SELECTOR =
  'button, a, [role="button"], .liquid-btn, .nav-segment-btn, [data-cursor-target="button"]';
const TEXT_INPUT_SELECTOR = 'input, textarea, select, [contenteditable="true"]';
const PROXIMITY_PX = 22;

export const CustomCursorOverlay: React.FC = () => {
  const { isLowEndDevice } = useMotionBlur();
  const { uiMode } = useStudy();
  const isOldUi = uiMode === 'old';
  const dotRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const clearAllPointerGlows = () => {
      document.querySelectorAll('[data-pointer-glow="true"]').forEach((node) => {
        node.removeAttribute('data-pointer-glow');
      });
    };

    if (isOldUi) {
      document.documentElement.classList.remove('sapro-custom-cursor-active');
      clearAllPointerGlows();
      return;
    }

    const reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const anyHoverMq = window.matchMedia('(any-hover: hover)');
    const finePointerMq = window.matchMedia('(any-pointer: fine)');

    // Always allow hover-proximity tracking on any device that can report mouse/pen pointermove
    let activeGlowCard: HTMLElement | null = null;
    const setGlowCard = (next: HTMLElement | null) => {
      if (activeGlowCard === next) return;
      if (activeGlowCard) {
        activeGlowCard.removeAttribute('data-pointer-glow');
      }
      activeGlowCard = next;
      if (activeGlowCard) {
        activeGlowCard.setAttribute('data-pointer-glow', 'true');
      }
    };

    const resolveNearestCard = (clientX: number, clientY: number, target: EventTarget | null): HTMLElement | null => {
      const el = target instanceof Element ? target : null;
      if (el && el.closest('[data-modal="true"], [data-video-modal="true"]')) {
        return null;
      }

      const directCard = el?.closest(GLOW_CARD_SELECTOR) as HTMLElement | null;
      if (directCard) return directCard;

      // Also detect bringing the mouse cursor near a card border (within PROXIMITY_PX)
      const cards = document.querySelectorAll(GLOW_CARD_SELECTOR);
      let bestCard: HTMLElement | null = null;
      let bestDist = PROXIMITY_PX + 1;

      for (let i = 0; i < cards.length; i++) {
        const card = cards[i] as HTMLElement;
        const rect = card.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.bottom < -PROXIMITY_PX || rect.top > window.innerHeight + PROXIMITY_PX) continue;

        const dx = clientX < rect.left ? rect.left - clientX : clientX > rect.right ? clientX - rect.right : 0;
        const dy = clientY < rect.top ? rect.top - clientY : clientY > rect.bottom ? clientY - rect.bottom : 0;
        const dist = Math.hypot(dx, dy);
        if (dist <= PROXIMITY_PX && dist < bestDist) {
          bestDist = dist;
          bestCard = card;
        }
      }
      return bestCard;
    };

    const enableCustomCursorRing =
      !reducedMotionMq.matches && !isLowEndDevice && (anyHoverMq.matches || finePointerMq.matches);

    const dot = dotRef.current;
    const ring = ringRef.current;

    let visible = false;
    let isFullscreenVideo = document.body.classList.contains('video-fullscreen-active');
    let pointerX = -200;
    let pointerY = -200;
    let dotX = -200;
    let dotY = -200;
    let ringX = -200;
    let ringY = -200;
    let currentRingScale = 1;
    let targetRingScale = 1;
    let currentDotScale = 1;
    let targetDotScale = 1;
    let hoverKind: 'default' | 'card' | 'button' | 'text' = 'default';
    let lastTs = performance.now();
    let rafId: number | null = null;
    let idleTimer: number | null = null;

    const syncCursorHiddenClass = (active: boolean) => {
      if (!enableCustomCursorRing) {
        document.documentElement.classList.remove('sapro-custom-cursor-active');
        return;
      }
      const shouldHideNative = active && visible && !isFullscreenVideo;
      document.documentElement.classList.toggle('sapro-custom-cursor-active', shouldHideNative);
    };

    const updateHoverState = (target: EventTarget | null, nearCard: HTMLElement | null) => {
      if (!ring) return;
      const el = target instanceof Element ? target : null;
      if (!el || el.closest('iframe, video, [data-video-modal="true"]')) {
        hoverKind = el?.closest('iframe') ? 'text' : 'default';
        targetRingScale = 1;
        targetDotScale = 1;
        ring.dataset.cursorState = 'default';
        return;
      }

      if (el.closest(TEXT_INPUT_SELECTOR)) {
        hoverKind = 'text';
        targetRingScale = 0.72;
        targetDotScale = 0.65;
        ring.dataset.cursorState = 'text';
        return;
      }

      if (nearCard || el.closest(CARD_TARGET_SELECTOR)) {
        hoverKind = 'card';
        targetRingScale = 1.95;
        targetDotScale = 1.22;
        ring.dataset.cursorState = 'card';
        return;
      }

      if (el.closest(ACTION_TARGET_SELECTOR)) {
        hoverKind = 'button';
        targetRingScale = 1.38;
        targetDotScale = 0.85;
        ring.dataset.cursorState = 'button';
        return;
      }

      hoverKind = 'default';
      targetRingScale = 1;
      targetDotScale = 1;
      ring.dataset.cursorState = 'default';
    };

    const renderFrame = (now: number) => {
      if (!dot || !ring || !enableCustomCursorRing) {
        rafId = null;
        return;
      }
      const dt = Math.min(0.04, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const dotFollow = 1 - Math.exp(-48 * dt);
      const ringFollow = 1 - Math.exp(-22 * dt);
      const scaleFollow = 1 - Math.exp(-24 * dt);

      dotX += (pointerX - dotX) * dotFollow;
      dotY += (pointerY - dotY) * dotFollow;
      ringX += (pointerX - ringX) * ringFollow;
      ringY += (pointerY - ringY) * ringFollow;

      currentRingScale += (targetRingScale - currentRingScale) * scaleFollow;
      currentDotScale += (targetDotScale - currentDotScale) * scaleFollow;

      const opacity =
        visible && !isFullscreenVideo && hoverKind !== 'text'
          ? 1
          : visible && !isFullscreenVideo
          ? 0.35
          : 0;

      dot.style.opacity = String(opacity);
      ring.style.opacity = String(opacity);
      dot.style.transform = `translate3d(${dotX.toFixed(2)}px, ${dotY.toFixed(2)}px, 0) translate3d(-50%, -50%, 0) scale3d(${currentDotScale.toFixed(3)}, ${currentDotScale.toFixed(3)}, 1)`;
      ring.style.transform = `translate3d(${ringX.toFixed(2)}px, ${ringY.toFixed(2)}px, 0) translate3d(-50%, -50%, 0) scale3d(${currentRingScale.toFixed(3)}, ${currentRingScale.toFixed(3)}, 1)`;

      const stillMoving =
        Math.abs(pointerX - ringX) > 0.12 ||
        Math.abs(pointerY - ringY) > 0.12 ||
        Math.abs(targetRingScale - currentRingScale) > 0.004 ||
        Math.abs(targetDotScale - currentDotScale) > 0.004;

      if (stillMoving && visible && !isFullscreenVideo) {
        rafId = requestAnimationFrame(renderFrame);
      } else {
        rafId = null;
      }
    };

    const ensureLoop = () => {
      if (!enableCustomCursorRing || !dot || !ring) return;
      if (rafId === null) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(renderFrame);
      }
      if (idleTimer !== null) clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        dot.style.willChange = 'auto';
        ring.style.willChange = 'auto';
      }, 240);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') {
        setGlowCard(null);
        if (visible) {
          visible = false;
          syncCursorHiddenClass(false);
        }
        return;
      }

      const nearCard = resolveNearestCard(e.clientX, e.clientY, e.target);
      setGlowCard(nearCard);

      if (!enableCustomCursorRing || !dot || !ring) return;

      if (!visible) {
        visible = true;
        dotX = e.clientX;
        dotY = e.clientY;
        ringX = e.clientX;
        ringY = e.clientY;
        syncCursorHiddenClass(true);
      }

      dot.style.willChange = 'transform, opacity';
      ring.style.willChange = 'transform, opacity';
      pointerX = e.clientX;
      pointerY = e.clientY;
      updateHoverState(e.target, nearCard);
      ensureLoop();
    };

    const onMouseLeave = () => {
      setGlowCard(null);
      visible = false;
      syncCursorHiddenClass(false);
      if (dot) dot.style.opacity = '0';
      if (ring) ring.style.opacity = '0';
    };

    const onTouchStart = () => {
      setGlowCard(null);
      visible = false;
      syncCursorHiddenClass(false);
      if (dot) dot.style.opacity = '0';
      if (ring) ring.style.opacity = '0';
    };

    const syncFullscreen = () => {
      const docAny = document as Document & { webkitFullscreenElement?: Element | null };
      isFullscreenVideo =
        Boolean(document.fullscreenElement || docAny.webkitFullscreenElement) ||
        document.body.classList.contains('video-fullscreen-active');
      syncCursorHiddenClass(!isFullscreenVideo);
      if (isFullscreenVideo) {
        setGlowCard(null);
        if (dot) dot.style.opacity = '0';
        if (ring) ring.style.opacity = '0';
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onMouseLeave, { passive: true });
    window.addEventListener('blur', onMouseLeave, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('sapro:video-fullscreen', syncFullscreen);
    document.addEventListener('fullscreenchange', syncFullscreen);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onMouseLeave);
      window.removeEventListener('blur', onMouseLeave);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('sapro:video-fullscreen', syncFullscreen);
      document.removeEventListener('fullscreenchange', syncFullscreen);
      setGlowCard(null);
      clearAllPointerGlows();
      document.documentElement.classList.remove('sapro-custom-cursor-active');
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (idleTimer !== null) clearTimeout(idleTimer);
    };
  }, [isLowEndDevice, isOldUi]);

  if (isOldUi || isLowEndDevice) return null;

  return (
    <div aria-hidden="true" className="sapro-cursor-layer pointer-events-none fixed inset-0 z-[2147483646] overflow-hidden">
      <div ref={ringRef} className="sapro-cursor-ring" data-cursor-state="default" />
      <div ref={dotRef} className="sapro-cursor-dot" />
    </div>
  );
};
