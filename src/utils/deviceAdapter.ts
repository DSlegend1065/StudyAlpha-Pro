/**
 * Device & Hardware Capability Adapter
 * Dynamically tailors UI/UX transitions, GPU blur layers, and compositor timings
 * to each user's real device class (low-end / budget mobile -> calm normal animations;
 * high-end -> smooth Liquid Acrylic 120Hz physics).
 */

export type AnimationTier = 'full' | 'balanced' | 'calm';

export interface DeviceProfile {
  isLowEnd: boolean;
  isMidTier: boolean;
  isTouchDevice: boolean;
  devicePixelRatio: number;
  deviceMemoryGb: number | null;
  hardwareConcurrency: number;
  effectiveType: string;
  saveData: boolean;
  supportsTouch: boolean;
  hasReducedMotion: boolean;
  targetRefreshRate: number;
  animationTier: AnimationTier;
  enableBackdropBlur: boolean;
  enableAmbientOrbs: boolean;
}

export interface AdaptiveDeviceOverrides {
  animationTier?: AnimationTier;
  enableBackdropBlur?: boolean;
  enableAmbientOrbs?: boolean;
}

export const DEVICE_PROFILE_EVENT = 'study-alpha-device-profile';

let currentProfile: DeviceProfile | null = null;
let listenersBound = false;

function computeRawHardwareProfile(): DeviceProfile {
  if (typeof window === 'undefined') {
    return {
      isLowEnd: false,
      isMidTier: false,
      isTouchDevice: false,
      devicePixelRatio: 1,
      deviceMemoryGb: null,
      hardwareConcurrency: 4,
      effectiveType: '4g',
      saveData: false,
      supportsTouch: false,
      hasReducedMotion: false,
      targetRefreshRate: 60,
      animationTier: 'balanced',
      enableBackdropBlur: true,
      enableAmbientOrbs: true
    };
  }

  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: {
      effectiveType?: string;
      saveData?: boolean;
    };
    mozConnection?: {
      effectiveType?: string;
      saveData?: boolean;
    };
    webkitConnection?: {
      effectiveType?: string;
      saveData?: boolean;
    };
  };

  const cores = nav.hardwareConcurrency || 4;
  const deviceMemoryGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
  const effectiveType = conn?.effectiveType || '4g';
  const saveData = Boolean(conn?.saveData);
  const hasReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouchDevice = 'ontouchstart' in window || nav.maxTouchPoints > 0;
  const dpr = window.devicePixelRatio || 1;

  const isSlowNetwork =
    saveData || effectiveType === 'slow-2g' || effectiveType === '2g';

  const isLowMemory = deviceMemoryGb !== null && deviceMemoryGb <= 2;
  const isLowConcurrency = cores <= 2;

  const isLowEnd =
    hasReducedMotion ||
    isLowMemory ||
    isLowConcurrency ||
    saveData ||
    effectiveType === '2g' ||
    effectiveType === 'slow-2g';

  // Enable full 120Hz GPU-composited smoothness on all modern mobile & desktop devices
  const isHighEnd = !isLowEnd && !isSlowNetwork && cores >= 4;

  const animationTier: AnimationTier = isLowEnd ? 'calm' : isHighEnd ? 'full' : 'balanced';

  return {
    isLowEnd,
    isMidTier: !isLowEnd && !isHighEnd,
    isTouchDevice,
    devicePixelRatio: dpr,
    deviceMemoryGb,
    hardwareConcurrency: cores,
    effectiveType,
    saveData,
    supportsTouch: isTouchDevice,
    hasReducedMotion,
    targetRefreshRate: isLowEnd ? 60 : 120,
    animationTier,
    enableBackdropBlur: !hasReducedMotion,
    enableAmbientOrbs: !hasReducedMotion
  };
}

