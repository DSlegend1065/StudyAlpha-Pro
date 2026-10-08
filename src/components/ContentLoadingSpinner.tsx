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
    <div className="min-h-[300px] flex flex-col items-center justify-center p-8 text-center space-y-4 animate-fadeIn select-none">
      
      {/* Animated Dual-Ring Circular Spinner */}
      <div className="relative h-12 w-12 flex items-center justify-center">
        <div className="absolute inset-0 rounded-full border-3 border-blue-100" />
        <div className="h-12 w-12 rounded-full border-3 border-blue-600 border-t-transparent animate-spin" />
      </div>

      <div className="space-y-1">
        <p className="text-xs sm:text-sm font-bold text-slate-700">
          {title}
        </p>
        <p className="text-[11px] text-slate-400 font-medium">
          {subtitle}
        </p>
      </div>

    </div>
  );
};
