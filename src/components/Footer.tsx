import React from 'react';

export const Footer: React.FC = () => {
  return (
    <footer className="w-full border-t border-white/10 bg-[#000000] py-6 px-4 text-center mt-auto">
      <div className="mx-auto max-w-7xl space-y-1">
        <p className="text-xs md:text-sm font-black tracking-wider uppercase bg-gradient-to-r from-slate-200 via-white to-slate-400 bg-clip-text text-transparent drop-shadow-sm font-mono">
          ©Developed by DSlegend !
        </p>
        <p className="text-[11px] md:text-xs font-bold tracking-wide text-slate-400 font-mono">
          All rights reserved by Google .
        </p>
      </div>
    </footer>
  );
};
