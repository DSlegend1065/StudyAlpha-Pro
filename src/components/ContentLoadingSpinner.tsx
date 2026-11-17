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
          <h3 className="text-sm font-bold text-[#14171F] dark:text-[#F2F4F8] tracking-tight">
            {title}
          </h3>
          <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium">{subtitle}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            style={{ animationDelay: `${i * 40}ms` }}
            className="relative overflow-hidden rounded-[24px] liquid-acrylic-card p-4 space-y-3"
          >
            <div className="aspect-video w-full rounded-[16px] bg-black/[0.05] dark:bg-white/[0.06] animate-pulse" />
            <div className="h-4 w-3/4 rounded-full bg-black/[0.07] dark:bg-white/[0.1] animate-pulse" />
            <div className="h-3 w-1/2 rounded-full bg-black/[0.05] dark:bg-white/[0.06] animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
};
