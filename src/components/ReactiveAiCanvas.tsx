import React, { useEffect, useRef } from 'react';

export type ReactiveCanvasMode = 'idle' | 'listening' | 'thinking' | 'speaking';

interface ReactiveAiCanvasProps {
  mode: ReactiveCanvasMode;
  voiceLevel?: number;
  className?: string;
}

/**
 * Single unified Gemini-smartphone dark-theme flowing silk wave animation.
 * Smoothly reacts to touch/pointer ripples, live user microphone amplitude, and Yuki's voice output.
 */
export const ReactiveAiCanvas: React.FC<ReactiveAiCanvasProps> = ({
  mode,
  voiceLevel = 0,
  className = ''
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef<ReactiveCanvasMode>(mode);
  const voiceTargetRef = useRef<number>(voiceLevel);
  const smoothVoiceRef = useRef<number>(0);
  const pointerRef = useRef<{ x: number; y: number; active: boolean; energy: number }>({
    x: 0.5,
    y: 0.52,
    active: false,
    energy: 0
  });

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    voiceTargetRef.current = Math.max(0, Math.min(1, voiceLevel));
  }, [voiceLevel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let phase = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerRef.current.x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      pointerRef.current.y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
      pointerRef.current.active = true;
      pointerRef.current.energy = Math.min(0.65, pointerRef.current.energy + 0.08);
    };

    const onPointerLeave = () => {
      pointerRef.current.active = false;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });

    const waveSpecs = [
      {
        freq: 1.55,
        speed: 1.0,
        ampScale: 1.0,
        yOffset: 0,
        width: 2.6,
        alpha: 0.72,
        colors: ['#38BDF8', '#4285F4', '#8B5CF6', '#EC4899']
      },
      {
        freq: 2.15,
        speed: -0.82,
        ampScale: 0.78,
        yOffset: 10,
        width: 2.1,
        alpha: 0.56,
        colors: ['#60A5FA', '#6366F1', '#C084FC', '#F472B6']
      },
      {
        freq: 1.15,
        speed: 0.62,
        ampScale: 1.18,
        yOffset: -10,
        width: 1.7,
        alpha: 0.42,
        colors: ['#22D3EE', '#4285F4', '#A78BFA', '#FB7185']
      },
      {
        freq: 2.75,
        speed: 1.24,
        ampScale: 0.58,
        yOffset: 5,
        width: 1.35,
        alpha: 0.36,
        colors: ['#818CF8', '#38BDF8', '#F472B6', '#60A5FA']
      }
    ];

    const render = () => {
      const m = modeRef.current;
      const ptr = pointerRef.current;
      ptr.energy = Math.max(0, ptr.energy * 0.94);

      const voiceGoal =
        m === 'listening' || m === 'speaking'
          ? Math.max(0.08, voiceTargetRef.current)
          : m === 'thinking'
          ? 0.24
          : 0;
      smoothVoiceRef.current += (voiceGoal - smoothVoiceRef.current) * 0.14;
      const v = smoothVoiceRef.current;

      const speedMult =
        m === 'listening'
          ? 1.55 + v * 2.2
          : m === 'speaking'
          ? 1.7 + v * 2.4
          : m === 'thinking'
          ? 1.9
          : 0.85;
      phase += 0.017 * speedMult;

      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#131314';
      ctx.fillRect(0, 0, width, height);

      const centerY = height * 0.54;
      const centerX = width * 0.5;

      const glowRadius = Math.min(width, height) * (0.48 + v * 0.16);
      const ambientGrad = ctx.createRadialGradient(
        centerX + (ptr.x - 0.5) * width * 0.14,
        centerY + (ptr.y - 0.5) * height * 0.1,
        12,
        centerX,
        centerY,
        glowRadius
      );

      if (m === 'speaking') {
        ambientGrad.addColorStop(0, `rgba(244, 114, 182, ${0.18 + v * 0.16})`);
        ambientGrad.addColorStop(0.45, `rgba(129, 140, 248, ${0.12 + v * 0.1})`);
        ambientGrad.addColorStop(1, 'rgba(19, 19, 20, 0)');
      } else if (m === 'listening') {
        ambientGrad.addColorStop(0, `rgba(56, 189, 248, ${0.2 + v * 0.18})`);
        ambientGrad.addColorStop(0.45, `rgba(99, 102, 241, ${0.13 + v * 0.1})`);
        ambientGrad.addColorStop(1, 'rgba(19, 19, 20, 0)');
      } else if (m === 'thinking') {
        ambientGrad.addColorStop(0, 'rgba(167, 139, 250, 0.2)');
        ambientGrad.addColorStop(0.48, 'rgba(66, 133, 244, 0.12)');
        ambientGrad.addColorStop(1, 'rgba(19, 19, 20, 0)');
      } else {
        ambientGrad.addColorStop(0, 'rgba(66, 133, 244, 0.13)');
        ambientGrad.addColorStop(0.45, 'rgba(139, 92, 246, 0.08)');
        ambientGrad.addColorStop(1, 'rgba(19, 19, 20, 0)');
      }
      ctx.fillStyle = ambientGrad;
      ctx.fillRect(0, 0, width, height);

      ctx.globalCompositeOperation = 'lighter';

      const baseAmp =
        m === 'listening'
          ? 24 + v * Math.min(82, height * 0.13)
          : m === 'speaking'
          ? 22 + v * Math.min(76, height * 0.12)
          : m === 'thinking'
          ? 26
          : 15 + ptr.energy * 10;

      const step = Math.max(5, Math.round(width / 110));

      for (let wIdx = 0; wIdx < waveSpecs.length; wIdx++) {
        const spec = waveSpecs[wIdx];
        const grad = ctx.createLinearGradient(0, centerY, width, centerY);
        const palette =
          m === 'speaking'
            ? ['#F472B6', '#C084FC', '#60A5FA', '#FB7185']
            : m === 'listening'
            ? ['#22D3EE', '#38BDF8', '#6366F1', '#A78BFA']
            : spec.colors;

        grad.addColorStop(0.0, 'rgba(19, 19, 20, 0)');
        grad.addColorStop(0.14, palette[0]);
        grad.addColorStop(0.42, palette[1]);
        grad.addColorStop(0.7, palette[2]);
        grad.addColorStop(0.88, palette[3]);
        grad.addColorStop(1.0, 'rgba(19, 19, 20, 0)');

        const buildPath = () => {
          ctx.beginPath();
          for (let x = 0; x <= width + step; x += step) {
            const nx = x / width;
            const envelope = Math.pow(Math.sin(nx * Math.PI), 1.45);
            const distPtr = Math.abs(nx - ptr.x);
            const ptrBoost =
              ptr.energy > 0.02 ? Math.exp(-distPtr * distPtr * 18) * ptr.energy * 16 : 0;

            const t = phase * spec.speed + wIdx * 1.15;
            const primary = Math.sin(nx * Math.PI * 2 * spec.freq + t);
            const harmonic = Math.sin(nx * Math.PI * 2 * (spec.freq * 1.85) - t * 1.25) * 0.34;
            const shimmer = Math.cos(nx * Math.PI * 3.2 + phase * 0.7 + wIdx) * 0.16;

            const amp = (baseAmp * spec.ampScale + ptrBoost) * envelope;
            const y = centerY + spec.yOffset + (primary + harmonic + shimmer) * amp;

            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
        };

        buildPath();
        ctx.strokeStyle = grad;
        ctx.lineWidth = spec.width * 4.2;
        ctx.globalAlpha = spec.alpha * (0.15 + v * 0.14);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();

        buildPath();
        ctx.strokeStyle = grad;
        ctx.lineWidth = spec.width;
        ctx.globalAlpha = Math.min(0.95, spec.alpha + v * 0.25);
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`w-full h-full block pointer-events-none select-none ${className}`}
    />
  );
};
