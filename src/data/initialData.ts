import { Subject, SubFolder, StudyMaterial } from '../types';
import nextToppersDp from '../assets/images/next_toppers_dp_1796120736901.jpg';
import pwBatchDp from '../assets/images/pw_batch_dp_1796120736602.jpg';
import scienceAndFunDp from '../assets/images/science_and_fun_dp_1796120737096.jpg';

export const EXTRA_BATCH_DPS = {
  next_toppers: nextToppersDp,
  pw: pwBatchDp,
  science_and_fun: scienceAndFunDp,
  aarambh: '/aarambh-2-batch-hd.jpg',
  abhay_26: '/abhay-2027-without-brahmastra.jpg',
  udaan_10: '/udaan-2027-hd.png',
  project_45: '/project-45-batch.png'
} as const;

export const NEXT_TOPPERS_SUBJECT_DPS: Record<string, string> = {
  next_chapter_talks: '/covers/nt/aarambh_next_chapter_talks.png',
  marathon: '/covers/nt/aarambh_marathon.png',
  hindi: '/covers/nt/aarambh_hindi.jpg',
  english: '/covers/nt/aarambh_english.jpg',
  it_ai_doubt_test: '/covers/nt/aarambh_it_ai_doubt_test.jpg',
  nt_test: '/covers/nt/aarambh_nt_test.jpg',
  ai: '/covers/nt/aarambh_ai.png',
  it: '/covers/nt/aarambh_it.png',
  science: '/covers/nt/aarambh_science.jpg',
  math: '/covers/nt/aarambh_math.jpg',
  sst: '/covers/nt/aarambh_sst.jpg',
  sanskrit: '/covers/nt/aarambh_sanskrit.jpg',
  abhay_it: '/covers/nt/abhay_it.png',
  abhay_ai: '/covers/nt/abhay_ai.png',
  abhay_english: '/covers/nt/abhay_english.jpg',
  abhay_hindi: '/covers/nt/abhay_hindi.jpg',
  abhay_math: '/covers/nt/abhay_math.jpg',
  abhay_science: '/covers/nt/abhay_science.jpg',
  abhay_sst: '/covers/nt/abhay_sst.jpg',
  abhay_sanskrit: '/covers/nt/aarambh_sanskrit.jpg'
};

export const MASTER_DRIVE_FOLDER_URL = 'https://drive.google.com/drive/folders/1XlJ77JjON81nu5oXEjpoilqrI6WjQ1nr';

