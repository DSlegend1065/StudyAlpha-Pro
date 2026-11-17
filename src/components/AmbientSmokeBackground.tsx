import React from 'react';
import { useStudy } from '../context/StudyContext';
import { useMotionBlur } from '../context/MotionBlurContext';

interface AmbientSmokeBackgroundProps {
  subjectId?: string | null;
}

/**
 * Varom UI Living Flow Ambient Luminous Orbs (GPU Transform-Only, Zero Repaint Overhead)
 * Automatically switches to a static lightweight backdrop on low-end devices.
 */
export const AmbientSmokeBackground: React.FC<AmbientSmokeBackgroundProps> = ({
  subjectId
}) => {
  const { theme, uiMode } = useStudy();
  const { enableAmbientOrbs, isLowEndDevice } = useMotionBlur();
  const isOldUi = uiMode === 'old';
  const isDark = isOldUi || theme === 'dark' || theme === 'amoled';
  const isExclusive = subjectId === 'exclusive_content';

  const baseBgClass = isOldUi
    ? 'bg-[#050811]'
    : isDark
    ? 'bg-[#0D1017]'
    : 'bg-[#F6F7FA]';

  if (isLowEndDevice || !enableAmbientOrbs) {
    return (
      <div
        aria-hidden="true"
        className={`fixed inset-0 pointer-events-none z-0 overflow-hidden select-none ${baseBgClass}`}
        style={{ contain: 'strict' }}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none"
      style={{ contain: 'strict' }}
    >
      <div className={`absolute inset-0 transition-colors duration-300 ${baseBgClass}`} />

      {/* Slowly Breathing Diffused Luminous Orbs */}
      <div
        className="absolute -top-[16%] -left-[8%] w-[460px] h-[460px] sm:w-[780px] sm:h-[780px] rounded-full animate-smoke-1"
        style={{
          background: isExclusive
            ? 'radial-gradient(circle at center, rgba(244,63,94,0.16) 0%, rgba(244,63,94,0.04) 48%, transparent 72%)'
            : isOldUi
            ? 'radial-gradient(circle at center, rgba(245,158,11,0.09) 0%, rgba(14,165,233,0.04) 48%, transparent 72%)'
            : isDark
            ? 'radial-gradient(circle at center, rgba(14,165,233,0.15) 0%, rgba(14,165,233,0.03) 48%, transparent 72%)'
            : 'radial-gradient(circle at center, rgba(125,211,252,0.4) 0%, rgba(186,230,253,0.16) 46%, transparent 70%)'
        }}
      />

      <div
        className="absolute top-[4%] -right-[12%] w-[440px] h-[440px] sm:w-[740px] sm:h-[740px] rounded-full animate-smoke-2"
        style={{
          background: isOldUi
            ? 'radial-gradient(circle at center, rgba(14,165,233,0.08) 0%, rgba(14,165,233,0.02) 48%, transparent 72%)'
            : isDark
            ? 'radial-gradient(circle at center, rgba(245,158,11,0.12) 0%, rgba(245,158,11,0.03) 48%, transparent 72%)'
            : 'radial-gradient(circle at center, rgba(253,230,138,0.34) 0%, rgba(254,243,199,0.14) 46%, transparent 70%)'
        }}
      />

      <div
        className="absolute -bottom-[18%] left-[12%] w-[480px] h-[480px] sm:w-[820px] sm:h-[820px] rounded-full animate-smoke-3"
        style={{
          background: isOldUi
            ? 'radial-gradient(circle at center, rgba(16,185,129,0.06) 0%, transparent 68%)'
            : isDark
            ? 'radial-gradient(circle at center, rgba(16,185,129,0.12) 0%, rgba(16,185,129,0.03) 50%, transparent 72%)'
            : 'radial-gradient(circle at center, rgba(110,231,183,0.3) 0%, rgba(167,243,208,0.12) 48%, transparent 70%)'
        }}
      />
    </div>
  );
};
