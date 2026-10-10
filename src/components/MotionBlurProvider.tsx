import React, { createContext, useContext, useEffect, useRef, ReactNode } from 'react';

interface MotionBlurContextType {
  motionBlurEnabled: boolean;
  motionBlurIntensity: 'hard';
  deviceTier: 'high' | 'standard';
}

const MotionBlurContext = createContext<MotionBlurContextType>({
  motionBlurEnabled: true,
  motionBlurIntensity: 'hard',
  deviceTier: 'standard'
});

export const useMotionBlur = () => useContext(MotionBlurContext);

interface MotionBlurProviderProps {
  children: ReactNode;
}

export const MotionBlurProvider: React.FC<MotionBlurProviderProps> = ({ children }) => {
  // Motion blur is fixed ON by default with hard blur (no toggle or touch smear)
  const motionBlurEnabled = true;
  const motionBlurIntensity: 'hard' = 'hard';

  const feBlurRef = useRef<SVGFEGaussianBlurElement | null>(null);
  const lastPosRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const velocityRef = useRef<{ vx: number; vy: number }>({ vx: 0, vy: 0 });
  const animFrameRef = useRef<number | null>(null);

  // Device GPU capabilities detection
  const isHighEndRef = useRef<boolean>(false);
  const [deviceTier, setDeviceTier] = React.useState<'high' | 'standard'>('standard');

  useEffect(() => {
    // 1. Detect hardware concurrency, devicePixelRatio, and GPU capabilities
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    const isHighEnd = (dpr >= 2 && cores >= 6) || cores >= 8;
    isHighEndRef.current = isHighEnd;
    setDeviceTier(isHighEnd ? 'high' : 'standard');

    const root = document.documentElement;
    root.setAttribute('data-device-gpu', isHighEnd ? 'high' : 'standard');

    // Enhanced intensity settings tailored to user's GPU tier
    const intensityFactor = isHighEnd ? 2.5 : 2.0;
    const maxBlur = isHighEnd ? 42 : 32;

    let lastScrollY = window.scrollY;
    let lastScrollX = window.scrollX;
    let lastScrollTime = performance.now();

    // 2. Scroll velocity listener (supports 60fps / 120Hz high refresh rate)
    const handleScroll = () => {
      const now = performance.now();
      const dt = Math.max(1, now - lastScrollTime);
      const dy = window.scrollY - lastScrollY;
      const dx = window.scrollX - lastScrollX;

      // Normalize to 60fps equivalent frame step (16.6ms)
      const vy = (dy / dt) * 16.6;
      const vx = (dx / dt) * 16.6;

      velocityRef.current.vx = Math.max(-120, Math.min(120, velocityRef.current.vx * 0.3 + vx * 0.7));
      velocityRef.current.vy = Math.max(-120, Math.min(120, velocityRef.current.vy * 0.3 + vy * 0.7));

      lastScrollY = window.scrollY;
      lastScrollX = window.scrollX;
      lastScrollTime = now;
    };

    // 3. Pointer & Touch swipe tracking (No touch smears, strictly pure GPU velocity)
    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        lastPosRef.current = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          time: performance.now()
        };
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 0) return;
      const now = performance.now();
      const touch = e.touches[0];

      if (!lastPosRef.current) {
        lastPosRef.current = { x: touch.clientX, y: touch.clientY, time: now };
        return;
      }

      const dt = Math.max(4, now - lastPosRef.current.time);
      const dx = touch.clientX - lastPosRef.current.x;
      const dy = touch.clientY - lastPosRef.current.y;

      const vx = (dx / dt) * 16.6;
      const vy = (dy / dt) * 16.6;

      velocityRef.current.vx = Math.max(-120, Math.min(120, velocityRef.current.vx * 0.25 + vx * 0.75));
      velocityRef.current.vy = Math.max(-120, Math.min(120, velocityRef.current.vy * 0.25 + vy * 0.75));

      lastPosRef.current = { x: touch.clientX, y: touch.clientY, time: now };
    };

    const handleTouchEnd = () => {
      lastPosRef.current = null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
        lastPosRef.current = { x: e.clientX, y: e.clientY, time: performance.now() };
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.buttons === 0) return;
      const now = performance.now();
      if (!lastPosRef.current) {
        lastPosRef.current = { x: e.clientX, y: e.clientY, time: now };
        return;
      }

      const dt = Math.max(4, now - lastPosRef.current.time);
      const dx = e.clientX - lastPosRef.current.x;
      const dy = e.clientY - lastPosRef.current.y;

      const vx = (dx / dt) * 16.6;
      const vy = (dy / dt) * 16.6;

      velocityRef.current.vx = Math.max(-120, Math.min(120, velocityRef.current.vx * 0.3 + vx * 0.7));
      velocityRef.current.vy = Math.max(-120, Math.min(120, velocityRef.current.vy * 0.3 + vy * 0.7));

      lastPosRef.current = { x: e.clientX, y: e.clientY, time: now };
    };

    const handlePointerUp = () => {
      lastPosRef.current = null;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });

    // 4. Native 60fps/120Hz Animation Loop: velocity decay & full-screen CSS variable injection
    let prevFrameTime = performance.now();
    const renderLoop = (time: number) => {
      const delta = Math.min(2.5, Math.max(0.2, (time - prevFrameTime) / 16.67));
      prevFrameTime = time;

      // Exponential damping decay
      const decay = Math.pow(0.86, delta);
      velocityRef.current.vx *= decay;
      velocityRef.current.vy *= decay;

      if (Math.abs(velocityRef.current.vx) < 0.05) velocityRef.current.vx = 0;
      if (Math.abs(velocityRef.current.vy) < 0.05) velocityRef.current.vy = 0;

      // Compute enhanced hard motion blur values
      const blurX = Math.min(maxBlur, Math.abs(velocityRef.current.vx) * 0.65 * intensityFactor);
      const blurY = Math.min(maxBlur, Math.abs(velocityRef.current.vy) * 0.65 * intensityFactor);
      const totalBlur = Math.min(maxBlur, Math.hypot(blurX, blurY));

      // Inject GPU-accelerated CSS variables onto document root for FULL SCREEN coverage
      root.style.setProperty('--mb-x', `${blurX.toFixed(2)}px`);
      root.style.setProperty('--mb-y', `${blurY.toFixed(2)}px`);
      root.style.setProperty('--mb-total', `${totalBlur.toFixed(2)}px`);
      root.style.setProperty('--mb-vx', `${velocityRef.current.vx.toFixed(2)}`);
      root.style.setProperty('--mb-vy', `${velocityRef.current.vy.toFixed(2)}`);

      // Update full screen SVG filter
      if (feBlurRef.current) {
        feBlurRef.current.setAttribute('stdDeviation', `${blurX.toFixed(2)} ${blurY.toFixed(2)}`);
      }

      animFrameRef.current = requestAnimationFrame(renderLoop);
    };

    animFrameRef.current = requestAnimationFrame(renderLoop);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, []);

  return (
    <MotionBlurContext.Provider
      value={{
        motionBlurEnabled,
        motionBlurIntensity,
        deviceTier
      }}
    >
      {/* Full-Screen Edge-to-Edge SVG Filter Definition for Hard Motion Blur */}
      <svg
        className="pointer-events-none fixed -top-[9999px] -left-[9999px] w-0 h-0 opacity-0"
        aria-hidden="true"
      >
        <defs>
          <filter id="hard-motion-blur" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur ref={feBlurRef} stdDeviation="0 0" />
          </filter>
        </defs>
      </svg>

      {children}
    </MotionBlurContext.Provider>
  );
};
