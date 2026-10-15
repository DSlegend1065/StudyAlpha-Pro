import React, { useState, useEffect } from 'react';
import {
  Calculator,
  Atom,
  FlaskConical,
  Dna,
  BookOpen,
  Languages,
  Globe2,
  Laptop,
  Flame,
  Sparkles,
  FileSpreadsheet,
  Zap,
  Layers,
  FileText,
  CheckSquare,
  Award,
  Video,
  HelpCircle,
  FileCheck
} from 'lucide-react';

interface FolderIconProps {
  type?: 'subfolder' | 'subject';
  id: string;
  title?: string;
  gradient?: string;
  accentHex?: string;
  symbol?: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  isHovered?: boolean;
}

export const FolderIcon: React.FC<FolderIconProps> = ({
  type = 'subfolder',
  id,
  title = '',
  gradient = 'from-blue-600 to-indigo-700',
  accentHex = '#0284c7',
  avatarUrl,
  size = 'md'
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const getIconComponent = () => {
    switch (id) {
      // Subjects
      case 'math':
        return Calculator;
      case 'physics':
        return Atom;
      case 'chemistry':
        return FlaskConical;
      case 'biology':
        return Dna;
      case 'english':
        return BookOpen;
      case 'hindi':
        return Languages;
      case 'sst':
        return Globe2;
      case 'it':
        return Laptop;
      case 'marathon':
        return Flame;
      case 'mms':
        return Sparkles;
      case 'mps_works':
        return FileSpreadsheet;

      // Subfolders
      case 'acp':
        return Zap;
      case 'module':
        return Layers;
      case 'notes':
        return FileText;
      case 'dpp':
        return CheckSquare;
      case 'test':
        return Award;
      case 'lecture':
        return Video;
      case 'qna':
        return HelpCircle;
      case 'sample_papers':
        return FileCheck;
      default:
        return FileText;
    }
  };

  const IconComp = getIconComponent();

  const sizeClasses = {
    sm: 'h-12 w-12 aspect-square rounded-xl text-xs',
    md: 'h-16 w-16 sm:h-20 sm:w-20 aspect-square rounded-2xl text-sm',
    lg: 'h-20 w-20 sm:h-24 sm:w-24 aspect-square rounded-2xl text-base',
    xl: 'h-24 w-24 sm:h-28 sm:w-28 aspect-square rounded-3xl text-lg'
  };

  const iconSizes = {
    sm: 'w-5 h-5',
    md: 'w-7 h-7 sm:w-8 sm:h-8',
    lg: 'w-8 h-8 sm:w-9 sm:h-9',
    xl: 'w-10 h-10 sm:w-12 sm:h-12'
  };

  // Subfolder: Square Shaped with Curved Edges
  if (type === 'subfolder') {
    return (
      <div className="relative shrink-0 flex items-center justify-center select-none py-1 group/dp">
        {/* Soft Ambient Neon Glow */}
        <div className="absolute inset-0 rounded-2xl bg-blue-500/20 blur-md group-hover/dp:bg-blue-400/40 transition-all duration-300 pointer-events-none" />

        {/* Square Folder Shell with Curved Edges */}
        <div className="relative w-16 h-16 sm:w-20 sm:h-20 aspect-square flex items-center justify-center">
          {/* Top Folder Tab with Soft Curved Edges */}
          <div className="absolute top-0.5 left-1 w-7 sm:w-9 h-3 sm:h-3.5 rounded-t-md bg-blue-600/70 dark:bg-blue-500/60 backdrop-blur-md border-t-2 border-x-2 border-blue-400/80 shadow-[0_0_10px_rgba(59,130,246,0.4)]" />

          {/* Front Glowing Glassy Folder Body */}
          <div className="absolute bottom-0 inset-x-0 h-13 sm:h-16 rounded-xl sm:rounded-2xl bg-gradient-to-br from-blue-500/35 via-sky-500/25 to-indigo-600/35 dark:from-blue-600/40 dark:via-sky-600/25 dark:to-indigo-800/40 backdrop-blur-xl border-2 border-blue-400 dark:border-blue-400/90 shadow-[0_0_16px_rgba(59,130,246,0.55)] group-hover/dp:shadow-[0_0_26px_rgba(59,130,246,0.85)] group-hover/dp:border-blue-300 transition-all duration-300 flex items-center justify-center overflow-hidden">
            {/* Top Light Reflection Beam */}
            <div className="absolute top-0 inset-x-0 h-1/2 bg-gradient-to-b from-white/35 via-white/10 to-transparent pointer-events-none" />

            {/* Glowing Center Lucide Icon */}
            <div className="relative z-10 text-blue-200 dark:text-blue-100 drop-shadow-[0_2px_8px_rgba(59,130,246,0.8)] flex items-center justify-center">
              <IconComp className={iconSizes[size] || 'w-7 h-7 sm:w-8 sm:h-8'} strokeWidth={2.2} />
            </div>

            {/* Inner Glass Refraction Border with Curved Edges */}
            <div className="absolute inset-0 rounded-xl sm:rounded-2xl border border-blue-300/40 pointer-events-none" />
          </div>
        </div>
      </div>
    );
  }

  // Subject Tile: Mini Square Gradient Tile with Curved Edges
  return (
    <div
      className={`relative shrink-0 flex items-center justify-center select-none overflow-hidden transition-all duration-200 ${sizeClasses[size]} shadow-sm group-hover:scale-105`}
      style={{ backgroundColor: accentHex }}
    >
      <div className={`absolute inset-0 bg-gradient-to-br ${gradient} opacity-95`} />
      {avatarUrl && !imgError ? (
        avatarUrl.endsWith('.mp4') ? (
          <video
            src={avatarUrl}
            poster="/mps-poster.jpg"
            autoPlay
            loop
            muted
            playsInline
            className="relative z-10 w-full h-full object-cover object-center rounded-[inherit]"
          />
        ) : (
          <img
            src={avatarUrl}
            alt={title}
            loading="eager"
            decoding="async"
            onError={() => setImgError(true)}
            className="relative z-10 w-full h-full object-cover object-center rounded-[inherit]"
          />
        )
      ) : (
        <div className="relative z-10 text-white flex items-center justify-center">
          <IconComp className={iconSizes[size]} strokeWidth={2.2} />
        </div>
      )}
      <div className="absolute inset-0 rounded-[inherit] border border-white/25 pointer-events-none" />
    </div>
  );
};
