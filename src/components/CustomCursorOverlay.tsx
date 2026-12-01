import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStudy } from '../context/StudyContext';

/**
 * Varom UI Forced Genshin-Style 4-Point Star Cursor + Card Proximity Glow:
 * - Replaces the user's mouse/pen pointer across the entire Varom UI with the
 *   faceted white & golden-amber 4-point star cursor.
 * - Tracks 1:1 with zero input lag, keeps the exact top-left tip anchored on the
 *   click hotspot, and renders inside a top-most portal so it stays above all modals
 *   and fullscreen containers.
 * - Preserves `.coloros-folder-card` / `.coloros17-note-card` / `.varom-os-note-card`
 *   pointer glow (`data-pointer-glow="true"`).
 * - Strictly disabled in Old UI (`uiMode === 'old'`) and hides on touch input.
 */
const GLOW_CARD_SELECTOR =
  '.coloros-folder-card, .coloros17-note-card, .varom-os-note-card';
const CARD_TARGET_SELECTOR =
  '.coloros-folder-card, .coloros17-note-card, .varom-os-note-card, .liquid-acrylic-tile, [data-cursor-target="card"], [data-cursor-target="tile"]';
const ACTION_TARGET_SELECTOR =
  'button, a, [role="button"], .liquid-btn, .nav-segment-btn, [data-cursor-target="button"]';

const CURSOR_DISPLAY_SIZE = 34;
// ViewBox tip is at (4, 4) in 64x64 space -> 4 / 64 * 34 = 2.125px
const HOTSPOT_OFFSET = (4 / 64) * CURSOR_DISPLAY_SIZE;

