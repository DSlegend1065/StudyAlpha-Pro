/**
 * Adaptive Device & Hardware Capability Engine
 * Recognizes the user's real device specs (CPU cores, RAM, WebGL GPU class,
 * display refresh rate via rAF probe, network & reduced-motion preference)
 * and dynamically tunes frame pacing, glass blur, and selective 3D effects
 * so every device stays locked at its smoothest native refresh rate (up to 120fps).
 */

export type AnimationTier = 'full' | 'balanced' | 'calm';

export interface DeviceProfile {
  isLowEnd: boolean;
  isMidTier: boolean;
  isTouchDevice: boolean;
  devicePixelRatio: number;
  deviceMemoryGb: number | null;
  hardwareConcurrency: number;
  gpuRenderer: string | null;
  isWeakGpu: boolean;
  effectiveType: string;
  saveData: boolean;
  supportsTouch: boolean;
  hasReducedMotion: boolean;
  targetRefreshRate: number;
  measuredRefreshRate: number | null;
  performanceScore: number;
  deviceTierLabel: string;
  animationTier: AnimationTier;
  enableBackdropBlur: boolean;
  enableAmbientOrbs: boolean;
  enable3dEffects: boolean;
  recommendedBlurPx: number;
}

export interface AdaptiveDeviceOverrides {
  animationTier?: AnimationTier;
  enableBackdropBlur?: boolean;
  enableAmbientOrbs?: boolean;
  enable3dEffects?: boolean;
}

export const DEVICE_PROFILE_EVENT = 'study-alpha-device-profile';

let currentProfile: DeviceProfile | null = null;
let cachedGpuRenderer: string | null | undefined = undefined;
let measuredHzCache: number | null = null;
let listenersBound = false;

const WEAK_GPU_PATTERN =
  /swiftshader|llvmpipe|software renderer|microsoft basic|mali-4|mali-t|mali-g(?:31|52|57)|adreno\s*(?:3\d\d|4\d\d|50\d|610)|powervr\s*(?:ge8|sgx)|unisoc|helio|intel\s*hd\s*(?:3\d\d\d|4\d\d\d|5\d\d)/i;

const FLAGSHIP_GPU_PATTERN =
  /apple\s*(?:m\d|gpu|a1[5-9]|a2\d)|adreno\s*(?:7\d\d|8\d\d)|immortalis|mali-g(?:7[7-9]|8\d|9\d|715|720|725|610|615)|nvidia|rtx|gtx|radeon\s*rx|intel\s*arc|iris\s*xe/i;

function probeGpuRendererOnce(): string | null {
  if (cachedGpuRenderer !== undefined) return cachedGpuRenderer;
  if (typeof document === 'undefined') {
    cachedGpuRenderer = null;
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl', { powerPreference: 'low-power', failIfMajorPerformanceCaveat: false }) as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) {
      cachedGpuRenderer = null;
      return null;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const raw = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    cachedGpuRenderer = raw.trim() || null;
  } catch {
    cachedGpuRenderer = null;
  }
  return cachedGpuRenderer;
}

function cleanGpuShortName(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/^ANGLE\s*\((?:[^,]+,\s*)?/i, '')
    .replace(/Direct3D.*$/i, '')
    .replace(/\bOpenGL.*$/i, '')
    .replace(/\bVulkan.*$/i, '')
    .replace(/[()]/g, '')
    .trim();
  return cleaned.length > 36 ? `${cleaned.slice(0, 35).trim()}…` : cleaned || null;
}

function computeScore(params: {
  cores: number;
  deviceMemoryGb: number | null;
  isWeakGpu: boolean;
  isFlagshipGpu: boolean;
  hasReducedMotion: boolean;
  isSlowNetwork: boolean;
  measuredHz: number | null;
}): number {
  if (params.hasReducedMotion) return 35;
  let score = 50;

  if (params.cores >= 8) score += 20;
  else if (params.cores >= 6) score += 14;
  else if (params.cores >= 4) score += 8;
  else score -= 18;

  if (params.deviceMemoryGb !== null) {
    if (params.deviceMemoryGb >= 8) score += 18;
    else if (params.deviceMemoryGb >= 6) score += 12;
    else if (params.deviceMemoryGb >= 4) score += 6;
    else if (params.deviceMemoryGb <= 2) score -= 24;
    else score -= 20;
  } else {
    score += 6;
  }

  if (params.isFlagshipGpu) score += 12;
  else if (params.isWeakGpu) score -= 26;

  if (params.isSlowNetwork) score -= 10;

  if (params.measuredHz !== null) {
    if (params.measuredHz >= 100) score += 10;
    else if (params.measuredHz >= 80) score += 5;
  }

  return Math.max(15, Math.min(100, score));
}