export const INITIAL_SUBJECTS: Subject[] = [
  {
    id: 'next_chapter_talks',
    title: 'Next Chapter Talks',
    code: 'NT-TALKS',
    description: 'Orientation, mentorship sessions, strategy talks & topper guidance.',
    gradient: 'from-violet-600 via-purple-600 to-fuchsia-500',
    accentHex: '#7c3aed',
    badgeBg: 'bg-violet-500/15 border-violet-500/30',
    badgeText: 'text-violet-400',
    iconName: 'Mic',
    dpGradient: 'from-violet-600 via-purple-700 to-fuchsia-700',
    symbol: 'NCT',
    avatarUrl: '/covers/nt/aarambh_next_chapter_talks.png',
    allowedSubFolders: ['lecture', 'notes']
  },
  {
    id: 'marathon',
    title: 'Marathon',
    code: 'MAR-501',
    description: 'Special Marathon revision sessions, slides, and intensive revision notes.',
    gradient: 'from-amber-600 via-rose-600 to-red-600',
    accentHex: '#f59e0b',
    badgeBg: 'bg-amber-500/15 border-amber-500/30',
    badgeText: 'text-amber-400',
    iconName: 'Flame',
    dpGradient: 'from-amber-600 via-rose-700 to-red-800',
    symbol: 'MAR',
    avatarUrl: '/covers/nt/aarambh_marathon.png',
    allowedSubFolders: ['lecture', 'notes']
  },
  {
    id: 'hindi',
    title: 'Hindi',
    code: 'HIN-201',
    description: 'क्षितिज, कृतिका, स्पर्श, संचयन, व्याकरण तथा महत्वपूर्ण प्रश्नोत्तर।',
    gradient: 'from-rose-600 via-red-600 to-orange-500',
    accentHex: '#f43f5e',
    badgeBg: 'bg-rose-500/15 border-rose-500/30',
    badgeText: 'text-rose-400',
    iconName: 'Feather',
    dpGradient: 'from-rose-600 via-pink-700 to-red-800',
    symbol: 'HIN',
    avatarUrl: '/covers/nt/aarambh_hindi.jpg',
    allowedSubFolders: ['lecture', 'notes', 'dpp', 'test']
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
    symbol: 'A-Z',
    avatarUrl: '/covers/nt/aarambh_english.jpg',
    allowedSubFolders: ['lecture', 'notes', 'dpp', 'test']
  },
  {
    id: 'it_ai_doubt_test',
    title: 'IT & AI Doubt and Test',
    code: 'ITAI-TEST',
    description: 'IT & Artificial Intelligence live doubt clearing sessions and chapter tests.',
    gradient: 'from-orange-500 via-amber-500 to-yellow-500',
    accentHex: '#ff6b2c',
    badgeBg: 'bg-orange-500/15 border-orange-500/30',
    badgeText: 'text-orange-400',
    iconName: 'HelpCircle',
    dpGradient: 'from-orange-600 via-amber-700 to-yellow-700',
    symbol: 'IT+AI',
    avatarUrl: '/covers/nt/aarambh_it_ai_doubt_test.jpg',
    allowedSubFolders: ['lecture', 'notes', 'test']
  },
  {
    id: 'nt_test',
    title: 'TEST',
    code: 'NT-TEST',
    description: 'Full syllabus mock tests, chapter unit tests & practice test papers.',
    gradient: 'from-blue-600 via-indigo-600 to-violet-600',
    accentHex: '#3b82f6',
    badgeBg: 'bg-blue-500/15 border-blue-500/30',
    badgeText: 'text-blue-400',
    iconName: 'Award',
    dpGradient: 'from-blue-600 via-indigo-700 to-violet-800',
    symbol: 'TEST',
    avatarUrl: '/covers/nt/aarambh_nt_test.jpg',
    allowedSubFolders: ['test', 'notes', 'lecture']
  },
  {
    id: 'ai',
    title: 'Artificial Intelligence',
    code: 'AI-417',
    description: 'AI Project Cycle, Python, NLP, Computer Vision, Data Science & Evaluation.',
    gradient: 'from-fuchsia-600 via-purple-600 to-indigo-600',
    accentHex: '#a855f7',
    badgeBg: 'bg-fuchsia-500/15 border-fuchsia-500/30',
    badgeText: 'text-fuchsia-400',
    iconName: 'Cpu',
    dpGradient: 'from-fuchsia-600 via-purple-700 to-indigo-800',
    symbol: 'AI',
    avatarUrl: '/covers/nt/aarambh_ai.png',
    allowedSubFolders: ['lecture', 'notes', 'dpp', 'test']
  },
  {
    id: 'it',
    title: 'Information technology',
    code: 'IT-402',
    description: 'Digital Documentation, Electronic Spreadsheet, DBMS & Web Security.',
    gradient: 'from-cyan-600 via-teal-600 to-blue-500',
    accentHex: '#06b6d4',
    badgeBg: 'bg-cyan-500/15 border-cyan-500/30',
    badgeText: 'text-cyan-400',
    iconName: 'Terminal',
    dpGradient: 'from-cyan-600 via-teal-700 to-blue-800',
    symbol: '</>',
    avatarUrl: '/covers/nt/aarambh_it.png',
    allowedSubFolders: ['lecture', 'notes', 'dpp', 'test']
  },
  {
    id: 'science',
    title: 'Science',
    code: 'SCI-101',
    description: 'Complete Physics, Chemistry & Biology Lectures, Notes, ACP & Tests.',
    gradient: 'from-emerald-600 via-teal-600 to-cyan-600',
    accentHex: '#10b981',
    badgeBg: 'bg-emerald-500/15 border-emerald-500/30',
    badgeText: 'text-emerald-400',
    iconName: 'Atom',
    dpGradient: 'from-emerald-600 via-teal-700 to-cyan-800',
    symbol: 'SCI',
    avatarUrl: '/covers/nt/aarambh_science.jpg',
    allowedSubFolders: ['lecture', 'notes', 'acp', 'test', 'dpp']
  },
  {
    id: 'math',
    title: 'Maths',
    code: 'MATH-101',
    description: 'Algebra, Trigonometry, Coordinate Geometry, Real Numbers & Mensuration.',
    gradient: 'from-blue-600 via-indigo-600 to-sky-500',
    accentHex: '#3b82f6',
    badgeBg: 'bg-blue-500/15 border-blue-500/30',
    badgeText: 'text-blue-400',
    iconName: 'Calculator',
    dpGradient: 'from-blue-600 via-indigo-700 to-sky-600',
    symbol: '∑ ∫ π',
    avatarUrl: '/covers/nt/aarambh_math.jpg',
    allowedSubFolders: ['lecture', 'notes', 'module', 'dpp', 'test']
  },
  {
    id: 'sst',
    title: 'Social Science',
    code: 'SST-301',
    description: 'History Nationalism, Geography Resources, Political Science & Economics.',
    gradient: 'from-amber-600 via-yellow-600 to-orange-500',
    accentHex: '#f59e0b',
    badgeBg: 'bg-amber-500/15 border-amber-500/30',
    badgeText: 'text-amber-400',
    iconName: 'Globe',
    dpGradient: 'from-amber-600 via-orange-700 to-yellow-800',
    symbol: 'SST',
    avatarUrl: '/covers/nt/aarambh_sst.jpg',
    allowedSubFolders: ['lecture', 'notes', 'dpp', 'test']
  },
  {
    id: 'sanskrit',
    title: 'संस्कृत',
    code: 'SKT-203',
    description: 'शेमुषी, अभ्यासवान् भव, व्याकरण, सन्धि, समास तथा संस्कृत प्रश्नोत्तर।',
    gradient: 'from-amber-600 via-orange-600 to-red-600',
    accentHex: '#f97316',
    badgeBg: 'bg-orange-500/15 border-orange-500/30',
    badgeText: 'text-orange-400',
    iconName: 'BookOpen',
    dpGradient: 'from-amber-600 via-orange-700 to-red-800',
    symbol: 'SKT',
    avatarUrl: '/covers/nt/aarambh_sanskrit.jpg',
    allowedSubFolders: ['lecture', 'notes', 'dpp', 'test']
  },
  {
    id: 'mps_works',
    title: 'MPS works',
    code: 'MPS-101',
    description: 'Exclusive MPS works folder containing Lectures, Notes, Q and A, and Sample papers.',
    gradient: 'from-rose-800 via-pink-900 to-purple-950',
    accentHex: '#f43f5e',
    badgeBg: 'bg-rose-500/15 border-rose-500/30',
    badgeText: 'text-rose-400',
    iconName: 'Flower2',
    dpGradient: 'from-rose-900 via-pink-950 to-purple-950',
    symbol: 'MPS',
    avatarUrl: '/mps-works-dp.mp4',
    allowedSubFolders: ['lecture', 'notes', 'qna', 'sample_papers']
  },
  {
    id: 'next_toppers',
    title: 'Next Toppers',
    code: 'NT-PRO',
    description: 'Next Toppers batch lectures, handwritten notes, DPPs, and chapter tests.',
    gradient: 'from-emerald-600 via-teal-600 to-cyan-600',
    accentHex: '#10b981',
    badgeBg: 'bg-emerald-500/15 border-emerald-500/30',
    badgeText: 'text-emerald-400',
    iconName: 'Award',
    dpGradient: 'from-emerald-700 via-teal-800 to-zinc-950',
    symbol: 'NT',
    avatarUrl: nextToppersDp,
    allowedSubFolders: ['lecture', 'notes', 'dpp', 'test']
  },
  {
    id: 'pw',
    title: 'PW',
    code: 'PW-PRO',
    description: 'Physics Wallah lectures, structured notes, daily practice sheets, and tests.',
    gradient: 'from-slate-700 via-zinc-800 to-neutral-900',
    accentHex: '#64748b',
    badgeBg: 'bg-slate-500/15 border-slate-500/30',
    badgeText: 'text-slate-300',
    iconName: 'BookOpen',
    dpGradient: 'from-zinc-800 via-neutral-900 to-black',
    symbol: 'PW',
    avatarUrl: pwBatchDp,
    allowedSubFolders: ['lecture', 'notes', 'dpp', 'test']
  },
  {
    id: 'science_and_fun',
    title: 'Science and Fun',
    code: 'SNF-PRO',
    description: 'Science and Fun practical lectures, concept notes, DPPs, and test series.',
    gradient: 'from-amber-500 via-yellow-500 to-orange-500',
    accentHex: '#eab308',
    badgeBg: 'bg-amber-500/15 border-amber-500/30',
    badgeText: 'text-amber-500',
    iconName: 'FlaskConical',
    dpGradient: 'from-yellow-500 via-amber-500 to-orange-600',
    symbol: 'S&F',
    avatarUrl: scienceAndFunDp,
    allowedSubFolders: ['lecture', 'notes', 'dpp', 'test']
  }
];

