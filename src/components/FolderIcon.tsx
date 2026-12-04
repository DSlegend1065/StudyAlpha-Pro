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
  Image as ImageIcon
} from 'lucide-react';
import { CustomGoogleEmoji } from './CustomGoogleEmoji';
import { ProgressiveFolderImage } from './ProgressiveFolderImage';
import { MpsDpVideo } from './MpsDpVideo';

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
  size = 'md',
  noGlow = false
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const getIconComponent = () => {
    const baseId = id.toLowerCase().replace(/^(udaan|p45|abhay)_/, '');
    switch (baseId) {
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
      case 'exclusive_study_material':
        return BookOpen;
      case 'exclusive_masterpiece':
        return Sparkles;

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
        return BookOpen;
      case 'photos':
        return ImageIcon;
      case 'qna':
        return HelpCircle;
      case 'sample_papers':
        return FileCheck;
      default:
        return FileText;
    }
  };

  const SUBFOLDER_EMOJIS: Record<string, string> = {
    module: '📚',
    notes: '📝',
    dpp: '🎯',
    test: '🏆',
    lecture: '🎬',
    photos: '🖼️',
    acp: '⚡',
    qna: '💡',
    sample_papers: '📜',
    corn: '🍿',
    leaks: '🔥'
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

  // Distinct Liquid UI Themes for Subfolders (DPP, Notes, Lectures, etc.)
  const SUBFOLDER_LIQUID_THEMES: Record<string, {
    ambientGlow: string;
    tabBg: string;
    tabBorder: string;
    bodyGradient: string;
    borderColor: string;
    borderHover: string;
    shadowGlow: string;
    shadowHover: string;
    iconColor: string;
    innerBorder: string;
  }> = {
    dpp: {
      ambientGlow: 'bg-rose-500/25 group-hover/dp:bg-rose-400/40',
      tabBg: 'bg-rose-500/80',
      tabBorder: 'border-rose-300',
      bodyGradient: 'from-rose-500/35 via-pink-500/25 to-rose-700/35 dark:from-rose-600/40 dark:via-pink-600/30 dark:to-rose-800/40',
      borderColor: 'border-rose-400',
      borderHover: 'group-hover/dp:border-rose-300',
      shadowGlow: 'shadow-[0_0_18px_rgba(244,63,94,0.6)]',
      shadowHover: 'group-hover/dp:shadow-[0_0_28px_rgba(244,63,94,0.9)]',
      iconColor: 'text-rose-100 drop-shadow-[0_2px_8px_rgba(244,63,94,0.9)]',
      innerBorder: 'border-rose-300/40'
    },
    notes: {
      ambientGlow: 'bg-emerald-500/25 group-hover/dp:bg-emerald-400/40',
      tabBg: 'bg-emerald-500/80',
      tabBorder: 'border-emerald-300',
      bodyGradient: 'from-emerald-500/35 via-teal-500/25 to-emerald-700/35 dark:from-emerald-600/40 dark:via-teal-600/30 dark:to-emerald-800/40',
      borderColor: 'border-emerald-400',
      borderHover: 'group-hover/dp:border-emerald-300',
      shadowGlow: 'shadow-[0_0_18px_rgba(16,185,129,0.6)]',
      shadowHover: 'group-hover/dp:shadow-[0_0_28px_rgba(16,185,129,0.9)]',
      iconColor: 'text-emerald-100 drop-shadow-[0_2px_8px_rgba(16,185,129,0.9)]',
      innerBorder: 'border-emerald-300/40'
    },
    lecture: {
      ambientGlow: 'bg-cyan-500/25 group-hover/dp:bg-cyan-400/40',
      tabBg: 'bg-cyan-500/80',
      tabBorder: 'border-cyan-300',
      bodyGradient: 'from-cyan-500/35 via-sky-500/25 to-blue-700/35 dark:from-cyan-600/40 dark:via-sky-600/30 dark:to-blue-800/40',
      borderColor: 'border-cyan-400',
      borderHover: 'group-hover/dp:border-cyan-300',
      shadowGlow: 'shadow-[0_0_18px_rgba(6,182,212,0.6)]',
      shadowHover: 'group-hover/dp:shadow-[0_0_28px_rgba(6,182,212,0.9)]',
      iconColor: 'text-cyan-100 drop-shadow-[0_2px_8px_rgba(6,182,212,0.9)]',
      innerBorder: 'border-cyan-300/40'
    },
    module: {
      ambientGlow: 'bg-amber-500/25 group-hover/dp:bg-amber-400/40',
      tabBg: 'bg-amber-500/80',
      tabBorder: 'border-amber-300',
      bodyGradient: 'from-amber-500/35 via-yellow-500/25 to-orange-700/35 dark:from-amber-600/40 dark:via-yellow-600/30 dark:to-orange-800/40',
      borderColor: 'border-amber-400',
      borderHover: 'group-hover/dp:border-amber-300',
      shadowGlow: 'shadow-[0_0_18px_rgba(245,158,11,0.6)]',
      shadowHover: 'group-hover/dp:shadow-[0_0_28px_rgba(245,158,11,0.9)]',
      iconColor: 'text-amber-100 drop-shadow-[0_2px_8px_rgba(245,158,11,0.9)]',
      innerBorder: 'border-amber-300/40'
    },
    acp: {
      ambientGlow: 'bg-violet-500/25 group-hover/dp:bg-violet-400/40',
      tabBg: 'bg-violet-500/80',
      tabBorder: 'border-violet-300',
      bodyGradient: 'from-violet-500/35 via-purple-500/25 to-indigo-700/35 dark:from-violet-600/40 dark:via-purple-600/30 dark:to-indigo-800/40',
      borderColor: 'border-violet-400',
      borderHover: 'group-hover/dp:border-violet-300',
      shadowGlow: 'shadow-[0_0_18px_rgba(139,92,246,0.6)]',
      shadowHover: 'group-hover/dp:shadow-[0_0_28px_rgba(139,92,246,0.9)]',
      iconColor: 'text-violet-100 drop-shadow-[0_2px_8px_rgba(139,92,246,0.9)]',
      innerBorder: 'border-violet-300/40'
    },
    test: {
      ambientGlow: 'bg-blue-500/25 group-hover/dp:bg-blue-400/40',
      tabBg: 'bg-blue-500/80',
      tabBorder: 'border-blue-300',
      bodyGradient: 'from-blue-500/35 via-indigo-500/25 to-blue-700/35 dark:from-blue-600/40 dark:via-indigo-600/30 dark:to-blue-800/40',
      borderColor: 'border-blue-400',
      borderHover: 'group-hover/dp:border-blue-300',
      shadowGlow: 'shadow-[0_0_18px_rgba(59,130,246,0.6)]',
      shadowHover: 'group-hover/dp:shadow-[0_0_28px_rgba(59,130,246,0.9)]',
      iconColor: 'text-blue-100 drop-shadow-[0_2px_8px_rgba(59,130,246,0.9)]',
      innerBorder: 'border-blue-300/40'
    },
    qna: {
      ambientGlow: 'bg-orange-500/25 group-hover/dp:bg-orange-400/40',
      tabBg: 'bg-orange-500/80',
      tabBorder: 'border-orange-300',
      bodyGradient: 'from-orange-500/35 via-amber-500/25 to-rose-700/35 dark:from-orange-600/40 dark:via-amber-600/30 dark:to-rose-800/40',
      borderColor: 'border-orange-400',
      borderHover: 'group-hover/dp:border-orange-300',
      shadowGlow: 'shadow-[0_0_18px_rgba(249,115,22,0.6)]',
      shadowHover: 'group-hover/dp:shadow-[0_0_28px_rgba(249,115,22,0.9)]',
      iconColor: 'text-orange-100 drop-shadow-[0_2px_8px_rgba(249,115,22,0.9)]',
      innerBorder: 'border-orange-300/40'
    },
    sample_papers: {
      ambientGlow: 'bg-fuchsia-500/25 group-hover/dp:bg-fuchsia-400/40',
      tabBg: 'bg-fuchsia-500/80',
      tabBorder: 'border-fuchsia-300',
      bodyGradient: 'from-fuchsia-500/35 via-pink-500/25 to-purple-700/35 dark:from-fuchsia-600/40 dark:via-pink-600/30 dark:to-purple-800/40',
      borderColor: 'border-fuchsia-400',
      borderHover: 'group-hover/dp:border-fuchsia-300',
      shadowGlow: 'shadow-[0_0_18px_rgba(217,70,239,0.6)]',
      shadowHover: 'group-hover/dp:shadow-[0_0_28px_rgba(217,70,239,0.9)]',
      iconColor: 'text-fuchsia-100 drop-shadow-[0_2px_8px_rgba(217,70,239,0.9)]',
      innerBorder: 'border-fuchsia-300/40'
    },
    photos: {
      ambientGlow: 'bg-pink-500/25 group-hover/dp:bg-pink-400/40',
      tabBg: 'bg-pink-500/80',
      tabBorder: 'border-pink-300',
      bodyGradient: 'from-pink-500/35 via-rose-500/25 to-fuchsia-700/35 dark:from-pink-600/40 dark:via-rose-600/30 dark:to-fuchsia-800/40',
      borderColor: 'border-pink-400',
      borderHover: 'group-hover/dp:border-pink-300',
      shadowGlow: 'shadow-[0_0_18px_rgba(236,72,153,0.6)]',
      shadowHover: 'group-hover/dp:shadow-[0_0_28px_rgba(236,72,153,0.9)]',
      iconColor: 'text-pink-100 drop-shadow-[0_2px_8px_rgba(236,72,153,0.9)]',
      innerBorder: 'border-pink-300/40'
    }
  };

  // Subfolder: Liquid UI Curved Square Folder with Vibrant Unique Colors
  if (type === 'subfolder') {
    if (id === 'corn') {
      return (
        <div className="relative shrink-0 flex items-center justify-center select-none py-1 group/dp">
          <div className="absolute inset-0 rounded-2xl bg-amber-500/30 group-hover/dp:bg-amber-400/50 blur-md transition-all duration-300 pointer-events-none" />
          <div className="relative w-12 h-12 sm:w-14 sm:h-14 aspect-square flex items-center justify-center rounded-xl bg-gradient-to-br from-amber-500/40 via-yellow-600/30 to-orange-700/40 border-2 border-amber-400 shadow-[0_0_18px_rgba(245,158,11,0.6)] group-hover/dp:shadow-[0_0_28px_rgba(245,158,11,0.9)] transition-all overflow-hidden">
            <div className="absolute top-0 inset-x-0 h-1/2 liquid-specular-arc pointer-events-none" />
            <span className="relative z-10 text-2xl animate-emoji-glow-pulse filter drop-shadow-[0_0_12px_rgba(245,158,11,0.9)] select-none">
              🍿
            </span>
            <div className="absolute inset-0 rounded-xl border border-amber-300/40 pointer-events-none" />
          </div>
        </div>
      );
    }

    if (id === 'leaks') {
      return (
        <div className="relative shrink-0 flex items-center justify-center select-none py-1 group/dp">
          <div className="absolute inset-0 rounded-2xl bg-cyan-500/30 group-hover/dp:bg-cyan-400/50 blur-md transition-all duration-300 pointer-events-none" />
          <div className="relative w-12 h-12 sm:w-14 sm:h-14 aspect-square flex items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/40 via-blue-600/30 to-indigo-700/40 border-2 border-cyan-400 shadow-[0_0_18px_rgba(6,182,212,0.6)] group-hover/dp:shadow-[0_0_28px_rgba(6,182,212,0.9)] transition-all overflow-hidden">
            <div className="absolute top-0 inset-x-0 h-1/2 liquid-specular-arc pointer-events-none" />
            <span className="relative z-10 text-2xl animate-emoji-glow-pulse filter drop-shadow-[0_0_12px_rgba(6,182,212,0.9)] select-none">
              🔥
            </span>
            <div className="absolute inset-0 rounded-xl border border-cyan-300/40 pointer-events-none" />
          </div>
        </div>
      );
    }

    // Subfolders with custom avatar picture DP (lecture, test, module, notes, acp, dpp, etc.)
    const SUBFOLDER_DEFAULT_DPS: Record<string, string> = {
      lecture: '/lecture-dp.jpg',
      test: '/test-dp.jpg',
      module: '/module-dp.jpg',
      notes: '/notes-dp.jpg',
      qna: '/qna-dp.svg',
      acp: '/acp-dp.jpg',
      dpp: '/dpp-dp.jpg'
    };

    const subfolderDp = avatarUrl || SUBFOLDER_DEFAULT_DPS[id];
    if (subfolderDp && !imgError) {
      return (
        <div className="relative w-full h-full aspect-video rounded-xl overflow-hidden select-none">
          <ProgressiveFolderImage
            src={subfolderDp}
            alt={title || id}
            onAllFailed={() => setImgError(true)}
            className="w-full h-full object-cover object-center"
          />
        </div>
      );
    }

    const liquidTheme = SUBFOLDER_LIQUID_THEMES[id] || SUBFOLDER_LIQUID_THEMES['notes'];

    return (
      <div className="relative shrink-0 flex items-center justify-center select-none py-1 group/dp">
        {/* Soft Ambient Neon Glow specific to this subfolder */}
        {!noGlow && (
          <div className={`absolute inset-0 rounded-2xl ${liquidTheme.ambientGlow} blur-md transition-all duration-300 pointer-events-none`} />
        )}

        {/* Square Folder Shell with Curved Edges */}
        <div className="relative w-12 h-12 sm:w-14 sm:h-14 aspect-square flex items-center justify-center">
          {/* Top Folder Tab with Soft Curved Edges & Liquid Color */}
          <div className={`absolute top-0.5 left-1 w-5 sm:w-6 h-2.5 sm:h-3 rounded-t-md ${liquidTheme.tabBg} backdrop-blur-md border-t-2 border-x-2 ${liquidTheme.tabBorder} shadow-sm`} />

          {/* Front Glassy Liquid Folder Body */}
          <div className={`absolute bottom-0 inset-x-0 h-10 sm:h-12 rounded-xl bg-gradient-to-br ${liquidTheme.bodyGradient} backdrop-blur-xl border-2 ${liquidTheme.borderColor} ${liquidTheme.borderHover} ${!noGlow ? `${liquidTheme.shadowGlow} ${liquidTheme.shadowHover}` : ''} transition-all duration-300 flex items-center justify-center overflow-hidden`}>
            {/* Liquid Specular Light Reflection Arc */}
            <div className="absolute top-0 inset-x-0 h-1/2 liquid-specular-arc pointer-events-none" />

            {/* Custom Google-Style Vector Emoji */}
            <div className={`relative z-10 flex items-center justify-center ${!noGlow ? 'animate-emoji-glow-pulse' : ''}`}>
              <CustomGoogleEmoji id={id} size={size === 'lg' || size === 'xl' ? 'md' : 'sm'} />
            </div>

            {/* Inner Glass Refraction Border with Curved Edges */}
            <div className={`absolute inset-0 rounded-xl border ${liquidTheme.innerBorder} pointer-events-none`} />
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
      <div className="absolute inset-0 rounded-[inherit] border border-white/25 pointer-events-none" />
    </div>
  );
};
