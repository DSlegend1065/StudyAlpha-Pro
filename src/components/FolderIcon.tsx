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
  HelpCircle,
  FileCheck,
  Image as ImageIcon,
  ListChecks
} from 'lucide-react';
import {
  CustomGoogleEmoji,
  CustomSubjectFolderEmoji,
  normalizeSubjectEmojiKey
} from './CustomGoogleEmoji';
import { ProgressiveFolderImage } from './ProgressiveFolderImage';
import { MpsDpVideo } from './MpsDpVideo';

interface FadedDpPalette {
  lightWash: string;
  darkWash: string;
  accentTint: string;
  defaultBlurredBg: string;
}

const FADED_DP_PALETTES: Record<string, FadedDpPalette> = {
  lecture: {
    lightWash: 'rgba(226, 238, 252, 0.80)',
    darkWash: 'rgba(30, 42, 64, 0.78)',
    accentTint: '#2563EB',
    defaultBlurredBg: '/lecture-dp.jpg'
  },
  notes: {
    lightWash: 'rgba(224, 244, 234, 0.80)',
    darkWash: 'rgba(22, 48, 40, 0.78)',
    accentTint: '#059669',
    defaultBlurredBg: '/notes-dp.jpg'
  },
  qna: {
    lightWash: 'rgba(252, 240, 222, 0.80)',
    darkWash: 'rgba(54, 40, 24, 0.78)',
    accentTint: '#D97706',
    defaultBlurredBg: '/notes-dp.jpg'
  },
  dpp: {
    lightWash: 'rgba(252, 230, 235, 0.80)',
    darkWash: 'rgba(56, 26, 36, 0.78)',
    accentTint: '#E11D48',
    defaultBlurredBg: '/dpp-dp.jpg'
  },
  test: {
    lightWash: 'rgba(232, 235, 253, 0.80)',
    darkWash: 'rgba(30, 34, 62, 0.78)',
    accentTint: '#4F46E5',
    defaultBlurredBg: '/test-dp.jpg'
  },
  module: {
    lightWash: 'rgba(253, 236, 222, 0.80)',
    darkWash: 'rgba(54, 34, 22, 0.78)',
    accentTint: '#EA580C',
    defaultBlurredBg: '/module-dp.jpg'
  },
  acp: {
    lightWash: 'rgba(238, 232, 253, 0.80)',
    darkWash: 'rgba(42, 30, 62, 0.78)',
    accentTint: '#7C3AED',
    defaultBlurredBg: '/acp-dp.jpg'
  },
  sample_papers: {
    lightWash: 'rgba(224, 244, 242, 0.80)',
    darkWash: 'rgba(22, 46, 48, 0.78)',
    accentTint: '#0D9488',
    defaultBlurredBg: '/test-dp.jpg'
  },
  photos: {
    lightWash: 'rgba(252, 232, 244, 0.80)',
    darkWash: 'rgba(52, 26, 44, 0.78)',
    accentTint: '#DB2777',
    defaultBlurredBg: '/liquid-glass-photos-dp.jpg'
  },
  online_mcq: {
    lightWash: 'rgba(219, 246, 242, 0.82)',
    darkWash: 'rgba(18, 48, 46, 0.78)',
    accentTint: '#0D9488',
    defaultBlurredBg: '/test-dp.jpg'
  }
};

export interface SubfolderFormatDpProps {
  id: string;
  title?: string;
  blurredImageUrl?: string;
  darkSurface?: boolean;
  className?: string;
}

/**
 * Simple, faded-color file-format folder DP:
 * - Softly blurred background image
 * - Clean faded muted color wash (zero glassmorphism / neon glow / specular shine)
 * - Crisp centered custom file-format emoji SVG
 */
export const SubfolderFormatDp: React.FC<SubfolderFormatDpProps> = ({
  id,
  title = '',
  blurredImageUrl,
  darkSurface = false,
  className = ''
}) => {
  const palette = FADED_DP_PALETTES[id] || FADED_DP_PALETTES.notes;
  const resolvedBlurSrc =
    blurredImageUrl && !/\.(mp4|webm|m3u8)(\?|#|$)/i.test(blurredImageUrl)
      ? blurredImageUrl
      : palette.defaultBlurredBg;

  return (
    <div
      className={`relative w-full h-full overflow-hidden flex items-center justify-center select-none ${className}`}
      style={{
        backgroundColor: darkSurface ? '#13161E' : '#EFF4FA'
      }}
    >
      {/* Subtle Blurred Image Backdrop */}
      <img
        src={resolvedBlurSrc}
        alt=""
        aria-hidden="true"
        loading="eager"
        decoding="async"
        className="absolute inset-0 w-full h-full object-cover scale-125 blur-lg opacity-40 pointer-events-none select-none"
      />

      {/* Simple Faded Color Tint Overlay (No Glassmorphism) */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundColor: darkSurface ? palette.darkWash : palette.lightWash
        }}
      />

      {/* Centered Custom File-Format Emoji */}
      <div className="relative z-10 flex items-center justify-center p-2">
        <CustomGoogleEmoji id={id} size="xl" aria-label={title || id} />
      </div>
    </div>
  );
};