interface BatchSubjectTemplate {
  baseId: string;
  title: string;
  codePrefix: string;
  description: string;
  iconName: string;
  symbol: string;
  coverFile?: string;
}

const CORE_BATCH_SUBJECT_TEMPLATES: BatchSubjectTemplate[] = [
  {
    baseId: 'math',
    title: 'Mathematics',
    codePrefix: 'MATH',
    description: 'Algebra, Trigonometry, Coordinate Geometry, Real Numbers & Mensuration.',
    iconName: 'Calculator',
    symbol: 'MATH'
  },
  {
    baseId: 'science',
    title: 'Science',
    codePrefix: 'SCI',
    description: 'Complete Physics, Chemistry & Biology Lectures, Notes & Q&A.',
    iconName: 'Atom',
    symbol: 'SCI',
    coverFile: 'physics.svg'
  },
  {
    baseId: 'english',
    title: 'English',
    codePrefix: 'ENG',
    description: 'Grammar Rules, Reading Comprehension, Writing Skills & Literature.',
    iconName: 'BookOpen',
    symbol: 'ENG'
  },
  {
    baseId: 'hindi',
    title: 'Hindi A',
    codePrefix: 'HIN-A',
    description: 'क्षितिज, कृतिका, व्याकरण, गद्यांश तथा महत्वपूर्ण प्रश्नोत्तर।',
    iconName: 'Feather',
    symbol: 'HIN-A'
  },
  {
    baseId: 'hindi_b',
    title: 'Hindi B',
    codePrefix: 'HIN-B',
    description: 'स्पर्श, संचयन, व्याकरण, पाठ्य पुस्तक सारांश तथा महत्वपूर्ण प्रश्नोत्तर।',
    iconName: 'Feather',
    symbol: 'HIN-B'
  },
  {
    baseId: 'sanskrit',
    title: 'Sanskrit',
    codePrefix: 'SKT',
    description: 'शेमुषी, अभ्यासवान् भव, व्याकरण, सन्धि, समास तथा संस्कृत प्रश्नोत्तर।',
    iconName: 'BookOpen',
    symbol: 'SKT'
  },
  {
    baseId: 'sst',
    title: 'SST (Social Studies)',
    codePrefix: 'SST',
    description: 'History, Geography, Political Science & Economics Complete Chapters.',
    iconName: 'Globe',
    symbol: 'SST'
  },
  {
    baseId: 'it',
    title: 'IT (Information Tech)',
    codePrefix: 'IT',
    description: 'Digital Documentation, Electronic Spreadsheet, DBMS & Web Security.',
    iconName: 'Terminal',
    symbol: 'IT'
  },
  {
    baseId: 'marathon',
    title: 'Marathon',
    codePrefix: 'MAR',
    description: 'High-yield Marathon revision lectures, notes, and Q&A practice.',
    iconName: 'Flame',
    symbol: 'MAR'
  }
];

