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
    saveData || effectiveType === 'slow-2g' || effectiveType === '2g' || effectiveType === '3g';

  const isLowMemory = deviceMemoryGb !== null && deviceMemoryGb <= 3;
  const isLowCpuMobile = isTouchDevice && cores <= 4 && (deviceMemoryGb === null || deviceMemoryGb <= 4);

  const isLowEnd = hasReducedMotion || isLowMemory || isLowCpuMobile || saveData || effectiveType === '2g' || effectiveType === 'slow-2g';
  const isHighEnd =
    !isLowEnd &&
    !isSlowNetwork &&
    ((cores >= 8 && (deviceMemoryGb === null || deviceMemoryGb >= 6)) ||
      (dpr >= 2 && cores >= 6 && (deviceMemoryGb === null || deviceMemoryGb >= 4)));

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
    targetRefreshRate: isLowEnd ? 60 : isHighEnd ? 120 : 90,
    animationTier,
    enableBackdropBlur: !isLowEnd,
    enableAmbientOrbs: !isLowEnd
  };
}

export function applyAdaptiveDeviceMode(overrides?: AdaptiveDeviceOverrides): DeviceProfile {
  const base = computeRawHardwareProfile();

  const mergedTier: AnimationTier =
    overrides?.animationTier && ['full', 'balanced', 'calm'].includes(overrides.animationTier)
      ? overrides.animationTier
      : base.animationTier;

  const effectiveIsLowEnd = base.hasReducedMotion || mergedTier === 'calm';
  const enableBackdropBlur =
    typeof overrides?.enableBackdropBlur === 'boolean'
      ? overrides.enableBackdropBlur && !base.hasReducedMotion
      : !effectiveIsLowEnd;
  const enableAmbientOrbs =
    typeof overrides?.enableAmbientOrbs === 'boolean'
      ? overrides.enableAmbientOrbs && !base.hasReducedMotion
      : !effectiveIsLowEnd;

  const nextProfile: DeviceProfile = {
    ...base,
    isLowEnd: effectiveIsLowEnd,
    animationTier: mergedTier,
    enableBackdropBlur,
    enableAmbientOrbs,
    targetRefreshRate: effectiveIsLowEnd ? 60 : mergedTier === 'full' ? 120 : 90
  };

  currentProfile = nextProfile;

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.style.setProperty('--target-fps', String(nextProfile.targetRefreshRate));
    root.style.setProperty('--frame-time-ms', effectiveIsLowEnd ? '16.67ms' : '8.33ms');
    root.style.setProperty(
      '--spring-ease',
      effectiveIsLowEnd ? 'cubic-bezier(0.2, 0, 0, 1)' : 'cubic-bezier(0.22, 1.32, 0.36, 1)'
    );
    root.style.setProperty(
      '--liquid-ease',
      effectiveIsLowEnd ? 'cubic-bezier(0.2, 0, 0, 1)' : 'cubic-bezier(0.34, 1.56, 0.64, 1)'
    );
    root.style.setProperty('touch-action', 'pan-y manipulation');
    root.style.setProperty('-webkit-tap-highlight-color', 'transparent');

    root.classList.toggle('low-end-device', effectiveIsLowEnd);
    root.classList.toggle('high-performance-gpu', mergedTier === 'full');
    root.classList.toggle('mode-120hz', mergedTier === 'full');
    root.classList.toggle('no-backdrop-blur', !enableBackdropBlur);
    root.setAttribute('data-animation-tier', mergedTier);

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
          text-rendering: optimizeLegibility;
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
    window.addEventListener('resize', setDvh, { passive: true });
    window.addEventListener('orientationchange', setDvh, { passive: true });
  }

  return profile;
}