export function applyAdaptiveDeviceMode(overrides?: AdaptiveDeviceOverrides): DeviceProfile {
  const base = computeRawHardwareProfile();

  const mergedTier: AnimationTier =
    overrides?.animationTier && ['full', 'balanced', 'calm'].includes(overrides.animationTier)
      ? overrides.animationTier
      : base.animationTier;

  const effectiveIsLowEnd = base.isLowEnd || base.hasReducedMotion;
  const enableBackdropBlur =
    typeof overrides?.enableBackdropBlur === 'boolean'
      ? overrides.enableBackdropBlur && !base.hasReducedMotion
      : !base.hasReducedMotion;
  const enableAmbientOrbs =
    typeof overrides?.enableAmbientOrbs === 'boolean'
      ? overrides.enableAmbientOrbs && !base.hasReducedMotion
      : !base.hasReducedMotion;

  const targetFps = effectiveIsLowEnd ? 60 : 120;

  const nextProfile: DeviceProfile = {
    ...base,
    isLowEnd: effectiveIsLowEnd,
    animationTier: effectiveIsLowEnd ? 'calm' : mergedTier === 'calm' ? 'balanced' : 'full',
    enableBackdropBlur,
    enableAmbientOrbs,
    targetRefreshRate: targetFps
  };

  currentProfile = nextProfile;

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.style.setProperty('--target-fps', String(nextProfile.targetRefreshRate));
    root.style.setProperty('--frame-time-ms', effectiveIsLowEnd ? '16.67ms' : '8.33ms');
    root.style.setProperty(
      '--spring-ease',
      effectiveIsLowEnd ? 'cubic-bezier(0.2, 0, 0, 1)' : 'cubic-bezier(0.22, 1.24, 0.36, 1)'
    );
    root.style.setProperty(
      '--liquid-ease',
      effectiveIsLowEnd ? 'cubic-bezier(0.2, 0, 0, 1)' : 'cubic-bezier(0.28, 1.38, 0.54, 1)'
    );
    root.style.setProperty('touch-action', 'pan-y manipulation');
    root.style.setProperty('-webkit-tap-highlight-color', 'transparent');

    root.classList.toggle('low-end-device', effectiveIsLowEnd);
    root.classList.toggle('high-performance-gpu', !effectiveIsLowEnd);
    root.classList.toggle('mode-120hz', !effectiveIsLowEnd);
    root.classList.toggle('no-backdrop-blur', !enableBackdropBlur);
    root.setAttribute('data-animation-tier', nextProfile.animationTier);
    root.setAttribute('data-target-fps', String(nextProfile.targetRefreshRate));

    if (nextProfile.isTouchDevice) {
      root.classList.add('touch-device');
    }
    if (nextProfile.devicePixelRatio >= 2) {
      root.classList.add('high-dpi');
    }

    if (!document.getElementById('hardware-accel-120hz-style')) {
      const styleEl = document.createElement('style');
      styleEl.id = 'hardware-accel-120hz-style';
      styleEl.textContent = `
        html, body {
          -webkit-font-smoothing: antialiased;
          -moz-osx-font-smoothing: grayscale;
          text-rendering: optimizeSpeed;
        }
      `;
      document.head.appendChild(styleEl);
    }

    window.dispatchEvent(new CustomEvent(DEVICE_PROFILE_EVENT, { detail: nextProfile }));
  }

  return nextProfile;
}

export function getCachedDeviceProfile(): DeviceProfile {
  return currentProfile || computeRawHardwareProfile();
}

function probeDisplayRefreshRate120Hz(): void {
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
  let frames = 0;
  let start = 0;
  const step = (ts: number) => {
    if (!start) {
      start = ts;
    } else {
      frames += 1;
    }
    if (frames < 12) {
      window.requestAnimationFrame(step);
      return;
    }
    const elapsed = Math.max(1, ts - start);
    const measuredFps = Math.round((frames * 1000) / elapsed);
    const clampedFps = measuredFps >= 100 ? 120 : measuredFps >= 80 ? 90 : 60;
    const root = document.documentElement;
    root.setAttribute('data-measured-hz', String(clampedFps));
    if (clampedFps >= 90) {
      root.classList.add('mode-120hz', 'high-performance-gpu');
      root.style.setProperty('--target-fps', String(clampedFps));
      root.style.setProperty('--frame-time-ms', clampedFps >= 115 ? '8.33ms' : '11.11ms');
    }
  };
  window.requestAnimationFrame(step);
}

