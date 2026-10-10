import React from 'react';
import {
  Calculator,
  Atom,
  FlaskConical,
  Dna,
  BookOpen,
  Feather,
  Globe,
  Terminal,
  Flame,
  Skull,
  Zap,
  Layers,
  FileText,
  CheckSquare,
  Award,
  PlayCircle,
  HelpCircle,
  FileCheck,
  Flower2,
  LucideIcon
} from 'lucide-react';
import { SubjectId, SubFolderId } from '../types';

interface CustomFolderDPProps {
  type: 'subject' | 'subfolder';
  id: SubjectId | SubFolderId;
  title: string;
  gradient: string;
  accentHex: string;
  symbol: string;
  iconName?: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  isHovered?: boolean;
}

export const CustomFolderDP: React.FC<CustomFolderDPProps> = ({
  type,
  id,
  title,
  gradient,
  accentHex,
  symbol,
  iconName,
  avatarUrl,
  size = 'md',
  isHovered = false
}) => {
  const [imageError, setImageError] = React.useState(false);

  const getIcon = (): LucideIcon => {
    switch (id) {
      // Subjects
      case 'math': return Calculator;
      case 'physics': return Atom;
      case 'chemistry': return FlaskConical;
      case 'biology': return Dna;
      case 'english': return BookOpen;
      case 'hindi': return Feather;
      case 'sst': return Globe;
      case 'it': return Terminal;
      case 'marathon': return Flame;
      case 'mms': return Skull;
      case 'mps_works': return Flower2;

      // Sub-folders
      case 'acp': return Zap;
      case 'module': return Layers;
      case 'notes': return FileText;
      case 'dpp': return CheckSquare;
      case 'test': return Award;
      case 'lecture': return PlayCircle;
      case 'qna': return HelpCircle;
      case 'sample_papers': return FileCheck;

      default: return FileText;
    }
  };

  const IconComponent = getIcon();

  const sizeClasses = {
    sm: 'h-11 w-11 rounded-xl text-xs',
    md: 'h-14 w-14 sm:h-16 sm:w-16 rounded-2xl text-sm',
    lg: 'h-16 w-16 sm:h-20 sm:w-20 rounded-2xl text-base',
    xl: 'h-20 w-20 sm:h-24 sm:w-24 rounded-3xl text-lg'
  };

  const iconSizes = {
    sm: 'w-5 h-5',
    md: 'w-7 h-7 sm:w-8 sm:h-8',
    lg: 'w-8 h-8 sm:w-10 sm:h-10',
    xl: 'w-10 h-10 sm:w-12 sm:h-12'
  };

  if (type === 'subfolder') {
    return (
      <div className="relative shrink-0 flex items-center justify-center select-none py-1 group/dp">
        {/* Glowing Blue Outer Ambient Aura */}
        <div className="absolute inset-0 rounded-2xl bg-blue-500/20 blur-md group-hover:bg-blue-400/35 transition-all duration-300 pointer-events-none" />

        {/* 📂 Frosted Design Glass Folder Graphic */}
        <div className="relative w-16 h-14 sm:w-20 sm:h-16 flex items-center justify-center">
          
          {/* Back Tab of Folder 📂 */}
          <div className="absolute top-0 left-1 w-8 sm:w-10 h-3.5 sm:h-4.5 rounded-t-lg bg-blue-600/60 dark:bg-blue-500/50 backdrop-blur-md border-t-2 border-x-2 border-blue-400/80 shadow-[0_0_10px_rgba(59,130,246,0.4)]" />

          {/* Front Pocket/Panel of Folder 📂 - Frosted Glass Container */}
          <div className="absolute bottom-0 inset-x-0 h-11 sm:h-13 rounded-2xl bg-gradient-to-br from-blue-500/30 via-sky-500/20 to-indigo-600/30 dark:from-blue-600/40 dark:via-sky-600/20 dark:to-indigo-800/40 backdrop-blur-xl border-2 border-blue-400 dark:border-blue-400/90 shadow-[0_0_18px_rgba(59,130,246,0.55)] group-hover:shadow-[0_0_28px_rgba(59,130,246,0.85)] group-hover:border-blue-300 transition-all duration-300 flex items-center justify-center overflow-hidden">
            
            {/* Glossy Frosted Reflection Sheen */}
            <div className="absolute top-0 inset-x-0 h-1/2 bg-gradient-to-b from-white/30 via-white/10 to-transparent pointer-events-none" />

            {/* Folder Icon inside the Frosted Folder 📂 */}
            <div className="relative z-10 text-blue-200 dark:text-blue-100 drop-shadow-[0_2px_8px_rgba(59,130,246,0.8)] flex items-center justify-center">
              <IconComponent className={iconSizes[size]} strokeWidth={2.2} />
            </div>

            {/* Glowing Inner Border Edge */}
            <div className="absolute inset-0 rounded-2xl border border-blue-300/40 pointer-events-none" />
          </div>

        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative shrink-0 flex items-center justify-center select-none overflow-hidden transition-all duration-200 ${sizeClasses[size]} shadow-sm group-hover:scale-105`}
      style={{
        backgroundColor: accentHex,
      }}
    >
      {/* Smooth clean gradient matching the folder's signature color */}
      <div className={`absolute inset-0 bg-gradient-to-br ${gradient} opacity-95`} />

      {/* Profile Picture Image or Crisp White Icon */}
      {(avatarUrl || id === 'mms') && !imageError ? (
        <img
          src={avatarUrl || '/Girl.jpg'}
          alt={title}
          loading="eager"
          decoding="async"
          fetchPriority="high"
          onError={() => setImageError(true)}
          className="relative z-10 w-full h-full object-cover rounded-[inherit]"
        />
      ) : (
        <div className="relative z-10 text-white flex items-center justify-center">
          <IconComponent className={iconSizes[size]} strokeWidth={2.2} />
        </div>
      )}

      {/* Subtle crisp inner border */}
      <div className="absolute inset-0 rounded-[inherit] border border-white/25 pointer-events-none" />
    </div>
  );
};
