import React from 'react';

interface ContentLoadingSpinnerProps {
  title?: string;
  subtitle?: string;
}

export const ContentLoadingSpinner: React.FC<ContentLoadingSpinnerProps> = ({
  title = 'Loading contents...',
  subtitle = 'Organizing files & notes in real-time'
}) => {
  return (
    <div className="flex flex-col items-center justify-center p-12 text-center">
      <div className="relative w-12 h-12 mb-4 flex items-center justify-center">
        <div className="absolute inset-0 rounded-full border-2 border-slate-700 border-t-indigo-500 animate-spin" />
        <div className="absolute inset-1.5 rounded-full border-2 border-transparent border-b-cyan-400 animate-spin" style={{ animationDirection: 'reverse' }} />
      </div>
      <h3 className="text-sm font-semibold text-slate-200 mb-1">{title}</h3>
      <p className="text-xs text-slate-400">{subtitle}</p>
    </div>
  );
};
