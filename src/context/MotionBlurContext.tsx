import React, { createContext, useContext, useEffect, useState } from 'react';

interface MotionBlurContextType {
  motionBlurEnabled: boolean;
  deviceTier: 'standard' | 'high';
}

const MotionBlurContext = createContext<MotionBlurContextType>({
  motionBlurEnabled: false,
  deviceTier: 'standard'
});

export const MotionBlurProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [deviceTier, setDeviceTier] = useState<'standard' | 'high'>('standard');

  useEffect(() => {
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
    const isHighTier = (dpr >= 2 && cores >= 6) || cores >= 8;
    setDeviceTier(isHighTier ? 'high' : 'standard');

    const htmlRoot = document.documentElement;
    htmlRoot.setAttribute('data-device-gpu', isHighTier ? 'high' : 'standard');

    // Motion blur disabled per user request
    htmlRoot.style.setProperty('--mb-x', '0px');
    htmlRoot.style.setProperty('--mb-y', '0px');
    htmlRoot.style.setProperty('--mb-total', '0px');
    htmlRoot.style.setProperty('--mb-vx', '0');
    htmlRoot.style.setProperty('--mb-vy', '0');
  }, []);

  return (
    <MotionBlurContext.Provider value={{ motionBlurEnabled: false, deviceTier }}>
      {children}
    </MotionBlurContext.Provider>
  );
};

export const useMotionBlur = () => useContext(MotionBlurContext);