function createBatchSubjects(options: {
  idPrefix: string;
  batchCode: string;
  coverFolder: string;
  gradient: string;
  accentHex: string;
  badgeBg: string;
  badgeText: string;
  dpGradient: string;
}): Subject[] {
  return CORE_BATCH_SUBJECT_TEMPLATES.map((tpl) => ({
    id: `${options.idPrefix}_${tpl.baseId}`,
    title: tpl.title,
    code: `${options.batchCode}-${tpl.codePrefix}`,
    description: tpl.description,
    gradient: options.gradient,
    accentHex: options.accentHex,
    badgeBg: options.badgeBg,
    badgeText: options.badgeText,
    iconName: tpl.iconName,
    dpGradient: options.dpGradient,
    symbol: tpl.symbol,
    avatarUrl: `/covers/${options.coverFolder}/${tpl.coverFile || `${tpl.baseId}.svg`}`,
    allowedSubFolders: ['lecture', 'notes', 'qna']
  }));
}

export const UDAAN_BATCH_SUBJECTS: Subject[] = createBatchSubjects({
  idPrefix: 'udaan',
  batchCode: 'UDAAN',
  coverFolder: 'udaan',
  gradient: 'from-sky-600 via-blue-700 to-indigo-800',
  accentHex: '#38bdf8',
  badgeBg: 'bg-sky-500/15 border-sky-500/30',
  badgeText: 'text-sky-400',
  dpGradient: 'from-blue-700 via-indigo-800 to-slate-950'
});