export function detectAndApplyDeviceOptimizations(): DeviceProfile {
  const profile = applyAdaptiveDeviceMode();

  if (typeof window !== 'undefined' && !listenersBound) {
    listenersBound = true;
    const root = document.documentElement;
    const setDvh = () => {
      const dvh = window.innerHeight * 0.01;
      root.style.setProperty('--vh', `${dvh}px`);
    };
    setDvh();
    probeDisplayRefreshRate120Hz();
    window.addEventListener('resize', setDvh, { passive: true });
    window.addEventListener('orientationchange', setDvh, { passive: true });
  }

  return profile;
}

const GLASS_SELECTOR =
  '.coloros-folder-card, .liquid-acrylic-card, .liquid-acrylic-bar, .varom-water-lens-pill';

/**
 * Single delegated requestAnimationFrame-throttled pointer/touch tracker for
 * Varom UI Liquid Glass water-caustic refraction (`--glass-x`, `--glass-y`).
 * Strictly no-ops in Old UI or reduced-motion mode.
 */
export function initLiquidGlassRefractionTracker(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let rafId: number | null = null;
  let lastLitEl: HTMLElement | null = null;
  let pendingX = 0;
  let pendingY = 0;
  let pendingTarget: HTMLElement | null = null;

  const clearLit = () => {
    if (lastLitEl) {
      lastLitEl.removeAttribute('data-glass-lit');
      lastLitEl = null;
    }
  };

  const flushFrame = () => {
    rafId = null;
    const el = pendingTarget;
    if (!el || !el.isConnected) {
      clearLit();
      return;
    }

    if (lastLitEl && lastLitEl !== el) {
      lastLitEl.removeAttribute('data-glass-lit');
    }

    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const x = pendingX - rect.left;
      const y = pendingY - rect.top;
      el.style.setProperty('--glass-x', `${Math.round(x)}px`);
      el.style.setProperty('--glass-y', `${Math.round(y)}px`);
      el.setAttribute('data-glass-lit', 'true');
      lastLitEl = el;
    }
  };

  const handlePointerMove = (e: PointerEvent) => {
    const root = document.documentElement;
    if (
      root.getAttribute('data-ui-mode') === 'old' ||
      root.classList.contains('low-end-device')
    ) {
      clearLit();
      return;
    }

    const rawTarget = e.target as HTMLElement | null;
    const glassEl = rawTarget?.closest?.(GLASS_SELECTOR) as HTMLElement | null;
    if (!glassEl || !glassEl.closest('.varom-ui-active')) {
      pendingTarget = null;
      if (lastLitEl) clearLit();
      return;
    }

    pendingTarget = glassEl;
    pendingX = e.clientX;
    pendingY = e.clientY;
    if (rafId === null) {
      rafId = window.requestAnimationFrame(flushFrame);
    }
  };

  const handlePointerEnd = () => {
    pendingTarget = null;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    clearLit();
  };

  window.addEventListener('pointermove', handlePointerMove, { passive: true });
  window.addEventListener('pointerdown', handlePointerMove, { passive: true });
  window.addEventListener('pointerup', handlePointerEnd, { passive: true });
  window.addEventListener('pointercancel', handlePointerEnd, { passive: true });
  window.addEventListener('blur', handlePointerEnd, { passive: true });

  return () => {
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    clearLit();
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerdown', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerEnd);
    window.removeEventListener('pointercancel', handlePointerEnd);
    window.removeEventListener('blur', handlePointerEnd);
  };
}

