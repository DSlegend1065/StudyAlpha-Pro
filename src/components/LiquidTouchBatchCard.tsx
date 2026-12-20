import React, { useCallback, useRef, useState } from 'react';
import { motion } from 'framer-motion';

export type LiquidBatchTone = 'next_toppers' | 'pw' | 'science_and_fun' | 'mps' | 'custom';

interface RippleItem {
  id: number;
  x: number;
  y: number;
}

interface LiquidTouchBatchCardProps {
  batchId: string;
  onClick: () => void;
  className?: string;
  motionProps?: Record<string, unknown>;
  children: React.ReactNode;
}

function getBatchTone(batchId: string): LiquidBatchTone {
  const id = batchId.toLowerCase();
  if (id === 'next_toppers') return 'next_toppers';
  if (id === 'pw') return 'pw';
  if (id === 'science_and_fun') return 'science_and_fun';
  if (id === 'mps' || id === 'mps_works') return 'mps';
  return 'custom';
}

export const LiquidTouchBatchCard: React.FC<LiquidTouchBatchCardProps> = ({
  batchId,
  onClick,
  className = '',
  motionProps = {},
  children
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const rippleCounterRef = useRef<number>(0);
  const [ripples, setRipples] = useState<RippleItem[]>([]);
  const tone = getBatchTone(batchId);

  const updatePointerCss = useCallback((clientX: number, clientY: number) => {
    const el = cardRef.current;
    if (!el) return;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const rx = (0.5 - py) * 7.5;
      const ry = (px - 0.5) * 7.5;
      el.style.setProperty('--lt-x', `${(px * 100).toFixed(2)}%`);
      el.style.setProperty('--lt-y', `${(py * 100).toFixed(2)}%`);
      el.style.setProperty('--lt-rx', `${rx.toFixed(2)}deg`);
      el.style.setProperty('--lt-ry', `${ry.toFixed(2)}deg`);
      el.style.setProperty('--lt-active', '1');
    });
  }, []);

  const resetPointerCss = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    el.style.setProperty('--lt-rx', '0deg');
    el.style.setProperty('--lt-ry', '0deg');
    el.style.setProperty('--lt-active', '0');
  }, []);

  const spawnRipple = useCallback((clientX: number, clientY: number) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const id = ++rippleCounterRef.current;
    setRipples((prev) => [...prev.slice(-2), { id, x, y }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((item) => item.id !== id));
    }, 620);
  }, []);

  return (
    <motion.div
      {...motionProps}
      ref={cardRef}
      data-batch-tone={tone}
      data-cursor-target="card"
      role="button"
      tabIndex={0}
      onClick={(e) => {
        spawnRipple(e.clientX, e.clientY);
        onClick();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      onPointerMove={(e) => {
        updatePointerCss(e.clientX, e.clientY);
      }}
      onPointerDown={(e) => {
        updatePointerCss(e.clientX, e.clientY);
        spawnRipple(e.clientX, e.clientY);
      }}
      onPointerLeave={resetPointerCss}
      onPointerUp={() => {
        window.setTimeout(resetPointerCss, 140);
      }}
      onPointerCancel={resetPointerCss}
      className={`liquid-touch-batch-card group relative overflow-hidden cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70 ${className}`}
    >
      {/* Dynamic liquid specular refraction sheen following finger/cursor */}
      <span className="liquid-touch-sheen pointer-events-none" aria-hidden="true" />
      {/* Subtle prismatic top rim refraction */}
      <span className="liquid-touch-rim pointer-events-none" aria-hidden="true" />

      {/* Organic water-touch ripple rings */}
      {ripples.map((r) => (
        <span
          key={r.id}
          aria-hidden="true"
          className="liquid-touch-ripple pointer-events-none"
          style={{ left: `${r.x}px`, top: `${r.y}px` }}
        />
      ))}

      {/* Card content stays crisp above glass optical layers */}
      <div className="relative z-10 flex flex-col justify-between h-full w-full">
        {children}
      </div>
    </motion.div>
  );
};
