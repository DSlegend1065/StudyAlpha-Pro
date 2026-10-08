import React from 'react';

export const NeonOrbitalBackground: React.FC = () => {
  return (
    <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-[#000000]">
      {/* Unified Color-Changing Atmosphere (Smooth Hue Rotation Across Spectrum) */}
      <div className="absolute inset-0 animate-hue-cycle">
        {/* 1. SOFT BLUR ATMOSPHERIC GLOW LAYER */}
        <div className="absolute inset-0 opacity-40">
          {/* Revolving Orb 1 - Pure luminous glow, zero borders */}
          <div className="absolute top-1/4 left-1/4 w-[34rem] h-[34rem] rounded-full bg-gradient-to-tr from-sky-500 via-cyan-400 to-blue-600 blur-[130px] animate-revolve-slow" />

          {/* Revolving Orb 2 - Electric Sapphire - Zero borders */}
          <div className="absolute bottom-1/4 right-1/4 w-[30rem] h-[32rem] rounded-full bg-gradient-to-br from-indigo-500 via-blue-600 to-sky-400 blur-[120px] animate-spin-slow" />

          {/* Central Core Ambient Glow */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[38rem] h-[38rem] rounded-full bg-gradient-to-r from-cyan-600/25 via-sky-500/25 to-violet-600/25 blur-[140px]" />
        </div>

        {/* 2. CRISP NEON FLARES (Hard Blur Glow without any white borders or circular rings) */}
        <div className="absolute inset-0 opacity-35 animate-spin-slow">
          {/* Orbiting Hard Core Light 1 */}
          <div className="absolute top-1/2 right-1/3 w-36 h-36 rounded-full bg-sky-400/80 blur-[22px] shadow-[0_0_70px_rgba(56,189,248,0.8)] animate-revolve-slow" />

          {/* Orbiting Hard Core Light 2 */}
          <div className="absolute bottom-1/3 left-1/2 w-32 h-32 rounded-full bg-blue-500/85 blur-[20px] shadow-[0_0_60px_rgba(59,130,246,0.85)] animate-spin-slow" />

          {/* Orbiting Subtle Flare 3 */}
          <div className="absolute top-1/4 right-1/4 w-24 h-24 rounded-full bg-cyan-300/75 blur-[18px] shadow-[0_0_50px_rgba(34,211,238,0.8)] animate-revolve-slow" />
        </div>
      </div>
    </div>
  );
};
