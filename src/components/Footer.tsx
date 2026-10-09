import React from 'react';

export const Footer: React.FC = () => {
  return (
    <footer className="w-full py-4 px-4 text-center mt-auto select-none bg-transparent">
      <div className="mx-auto max-w-7xl flex flex-col items-center justify-center space-y-0.5">
        <p className="text-[10px] sm:text-[11px] font-black tracking-widest uppercase bg-gradient-to-r from-slate-400 via-slate-600 to-slate-400 dark:from-slate-400 dark:via-slate-300 dark:to-slate-400 bg-clip-text text-transparent font-mono">
          Developed by Dinesh ⚡
        </p>
        <p className="text-[8px] sm:text-[9px] font-mono font-bold tracking-widest text-slate-400/80 dark:text-slate-500 uppercase">
          &copy; 2026 &bull; Class 10th Aarambh 2.0 &bull; Secure Cloud Synchronized &bull; All Rights Reserved
        </p>
      </div>
    </footer>
  );
};