interface FadedSubjectPalette {
  lightWash: string;
  darkWash: string;
  lightBase: string;
  darkBase: string;
}

const FADED_SUBJECT_PALETTES: Record<string, FadedSubjectPalette> = {
  math: {
    lightWash: 'rgba(225, 237, 253, 0.84)',
    darkWash: 'rgba(24, 38, 62, 0.82)',
    lightBase: '#E9F1FC',
    darkBase: '#121A2A'
  },
  physics: {
    lightWash: 'rgba(232, 234, 253, 0.84)',
    darkWash: 'rgba(30, 32, 62, 0.82)',
    lightBase: '#ECEEFC',
    darkBase: '#15172B'
  },
  chemistry: {
    lightWash: 'rgba(222, 245, 242, 0.84)',
    darkWash: 'rgba(20, 48, 48, 0.82)',
    lightBase: '#E5F6F4',
    darkBase: '#102124'
  },
  biology: {
    lightWash: 'rgba(223, 245, 234, 0.84)',
    darkWash: 'rgba(20, 48, 38, 0.82)',
    lightBase: '#E6F6EE',
    darkBase: '#10221C'
  },
  science: {
    lightWash: 'rgba(224, 242, 254, 0.84)',
    darkWash: 'rgba(20, 42, 58, 0.82)',
    lightBase: '#E7F4FC',
    darkBase: '#111F2B'
  },
  sst: {
    lightWash: 'rgba(253, 242, 222, 0.84)',
    darkWash: 'rgba(54, 40, 22, 0.82)',
    lightBase: '#FBF2E2',
    darkBase: '#221A11'
  },
  english: {
    lightWash: 'rgba(253, 230, 236, 0.84)',
    darkWash: 'rgba(54, 24, 34, 0.82)',
    lightBase: '#FCE8EE',
    darkBase: '#231218'
  },
  english_a: {
    lightWash: 'rgba(253, 230, 236, 0.84)',
    darkWash: 'rgba(54, 24, 34, 0.82)',
    lightBase: '#FCE8EE',
    darkBase: '#231218'
  },
  english_b: {
    lightWash: 'rgba(252, 228, 241, 0.84)',
    darkWash: 'rgba(56, 22, 42, 0.82)',
    lightBase: '#FBE6F2',
    darkBase: '#24111D'
  },
  hindi: {
    lightWash: 'rgba(254, 237, 224, 0.84)',
    darkWash: 'rgba(54, 32, 20, 0.82)',
    lightBase: '#FCF0E6',
    darkBase: '#231610'
  },
  hindi_a: {
    lightWash: 'rgba(254, 237, 224, 0.84)',
    darkWash: 'rgba(54, 32, 20, 0.82)',
    lightBase: '#FCF0E6',
    darkBase: '#231610'
  },
  hindi_b: {
    lightWash: 'rgba(254, 232, 232, 0.84)',
    darkWash: 'rgba(54, 24, 26, 0.82)',
    lightBase: '#FCEBEB',
    darkBase: '#231213'
  },
  sanskrit: {
    lightWash: 'rgba(252, 243, 224, 0.84)',
    darkWash: 'rgba(52, 39, 22, 0.82)',
    lightBase: '#FBF3E4',
    darkBase: '#211A11'
  },
  it: {
    lightWash: 'rgba(224, 244, 250, 0.84)',
    darkWash: 'rgba(20, 46, 54, 0.82)',
    lightBase: '#E7F5F9',
    darkBase: '#102127'
  },
  marathon: {
    lightWash: 'rgba(254, 235, 222, 0.84)',
    darkWash: 'rgba(56, 30, 18, 0.82)',
    lightBase: '#FCEEE4',
    darkBase: '#24150F'
  },
  default: {
    lightWash: 'rgba(234, 239, 246, 0.84)',
    darkWash: 'rgba(30, 35, 46, 0.82)',
    lightBase: '#EDF1F7',
    darkBase: '#151820'
  }
};

export interface SubjectFolderFadedDpProps {
  subjectId: string;
  title?: string;
  blurredImageUrl?: string;
  darkSurface?: boolean;
  className?: string;
}

