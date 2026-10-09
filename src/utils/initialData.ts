import { SubjectItem, SubFolderItem, StudyMaterial, ActivationKey, SubjectId, SubFolderId } from '../types';

export const ALL_SUB_FOLDERS: SubFolderItem[] = [
  {
    id: 'acp',
    title: 'ACP',
    code: 'ADV-PROB',
    description: 'Advanced Concept Problems, Formulas & Kota Top-Ranker Question Sets',
    gradient: 'from-violet-600 via-purple-600 to-indigo-600',
    accentHex: '#8b5cf6',
    badgeBg: 'bg-violet-500/15 border-violet-500/30',
    badgeText: 'text-violet-400',
    iconName: 'Zap',
    dpGradient: 'from-violet-600 via-purple-700 to-indigo-800',
    symbol: 'ACP ⚡'
  },
  {
    id: 'module',
    title: 'Module',
    code: 'MOD-SET',
    description: 'Core Comprehensive Modules & Theory Compendiums with Exercises',
    gradient: 'from-amber-500 via-orange-600 to-yellow-600',
    accentHex: '#f59e0b',
    badgeBg: 'bg-amber-500/15 border-amber-500/30',
    badgeText: 'text-amber-400',
    iconName: 'Layers',
    dpGradient: 'from-amber-600 via-orange-700 to-yellow-800',
    symbol: 'MOD 📚'
  },
  {
    id: 'notes',
    title: 'Notes',
    code: 'REV-NOTE',
    description: 'Handwritten Key Revision Notes, Formula Sheets & Mind Maps',
    gradient: 'from-emerald-600 via-teal-600 to-cyan-600',
    accentHex: '#10b981',
    badgeBg: 'bg-emerald-500/15 border-emerald-500/30',
    badgeText: 'text-emerald-400',
    iconName: 'FileText',
    dpGradient: 'from-emerald-600 via-teal-700 to-cyan-800',
    symbol: 'NOTE 📝'
  },
  {
    id: 'dpp',
    title: 'DPP',
    code: 'DAILY-PRAC',
    description: 'Daily Practice Problems, Chapter-wise Worksheets & Solutions',
    gradient: 'from-rose-600 via-pink-600 to-orange-600',
    accentHex: '#f43f5e',
    badgeBg: 'bg-rose-500/15 border-rose-500/30',
    badgeText: 'text-rose-400',
    iconName: 'CheckSquare',
    dpGradient: 'from-rose-600 via-pink-700 to-red-800',
    symbol: 'DPP 🎯'
  },
  {
    id: 'test',
    title: 'Test',
    code: 'MOCK-EXAM',
    description: 'Full Syllabus Tests, Chapter Unit Tests & Previous Year Papers',
    gradient: 'from-blue-600 via-indigo-600 to-violet-600',
    accentHex: '#3b82f6',
    badgeBg: 'bg-blue-500/15 border-blue-500/30',
    badgeText: 'text-blue-400',
    iconName: 'Award',
    dpGradient: 'from-blue-600 via-indigo-700 to-violet-800',
    symbol: 'TEST 🏆'
  },
  {
    id: 'lecture',
    title: 'Lecture',
    code: 'VIDEO-CLS',
    description: 'Curated Lecture Notes, Video Summaries & Timestamps Breakdown',
    gradient: 'from-cyan-600 via-sky-600 to-blue-600',
    accentHex: '#06b6d4',
    badgeBg: 'bg-cyan-500/15 border-cyan-500/30',
    badgeText: 'text-cyan-400',
    iconName: 'PlayCircle',
    dpGradient: 'from-cyan-600 via-sky-700 to-blue-800',
    symbol: 'LEC 🎬'
  },
  {
    id: 'qna',
    title: 'Q and A',
    code: 'QNA-SEC',
    description: 'Important Questions and Answers, Doubt Solving & Detailed Solutions',
    gradient: 'from-amber-600 via-orange-600 to-rose-600',
    accentHex: '#f59e0b',
    badgeBg: 'bg-amber-500/15 border-amber-500/30',
    badgeText: 'text-amber-400',
    iconName: 'HelpCircle',
    dpGradient: 'from-amber-600 via-orange-700 to-rose-800',
    symbol: 'Q&A ❓'
  },
  {
    id: 'sample_papers',
    title: 'Sample papers 💀',
    code: 'SMP-PAPER',
    description: 'Board Exam Pattern Sample Papers, Practice Question Sets & Solutions',
    gradient: 'from-purple-900 via-stone-900 to-rose-950',
    accentHex: '#e11d48',
    badgeBg: 'bg-rose-500/15 border-rose-500/30',
    badgeText: 'text-rose-400',
    iconName: 'FileCheck',
    dpGradient: 'from-purple-950 via-rose-950 to-black',
    symbol: 'SMP 💀'
  }
];

