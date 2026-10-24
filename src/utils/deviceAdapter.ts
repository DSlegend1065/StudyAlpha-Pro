/**
 * Device & GUI Hardware Performance Adapter
 * Automatically detects device capabilities, forces 120Hz high-refresh rate rendering hints,
 * and enables GPU hardware-accelerated composition for the ultra-smooth interaction feel.
 */

export interface DeviceProfile {
  isLowEnd: boolean;
  isTouchDevice: boolean;
  devicePixelRatio: number;
  hardwareConcurrency: number;
  supportsTouch: boolean;
  hasReducedMotion: boolean;
  targetRefreshRate: number; // e.g. 120Hz
}

let highRefreshLoopActive = false;

/**
 * Primes the browser animation compositor to target maximum refresh rates (up to 120Hz / 144Hz).
 * Modern mobile GPUs and ProMotion displays lock into 120Hz when active RAF frames occur during touch/scroll.
 */
export function lockHighRefreshRateCompositor(): () => void {
  if (typeof window === 'undefined' || highRefreshLoopActive) return () => {};

  highRefreshLoopActive = true;
  let rafId: number;

  const keepAliveLoop = () => {
    if (!highRefreshLoopActive) return;
    rafId = requestAnimationFrame(keepAliveLoop);
  };

  rafId = requestAnimationFrame(keepAliveLoop);

  return () => {
    highRefreshLoopActive = false;
    if (rafId) cancelAnimationFrame(rafId);
  };
}

export function detectAndApplyDeviceOptimizations(): DeviceProfile {
  if (typeof window === 'undefined') {
    return {
      isLowEnd: false,
      isTouchDevice: false,
      devicePixelRatio: 1,
      hardwareConcurrency: 4,
      supportsTouch: false,
      hasReducedMotion: false,
      targetRefreshRate: 120
    };
  }

  const nav = navigator as any;
  const cores = nav.hardwareConcurrency || 4;
  const memory = nav.deviceMemory || 4;
  const connection = nav.connection || nav.mozConnection || nav.webkitConnection;
  const saveData = connection?.saveData || false;
  const effectiveType = connection?.effectiveType || '4g';
  const hasReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouchDevice = 'ontouchstart' in window || nav.maxTouchPoints > 0;

  // Detect low-power or budget device
  const isLowEnd =
    cores <= 2 ||
    memory <= 2 ||
    saveData ||
    effectiveType === '2g' ||
    effectiveType === 'slow-2g' ||
    hasReducedMotion;

  const root = document.documentElement;

  // 1. Force 120Hz target timing custom properties
  root.style.setProperty('--target-fps', '120');
  root.style.setProperty('--frame-time-ms', '8.33ms');

  // 2. Enable Root Hardware-Accelerated Composition Engine
  root.style.setProperty('-webkit-transform', 'translate3d(0, 0, 0)');
  root.style.setProperty('transform', 'translate3d(0, 0, 0)');
  root.style.setProperty('backface-visibility', 'hidden');
  root.style.setProperty('-webkit-backface-visibility', 'hidden');
  root.style.setProperty('perspective', '1000px');
  root.style.setProperty('-webkit-perspective', '1000px');

  // 3. Smooth scrolling and touch optimizations for high refresh rate
  root.style.setProperty('touch-action', 'manipulation');
  root.style.setProperty('-webkit-tap-highlight-color', 'transparent');

  // Apply device performance mode class to html element
  if (isLowEnd) {
    root.classList.add('low-end-device');
  } else {
    root.classList.remove('low-end-device');
    root.classList.add('high-performance-gpu');
    root.classList.add('mode-120hz');
  }

  if (isTouchDevice) {
    root.classList.add('touch-device');
  }

  if (window.devicePixelRatio >= 2) {
    root.classList.add('high-dpi');
  }

  // Inject 120Hz hardware acceleration global CSS rules dynamically if not already present
  if (!document.getElementById('hardware-accel-120hz-style')) {
    const styleEl = document.createElement('style');
    styleEl.id = 'hardware-accel-120hz-style';
    styleEl.textContent = `
      html, body {
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
        text-rendering: optimizeLegibility;
      }
      .high-performance-gpu .hardware-accelerated,
      .high-performance-gpu main,
      .high-performance-gpu .interactive-card {
        -webkit-transform: translateZ(0);
        transform: translateZ(0);
        will-change: transform, opacity;
        contain: layout style paint;
      }
      @media (prefers-reduced-motion: no-preference) {
        * {
          scroll-behavior: smooth !important;
        }
      }
    `;
    document.head.appendChild(styleEl);
  }

  // Lock 120Hz RAF loop on interactive devices
  if (!isLowEnd) {
    lockHighRefreshRateCompositor();
  }

  // Set CSS custom property for dynamic viewport height
  const setDvh = () => {
    const dvh = window.innerHeight * 0.01;
    root.style.setProperty('--vh', `${dvh}px`);
  };
  setDvh();

  window.addEventListener('resize', setDvh, { passive: true });
  window.addEventListener('orientationchange', setDvh, { passive: true });

  return {
    isLowEnd,
    isTouchDevice,
    devicePixelRatio: window.devicePixelRatio || 1,
    hardwareConcurrency: cores,
    supportsTouch: isTouchDevice,
    hasReducedMotion,
    targetRefreshRate: isLowEnd ? 60 : 120
  };
}