/**
 * Simple faded-color subject folder DP (used for all batches except Aarambh):
 * - Softly blurred background image
 * - Faded muted tint overlay (no glassmorphism)
 * - Centered custom folder emoji SVG
 */
export const SubjectFolderFadedDp: React.FC<SubjectFolderFadedDpProps> = ({
  subjectId,
  title = '',
  blurredImageUrl,
  darkSurface = false,
  className = ''
}) => {
  const key = normalizeSubjectEmojiKey(subjectId, title);
  const palette = FADED_SUBJECT_PALETTES[key] || FADED_SUBJECT_PALETTES.default;
  const resolvedBlurSrc =
    blurredImageUrl && !/\.(mp4|webm|m3u8)(\?|#|$)/i.test(blurredImageUrl)
      ? blurredImageUrl
      : '/notes-dp.jpg';

  return (
    <div
      className={`relative w-full h-full overflow-hidden flex items-center justify-center select-none ${className}`}
      style={{
        backgroundColor: darkSurface ? palette.darkBase : palette.lightBase
      }}
    >
      {/* Subtle Blurred Image Backdrop */}
      <img
        src={resolvedBlurSrc}
        alt=""
        aria-hidden="true"
        loading="eager"
        decoding="async"
        className="absolute inset-0 w-full h-full object-cover scale-125 blur-lg opacity-35 pointer-events-none select-none"
      />

      {/* Simple Faded Color Wash (Zero Glassmorphism) */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundColor: darkSurface ? palette.darkWash : palette.lightWash
        }}
      />

      {/* Centered Custom Subject Folder Emoji */}
      <div className="relative z-10 flex items-center justify-center p-2">
        <CustomSubjectFolderEmoji subjectId={subjectId} title={title} size="xl" />
      </div>
    </div>
  );
};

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
  noGlow?: boolean;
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
    const baseId = id.toLowerCase().replace(/^(udaan|p45|abhay)_/, '');
    switch (baseId) {
      case 'math':
        return Calculator;
      case 'physics':
        return Atom;
      case 'chemistry':
        return FlaskConical;
      case 'biology':
        return Dna;
      case 'english':
      case 'english_a':
      case 'english_b':
        return BookOpen;
      case 'hindi':
      case 'hindi_a':
      case 'hindi_b':
        return Languages;
      case 'sanskrit':
        return BookOpen;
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
        return BookOpen;
      case 'photos':
        return ImageIcon;
      case 'qna':
        return HelpCircle;
      case 'sample_papers':
        return FileCheck;
      case 'online_mcq':
        return ListChecks;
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

  // Subfolder: Simple faded color + softly blurred background + custom file-format emoji (no glassmorphism)
  if (type === 'subfolder') {
    const emojiSize = size === 'lg' || size === 'xl' ? 'lg' : size === 'sm' ? 'sm' : 'md';
    return (
      <div
        className={`relative shrink-0 flex items-center justify-center select-none overflow-hidden border border-black/10 dark:border-white/10 ${sizeClasses[size]}`}
      >
        <div className="relative w-full h-full flex items-center justify-center">
          <SubfolderFormatDp
            id={id}
            title={title}
            blurredImageUrl={avatarUrl}
            className="w-full h-full"
          />
          <span className="sr-only">{emojiSize}</span>
        </div>
      </div>
    );
  }

  // Subject Tile: Mini Square Tile with Curved Edges
  return (
    <div
      className={`relative shrink-0 flex items-center justify-center select-none overflow-hidden transition-transform duration-100 ${sizeClasses[size]} shadow-sm`}
      style={{ backgroundColor: accentHex }}
    >
      <div className={`absolute inset-0 bg-gradient-to-br ${gradient} opacity-95`} />
      {id === 'mps_works' || id === 'mps' ? (
        <div className="relative z-10 w-full h-full rounded-[inherit] overflow-hidden">
          <MpsDpVideo
            alt={title}
            className="w-full h-full object-cover object-center rounded-[inherit]"
          />
        </div>
      ) : avatarUrl && !imgError && !/\.(mp4|webm|m3u8)(\?|#|$)/i.test(avatarUrl) ? (
        <ProgressiveFolderImage
          src={avatarUrl}
          alt={title}
          onAllFailed={() => setImgError(true)}
          wrapperClassName="relative z-10 w-full h-full rounded-[inherit] overflow-hidden"
          className="w-full h-full object-cover object-center rounded-[inherit]"
        />
      ) : (
        <div className="relative z-10 text-white flex items-center justify-center">
          <IconComp className={iconSizes[size]} strokeWidth={2.2} />
        </div>
      )}
      <div className="absolute inset-0 rounded-[inherit] border border-white/20 pointer-events-none" />
    </div>
  );
};
