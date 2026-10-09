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
