import React, { useRef, useEffect } from 'react';

interface ElasticScrollRowProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Frictionless Horizontal Swipe Row (120fps Native Compositor)
 * - Uses native hardware-accelerated touch scrolling (`touch-action: pan-x pan-y`) with zero JS touch-move overhead
 * - Supports quick desktop click-and-drag scrolling (>8px deadzone) without delaying taps or clicks
 */
export const ElasticScrollRow: React.FC<ElasticScrollRowProps> = ({
  children,
  className = ''
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;

    let mouseDown = false;
    let mouseStartX = 0;
    let mouseStartScrollLeft = 0;
    let suppressClick = false;
    let resetSuppressTimer: number | null = null;

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (resetSuppressTimer !== null) {
        window.clearTimeout(resetSuppressTimer);
        resetSuppressTimer = null;
      }
      mouseDown = true;
      suppressClick = false;
      mouseStartX = e.clientX;
      mouseStartScrollLeft = scroller.scrollLeft;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!mouseDown) return;
      const dx = e.clientX - mouseStartX;
      if (!suppressClick && Math.abs(dx) < 8) return;
      suppressClick = true;
      scroller.scrollLeft = mouseStartScrollLeft - dx;
    };

    const onMouseUp = () => {
      if (!mouseDown) return;
      mouseDown = false;
      if (suppressClick) {
        if (resetSuppressTimer !== null) window.clearTimeout(resetSuppressTimer);
        resetSuppressTimer = window.setTimeout(() => {
          suppressClick = false;
          resetSuppressTimer = null;
        }, 0);
      }
    };

    const onClickCapture = (e: MouseEvent) => {
      if (suppressClick) {
        e.preventDefault();
        e.stopPropagation();
        suppressClick = false;
      }
    };

    scroller.addEventListener('mousedown', onMouseDown, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('mouseup', onMouseUp, { passive: true });
    scroller.addEventListener('click', onClickCapture, { capture: true });

    return () => {
      if (resetSuppressTimer !== null) window.clearTimeout(resetSuppressTimer);
      scroller.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      scroller.removeEventListener('click', onClickCapture, { capture: true });
    };
  }, []);

  return (
    <div
      ref={scrollRef}
      data-swipeable="true"
      className={`overflow-x-auto overflow-y-hidden scrollbar-none no-scrollbar ${className}`}
      style={{
        overscrollBehaviorX: 'contain',
        touchAction: 'pan-x pan-y',
        WebkitOverflowScrolling: 'touch'
      }}
    >
      <div className="inline-flex min-w-full items-center">{children}</div>
    </div>
  );
};
