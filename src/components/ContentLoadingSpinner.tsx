import React from 'react';

interface ContentLoadingSpinnerProps {
  title?: string;
  subtitle?: string;
}

export const ContentLoadingSpinner: React.FC<ContentLoadingSpinnerProps> = ({
  title = 'Loading materials...',
  subtitle = 'Organizing files & notes with Living Flow...'
}) => {
  return (
    <div className="space-y-4 animate-fadeIn animate-blur-transition w-full">
      <div className="flex items-center justify-between px-1">
        <div>
          <h3 className="text-sm font-black text-white uppercase tracking-wider">{title}</h3>
          <p className="text-xs text-slate-400 font-bold">{subtitle}</p>
        </div>
      </div>

      {/* Living Flow Luminous Shimmer Glass Skeleton Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            style={{ animationDelay: `${i * 40}ms` }}
            className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0a0f24]/80 backdrop-blur-2xl p-4 space-y-3 shadow-lg"
          >
            {/* Shimmer Light Sweeping Overlay */}
            <div className="absolute inset-0 shimmer-luminous-overlay pointer-events-none z-10" />

            <div className="aspect-video w-full rounded-2xl bg-white/5 animate-pulse" />
            <div className="h-4 w-3/4 rounded-lg bg-white/10 animate-pulse" />
            <div className="h-3 w-1/2 rounded-lg bg-white/5 animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
};