function computeRawHardwareProfile(): DeviceProfile {
  if (typeof window === 'undefined') {
    return {
      isLowEnd: false,
      isMidTier: false,
      isTouchDevice: false,
      devicePixelRatio: 1,
      deviceMemoryGb: null,
      hardwareConcurrency: 4,
      gpuRenderer: null,
      isWeakGpu: false,
      effectiveType: '4g',
      saveData: false,
      supportsTouch: false,
      hasReducedMotion: false,
      targetRefreshRate: 60,
      measuredRefreshRate: null,
      performanceScore: 70,
      deviceTierLabel: 'Balanced · 60fps Smooth',
      animationTier: 'balanced',
      enableBackdropBlur: true,
      enableAmbientOrbs: true,
      enable3dEffects: true,
      recommendedBlurPx: 12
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
  const rawGpu = probeGpuRendererOnce();
  const gpuRenderer = cleanGpuShortName(rawGpu);
  const isWeakGpu = Boolean(rawGpu && WEAK_GPU_PATTERN.test(rawGpu));
  const isFlagshipGpu = Boolean(rawGpu && FLAGSHIP_GPU_PATTERN.test(rawGpu));

  const isSlowNetwork =
    saveData || effectiveType === 'slow-2g' || effectiveType === '2g';

  const isLowMemory = deviceMemoryGb !== null && deviceMemoryGb <= 3;
  const isLowConcurrency = cores <= 2;

  const performanceScore = computeScore({
    cores,
    deviceMemoryGb,
    isWeakGpu,
    isFlagshipGpu,
    hasReducedMotion,
    isSlowNetwork,
    measuredHz: measuredHzCache
  });

  const isLowEnd =
    hasReducedMotion ||
    isLowMemory ||
    isLowConcurrency ||
    isWeakGpu ||
    saveData ||
    effectiveType === '2g' ||
    effectiveType === 'slow-2g' ||
    performanceScore < 48;

  const isHighEnd = !isLowEnd && !isSlowNetwork && performanceScore >= 72;
  const isMidTier = !isLowEnd && !isHighEnd;

  const animationTier: AnimationTier = isLowEnd ? 'calm' : isHighEnd ? 'full' : 'balanced';
  const targetRefreshRate = isLowEnd
    ? 60
    : measuredHzCache && measuredHzCache >= 100
    ? 120
    : measuredHzCache && measuredHzCache >= 80
    ? 90
    : isHighEnd
    ? 120
    : 60;

  const deviceTierLabel = isLowEnd
    ? 'Lite · 60fps Calm'
    : isHighEnd
    ? `Flagship · ${targetRefreshRate}fps Ready`
    : `Balanced · ${targetRefreshRate}fps Smooth`;

  const recommendedBlurPx = isLowEnd ? 0 : isHighEnd ? 14 : 10;

  return {
    isLowEnd,
    isMidTier,
    isTouchDevice,
    devicePixelRatio: dpr,
    deviceMemoryGb,
    hardwareConcurrency: cores,
    gpuRenderer,
    isWeakGpu,
    effectiveType,
    saveData,
    supportsTouch: isTouchDevice,
    hasReducedMotion,
    targetRefreshRate,
    measuredRefreshRate: measuredHzCache,
    performanceScore,
    deviceTierLabel,
    animationTier,
    enableBackdropBlur: !isLowEnd && !hasReducedMotion,
    enableAmbientOrbs: !isLowEnd && !hasReducedMotion,
    enable3dEffects: !isLowEnd && !hasReducedMotion && !isWeakGpu,
    recommendedBlurPx
  };
}

function writeProfileToDom(nextProfile: DeviceProfile): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const effectiveIsLowEnd = nextProfile.isLowEnd || nextProfile.hasReducedMotion;

  root.style.setProperty('--target-fps', String(nextProfile.targetRefreshRate));
  root.style.setProperty(
    '--frame-time-ms',
    nextProfile.targetRefreshRate >= 115
      ? '8.33ms'
      : nextProfile.targetRefreshRate >= 85
      ? '11.11ms'
      : '16.67ms'
  );
  root.style.setProperty('--glass-blur-px', `${nextProfile.recommendedBlurPx}px`);
  root.style.setProperty(
    '--spring-ease',
    effectiveIsLowEnd ? 'cubic-bezier(0.2, 0, 0, 1)' : 'cubic-bezier(0.22, 1.18, 0.36, 1)'
  );
  root.style.setProperty(
    '--liquid-ease',
    effectiveIsLowEnd ? 'cubic-bezier(0.2, 0, 0, 1)' : 'cubic-bezier(0.18, 1.04, 0.32, 1)'
  );
  root.style.setProperty('touch-action', 'pan-y manipulation');
  root.style.setProperty('-webkit-tap-highlight-color', 'transparent');

  root.classList.toggle('low-end-device', effectiveIsLowEnd);
  root.classList.toggle('high-performance-gpu', !effectiveIsLowEnd);
  root.classList.toggle('mode-120hz', nextProfile.targetRefreshRate >= 90 && !effectiveIsLowEnd);
  root.classList.toggle('no-backdrop-blur', !nextProfile.enableBackdropBlur);

  root.setAttribute('data-animation-tier', nextProfile.animationTier);
  root.setAttribute('data-target-fps', String(nextProfile.targetRefreshRate));
  root.setAttribute('data-device-score', String(nextProfile.performanceScore));
  root.setAttribute('data-3d-effects', nextProfile.enable3dEffects ? 'on' : 'off');
  if (nextProfile.measuredRefreshRate) {
    root.setAttribute('data-measured-hz', String(nextProfile.measuredRefreshRate));
  }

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
      }
    `;
    document.head.appendChild(styleEl);
  }

  window.dispatchEvent(new CustomEvent(DEVICE_PROFILE_EVENT, { detail: nextProfile }));
}

export function applyAdaptiveDeviceMode(overrides?: AdaptiveDeviceOverrides): DeviceProfile {
  const base = computeRawHardwareProfile();

  const mergedTier: AnimationTier =
    overrides?.animationTier && ['full', 'balanced', 'calm'].includes(overrides.animationTier)
      ? overrides.animationTier
      : base.animationTier;

  const effectiveIsLowEnd = mergedTier === 'calm' || base.hasReducedMotion;
  const enableBackdropBlur =
    typeof overrides?.enableBackdropBlur === 'boolean'
      ? overrides.enableBackdropBlur && !base.hasReducedMotion
      : !effectiveIsLowEnd;
  const enableAmbientOrbs =
    typeof overrides?.enableAmbientOrbs === 'boolean'
      ? overrides.enableAmbientOrbs && !base.hasReducedMotion
      : !effectiveIsLowEnd;
  const enable3dEffects =
    typeof overrides?.enable3dEffects === 'boolean'
      ? overrides.enable3dEffects && !effectiveIsLowEnd && !base.isWeakGpu
      : base.enable3dEffects && !effectiveIsLowEnd;

  const nextProfile: DeviceProfile = {
    ...base,
    isLowEnd: effectiveIsLowEnd,
    animationTier: effectiveIsLowEnd ? 'calm' : mergedTier,
    enableBackdropBlur,
    enableAmbientOrbs,
    enable3dEffects,
    recommendedBlurPx: enableBackdropBlur ? (mergedTier === 'full' ? 14 : 10) : 0
  };

  currentProfile = nextProfile;
  writeProfileToDom(nextProfile);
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
    if (frames < 16) {
      window.requestAnimationFrame(step);
      return;
    }
    const elapsed = Math.max(1, ts - start);
    const measuredFps = Math.round((frames * 1000) / elapsed);
    const clampedFps = measuredFps >= 100 ? 120 : measuredFps >= 80 ? 90 : 60;
    measuredHzCache = clampedFps;
    applyAdaptiveDeviceMode();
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

/**
 * Kept as a lightweight no-op export for backwards compatibility.
 */
export function initLiquidGlassRefractionTracker(): () => void {
  return () => {};
}
