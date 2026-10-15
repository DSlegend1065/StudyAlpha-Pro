import React, { useMemo } from 'react';
import { getAmbientPalette } from '../utils/ambientColors';

interface AmbientSmokeBackgroundProps {
  subjectId?: string | null;
}

export const AmbientSmokeBackground: React.FC<AmbientSmokeBackgroundProps> = ({
  subjectId
}) => {
  const palette = useMemo(() => {
    return getAmbientPalette(subjectId);
  }, [subjectId]);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none"
    >
      {/* Deep Dark Base Tint */}
      <div className="absolute inset-0 bg-[#050811]" />

      {/* Atmospheric Smoke Layer with Hardware Acceleration */}
      <div className="absolute inset-0 opacity-45 sm:opacity-50 transition-all duration-1000 ease-out">
        {/* Orb 1: Primary Subject Aura (Top-Left / Center Drift) */}
        <div
          className="absolute -top-[10%] left-[5%] w-[420px] h-[420px] sm:w-[680px] sm:h-[680px] rounded-full blur-[90px] sm:blur-[130px] animate-smoke-1 transition-all duration-1000 ease-out"
          style={{
            background: `radial-gradient(circle, ${palette.primary} 0%, rgba(5,8,17,0) 70%)`
          }}
        />

        {/* Orb 2: Secondary Harmonic Aura (Top-Right / Mid Drift) */}
        <div
          className="absolute top-[15%] -right-[8%] w-[380px] h-[380px] sm:w-[620px] sm:h-[620px] rounded-full blur-[100px] sm:blur-[140px] animate-smoke-2 transition-all duration-1000 ease-out"
          style={{
            background: `radial-gradient(circle, ${palette.secondary} 0%, rgba(5,8,17,0) 70%)`
          }}
        />

        {/* Orb 3: Accent Atmospheric Glow (Bottom-Center Pulse) */}
        <div
          className="absolute -bottom-[12%] left-[25%] w-[450px] h-[450px] sm:w-[700px] sm:h-[700px] rounded-full blur-[110px] sm:blur-[150px] animate-smoke-3 transition-all duration-1000 ease-out"
          style={{
            background: `radial-gradient(circle, ${palette.accent} 0%, rgba(5,8,17,0) 70%)`
          }}
        />

        {/* Ambient Subtle Contrast Scrim */}
        <div className="absolute inset-0 bg-radial from-transparent via-[#050811]/30 to-[#050811]/85" />
      </div>
    </div>
  );
};
