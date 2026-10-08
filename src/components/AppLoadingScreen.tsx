import React from 'react';

export const AppLoadingScreen: React.FC = () => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#000000] select-none">
      {/* Super Simple Clean Dark Loading Screen with just the Logo */}
      <div className="relative flex flex-col items-center justify-center animate-fadeIn">
        {/* Subtle Ambient Glow behind logo */}
        <div className="absolute -inset-6 rounded-full bg-cyan-500/20 blur-2xl animate-pulse pointer-events-none" />

        {/* Clean Logo Container */}
        <div className="relative h-24 w-24 sm:h-28 sm:w-28 rounded-3xl overflow-hidden bg-[#000000] shadow-[0_0_50px_rgba(6,182,212,0.35)] transition-transform duration-500 hover:scale-105">
          <img
            src="/a_polished_high_contrast_futuristic_neon_gaming.png"
            alt="Study Alpha Pro Logo"
            className="h-full w-full object-cover"
            referrerPolicy="no-referrer"
          />
        </div>
      </div>
    </div>
  );
};
