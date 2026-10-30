import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface FloatingHeartsBackgroundProps {
  className?: string;
}

export const FloatingHeartsBackground: React.FC<FloatingHeartsBackgroundProps> = ({ className = '' }) => {
  const [targetElement, setTargetElement] = useState<HTMLElement | null>(() => {
    if (typeof document !== 'undefined') {
      return document.getElementById('ambient-effects-root') || document.body;
    }
    return null;
  });

  useEffect(() => {
    const target = document.getElementById('ambient-effects-root') || document.body;
    setTargetElement(target);
  }, []);

  // 20 staggered floating hearts spread all over the entire screen with negative delays
  // so hearts are immediately visible across the whole viewport (bottom, middle, top)
  const hearts = [
    { id: 1, left: '3%', duration: '11s', delay: '-2s', size: 20, opacity: 0.45 },
    { id: 2, left: '8%', duration: '14s', delay: '-8s', size: 15, opacity: 0.35 },
    { id: 3, left: '15%', duration: '9.5s', delay: '-4s', size: 24, opacity: 0.5 },
    { id: 4, left: '22%', duration: '13s', delay: '-10s', size: 16, opacity: 0.38 },
    { id: 5, left: '29%', duration: '10s', delay: '-1s', size: 22, opacity: 0.48 },
    { id: 6, left: '36%', duration: '12.5s', delay: '-6s', size: 18, opacity: 0.42 },
    { id: 7, left: '44%', duration: '11s', delay: '-9s', size: 26, opacity: 0.52 },
    { id: 8, left: '51%', duration: '14.5s', delay: '-3s', size: 17, opacity: 0.4 },
    { id: 9, left: '58%', duration: '9s', delay: '-7s', size: 23, opacity: 0.46 },
    { id: 10, left: '65%', duration: '12s', delay: '-11s', size: 19, opacity: 0.44 },
    { id: 11, left: '72%', duration: '10.5s', delay: '-5s', size: 25, opacity: 0.5 },
    { id: 12, left: '79%', duration: '13.5s', delay: '-2.5s', size: 16, opacity: 0.36 },
    { id: 13, left: '86%', duration: '9.8s', delay: '-8.5s', size: 22, opacity: 0.48 },
    { id: 14, left: '92%', duration: '11.8s', delay: '-4.2s', size: 18, opacity: 0.4 },
    { id: 15, left: '97%', duration: '14s', delay: '-1.5s', size: 24, opacity: 0.46 },
    { id: 16, left: '12%', duration: '12s', delay: '-12s', size: 17, opacity: 0.38 },
    { id: 17, left: '26%', duration: '10.8s', delay: '-6.5s', size: 21, opacity: 0.45 },
    { id: 18, left: '40%', duration: '13.2s', delay: '-3.8s', size: 15, opacity: 0.35 },
    { id: 19, left: '62%', duration: '11.2s', delay: '-9.5s', size: 20, opacity: 0.44 },
    { id: 20, left: '83%', duration: '12.8s', delay: '-7.2s', size: 25, opacity: 0.5 },
  ];

  const content = (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 w-screen h-screen overflow-hidden z-0 select-none ${className}`}
      style={{ width: '100vw', height: '100vh', left: 0, top: 0, right: 0, bottom: 0 }}
    >
      {/* Ambient Pink & Rose Glow Orbs surrounding entire screen including edges & footer */}
      <div className="absolute -top-20 left-1/4 w-[480px] h-[480px] rounded-full bg-pink-500/15 blur-[140px] pointer-events-none animate-pulse" />
      <div className="absolute top-1/3 -right-20 w-[520px] h-[520px] rounded-full bg-rose-500/15 blur-[150px] pointer-events-none" />
      <div className="absolute -bottom-24 left-1/4 w-[580px] h-[580px] rounded-full bg-fuchsia-500/15 blur-[160px] pointer-events-none" />
      <div className="absolute bottom-6 right-6 w-[420px] h-[420px] rounded-full bg-pink-600/10 blur-[130px] pointer-events-none" />
      <div className="absolute top-1/2 left-2 w-[350px] h-[350px] rounded-full bg-rose-600/10 blur-[120px] pointer-events-none" />

      {/* Floating Hearts Loop spanning across the full screen width and height */}
      {hearts.map((h) => (
        <div
          key={h.id}
          className="absolute bottom-[-50px] animate-floating-heart"
          style={{
            left: h.left,
            animationDuration: h.duration,
            animationDelay: h.delay,
            opacity: h.opacity
          }}
        >
          <svg
            width={h.size}
            height={h.size}
            viewBox="0 0 24 24"
            fill="currentColor"
            className="text-pink-400 drop-shadow-[0_0_12px_rgba(244,63,94,0.75)]"
          >
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
          </svg>
        </div>
      ))}
    </div>
  );

  if (!targetElement) return null;
  return createPortal(content, targetElement);
};