export const STANDARD_SUB_FOLDERS: SubFolderId[] = ['acp', 'module', 'notes', 'dpp', 'test', 'lecture', 'qna', 'sample_papers'];

export const THE_SUBJECTS: SubjectItem[] = [
  {
    id: 'math',
    title: 'Mathematics',
    code: 'MATH-101',
    description: 'Algebra, Trigonometry, Coordinate Geometry, Real Numbers & Calculus.',
    gradient: 'from-blue-600 via-indigo-600 to-sky-500',
    accentHex: '#3b82f6',
    badgeBg: 'bg-blue-500/15 border-blue-500/30',
    badgeText: 'text-blue-400',
    iconName: 'Calculator',
    dpGradient: 'from-blue-600 via-indigo-700 to-sky-600',
    symbol: '∑ ∫ π',
    allowedSubFolders: ['module', 'notes', 'dpp', 'test', 'lecture']
  },
  {
    id: 'physics',
    title: 'Physics',
    code: 'PHY-101',
    description: 'Kinematics, Electromagnetism, Optics, Thermodynamics & Modern Physics.',
    gradient: 'from-cyan-600 via-blue-600 to-indigo-600',
    accentHex: '#06b6d4',
    badgeBg: 'bg-cyan-500/15 border-cyan-500/30',
    badgeText: 'text-cyan-400',
    iconName: 'Atom',
    dpGradient: 'from-cyan-500 via-sky-600 to-blue-800',
    symbol: 'E=mc²',
    allowedSubFolders: ['acp', 'notes', 'dpp', 'test', 'lecture']
  },
  {
    id: 'chemistry',
    title: 'Chemistry',
    code: 'CHM-101',
    description: 'Organic Mechanisms, Periodic Trends, Chemical Bonding & Thermodynamics.',
    gradient: 'from-emerald-600 via-teal-600 to-lime-600',
    accentHex: '#10b981',
    badgeBg: 'bg-emerald-500/15 border-emerald-500/30',
    badgeText: 'text-emerald-400',
    iconName: 'FlaskConical',
    dpGradient: 'from-emerald-600 via-teal-700 to-lime-700',
    symbol: '⬡ C₆H₆',
    allowedSubFolders: ['acp', 'notes', 'dpp', 'test', 'lecture']
  },
  {
    id: 'biology',
    title: 'Biology',
    code: 'BIO-101',
    description: 'Cellular Systems, Genetics, Human Physiology & Molecular Biotechnology.',
    gradient: 'from-green-600 via-emerald-600 to-teal-500',
    accentHex: '#22c55e',
    badgeBg: 'bg-green-500/15 border-green-500/30',
    badgeText: 'text-green-400',
    iconName: 'Dna',
    dpGradient: 'from-green-600 via-emerald-700 to-teal-800',
    symbol: '🧬 🌿',
    allowedSubFolders: ['acp', 'notes', 'dpp', 'test', 'lecture']
  },
  {
    id: 'english',
    title: 'English',
    code: 'ENG-201',
    description: 'Grammar Rules, Reading Comprehension, Formal Writing & Literature Summaries.',
    gradient: 'from-purple-600 via-violet-600 to-fuchsia-500',
    accentHex: '#a855f7',
    badgeBg: 'bg-purple-500/15 border-purple-500/30',
    badgeText: 'text-purple-400',
    iconName: 'BookOpen',
    dpGradient: 'from-purple-600 via-violet-700 to-fuchsia-800',
    symbol: '🪶 A-Z',
    allowedSubFolders: ['notes', 'dpp', 'test', 'lecture']
  },
  {
    id: 'hindi',
    title: 'हिंदी (Hindi)',
    code: 'HIN-201',
    description: 'व्याकरण (Grammar), पाठ्य पुस्तक सारांश, गद्यांश तथा महत्वपूर्ण प्रश्नोत्तर।',
    gradient: 'from-rose-600 via-red-600 to-orange-500',
    accentHex: '#f43f5e',
    badgeBg: 'bg-rose-500/15 border-rose-500/30',
    badgeText: 'text-rose-400',
    iconName: 'Feather',
    dpGradient: 'from-rose-600 via-pink-700 to-red-800',
    symbol: 'ॐ अ-ज्ञ',
    allowedSubFolders: ['notes', 'dpp', 'test', 'lecture']
  },
  {
    id: 'sst',
    title: 'SST (Social Studies)',
    code: 'SST-301',
    description: 'History Nationalism, Geography Resources, Political Science & Economics.',
    gradient: 'from-amber-600 via-yellow-600 to-orange-500',
    accentHex: '#f59e0b',
    badgeBg: 'bg-amber-500/15 border-amber-500/30',
    badgeText: 'text-amber-400',
    iconName: 'Globe',
    dpGradient: 'from-amber-600 via-orange-700 to-yellow-800',
    symbol: '🌍 🏛️',
    allowedSubFolders: ['notes', 'dpp', 'test', 'lecture']
  },
  {
    id: 'it',
    title: 'IT (Information Tech)',
    code: 'IT-401',
    description: 'Web Applications, HTML5 & CSS3, Python Basics, DBMS & Cyber Security.',
    gradient: 'from-cyan-600 via-teal-600 to-blue-500',
    accentHex: '#06b6d4',
    badgeBg: 'bg-cyan-500/15 border-cyan-500/30',
    badgeText: 'text-cyan-400',
    iconName: 'Terminal',
    dpGradient: 'from-cyan-600 via-teal-700 to-blue-800',
    symbol: '</> 💻',
    allowedSubFolders: ['notes', 'dpp', 'test', 'lecture']
  },
  {
    id: 'marathon',
    title: 'Marathon',
    code: 'MAR-501',
    description: 'Special Marathon video sessions and intensive revision lectures (Video playback only; PDF datas excluded).',
    gradient: 'from-amber-600 via-rose-600 to-red-600',
    accentHex: '#f59e0b',
    badgeBg: 'bg-amber-500/15 border-amber-500/30',
    badgeText: 'text-amber-400',
    iconName: 'Flame',
    dpGradient: 'from-amber-600 via-rose-700 to-red-800',
    symbol: '🏃 🎬',
    allowedSubFolders: ['lecture']
  },
  {
    id: 'mms',
    title: 'MMS 💀',
    code: 'MMS-101',
    description: 'Exclusive MMS video lectures & special sessions. Protected folder (Video playback only; PDF datas excluded).',
    gradient: 'from-purple-900 via-stone-900 to-rose-950',
    accentHex: '#e11d48',
    badgeBg: 'bg-rose-500/15 border-rose-500/30',
    badgeText: 'text-rose-400',
    iconName: 'Skull',
    dpGradient: 'from-purple-950 via-rose-950 to-black',
    symbol: '💀',
    avatarUrl: '/Girl.jpg',
    allowedSubFolders: ['lecture'],
    isProtected: true
  },
  {
    id: 'mps_works',
    title: 'MPS works 🥀',
    code: 'MPS-101',
    description: 'Exclusive MPS works folder containing Lectures, Notes, Q and A, and Sample papers 💀.',
    gradient: 'from-rose-800 via-pink-900 to-purple-950',
    accentHex: '#f43f5e',
    badgeBg: 'bg-rose-500/15 border-rose-500/30',
    badgeText: 'text-rose-400',
    iconName: 'Flower2',
    dpGradient: 'from-rose-900 via-pink-950 to-purple-950',
    symbol: 'MPS 🥀',
    allowedSubFolders: ['lecture', 'notes', 'qna', 'sample_papers']
  }
];

// Backwards compatibility alias
export const THE_SIX_SUBJECTS = THE_SUBJECTS;

// Clean slate: Zero dummy files or trash. Real materials are managed live via Firestore or Admin Portal
export const INITIAL_STUDY_MATERIALS: StudyMaterial[] = [];

export function generateRandomKey(tier: 'normal' | 'vip'): string {
  const prefix = tier === 'vip' ? 'VIP' : 'NORM';
  const randPart1 = Math.floor(1000 + Math.random() * 9000);
  const randPart2 = Math.floor(1000 + Math.random() * 9000);
  const randPart3 = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${randPart1}-${randPart2}-${randPart3}`;
}
