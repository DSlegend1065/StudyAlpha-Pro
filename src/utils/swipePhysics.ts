import { useEffect, useRef, useState } from 'react';

export interface SwipePhysicsOptions {
  /** Axis to track swipe gestures on ('y' for drawers/sheets, 'x' for horizontal sliders/cards) */
  axis?: 'x' | 'y';
  /** Travel in px required to trigger dismiss/action (default 110) */
  threshold?: number;
  /** Minimum release velocity in px/ms to trigger dismiss even below distance threshold */
  velocityThreshold?: number;
  /** Resistance applied when swiping opposite the primary positive direction (default 0.24) */
  oppositeResistance?: number;
  /** Optional subtle rotation tilt factor during drag */
  tiltDeg?: number;
  /** Callback fired once dismiss threshold is exceeded and release animation finishes */
  onDismiss?: () => void;
  /** Whether the swipe handler is active */
  enabled?: boolean;
}

/**
 * Reusable 120fps GPU-composited swipe/drag hook for drawers, sheets, and `[data-swipeable="true"]` elements.
 * - Uses strictly `translate3d`, `rotate`, and `opacity` (zero layout properties)
 * - Scopes `will-change` only during active drag/snap and clears it at rest
 * - Computes delta-time spring follow-through with rubber-band opposite resistance
 */
export function useSwipeDrag<T extends HTMLElement = HTMLDivElement>(
  options: SwipePhysicsOptions = {}
) {
  const {
    axis = 'y',
    threshold = 110,
    velocityThreshold = 0.52,
    oppositeResistance = 0.22,
    tiltDeg = 1.6,
    onDismiss,
    enabled = true
  } = options;

  const targetRef = useRef<T | null>(null);
  const handleRef = useRef<HTMLElement | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const surface = targetRef.current;
    if (!enabled || !surface) return;

    const dragTarget = handleRef.current || surface;

    let pointerActive = false;
    let pointerId: number | null = null;
    let startCoord = 0;
    let startCross = 0;
    let lockedDirection: 'match' | 'cross' | null = null;
    let currentOffset = 0;
    let lastCoord = 0;
    let lastTs = 0;
    let velocity = 0;
    let rafId: number | null = null;

    const resetVisuals = () => {
      surface.style.transform = '';
      surface.style.opacity = '';
      surface.style.willChange = 'auto';
      surface.removeAttribute('data-swiping');
    };

    const applyTransform = (offset: number, vx: number) => {
      const normalizedTilt = Math.max(-tiltDeg, Math.min(tiltDeg, (vx * 2.4)));
      const progress = Math.max(0, Math.min(1, offset / (threshold * 2.4)));
      const opacity = offset > 0 ? Math.max(0.55, 1 - progress * 0.42) : 1;

      if (axis === 'y') {
        surface.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0) rotate(${(normalizedTilt * 0.35).toFixed(2)}deg)`;
      } else {
        surface.style.transform = `translate3d(${offset.toFixed(1)}px, 0, 0) rotate(${normalizedTilt.toFixed(2)}deg)`;
      }
      surface.style.opacity = opacity.toFixed(3);
    };

    const animateTo = (targetValue: number, onDone?: () => void) => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      let prevTs = performance.now();
      let vel = velocity * 1000;

      const step = (now: number) => {
        const dt = Math.min(0.032, Math.max(0.001, (now - prevTs) / 1000));
        prevTs = now;

        const force = -320 * (currentOffset - targetValue) - 24 * vel;
        vel += force * dt;
        currentOffset += vel * dt;

        applyTransform(currentOffset, vel / 1000);

        const settled =
          Math.abs(currentOffset - targetValue) < 0.7 && Math.abs(vel) < 12;

        if (settled) {
          currentOffset = targetValue;
          rafId = null;
          if (targetValue === 0) {
            resetVisuals();
          }
          onDone?.();
          return;
        }
        rafId = requestAnimationFrame(step);
      };

      rafId = requestAnimationFrame(step);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('button, a, input, textarea, select')) return;

      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }

      pointerActive = true;
      pointerId = e.pointerId;
      startCoord = axis === 'y' ? e.clientY : e.clientX;
      startCross = axis === 'y' ? e.clientX : e.clientY;
      lastCoord = startCoord;
      lastTs = performance.now();
      velocity = 0;
      lockedDirection = null;
      currentOffset = 0;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!pointerActive || e.pointerId !== pointerId) return;
      const coord = axis === 'y' ? e.clientY : e.clientX;
      const cross = axis === 'y' ? e.clientX : e.clientY;
      const delta = coord - startCoord;
      const crossDelta = cross - startCross;

      if (lockedDirection === null) {
        if (Math.abs(delta) < 6 && Math.abs(crossDelta) < 6) return;
        lockedDirection = Math.abs(delta) >= Math.abs(crossDelta) ? 'match' : 'cross';
        if (lockedDirection === 'cross') {
          pointerActive = false;
          return;
        }
        surface.style.willChange = 'transform, opacity';
        surface.setAttribute('data-swiping', 'true');
        setIsDragging(true);
      }

      const now = performance.now();
      const dtMs = Math.max(1, now - lastTs);
      const instantV = (coord - lastCoord) / dtMs;
      velocity = velocity * 0.45 + instantV * 0.55;
      lastCoord = coord;
      lastTs = now;

      // Rubber-band curve when dragging opposite the dismiss direction
      currentOffset =
        delta < 0
          ? -((Math.abs(delta) * 48) / (Math.abs(delta) + 48 / oppositeResistance))
          : delta;

      applyTransform(currentOffset, velocity);
    };

    const finishDrag = () => {
      if (!pointerActive) return;
      pointerActive = false;
      pointerId = null;
      setIsDragging(false);

      if (lockedDirection !== 'match') {
        resetVisuals();
        return;
      }

      const shouldDismiss =
        Boolean(onDismissRef.current) &&
        (currentOffset >= threshold || (currentOffset > 36 && velocity >= velocityThreshold));

      if (shouldDismiss) {
        const exitTarget = axis === 'y' ? Math.max(window.innerHeight * 0.55, 360) : 340;
        animateTo(exitTarget, () => {
          resetVisuals();
          onDismissRef.current?.();
        });
      } else {
        animateTo(0);
      }
    };

    dragTarget.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', finishDrag, { passive: true });
    window.addEventListener('pointercancel', finishDrag, { passive: true });

    return () => {
      dragTarget.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      if (rafId !== null) cancelAnimationFrame(rafId);
      resetVisuals();
    };
  }, [axis, enabled, oppositeResistance, threshold, tiltDeg, velocityThreshold]);

  return {
    targetRef,
    handleRef,
    isDragging
  };
}
