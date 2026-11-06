import React from 'react';

export const Footer: React.FC = () => {
  return (
    <footer
      style={{
        paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 2.5rem)',
        paddingLeft: 'max(1rem, env(safe-area-inset-left, 0px))',
        paddingRight: 'max(1rem, env(safe-area-inset-right, 0px))'
      }}
      className="relative z-10 w-full pt-4 px-4 text-center mt-auto select-none pointer-events-auto"
    >
      {/* Floating directly on the page - strictly NO box, NO border, NO background card */}
      <div className="flex flex-col items-center justify-center space-y-1 max-w-2xl mx-auto">
        <p className="metallic-bold-text text-[11px] sm:text-xs font-bold tracking-wider opacity-90 text-slate-300">
          ©All rights reserved Designed and Developed by Dinesh.
        </p>
        <p className="metallic-bold-text text-[10px] sm:text-[11px] font-bold tracking-wider opacity-80 text-slate-400">
          Copyright © 2026. Built by Dinesh.
        </p>
        <p className="metallic-bold-text text-[9px] sm:text-[10px] font-bold tracking-widest opacity-70 text-slate-500 uppercase">
          . All Rights Reserved.
        </p>
      </div>
    </footer>
  );
};
