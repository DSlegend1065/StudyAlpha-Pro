import React from 'react';

export const Footer: React.FC = () => {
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
