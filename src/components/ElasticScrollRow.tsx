import React, { useRef, useEffect } from 'react';

interface ElasticScrollRowProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Frictionless Horizontal Elastic Swipe Row (120fps GPU Compositor)
 * - Supports native touch horizontal scrolling AND desktop pointer drag-scroll
 * - Applies subtle velocity/rubber-band skew resistance when pulled past edges
 * - Scopes `will-change: transform` strictly during active drag/spring and clears at rest
 */
export const ElasticScrollRow: React.FC<ElasticScrollRowProps> = ({
  children,
  className = ''
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = scrollRef.current;
    const inner = innerRef.current;
    if (!scroller || !inner) return;

    let offset = 0;
    let velocity = 0;
    let dragging = false;
    let startX = 0;
    let cachedMaxScroll = 0;
    let lastTime = performance.now();
    let rafId: number | null = null;
    let wheelResetTimer: number | null = null;

    // Desktop pointer drag-to-scroll state
    let mouseDown = false;
    let mouseStartX = 0;
    let mouseStartScrollLeft = 0;
    let movedPastClick = false;
    let suppressClick = false;

    const STIFFNESS = 340;
    const DAMPING = 22;
    const MAX_OVERDRAG = 42;

    const applyTransform = (x: number) => {
      if (Math.abs(x) < 0.15 && !dragging && Math.abs(velocity) < 1.5) {
        inner.style.transform = '';
        inner.style.willChange = 'auto';
        return;
      }
      inner.style.willChange = 'transform';
      const skewDeg = Math.max(-1.6, Math.min(1.6, -(x / MAX_OVERDRAG) * 1.4));
      inner.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0) skewX(${skewDeg.toFixed(2)}deg)`;
    };

    const tickSpring = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dtTotal = Math.min(Math.max(rawDt, 0.001), 0.032);

      if (!dragging) {
        const sub = Math.max(1, Math.ceil(dtTotal / 0.005));
        const dt = dtTotal / sub;
        for (let i = 0; i < sub; i++) {
          const force = -STIFFNESS * offset - DAMPING * velocity;
          velocity += force * dt;
          offset += velocity * dt;
        }
        if (Math.abs(offset) < 0.15 && Math.abs(velocity) < 1.5) {
          offset = 0;
          velocity = 0;
          applyTransform(0);
          rafId = null;
          return;
        }
      }

      applyTransform(offset);
      rafId = requestAnimationFrame(tickSpring);
    };

    const ensureLoop = () => {
      if (rafId === null) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tickSpring);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (!e.touches.length) return;
      startX = e.touches[0].clientX;
      cachedMaxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!e.touches.length) return;
      const delta = e.touches[0].clientX - startX;
      const atLeft = scroller.scrollLeft <= 1;
      const atRight = scroller.scrollLeft >= cachedMaxScroll - 1;

      if ((atLeft && delta > 4) || (atRight && delta < -4)) {
        dragging = true;
        const absD = Math.abs(delta);
        const rubber = (MAX_OVERDRAG * absD) / (absD + 120);
        offset = Math.sign(delta) * rubber;
        applyTransform(offset);
      } else if (dragging) {
        dragging = false;
        ensureLoop();
      }
    };

    const onTouchEnd = () => {
      if (dragging) {
        dragging = false;
        velocity = -Math.sign(offset) * 140;
        ensureLoop();
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      mouseDown = true;
      movedPastClick = false;
      mouseStartX = e.clientX;
      mouseStartScrollLeft = scroller.scrollLeft;
      cachedMaxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!mouseDown) return;
      const dx = e.clientX - mouseStartX;
      if (!movedPastClick && Math.abs(dx) < 6) return;
      movedPastClick = true;
      suppressClick = true;

      const targetScroll = mouseStartScrollLeft - dx;
      if (targetScroll < 0) {
        scroller.scrollLeft = 0;
        const over = Math.abs(targetScroll);
        dragging = true;
        offset = (MAX_OVERDRAG * over) / (over + 120);
        applyTransform(offset);
      } else if (targetScroll > cachedMaxScroll) {
        scroller.scrollLeft = cachedMaxScroll;
        const over = targetScroll - cachedMaxScroll;
        dragging = true;
        offset = -((MAX_OVERDRAG * over) / (over + 120));
        applyTransform(offset);
      } else {
        scroller.scrollLeft = targetScroll;
        if (dragging) {
          dragging = false;
          ensureLoop();
        }
      }
    };

    const onMouseUp = () => {
      if (!mouseDown) return;
      mouseDown = false;
      if (dragging) {
        dragging = false;
        velocity = -Math.sign(offset) * 140;
        ensureLoop();
      }
      if (suppressClick) {
        window.setTimeout(() => {
          suppressClick = false;
        }, 40);
      }
    };

    const onClickCapture = (e: MouseEvent) => {
      if (suppressClick) {
        e.preventDefault();
        e.stopPropagation();
        suppressClick = false;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 4) return;
      const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
      const hitLeft = scroller.scrollLeft <= 1 && e.deltaX < 0;
      const hitRight = scroller.scrollLeft >= maxScroll - 1 && e.deltaX > 0;
      if (hitLeft || hitRight) {
        offset = Math.max(-MAX_OVERDRAG * 0.7, Math.min(MAX_OVERDRAG * 0.7, offset - e.deltaX * 0.22));
        dragging = true;
        applyTransform(offset);
        if (wheelResetTimer !== null) clearTimeout(wheelResetTimer);
        wheelResetTimer = window.setTimeout(() => {
          dragging = false;
          velocity = -Math.sign(offset) * 120;
          ensureLoop();
        }, 65);
      }
    };

    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: true });
    scroller.addEventListener('touchend', onTouchEnd, { passive: true });
    scroller.addEventListener('touchcancel', onTouchEnd, { passive: true });
    scroller.addEventListener('mousedown', onMouseDown, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('mouseup', onMouseUp, { passive: true });
    scroller.addEventListener('click', onClickCapture, { capture: true });
    scroller.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('touchend', onTouchEnd);
      scroller.removeEventListener('touchcancel', onTouchEnd);
      scroller.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      scroller.removeEventListener('click', onClickCapture, { capture: true });
      scroller.removeEventListener('wheel', onWheel);
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (wheelResetTimer !== null) clearTimeout(wheelResetTimer);
    };
  }, []);

  return (
    <div
      ref={scrollRef}
      data-swipeable="true"
      className={`overflow-x-auto scrollbar-none ${className}`}
      style={{ overscrollBehaviorX: 'contain' }}
    >
      <div ref={innerRef} className="inline-flex min-w-full items-center">
        {children}
      </div>
    </div>
  );
};
