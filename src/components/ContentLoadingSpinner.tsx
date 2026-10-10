import React from 'react';

interface ContentLoadingSpinnerProps {
  title?: string;
  subtitle?: string;
}

export const ContentLoadingSpinner: React.FC<ContentLoadingSpinnerProps> = ({
  title = 'Loading contents...',
  subtitle = 'Organizing files'
}) => {
  return (
    <div className="min-h-[220px] flex flex-col items-center justify-center p-6 text-center space-y-3 animate-fadeIn select-none font-sans">
      
      {/* Smooth Rotating Dual Ring */}
      <div className="relative h-12 w-12 flex items-center justify-center">
        {/* Subtle Base Ring */}
        <div className="absolute inset-0 rounded-full border-2 border-slate-200/80 dark:border-white/10" />
        
        {/* Smooth Rotating Gradient Arc */}
        <div className="h-12 w-12 rounded-full border-2 border-transparent border-t-cyan-400 border-r-blue-500 animate-spin" />
      </div>

      <div className="space-y-0.5 max-w-sm">
        <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-white tracking-wide">
          {title}
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
          {subtitle}
        </p>
      </div>

    </div>
  );
};


