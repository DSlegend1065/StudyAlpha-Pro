import React from 'react';

export const Footer: React.FC = () => {
  return (
    <footer className="relative z-10 w-full pt-8 pb-12 px-4 text-center mt-auto select-none pointer-events-auto">
      {/* Floating directly on the page - strictly NO box, NO border, NO background card */}
      <div className="flex flex-col items-center justify-center space-y-1.5 max-w-3xl mx-auto">
        <p className="metallic-bold-text text-xs sm:text-sm font-black tracking-wider">
          ©All rights reserved Designed and Developed by Dinesh.
        </p>
        <p className="metallic-bold-text text-xs sm:text-sm font-black tracking-wider">
          Copyright © 2026. Built by Dinesh.
        </p>
        <p className="metallic-bold-text text-[11px] sm:text-xs font-black tracking-widest">
          . All Rights Reserved.
        </p>
      </div>
    </footer>
  );
};