export const CustomCursorOverlay: React.FC = () => {
  const { uiMode } = useStudy();
  const isOldUi = uiMode === 'old';
  const rawUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradPrefix = `varomStar_${rawUid || 'cursor'}`;

  const cursorRef = useRef<HTMLDivElement | null>(null);
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);

  // Maintain a dedicated top-most portal host inside (fullscreenElement || document.body)
  useEffect(() => {
    if (typeof document === 'undefined' || isOldUi) {
      setPortalHost(null);
      return;
    }

    const host = document.createElement('div');
    host.setAttribute('data-sapro-cursor-host', 'true');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText =
      'position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:hidden;';

    const resolveTargetParent = (): HTMLElement => {
      const fsEl =
        document.fullscreenElement ||
        (document as Document & { webkitFullscreenElement?: Element | null })
          .webkitFullscreenElement;
      if (
        fsEl &&
        fsEl instanceof HTMLElement &&
        !(fsEl instanceof HTMLVideoElement)
      ) {
        return fsEl;
      }
      return document.body;
    };

    let currentParent = resolveTargetParent();
    currentParent.appendChild(host);
    setPortalHost(host);

    const ensureHostOnTop = () => {
      const nextParent = resolveTargetParent();
      if (nextParent !== currentParent) {
        currentParent = nextParent;
        currentParent.appendChild(host);
        return;
      }
      if (currentParent.lastElementChild !== host) {
        currentParent.appendChild(host);
      }
    };

    const observer = new MutationObserver(() => {
      ensureHostOnTop();
    });
    observer.observe(document.body, { childList: true });

    const onFullscreenChange = () => {
      ensureHostOnTop();
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);

    return () => {
      observer.disconnect();
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      if (host.parentNode) {
        host.parentNode.removeChild(host);
      }
      setPortalHost(null);
    };
  }, [isOldUi]);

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
    const cursorEl = cursorRef.current;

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

    const resolveNearestCard = (target: EventTarget | null): HTMLElement | null => {
      const el = target instanceof Element ? target : null;
      if (!el || el.closest('[data-modal="true"], [data-video-modal="true"]')) {
        return null;
      }
      return el.closest(GLOW_CARD_SELECTOR) as HTMLElement | null;
    };

    let visible = false;
    let overIframe = false;
    let isPressed = false;
    let hoverKind: 'default' | 'card' | 'button' = 'default';
    let pointerX = -200;
    let pointerY = -200;
    let currentScale = 1;
    let targetScale = 1;
    let lastTs = performance.now();
    let rafId: number | null = null;

    const isNativeVideoElementFullscreen = () => {
      const fsEl =
        document.fullscreenElement ||
        (document as Document & { webkitFullscreenElement?: Element | null })
          .webkitFullscreenElement;
      return fsEl instanceof HTMLVideoElement;
    };

    const syncCursorHiddenClass = () => {
      const shouldHideNative =
        visible && !overIframe && !isNativeVideoElementFullscreen();
      document.documentElement.classList.toggle(
        'sapro-custom-cursor-active',
        shouldHideNative
      );
    };

    const computeTargetScale = () => {
      if (reducedMotionMq.matches) return 1;
      if (isPressed) return 0.86;
      if (hoverKind === 'card' || hoverKind === 'button') return 1.06;
      return 1;
    };

    const applyTransformNow = (scale: number) => {
      if (!cursorEl) return;
      const x = pointerX - HOTSPOT_OFFSET;
      const y = pointerY - HOTSPOT_OFFSET;
      cursorEl.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale3d(${scale.toFixed(3)}, ${scale.toFixed(3)}, 1)`;
    };

    const renderScaleFrame = (now: number) => {
      if (!cursorEl) {
        rafId = null;
        return;
      }
      const dt = Math.min(0.04, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const scaleFollow = 1 - Math.exp(-32 * dt);
      currentScale += (targetScale - currentScale) * scaleFollow;
      applyTransformNow(currentScale);

      if (Math.abs(targetScale - currentScale) > 0.003 && visible && !overIframe) {
        rafId = requestAnimationFrame(renderScaleFrame);
      } else {
        currentScale = targetScale;
        applyTransformNow(currentScale);
        rafId = null;
      }
    };

    const kickScaleLoop = () => {
      targetScale = computeTargetScale();
      if (reducedMotionMq.matches) {
        currentScale = 1;
        applyTransformNow(1);
        return;
      }
      if (rafId === null) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(renderScaleFrame);
      }
    };

    const updateHoverState = (target: EventTarget | null, nearCard: HTMLElement | null) => {
      const el = target instanceof Element ? target : null;
      if (!el) {
        overIframe = false;
        hoverKind = 'default';
        if (cursorEl) cursorEl.dataset.cursorState = 'default';
        return;
      }

      if (el.closest('iframe')) {
        overIframe = true;
        hoverKind = 'default';
        if (cursorEl) cursorEl.dataset.cursorState = 'default';
        return;
      }

      overIframe = false;

      if (nearCard || el.closest(CARD_TARGET_SELECTOR)) {
        hoverKind = 'card';
        if (cursorEl) cursorEl.dataset.cursorState = 'interactive';
        return;
      }

      if (el.closest(ACTION_TARGET_SELECTOR)) {
        hoverKind = 'button';
        if (cursorEl) cursorEl.dataset.cursorState = 'interactive';
        return;
      }

      hoverKind = 'default';
      if (cursorEl) cursorEl.dataset.cursorState = 'default';
    };

    const hideCursor = () => {
      setGlowCard(null);
      visible = false;
      isPressed = false;
      overIframe = false;
      syncCursorHiddenClass();
      if (cursorEl) cursorEl.style.opacity = '0';
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') {
        hideCursor();
        return;
      }

      const nearCard = resolveNearestCard(e.target);
      setGlowCard(nearCard);
      updateHoverState(e.target, nearCard);

      pointerX = e.clientX;
      pointerY = e.clientY;
      visible = true;
      syncCursorHiddenClass();

      if (!cursorEl) return;

      if (overIframe || isNativeVideoElementFullscreen()) {
        cursorEl.style.opacity = '0';
        return;
      }

      cursorEl.style.opacity = '1';
      targetScale = computeTargetScale();
      if (Math.abs(targetScale - currentScale) <= 0.003) {
        currentScale = targetScale;
      }
      applyTransformNow(currentScale);
      if (Math.abs(targetScale - currentScale) > 0.003) {
        kickScaleLoop();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      isPressed = true;
      pointerX = e.clientX;
      pointerY = e.clientY;
      kickScaleLoop();
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      isPressed = false;
      kickScaleLoop();
    };

    const onFullscreenSync = () => {
      syncCursorHiddenClass();
      if (cursorEl && isNativeVideoElementFullscreen()) {
        cursorEl.style.opacity = '0';
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true, capture: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true, capture: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true, capture: true });
    document.addEventListener('mouseleave', hideCursor, { passive: true });
    window.addEventListener('blur', hideCursor, { passive: true });
    window.addEventListener('touchstart', hideCursor, { passive: true });
    window.addEventListener('sapro:video-fullscreen', onFullscreenSync);
    document.addEventListener('fullscreenchange', onFullscreenSync);

    return () => {
      window.removeEventListener('pointermove', onPointerMove, { capture: true });
      window.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('pointerup', onPointerUp, { capture: true });
      window.removeEventListener('pointercancel', onPointerUp, { capture: true });
      document.removeEventListener('mouseleave', hideCursor);
      window.removeEventListener('blur', hideCursor);
      window.removeEventListener('touchstart', hideCursor);
      window.removeEventListener('sapro:video-fullscreen', onFullscreenSync);
      document.removeEventListener('fullscreenchange', onFullscreenSync);
      setGlowCard(null);
      clearAllPointerGlows();
      document.documentElement.classList.remove('sapro-custom-cursor-active');
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isOldUi, portalHost]);

  if (isOldUi || !portalHost) return null;

  return createPortal(
    <div
      ref={cursorRef}
      aria-hidden="true"
      data-cursor-state="default"
      className="sapro-genshin-cursor"
      style={{
        width: `${CURSOR_DISPLAY_SIZE}px`,
        height: `${CURSOR_DISPLAY_SIZE}px`,
        transformOrigin: `${HOTSPOT_OFFSET.toFixed(2)}px ${HOTSPOT_OFFSET.toFixed(2)}px`
      }}
    >
      <svg
        width={CURSOR_DISPLAY_SIZE}
        height={CURSOR_DISPLAY_SIZE}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="sapro-genshin-cursor-svg"
      >
        <defs>
          <linearGradient id={`${gradPrefix}_w`} x1="8%" y1="8%" x2="88%" y2="88%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="55%" stopColor="#FAF7EF" />
            <stop offset="100%" stopColor="#E6E0D0" />
          </linearGradient>
          <linearGradient id={`${gradPrefix}_t`} x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="#FFF17C" />
            <stop offset="55%" stopColor="#FFDC2E" />
            <stop offset="100%" stopColor="#FFC800" />
          </linearGradient>
          <linearGradient id={`${gradPrefix}_l`} x1="10%" y1="15%" x2="90%" y2="85%">
            <stop offset="0%" stopColor="#FFE552" />
            <stop offset="100%" stopColor="#FFBF00" />
          </linearGradient>
          <linearGradient id={`${gradPrefix}_r`} x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="#FFD018" />
            <stop offset="100%" stopColor="#F29E00" />
          </linearGradient>
          <linearGradient id={`${gradPrefix}_b`} x1="20%" y1="10%" x2="80%" y2="95%">
            <stop offset="0%" stopColor="#F7B200" />
            <stop offset="100%" stopColor="#E08600" />
          </linearGradient>
        </defs>

        {/* Outer 4-pointed curved star pointer base (white/ivory bevel) */}
        <path
          d="M 4 4 Q 31 14.5 57 18 Q 49 32.5 47 47 Q 32.5 49 18 57 Q 14.5 31 4 4 Z"
          fill={`url(#${gradPrefix}_w)`}
        />

        {/* Soft shaded lower-left bevel wing */}
        <path
          d="M 4 4 Q 14.5 31 18 57 L 20.5 51.5 Q 25.5 38 25.5 25.5 Z"
          fill="#ECE7DA"
          opacity="0.72"
        />

        {/* Inner 4-faceted golden crystal core */}
        <path
          d="M 25.5 25.5 Q 38 25.5 51.5 20.5 L 36.5 36.5 Z"
          fill={`url(#${gradPrefix}_t)`}
        />
        <path
          d="M 25.5 25.5 L 36.5 36.5 L 20.5 51.5 Q 25.5 38 25.5 25.5 Z"
          fill={`url(#${gradPrefix}_l)`}
        />
        <path
          d="M 51.5 20.5 Q 46.5 33 45 45 L 36.5 36.5 Z"
          fill={`url(#${gradPrefix}_r)`}
        />
        <path
          d="M 36.5 36.5 L 45 45 Q 33 46.5 20.5 51.5 Z"
          fill={`url(#${gradPrefix}_b)`}
        />

        {/* Subtle luminous highlight ridge along top-left edge of golden gem */}
        <path
          d="M 20.5 51.5 Q 25.5 38 25.5 25.5 Q 38 25.5 51.5 20.5"
          fill="none"
          stroke="#FFF8BA"
          strokeWidth="1.05"
          strokeOpacity="0.78"
          strokeLinejoin="round"
        />

        {/* Subtle white specular edge highlight near top-left tip */}
        <path
          d="M 18 57 Q 14.5 31 4 4 Q 31 14.5 57 18"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="0.95"
          strokeOpacity="0.88"
          strokeLinejoin="round"
        />

        {/* Crisp warm-slate perimeter outline so the cursor pops on both light and dark UI */}
        <path
          d="M 4 4 Q 31 14.5 57 18 Q 49 32.5 47 47 Q 32.5 49 18 57 Q 14.5 31 4 4 Z"
          fill="none"
          stroke="#686257"
          strokeOpacity="0.64"
          strokeWidth="1.45"
          strokeLinejoin="round"
        />
      </svg>
    </div>,
    portalHost
  );
};
