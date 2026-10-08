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
  Zap,
  Layers,
  FileText,
  CheckSquare,
  Award,
  PlayCircle,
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
  size = 'md',
  isHovered = false
}) => {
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

      // Sub-folders
      case 'acp': return Zap;
      case 'module': return Layers;
      case 'notes': return FileText;
      case 'dpp': return CheckSquare;
      case 'test': return Award;
      case 'lecture': return PlayCircle;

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
      className={`relative shrink-0 flex items-center justify-center select-none overflow-hidden transition-all duration-300 ${sizeClasses[size]}`}
      style={{
        boxShadow: isHovered
          ? `0 0 28px ${accentHex}88, inset 0 0 12px ${accentHex}55`
          : `0 4px 16px rgba(0,0,0,0.6), 0 0 10px ${accentHex}33`
      }}
    >
      {/* Background Gradient Layer */}
      <div className={`absolute inset-0 bg-gradient-to-tr ${gradient} opacity-95 transition-transform duration-300 ${isHovered ? 'scale-110' : 'scale-100'}`} />

      {/* Cyber Hexagon / Micro Pattern Overlay */}
      <div
        className="absolute inset-0 opacity-20 pointer-events-none mix-blend-overlay"
        style={{
          backgroundImage: `radial-gradient(circle at 50% 50%, white 1px, transparent 1px)`,
          backgroundSize: '8px 8px'
        }}
      />

      {/* Top Gloss Flare (Glossy DP Effect) */}
      <div className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent pointer-events-none" />

      {/* Center 3D Icon with Glowing Shadow */}
      <div className={`relative z-10 text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] transition-transform duration-300 ${isHovered ? 'scale-110 rotate-3' : 'scale-100'}`}>
        <IconComponent className={iconSizes[size]} />
      </div>

      {/* Custom Monogram / Formula Symbol Floating Badge in DP */}
      <div
        className={`absolute bottom-1 right-1 z-20 px-1.5 py-0.2 rounded-md font-black tracking-tight text-[9px] sm:text-[10px] text-white border border-white/30 shadow-md backdrop-blur-md transition-all duration-300 ${
          isHovered ? 'scale-105 bg-black/80 text-yellow-300' : 'bg-black/60'
        }`}
        style={{
          borderColor: isHovered ? accentHex : 'rgba(255,255,255,0.25)'
        }}
      >
        <span className="font-mono leading-none">{symbol}</span>
      </div>

      {/* Inner Border Ring */}
      <div
        className="absolute inset-0 rounded-[inherit] border transition-colors duration-300 pointer-events-none"
        style={{
          borderColor: isHovered ? 'rgba(255, 255, 255, 0.6)' : 'rgba(255, 255, 255, 0.2)'
        }}
      />
    </div>
  );
};
