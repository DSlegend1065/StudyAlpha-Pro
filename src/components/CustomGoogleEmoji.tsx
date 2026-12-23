import React from 'react';

interface CustomGoogleEmojiProps {
  id: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

interface FileEmojiTheme {
  sheetBg: string;
  sheetBorder: string;
  foldColor: string;
  badgeBg: string;
  badgeText: string;
  ext: string;
  lineColor: string;
}

const FILE_EMOJI_THEMES: Record<string, FileEmojiTheme> = {
  lecture: {
    sheetBg: '#F8FAFC',
    sheetBorder: '#CBD5E1',
    foldColor: '#E2E8F0',
    badgeBg: '#3B82F6',
    badgeText: '#FFFFFF',
    ext: 'MP4',
    lineColor: '#94A3B8'
  },
  notes: {
    sheetBg: '#F8FAFC',
    sheetBorder: '#CBD5E1',
    foldColor: '#D1FAE5',
    badgeBg: '#10B981',
    badgeText: '#FFFFFF',
    ext: 'DOC',
    lineColor: '#94A3B8'
  },
  qna: {
    sheetBg: '#FFFDF7',
    sheetBorder: '#E2D9C5',
    foldColor: '#FEF3C7',
    badgeBg: '#D97706',
    badgeText: '#FFFFFF',
    ext: 'Q&A',
    lineColor: '#CBD5E1'
  },
  dpp: {
    sheetBg: '#FFF9FA',
    sheetBorder: '#E5CED3',
    foldColor: '#FFE4E6',
    badgeBg: '#E11D48',
    badgeText: '#FFFFFF',
    ext: 'DPP',
    lineColor: '#CBD5E1'
  },
  test: {
    sheetBg: '#F8FAFF',
    sheetBorder: '#CBD5E1',
    foldColor: '#DBEAFE',
    badgeBg: '#4F46E5',
    badgeText: '#FFFFFF',
    ext: 'TST',
    lineColor: '#94A3B8'
  },
  module: {
    sheetBg: '#FFFDF9',
    sheetBorder: '#E5D5C3',
    foldColor: '#FFEDD5',
    badgeBg: '#EA580C',
    badgeText: '#FFFFFF',
    ext: 'MOD',
    lineColor: '#CBD5E1'
  },
  acp: {
    sheetBg: '#FAF8FF',
    sheetBorder: '#D5CEE8',
    foldColor: '#EDE9FE',
    badgeBg: '#7C3AED',
    badgeText: '#FFFFFF',
    ext: 'ACP',
    lineColor: '#CBD5E1'
  },
  sample_papers: {
    sheetBg: '#F7FCFC',
    sheetBorder: '#C7DFDF',
    foldColor: '#CCFBF1',
    badgeBg: '#0D9488',
    badgeText: '#FFFFFF',
    ext: 'SMP',
    lineColor: '#94A3B8'
  },
  photos: {
    sheetBg: '#FFF9FC',
    sheetBorder: '#E6CEE0',
    foldColor: '#FCE7F3',
    badgeBg: '#DB2777',
    badgeText: '#FFFFFF',
    ext: 'IMG',
    lineColor: '#CBD5E1'
  },
  corn: {
    sheetBg: '#FFFDF7',
    sheetBorder: '#E6D6B8',
    foldColor: '#FEF3C7',
    badgeBg: '#D97706',
    badgeText: '#FFFFFF',
    ext: 'VID',
    lineColor: '#CBD5E1'
  },
  leaks: {
    sheetBg: '#F7FCFE',
    sheetBorder: '#C3DCE5',
    foldColor: '#CFFAFE',
    badgeBg: '#0891B2',
    badgeText: '#FFFFFF',
    ext: 'ARC',
    lineColor: '#94A3B8'
  },
  pdf: {
    sheetBg: '#FFFFFF',
    sheetBorder: '#CBD5E1',
    foldColor: '#FEE2E2',
    badgeBg: '#DC2626',
    badgeText: '#FFFFFF',
    ext: 'PDF',
    lineColor: '#94A3B8'
  },
  online_mcq: {
    sheetBg: '#F4FBFB',
    sheetBorder: '#B8E3DF',
    foldColor: '#CCFBF1',
    badgeBg: '#0D9488',
    badgeText: '#FFFFFF',
    ext: 'MCQ',
    lineColor: '#5EEAD4'
  }
};

export const CustomGoogleEmoji: React.FC<CustomGoogleEmojiProps> = ({
  id,
  size = 'md',
  className = ''
}) => {
  const sizeMap = {
    sm: 'w-6 h-6',
    md: 'w-8 h-8 sm:w-9 sm:h-9',
    lg: 'w-10 h-10 sm:w-11 sm:h-11',
    xl: 'w-12 h-12 sm:w-14 sm:h-14'
  };

  const currentSizeClass = sizeMap[size] || sizeMap.md;
  const theme = FILE_EMOJI_THEMES[id] || FILE_EMOJI_THEMES.notes;

  const renderInnerGlyph = () => {
    switch (id) {
      case 'lecture':
      case 'corn':
        return <polygon points="27,16 39,23 27,30" fill={theme.badgeBg} opacity="0.88" />;
      case 'notes':
        return (
          <>
            <line x1="19" y1="18" x2="34" y2="18" stroke={theme.lineColor} strokeWidth="2.4" strokeLinecap="round" />
            <line x1="19" y1="24" x2="43" y2="24" stroke={theme.lineColor} strokeWidth="2.4" strokeLinecap="round" />
            <line x1="19" y1="30" x2="39" y2="30" stroke={theme.lineColor} strokeWidth="2.4" strokeLinecap="round" />
          </>
        );
      case 'qna':
        return (
          <text
            x="31"
            y="28"
            textAnchor="middle"
            fill={theme.badgeBg}
            fontSize="16"
            fontWeight="800"
            fontFamily="system-ui, sans-serif"
          >
            ?
          </text>
        );
      case 'dpp':
        return (
          <>
            <circle cx="31" cy="23" r="7" stroke={theme.badgeBg} strokeWidth="2.2" fill="none" />
            <circle cx="31" cy="23" r="2.8" fill={theme.badgeBg} />
          </>
        );
      case 'test':
        return (
          <path
            d="M31 15L33.2 19.6L38.2 20.3L34.6 23.8L35.4 28.8L31 26.4L26.6 28.8L27.4 23.8L23.8 20.3L28.8 19.6L31 15Z"
            fill={theme.badgeBg}
            opacity="0.9"
          />
        );
      case 'acp':
        return (
          <path
            d="M33 14L25 24H31L29 32L37 22H31L33 14Z"
            fill={theme.badgeBg}
            strokeLinejoin="round"
          />
        );
      case 'photos':
        return (
          <>
            <circle cx="24" cy="20" r="3" fill="#F59E0B" />
            <polygon points="20,30 27,22 33,27 37,23 43,30" fill={theme.badgeBg} opacity="0.82" />
          </>
        );
      case 'online_mcq':
        return (
          <>
            <circle cx="21" cy="18" r="2.8" stroke={theme.badgeBg} strokeWidth="2" fill="none" />
            <line x1="27" y1="18" x2="41" y2="18" stroke={theme.lineColor} strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="21" cy="26.5" r="2.8" fill={theme.badgeBg} />
            <line x1="27" y1="26.5" x2="41" y2="26.5" stroke={theme.badgeBg} strokeWidth="2.4" strokeLinecap="round" />
          </>
        );
      case 'sample_papers':
      case 'module':
      case 'pdf':
      default:
        return (
          <>
            <line x1="19" y1="18" x2="34" y2="18" stroke={theme.lineColor} strokeWidth="2.4" strokeLinecap="round" />
            <line x1="19" y1="24" x2="43" y2="24" stroke={theme.lineColor} strokeWidth="2.4" strokeLinecap="round" />
            <line x1="19" y1="30" x2="36" y2="30" stroke={theme.lineColor} strokeWidth="2.4" strokeLinecap="round" />
          </>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label={`${theme.ext} File`}
      className={`${currentSizeClass} ${className} select-none`}
    >
      {/* Flat Clean Folded-Corner File Sheet */}
      <path
        d="M16 7H39L51 19V51C51 54.3137 48.3137 57 45 57H16C12.6863 57 10 54.3137 10 51V13C10 9.68629 12.6863 7 16 7Z"
        fill={theme.sheetBg}
        stroke={theme.sheetBorder}
        strokeWidth="2"
      />
      {/* Corner Fold */}
      <path
        d="M39 7V15C39 17.2091 40.7909 19 43 19H51L39 7Z"
        fill={theme.foldColor}
        stroke={theme.sheetBorder}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Clean Subtle Inner Motif */}
      {renderInnerGlyph()}
      {/* Simple Solid File Format Strip */}
      <rect x="6" y="34" width="44" height="17" rx="5" fill={theme.badgeBg} />
      <text
        x="28"
        y="46.2"
        textAnchor="middle"
        fill={theme.badgeText}
        fontSize="10.5"
        fontWeight="800"
        letterSpacing="0.8"
        fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
      >
        {theme.ext}
      </text>
    </svg>
  );
};

interface SubjectFolderEmojiTheme {
  backColor: string;
  frontColor: string;
  paperColor: string;
  strokeColor: string;
  glyphColor: string;
  tag: string;
}

const SUBJECT_FOLDER_THEMES: Record<string, SubjectFolderEmojiTheme> = {
  math: {
    backColor: '#2563EB',
    frontColor: '#60A5FA',
    paperColor: '#EFF6FF',
    strokeColor: '#1D4ED8',
    glyphColor: '#1E3A8A',
    tag: 'MTH'
  },
  physics: {
    backColor: '#4F46E5',
    frontColor: '#818CF8',
    paperColor: '#EEF2FF',
    strokeColor: '#4338CA',
    glyphColor: '#312E81',
    tag: 'PHY'
  },
  chemistry: {
    backColor: '#0D9488',
    frontColor: '#5EEAD4',
    paperColor: '#F0FDFA',
    strokeColor: '#0F766E',
    glyphColor: '#134E4A',
    tag: 'CHM'
  },
  biology: {
    backColor: '#059669',
    frontColor: '#6EE7B7',
    paperColor: '#ECFDF5',
    strokeColor: '#047857',
    glyphColor: '#064E3B',
    tag: 'BIO'
  },
  science: {
    backColor: '#0284C7',
    frontColor: '#7DD3FC',
    paperColor: '#F0F9FF',
    strokeColor: '#0369A1',
    glyphColor: '#0C4A6E',
    tag: 'SCI'
  },
  sst: {
    backColor: '#D97706',
    frontColor: '#FCD34D',
    paperColor: '#FFFBEB',
    strokeColor: '#B45309',
    glyphColor: '#78350F',
    tag: 'SST'
  },
  english: {
    backColor: '#E11D48',
    frontColor: '#FDA4AF',
    paperColor: '#FFF1F2',
    strokeColor: '#BE123C',
    glyphColor: '#881337',
    tag: 'ENG'
  },
  english_a: {
    backColor: '#E11D48',
    frontColor: '#FDA4AF',
    paperColor: '#FFF1F2',
    strokeColor: '#BE123C',
    glyphColor: '#881337',
    tag: 'E-A'
  },
  english_b: {
    backColor: '#BE185D',
    frontColor: '#F9A8D4',
    paperColor: '#FDF2F8',
    strokeColor: '#9D174D',
    glyphColor: '#831843',
    tag: 'E-B'
  },
  hindi: {
    backColor: '#EA580C',
    frontColor: '#FDBA74',
    paperColor: '#FFF7ED',
    strokeColor: '#C2410C',
    glyphColor: '#7C2D12',
    tag: 'HIN'
  },
  hindi_a: {
    backColor: '#EA580C',
    frontColor: '#FDBA74',
    paperColor: '#FFF7ED',
    strokeColor: '#C2410C',
    glyphColor: '#7C2D12',
    tag: 'H-A'
  },
  hindi_b: {
    backColor: '#DC2626',
    frontColor: '#FCA5A5',
    paperColor: '#FEF2F2',
    strokeColor: '#B91C1C',
    glyphColor: '#7F1D1D',
    tag: 'H-B'
  },
  sanskrit: {
    backColor: '#B45309',
    frontColor: '#FDE68A',
    paperColor: '#FFFBEB',
    strokeColor: '#92400E',
    glyphColor: '#78350F',
    tag: 'SKT'
  },
  it: {
    backColor: '#0891B2',
    frontColor: '#67E8F9',
    paperColor: '#ECFEFF',
    strokeColor: '#0E7490',
    glyphColor: '#164E63',
    tag: 'IT'
  },
  marathon: {
    backColor: '#C2410C',
    frontColor: '#FB923C',
    paperColor: '#FFF7ED',
    strokeColor: '#9A3412',
    glyphColor: '#7C2D12',
    tag: 'MRN'
  },
  default: {
    backColor: '#475569',
    frontColor: '#94A3B8',
    paperColor: '#F8FAFC',
    strokeColor: '#334155',
    glyphColor: '#1E293B',
    tag: 'SUB'
  }
};

export function normalizeSubjectEmojiKey(subjectId: string, title?: string): string {
  const cleaned = subjectId.toLowerCase().replace(/^(udaan|p45|abhay|aarambh|ar27|snf)_/, '');
  if (SUBJECT_FOLDER_THEMES[cleaned]) return cleaned;
  const t = (title || '').toLowerCase();
  if (t.includes('math')) return 'math';
  if (t.includes('physic')) return 'physics';
  if (t.includes('chem')) return 'chemistry';
  if (t.includes('bio')) return 'biology';
  if (t.includes('science') && !t.includes('social')) return 'science';
  if (t.includes('social') || t.includes('sst') || t.includes('history') || t.includes('geo')) return 'sst';
  if (t.includes('english b') || t.includes('english-b')) return 'english_b';
  if (t.includes('english a') || t.includes('english-a')) return 'english_a';
  if (t.includes('english')) return 'english';
  if (t.includes('hindi b') || t.includes('hindi-b')) return 'hindi_b';
  if (t.includes('hindi a') || t.includes('hindi-a')) return 'hindi_a';
  if (t.includes('hindi')) return 'hindi';
  if (t.includes('sanskrit')) return 'sanskrit';
  if (t.includes('it') || t.includes('computer') || t.includes('info')) return 'it';
  if (t.includes('marathon') || t.includes('one shot')) return 'marathon';
  return 'default';
}

export const CustomSubjectFolderEmoji: React.FC<{
  subjectId: string;
  title?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}> = ({ subjectId, title = '', size = 'xl', className = '' }) => {
  const sizeMap = {
    sm: 'w-8 h-8',
    md: 'w-11 h-11',
    lg: 'w-14 h-14',
    xl: 'w-16 h-16 sm:w-20 sm:h-20'
  };
  const key = normalizeSubjectEmojiKey(subjectId, title);
  const theme = SUBJECT_FOLDER_THEMES[key] || SUBJECT_FOLDER_THEMES.default;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label={title ? `${title} Folder` : 'Subject Folder'}
      className={`${sizeMap[size] || sizeMap.xl} ${className} select-none`}
    >
      {/* Back Folder Tab */}
      <path
        d="M8 17C8 13.6863 10.6863 11 14 11H24.6C26.3 11 27.9 11.8 28.9 13.2L31.4 16.5H50C53.3137 16.5 56 19.1863 56 22.5V47C56 50.3137 53.3137 53 50 53H14C10.6863 53 8 50.3137 8 47V17Z"
        fill={theme.backColor}
      />
      {/* Subtle Paper Sheet Peeking Inside */}
      <rect x="13" y="19" width="38" height="10" rx="3" fill={theme.paperColor} opacity="0.92" />
      {/* Clean Flat Front Folder Pocket (No Engraving / Artwork) */}
      <path
        d="M7 26.5C7 23.7386 9.23858 21.5 12 21.5H52C54.7614 21.5 57 23.7386 57 26.5L55.2 48.2C54.96 51.05 52.58 53.2 49.72 53.2H14.28C11.42 53.2 9.04 51.05 8.8 48.2L7 26.5Z"
        fill={theme.frontColor}
        stroke={theme.strokeColor}
        strokeWidth="1.5"
      />
    </svg>
  );
};