export const PROJECT_45_BATCH_SUBJECTS: Subject[] = createBatchSubjects({
  idPrefix: 'p45',
  batchCode: 'P45',
  coverFolder: 'p45',
  gradient: 'from-rose-600 via-red-700 to-orange-600',
  accentHex: '#fb923c',
  badgeBg: 'bg-orange-500/15 border-orange-500/30',
  badgeText: 'text-orange-400',
  dpGradient: 'from-rose-700 via-red-800 to-zinc-950'
});

export const ABHAY_BATCH_SUBJECTS: Subject[] = [
  {
    id: 'abhay_it',
    title: 'Information technology',
    code: 'ABHAY-IT',
    description: 'Digital Documentation, Electronic Spreadsheet, DBMS & Web Security.',
    gradient: 'from-cyan-600 via-teal-600 to-blue-600',
    accentHex: '#06b6d4',
    badgeBg: 'bg-cyan-500/15 border-cyan-500/30',
    badgeText: 'text-cyan-400',
    iconName: 'Terminal',
    dpGradient: 'from-cyan-600 via-teal-700 to-blue-800',
    symbol: '</>',
    avatarUrl: '/covers/nt/abhay_it.png',
    allowedSubFolders: ['lecture', 'notes', 'qna', 'test']
  },
  {
    id: 'abhay_ai',
    title: 'Artificial Intelligence',
    code: 'ABHAY-AI',
    description: 'AI Project Cycle, Python, NLP, Computer Vision & Data Science.',
    gradient: 'from-fuchsia-600 via-purple-600 to-indigo-600',
    accentHex: '#a855f7',
    badgeBg: 'bg-fuchsia-500/15 border-fuchsia-500/30',
    badgeText: 'text-fuchsia-400',
    iconName: 'Cpu',
    dpGradient: 'from-fuchsia-600 via-purple-700 to-indigo-800',
    symbol: 'AI',
    avatarUrl: '/covers/nt/abhay_ai.png',
    allowedSubFolders: ['lecture', 'notes', 'qna', 'test']
  },
  {
    id: 'abhay_english',
    title: 'English',
    code: 'ABHAY-ENG',
    description: 'Grammar Rules, Reading Comprehension, Writing Skills & Literature.',
    gradient: 'from-purple-600 via-violet-600 to-fuchsia-500',
    accentHex: '#a855f7',
    badgeBg: 'bg-purple-500/15 border-purple-500/30',
    badgeText: 'text-purple-400',
    iconName: 'BookOpen',
    dpGradient: 'from-purple-600 via-violet-700 to-fuchsia-800',
    symbol: 'A-Z',
    avatarUrl: '/covers/nt/abhay_english.jpg',
    allowedSubFolders: ['lecture', 'notes', 'qna', 'test']
  },
  {
    id: 'abhay_hindi',
    title: 'Hindi',
    code: 'ABHAY-HIN',
    description: 'क्षितिज, कृतिका, स्पर्श, संचयन, व्याकरण तथा महत्वपूर्ण प्रश्नोत्तर।',
    gradient: 'from-rose-600 via-red-600 to-orange-500',
    accentHex: '#f43f5e',
    badgeBg: 'bg-rose-500/15 border-rose-500/30',
    badgeText: 'text-rose-400',
    iconName: 'Feather',
    dpGradient: 'from-rose-600 via-pink-700 to-red-800',
    symbol: 'HIN',
    avatarUrl: '/covers/nt/abhay_hindi.jpg',
    allowedSubFolders: ['lecture', 'notes', 'qna', 'test']
  },
  {
    id: 'abhay_math',
    title: 'Maths',
    code: 'ABHAY-MATH',
    description: 'Algebra, Trigonometry, Coordinate Geometry, Real Numbers & Mensuration.',
    gradient: 'from-blue-600 via-indigo-600 to-sky-500',
    accentHex: '#3b82f6',
    badgeBg: 'bg-blue-500/15 border-blue-500/30',
    badgeText: 'text-blue-400',
    iconName: 'Calculator',
    dpGradient: 'from-blue-600 via-indigo-700 to-sky-600',
    symbol: '∑ ∫ π',
    avatarUrl: '/covers/nt/abhay_math.jpg',
    allowedSubFolders: ['lecture', 'notes', 'qna', 'test']
  },
  {
    id: 'abhay_science',
    title: 'Science',
    code: 'ABHAY-SCI',
    description: 'Complete Physics, Chemistry & Biology Lectures, NYQs, Notes & Tests.',
    gradient: 'from-emerald-600 via-teal-600 to-cyan-600',
    accentHex: '#10b981',
    badgeBg: 'bg-emerald-500/15 border-emerald-500/30',
    badgeText: 'text-emerald-400',
    iconName: 'Atom',
    dpGradient: 'from-emerald-600 via-teal-700 to-cyan-800',
    symbol: 'SCI',
    avatarUrl: '/covers/nt/abhay_science.jpg',
    allowedSubFolders: ['lecture', 'notes', 'qna', 'test']
  },
  {
    id: 'abhay_sst',
    title: 'Social Science',
    code: 'ABHAY-SST',
    description: 'History, Geography, Political Science & Economics Complete Chapters.',
    gradient: 'from-amber-600 via-yellow-600 to-orange-500',
    accentHex: '#f59e0b',
    badgeBg: 'bg-amber-500/15 border-amber-500/30',
    badgeText: 'text-amber-400',
    iconName: 'Globe',
    dpGradient: 'from-amber-600 via-orange-700 to-yellow-800',
    symbol: 'SST',
    avatarUrl: '/covers/nt/abhay_sst.jpg',
    allowedSubFolders: ['lecture', 'notes', 'qna', 'test']
  },
  {
    id: 'abhay_sanskrit',
    title: 'Sanskrit',
    code: 'ABHAY-SAN',
    description: 'Shemushi, Abhyaswaan Bhav, Vyakaran & Sanskrit Board Exam Practice.',
    gradient: 'from-yellow-600 via-amber-600 to-orange-500',
    accentHex: '#eab308',
    badgeBg: 'bg-yellow-500/15 border-yellow-500/30',
    badgeText: 'text-yellow-400',
    iconName: 'BookOpen',
    dpGradient: 'from-yellow-600 via-amber-700 to-orange-800',
    symbol: 'सं',
    avatarUrl: '/covers/nt/aarambh_sanskrit.jpg',
    allowedSubFolders: ['lecture', 'notes', 'qna', 'test']
  }
];

