import React from 'react';

interface ContentLoadingSpinnerProps {
  title?: string;
  subtitle?: string;
}

export const ContentLoadingSpinner: React.FC<ContentLoadingSpinnerProps> = ({
  title = 'Fetching course contents...',
  subtitle = 'Organizing modules and chapters'
}) => {
  return (
    <div className="min-h-[260px] flex flex-col items-center justify-center p-8 text-center space-y-4 animate-fadeIn select-none font-sans">
      
      {/* Animated Glowing Dual-Ring Circular Spinner */}
      <div className="relative h-14 w-14 flex items-center justify-center">
        {/* Outer Ring */}
        <div className="absolute inset-0 rounded-full border-3 border-slate-200 dark:border-white/10" />
        
        {/* Spinning Gradient Arc */}
        <div className="h-14 w-14 rounded-full border-3 border-transparent border-t-blue-600 dark:border-t-cyan-400 border-r-indigo-500 animate-spin" />
        
        {/* Center Pulse Dot */}
        <div className="w-2.5 h-2.5 rounded-full bg-blue-600 dark:bg-cyan-400 animate-ping" />
      </div>

      <div className="space-y-1 max-w-sm">
        <p className="text-xs sm:text-sm font-black text-slate-800 dark:text-white tracking-wide">
          {title}
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">
          {subtitle}
        </p>
      </div>

      {/* Mini Shimmer Bar */}
      <div className="w-32 h-1 bg-slate-100 dark:bg-slate-900 rounded-full overflow-hidden border border-slate-200/50 dark:border-white/10">
        <div className="h-full bg-gradient-to-r from-blue-600 via-sky-400 to-indigo-600 rounded-full animate-[shimmer_1.6s_infinite] w-full" />
      </div>

    </div>
  );
};

