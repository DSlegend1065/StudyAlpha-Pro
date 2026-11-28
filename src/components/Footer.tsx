import React from 'react';
import { useStudy } from '../context/StudyContext';

export const Footer: React.FC = () => {
  const { uiMode } = useStudy();
  const isOldUi = uiMode === 'old';

  if (isOldUi) {
    return (
      <footer
        style={{
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 2rem)',
          paddingLeft: 'max(1rem, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(1rem, env(safe-area-inset-right, 0px))'
        }}
        className="relative z-10 w-full mt-auto pt-5 px-4 bg-[#020504]/90 border-t border-zinc-800/80 text-zinc-400 font-sans select-none"
      >
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
          <span className="font-medium text-zinc-400">
            All rights reserved · Designed and Developed by Dinesh
          </span>
          <span className="text-emerald-400 font-bold tracking-wide drop-shadow-[0_0_10px_rgba(16,185,129,0.35)]">
            Copyright © 2026 Study Alpha pro
          </span>
        </div>
      </footer>
    );
  }

  return (
    <footer
      style={{
        paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 2.5rem)',
        paddingLeft: 'max(1rem, env(safe-area-inset-left, 0px))',
        paddingRight: 'max(1rem, env(safe-area-inset-right, 0px))'
      }}
      className="relative z-10 w-full pt-6 px-4 text-center mt-auto select-none pointer-events-auto"
    >
      <div className="flex flex-col items-center justify-center space-y-1 max-w-2xl mx-auto">
        <p className="text-xs font-medium tracking-wide text-[#5A6275] dark:text-[#9AA3B8]">
          All rights reserved · Designed and Developed by Dinesh
        </p>
        <p className="text-[11px] font-medium tracking-wider text-[#5A6275]/80 dark:text-[#9AA3B8]/80">
          Copyright © 2026 Study Alpha pro
        </p>
      </div>
    </footer>
  );
};