INITIAL_SUBJECTS.push(
  ...UDAAN_BATCH_SUBJECTS,
  ...PROJECT_45_BATCH_SUBJECTS,
  ...ABHAY_BATCH_SUBJECTS
);

export const SUB_FOLDERS: SubFolder[] = [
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
    symbol: 'ACP',
    avatarUrl: '/acp-dp.jpg'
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
    symbol: 'MOD',
    avatarUrl: '/module-dp.jpg'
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
    symbol: 'NOTE',
    avatarUrl: '/notes-dp.jpg'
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
    symbol: 'DPP',
    avatarUrl: '/dpp-dp.jpg'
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
    symbol: 'TEST',
    avatarUrl: '/test-dp.jpg'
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
    symbol: 'LEC',
    avatarUrl: '/lecture-dp.jpg'
  },
  {
    id: 'qna',
    title: 'Q&A',
    code: 'QNA-SEC',
    description: 'Important Questions and Answers, Doubt Solving & Detailed Solutions',
    gradient: 'from-amber-600 via-orange-600 to-rose-600',
    accentHex: '#f59e0b',
    badgeBg: 'bg-amber-500/15 border-amber-500/30',
    badgeText: 'text-amber-400',
    iconName: 'HelpCircle',
    dpGradient: 'from-amber-600 via-orange-700 to-rose-800',
    symbol: 'QNA',
    avatarUrl: '/qna-dp.svg'
  },
  {
    id: 'sample_papers',
    title: 'Sample papers',
    code: 'SMP-PAPER',
    description: 'Board Exam Pattern Sample Papers, Practice Question Sets & Solutions',
    gradient: 'from-purple-900 via-stone-900 to-rose-950',
    accentHex: '#e11d48',
    badgeBg: 'bg-rose-500/15 border-rose-500/30',
    badgeText: 'text-rose-400',
    iconName: 'FileCheck',
    dpGradient: 'from-purple-950 via-rose-950 to-black',
    symbol: 'SMP'
  },
  {
    id: 'photos',
    title: 'Photos',
    code: 'PHOTO-GALLERY',
    description: 'High-Resolution Diagram Sheets, Formula Maps & Photo Revision Cards',
    gradient: 'from-pink-500 via-rose-500 to-fuchsia-600',
    accentHex: '#ec4899',
    badgeBg: 'bg-pink-500/15 border-pink-500/30',
    badgeText: 'text-pink-400',
    iconName: 'Image',
    dpGradient: 'from-pink-600 via-rose-700 to-fuchsia-800',
    symbol: 'IMG',
    avatarUrl: '/liquid-glass-photos-dp.jpg'
  }
];

export const INITIAL_MATERIALS: StudyMaterial[] = [];
