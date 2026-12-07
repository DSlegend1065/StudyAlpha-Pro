import React, { useEffect, useRef } from 'react';
import type { YukiAvatarState, YukiEmotion } from './YukiLiveAvatar';

interface YukiBottomVoiceWaveProps {
  mode: YukiAvatarState;
  emotion: YukiEmotion;
  voiceLevel: number;
  className?: string;
}

const WAVE_COLORS: Record<YukiEmotion, [string, string, string]> = {
  calm: ['#2563EB', '#38BDF8', '#7C3AED'],
  romantic: ['#EC4899', '#FB7185', '#F59E0B'],
  happy: ['#059669', '#0EA5E9', '#F59E0B'],
  sad: ['#3B82F6', '#6366F1', '#64748B'],
  angry: ['#E11D48', '#F97316', '#DC2626']
};

/**
 * Gemini-Live-style bottom little reactive voice wave.
 * Smoothly moves up and down in real time as the user's voice passes through the mic
 * or as Yuki speaks back, colored to match Yuki's live emotional tone.
 */
export const YukiBottomVoiceWave: React.FC<YukiBottomVoiceWaveProps> = ({
  mode,
  emotion,
  voiceLevel,
  className = ''
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef<YukiAvatarState>(mode);
  const emotionRef = useRef<YukiEmotion>(emotion);
  const targetLevelRef = useRef<number>(voiceLevel);
  const smoothLevelRef = useRef<number>(0);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    emotionRef.current = emotion;
  }, [emotion]);

  useEffect(() => {
    targetLevelRef.current = Math.max(0, Math.min(1, voiceLevel));
  }, [voiceLevel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let phase = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const ribbons = [
      { freq: 2.2, speed: 1.0, ampMult: 1.0, width: 3.0, alpha: 0.92 },
      { freq: 3.1, speed: -1.18, ampMult: 0.72, width: 2.2, alpha: 0.65 },
      { freq: 1.6, speed: 0.76, ampMult: 0.56, width: 1.8, alpha: 0.45 }
    ];

    const draw = () => {
      const m = modeRef.current;
      const emo = emotionRef.current;
      const palette = WAVE_COLORS[emo] || WAVE_COLORS.calm;

      const goal =
        m === 'listening' || m === 'speaking'
          ? Math.max(0.08, targetLevelRef.current)
          : m === 'thinking'
          ? 0.22
          : 0.05;

      // Fast attack, silky release so voice peaks pop up and down naturally
      const easing = goal > smoothLevelRef.current ? 0.34 : 0.14;
      smoothLevelRef.current += (goal - smoothLevelRef.current) * easing;
      const lv = smoothLevelRef.current;

      phase += 0.055 + lv * 0.14;

      ctx.clearRect(0, 0, width, height);

      const midY = height * 0.52;
      const maxAmp = Math.max(6, height * 0.42);
      const amp = 3.5 + lv * maxAmp;

      // Subtle pill glow beneath the active little wave
      const glowGrad = ctx.createRadialGradient(
        width * 0.5,
        midY,
        4,
        width * 0.5,
        midY,
        width * 0.46
      );
      glowGrad.addColorStop(0, `${palette[0]}26`);
      glowGrad.addColorStop(0.6, `${palette[1]}14`);
      glowGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glowGrad;
      ctx.fillRect(0, 0, width, height);

      const step = Math.max(3, Math.round(width / 90));

      for (let r = 0; r < ribbons.length; r++) {
        const spec = ribbons[r];
        const grad = ctx.createLinearGradient(0, midY, width, midY);
        grad.addColorStop(0.0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.15, palette[0]);
        grad.addColorStop(0.5, palette[1]);
        grad.addColorStop(0.85, palette[2]);
        grad.addColorStop(1.0, 'rgba(255,255,255,0)');

        ctx.beginPath();
        for (let x = 0; x <= width + step; x += step) {
          const nx = x / width;
          const env = Math.pow(Math.sin(nx * Math.PI), 1.6);
          const t = phase * spec.speed + r * 1.4;
          const yOffset =
            (Math.sin(nx * Math.PI * 2 * spec.freq + t) * 0.72 +
              Math.sin(nx * Math.PI * 2 * (spec.freq * 1.7) - t * 1.2) * 0.28) *
            amp *
            spec.ampMult *
            env;
          const y = midY + yOffset;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        ctx.strokeStyle = grad;
        ctx.lineWidth = spec.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalAlpha = spec.alpha;
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <div className={`w-full max-w-xs sm:max-w-sm h-14 mx-auto ${className}`}>
      <canvas ref={canvasRef} aria-hidden="true" className="w-full h-full block" />
    </div>
  );
};
