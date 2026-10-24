import React, { useState, useEffect } from 'react';
import { extractYouTubeId } from '../utils/driveUtils';

interface LectureThumbnailProps {
  url?: string;
  thumbnailUrl?: string;
  title: string;
  chapter?: string;
  className?: string;
}

export const LectureThumbnail: React.FC<LectureThumbnailProps> = ({
  url,
  thumbnailUrl,
  title,
  chapter,
  className = 'w-full h-full object-cover group-hover:scale-105 transition-transform duration-500'
}) => {
  const ytId = extractYouTubeId(url);
  const maxres = ytId ? `https://img.youtube.com/vi/${ytId}/maxresdefault.jpg` : null;
  const hq = ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null;
  const [src, setSrc] = useState<string | null>(thumbnailUrl || maxres || hq);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setSrc(thumbnailUrl || maxres || hq);
    setHasError(false);
  }, [thumbnailUrl, maxres, hq]);

  if (src && !hasError) {
    return (
      <img
        src={src}
        alt={title}
        loading="eager"
        decoding="async"
        onError={() => {
          if (src === maxres && hq) setSrc(hq);
          else setHasError(true);
        }}
        className={className}
      />
    );
  }

  return (
    <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-950 to-black flex items-center justify-center p-3 select-none">
      <div className="absolute -right-8 -top-8 h-28 w-28 rounded-full bg-blue-600/20 blur-xl pointer-events-none" />
      <div className="absolute -left-8 -bottom-8 h-28 w-28 rounded-full bg-indigo-600/20 blur-xl pointer-events-none" />
      <div className="relative z-10 text-left w-full pl-2">
        {chapter && chapter.trim().toLowerCase() !== 'general' && (
          <span className="block text-[11px] font-black text-amber-300/90 tracking-wide uppercase line-clamp-1">
            {chapter}
          </span>
        )}
        <span className="block text-xs sm:text-sm font-black text-white/90 tracking-tight mt-0.5 line-clamp-1">
          {title}
        </span>
      </div>
    </div>
  );
};
