import React from 'react';

export const Footer: React.FC = () => {
  return (
    <footer className="relative z-10 w-full pt-4 pb-8 px-4 text-center mt-auto select-none pointer-events-auto">
      {/* Floating directly on the page - strictly NO box, NO border, NO background card */}
      <div className="flex flex-col items-center justify-center space-y-0.5 max-w-2xl mx-auto">
        <p className="metallic-bold-text text-[10px] sm:text-[11px] font-bold tracking-wider opacity-85">
          ©All rights reserved Designed and Developed by Dinesh.
        </p>
        <p className="metallic-bold-text text-[9px] sm:text-[10px] font-bold tracking-wider opacity-75">
          Copyright © 2026. Built by Dinesh.
        </p>
        <p className="metallic-bold-text text-[8px] sm:text-[9px] font-bold tracking-widest opacity-60">
          . All Rights Reserved.
        </p>
      </div>
    </footer>
  );
};
