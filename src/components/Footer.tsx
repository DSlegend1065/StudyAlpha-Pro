import React from 'react';

export const Footer: React.FC = () => {
  return (
    <footer className="w-full border-t border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-[#000000] py-5 px-4 text-center mt-auto select-none transition-colors">
      <div className="mx-auto max-w-7xl flex flex-col items-center justify-center space-y-1">
        <p className="text-[11px] sm:text-xs font-black tracking-wider uppercase bg-gradient-to-r from-slate-700 via-slate-900 to-slate-700 dark:from-slate-300 dark:via-zinc-100 dark:to-slate-400 bg-clip-text text-transparent drop-shadow-xs font-mono">
          © Developed by DSlegend
        </p>
        <p className="text-[10px] sm:text-[11px] font-black tracking-widest uppercase bg-gradient-to-r from-slate-500 via-slate-700 to-slate-500 dark:from-slate-400 dark:via-slate-200 dark:to-slate-400 bg-clip-text text-transparent font-mono">
          All rights reserved 2026
        </p>
      </div>
    </footer>
  );
};
