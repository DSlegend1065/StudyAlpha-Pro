import React, { createContext, useContext, useEffect, useState } from 'react';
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

interface MotionBlurContextType {
  motionBlurEnabled: boolean;
  deviceTier: 'standard' | 'high';
  isLowEndDevice: boolean;
  animationTier: AnimationTier;
  enableBackdropBlur: boolean;
  enableAmbientOrbs: boolean;
  viewportRootMargin: string;
  videoPreloadStrategy: 'none' | 'metadata' | 'auto';
  notesSyncDebounceMs: number;
}

const initialProfile = getCachedDeviceProfile();
const initialRuntime = getRuntimeOptimizationState();

const MotionBlurContext = createContext<MotionBlurContextType>({
  motionBlurEnabled: false,
  deviceTier: initialProfile.animationTier === 'full' ? 'high' : 'standard',
  isLowEndDevice: initialProfile.isLowEnd,
  animationTier: initialRuntime.animationTier,
  enableBackdropBlur: initialRuntime.enableBackdropBlur,
  enableAmbientOrbs: initialRuntime.enableAmbientOrbs,
  viewportRootMargin: initialRuntime.viewportRootMargin,
  videoPreloadStrategy: initialRuntime.videoPreloadStrategy,
  notesSyncDebounceMs: initialRuntime.notesSyncDebounceMs
});

export const MotionBlurProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<DeviceProfile>(() => getCachedDeviceProfile());
  const [runtime, setRuntime] = useState<RuntimeOptimizationState>(() => getRuntimeOptimizationState());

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

    window.addEventListener(DEVICE_PROFILE_EVENT, onProfileChange);
    const unsubRuntime = subscribeRuntimeOptimization((nextState) => {
      setRuntime(nextState);
    });

    return () => {
      window.removeEventListener(DEVICE_PROFILE_EVENT, onProfileChange);
      unsubRuntime();
    };
  }, []);

  const deviceTier: 'standard' | 'high' = profile.animationTier === 'full' ? 'high' : 'standard';

  return (
    <MotionBlurContext.Provider
      value={{
        motionBlurEnabled: false,
        deviceTier,
        isLowEndDevice: profile.isLowEnd || runtime.animationTier === 'calm',
        animationTier: runtime.animationTier,
        enableBackdropBlur: runtime.enableBackdropBlur,
        enableAmbientOrbs: runtime.enableAmbientOrbs,
        viewportRootMargin: runtime.viewportRootMargin,
        videoPreloadStrategy: runtime.videoPreloadStrategy,
        notesSyncDebounceMs: runtime.notesSyncDebounceMs
      }}
    >
      {children}
    </MotionBlurContext.Provider>
  );
};

export const useMotionBlur = () => useContext(MotionBlurContext);
