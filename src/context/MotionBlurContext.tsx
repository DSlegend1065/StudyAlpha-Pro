import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AnimationTier,
  DEVICE_PROFILE_EVENT,
  DeviceProfile,
  getCachedDeviceProfile
} from '../utils/deviceAdapter';
import {
  getRuntimeOptimizationState,
  RuntimeOptimizationState,
  subscribeRuntimeOptimization
} from '../services/backgroundOptimizerService';

export type CrispBlurIntensity = 'micro' | 'crisp' | 'hard' | 'home';

const CRISP_BLUR_EVENT = 'sapro:crisp-blur-transition';

/**
 * Fires a hard, crisp full-viewport optical blur transition veil from anywhere in the app
 * (top-level sections, batch/folder clicks, onboarding -> Home entry, Admin tabs).
 */
export function emitCrispBlurTransition(intensity: CrispBlurIntensity = 'crisp'): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent<{ intensity: CrispBlurIntensity }>(CRISP_BLUR_EVENT, {
        detail: { intensity }
      })
    );
  } catch {
    // Ignore non-browser environments
  }
}

interface MotionBlurContextType {
  motionBlurEnabled: boolean;
  deviceTier: 'standard' | 'high';
  isLowEndDevice: boolean;
  animationTier: AnimationTier;
  enableBackdropBlur: boolean;
  enableAmbientOrbs: boolean;
  viewportRootMargin: string;
  notesSyncDebounceMs: number;
  triggerSectionBlur: (intensity?: CrispBlurIntensity) => void;
}

const initialProfile = getCachedDeviceProfile();
const initialRuntime = getRuntimeOptimizationState();

const MotionBlurContext = createContext<MotionBlurContextType>({
  motionBlurEnabled: true,
  deviceTier: initialProfile.animationTier === 'full' ? 'high' : 'standard',
  isLowEndDevice: initialProfile.isLowEnd,
  animationTier: initialRuntime.animationTier,
  enableBackdropBlur: initialRuntime.enableBackdropBlur,
  enableAmbientOrbs: initialRuntime.enableAmbientOrbs,
  viewportRootMargin: initialRuntime.viewportRootMargin,
  notesSyncDebounceMs: initialRuntime.notesSyncDebounceMs,
  triggerSectionBlur: emitCrispBlurTransition
});

interface ActiveBlurVeil {
  id: number;
  intensity: CrispBlurIntensity;
  dark: boolean;
}

function detectDarkSurfaceActive(): boolean {
  if (typeof document === 'undefined') return false;
  return (
    document.documentElement.classList.contains('dark') ||
    Boolean(document.querySelector('[data-ui-mode="old"], [data-ui-mode="sudharshan"]'))
  );
}

export const MotionBlurProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<DeviceProfile>(() => getCachedDeviceProfile());
  const [runtime, setRuntime] = useState<RuntimeOptimizationState>(() => getRuntimeOptimizationState());
  const [activeVeil, setActiveVeil] = useState<ActiveBlurVeil | null>(null);
  const veilTimerRef = useRef<number | null>(null);
  const veilSeqRef = useRef<number>(0);

  const fireVeil = useCallback((intensity: CrispBlurIntensity = 'crisp') => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (
      document.documentElement.classList.contains('low-end-device') ||
      getCachedDeviceProfile().isLowEnd ||
      getRuntimeOptimizationState().animationTier === 'calm'
    ) {
      return;
    }

    veilSeqRef.current += 1;
    const nextId = veilSeqRef.current;
    const dark = detectDarkSurfaceActive();
    setActiveVeil({ id: nextId, intensity, dark });

    if (veilTimerRef.current !== null) {
      window.clearTimeout(veilTimerRef.current);
    }
    const durationMs =
      intensity === 'home'
        ? 500
        : intensity === 'hard'
        ? 380
        : intensity === 'micro'
        ? 250
        : 340;
    veilTimerRef.current = window.setTimeout(() => {
      setActiveVeil((prev) => (prev && prev.id === nextId ? null : prev));
      veilTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    const syncDomAttrs = (nextProfile: DeviceProfile) => {
      const htmlRoot = document.documentElement;
      htmlRoot.setAttribute('data-device-gpu', nextProfile.animationTier === 'full' ? 'high' : 'standard');
      htmlRoot.style.setProperty('--mb-x', '0px');
      htmlRoot.style.setProperty('--mb-y', '0px');
      htmlRoot.style.setProperty('--mb-total', '0px');
      htmlRoot.style.setProperty('--mb-vx', '0');
      htmlRoot.style.setProperty('--mb-vy', '0');
    };

    syncDomAttrs(profile);

    const onProfileChange = (ev: Event) => {
      const custom = ev as CustomEvent<DeviceProfile>;
      if (custom.detail) {
        setProfile(custom.detail);
        syncDomAttrs(custom.detail);
      }
    };

    const onCrispBlurEvent = (ev: Event) => {
      const custom = ev as CustomEvent<{ intensity?: CrispBlurIntensity }>;
      fireVeil(custom.detail?.intensity || 'crisp');
    };

    window.addEventListener(DEVICE_PROFILE_EVENT, onProfileChange);
    window.addEventListener(CRISP_BLUR_EVENT, onCrispBlurEvent);
    const unsubRuntime = subscribeRuntimeOptimization((nextState) => {
      setRuntime(nextState);
    });

    return () => {
      window.removeEventListener(DEVICE_PROFILE_EVENT, onProfileChange);
      window.removeEventListener(CRISP_BLUR_EVENT, onCrispBlurEvent);
      unsubRuntime();
      if (veilTimerRef.current !== null) {
        window.clearTimeout(veilTimerRef.current);
        veilTimerRef.current = null;
      }
    };
  }, [fireVeil]);

  const deviceTier: 'standard' | 'high' = profile.animationTier === 'full' ? 'high' : 'standard';

  const veilNode =
    activeVeil && typeof document !== 'undefined'
      ? createPortal(
          <div
            key={`sapro-veil-${activeVeil.id}`}
            aria-hidden="true"
            className={`sapro-blur-veil sapro-blur-veil--${activeVeil.intensity} ${
              activeVeil.dark
                ? 'bg-[#0B0F17]/40'
                : 'bg-[#EEF6FF]/38'
            }`}
          />,
          document.body
        )
      : null;

  return (
    <MotionBlurContext.Provider
      value={{
        motionBlurEnabled: true,
        deviceTier,
        isLowEndDevice: profile.isLowEnd || runtime.animationTier === 'calm',
        animationTier: runtime.animationTier,
        enableBackdropBlur: runtime.enableBackdropBlur,
        enableAmbientOrbs: runtime.enableAmbientOrbs,
        viewportRootMargin: runtime.viewportRootMargin,
        notesSyncDebounceMs: runtime.notesSyncDebounceMs,
        triggerSectionBlur: fireVeil
      }}
    >
      {children}
      {veilNode}
    </MotionBlurContext.Provider>
  );
};

export const useMotionBlur = () => useContext(MotionBlurContext);
