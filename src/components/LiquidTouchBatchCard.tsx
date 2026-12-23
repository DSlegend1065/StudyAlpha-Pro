import React, { useCallback, useRef } from 'react';
import { motion } from 'framer-motion';

export type LiquidBatchTone = 'next_toppers' | 'pw' | 'science_and_fun' | 'mps' | 'custom';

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
  const rippleLayerRef = useRef<HTMLDivElement | null>(null);
  const tone = getBatchTone(batchId);

  // Zero-re-render DOM ripple on compositor thread only
  const spawnRipple = useCallback((clientX: number, clientY: number) => {
    if (
      typeof document !== 'undefined' &&
      (document.documentElement.classList.contains('low-end-device') ||
        document.documentElement.getAttribute('data-3d-effects') === 'off')
    ) {
      return;
    }
    const el = cardRef.current;
    const layer = rippleLayerRef.current;
    if (!el || !layer) return;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    // Cap simultaneous ripple nodes to 2
    while (layer.childElementCount >= 2 && layer.firstElementChild) {
      layer.removeChild(layer.firstElementChild);
    }

    const span = document.createElement('span');
    span.className = 'liquid-touch-ripple';
    span.style.left = `${x.toFixed(1)}px`;
    span.style.top = `${y.toFixed(1)}px`;
    const cleanupTimer = window.setTimeout(() => {
      span.remove();
    }, 750);
    span.addEventListener(
      'animationend',
      () => {
        window.clearTimeout(cleanupTimer);
        span.remove();
      },
      { once: true }
    );
    layer.appendChild(span);
  }, []);

  return (
    <motion.div
      {...motionProps}
      ref={cardRef}
      data-batch-tone={tone}
      data-cursor-target="card"
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      onPointerDown={(e) => {
        spawnRipple(e.clientX, e.clientY);
      }}
      className={`liquid-touch-batch-card group relative overflow-hidden cursor-pointer select-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-400/50 ${className}`}
    >
      {/* Zero-re-render water-touch ripple container */}
      <div
        ref={rippleLayerRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[4]"
      />

      {/* Card content stays crisp */}
      <div className="relative z-10 flex flex-col justify-between h-full w-full">
        {children}
      </div>
    </motion.div>
  );
};
