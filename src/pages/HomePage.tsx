import React, { useState, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { EXTRA_BATCH_DPS } from '../data/initialData';
import {
  Folder,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Search,
  ChevronRight,
  Play,
  User,
  Calendar,
  GraduationCap
} from 'lucide-react';
import {
  ExclusiveSecretCodeModal,
  EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED,
  isExclusiveContentUnlocked
} from '../components/ExclusiveSecretCodeModal';
import { ExclusiveMaintenanceModal } from '../components/ExclusiveMaintenanceModal';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { ElasticScrollRow } from '../components/ElasticScrollRow';
import { ProgressiveFolderImage } from '../components/ProgressiveFolderImage';
import { SubjectFolderFadedDp } from '../components/FolderIcon';
import { MpsDpVideo } from '../components/MpsDpVideo';
import { useMotionBlur } from '../context/MotionBlurContext';
import { SubjectMaterialsPage } from './SubjectMaterialsPage';
import {
  saveNavLevelScrollPosition,
  restoreNavLevelScrollPosition
} from '../App';

export type BatchViewId =
  | 'root'
  | 'aarambh'
  | 'abhay_26'
  | 'udaan_10'
  | 'project_45'
  | 'mps'
  | 'exclusive'
  | 'next_toppers'
  | 'pw'
  | 'science_and_fun'
  | string;

interface HomePageProps {
  onSelectSubject: (subjectId: string) => void;
  onOpenAdmin: () => void;
  currentView?: BatchViewId;
  onViewChange?: (view: BatchViewId) => void;
}

interface SubBatchCardItem {
  id: string;
  title: string;
  image: string;
  languageTag?: string;
  subtitleLine1?: string;
  subtitleLine2?: string;
}


const CATEGORY_TABS = [
  'All (Class 10th)',
  'Marathon',
  'Science',
  'Mathematics',
  'Languages',
  'Social Science & IT'
];

const FAST_EASE = [0.2, 0, 0, 1] as const;
const CARD_SPRING = { duration: 0.12, ease: FAST_EASE };
const GPU_VIEW_EASE = FAST_EASE;

const AARAMBH_CORE_SUBJECT_IDS = new Set([
  'math',
  'physics',
  'chemistry',
  'biology',
  'sst',
  'english',
  'hindi',
  'hindi_b',
  'sanskrit',
  'it',
  'marathon'
]);

const BASE_ROOT_STUDY_BATCHES = [
  {
    id: 'next_toppers',
    title: 'Next Toppers',
    image: EXTRA_BATCH_DPS.next_toppers,
    isVideo: false
  },
  {
    id: 'pw',
    title: 'Physics Wallah',
    image: EXTRA_BATCH_DPS.pw,
    isVideo: false
  },
  {
    id: 'science_and_fun',
    title: 'Science and Fun',
    image: EXTRA_BATCH_DPS.science_and_fun,
    isVideo: false
  },
  {
    id: 'exclusive',
    title: 'Exclusive Content',
    image: '/exclusive-content-dp.jpg',
    isVideo: false
  },
  {
    id: 'mps',
    title: 'MPS Works',
    image: '/mps-poster.jpg',
    isVideo: true
  }
];

export const HomePage: React.FC<HomePageProps> = ({
  onSelectSubject,
  onOpenAdmin,
  currentView: controlledView,
  onViewChange
}) => {
  const {
    subjects,
    studyMaterials,
    selectedSubjectId,
    setSelectedSubjectId,
    setSelectedSubFolderId,
    soundEnabled,
    hapticsEnabled,
    openFolderWithLoading,
    uiMode,
    isAdmin,
    customFolders,
    folderDpOverrides
  } = useStudy();
  const { isLowEndDevice } = useMotionBlur();
  const isOldUi = uiMode === 'old';
  const isSudharshanUi = uiMode === 'sudharshan';

  const cardTransition = isLowEndDevice
    ? { duration: 0.14, ease: [0.2, 0, 0, 1] as const }
    : CARD_SPRING;
  const [internalView, setInternalView] = useState<BatchViewId>('root');
  const currentView = controlledView ?? internalView;
  const setCurrentView = (next: BatchViewId) => {
    setInternalView(next);
    onViewChange?.(next);
  };
  const [selectedCategory, setSelectedCategory] = useState<string>('All (Class 10th)');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isExclusiveSecretModalOpen, setIsExclusiveSecretModalOpen] = useState<boolean>(false);
  const [isExclusiveMaintenanceOpen, setIsExclusiveMaintenanceOpen] = useState<boolean>(false);

  const rootStudyBatches = useMemo(() => {
    const builtIn = BASE_ROOT_STUDY_BATCHES.map((b) => {
      const overrideDp =
        folderDpOverrides[b.id] ||
        (b.id === 'exclusive'
          ? folderDpOverrides['exclusive_content'] ||
            subjects.find((s) => s.id === 'exclusive_content')?.avatarUrl
          : b.id === 'mps'
          ? folderDpOverrides['mps_works']
          : undefined);
      const finalImg = overrideDp || b.image;
      const isVideoUrl =
        Boolean(overrideDp && (overrideDp.endsWith('.mp4') || overrideDp.endsWith('.webm'))) ||
        (!overrideDp && b.isVideo);
      return {
        ...b,
        image: finalImg,
        isVideo: isVideoUrl
      };
    });

    const customRootBatches = customFolders
      .filter((f) => f.kind === 'batch' && (!f.parentId || f.parentId === 'root'))
      .map((f) => {
        const dp = folderDpOverrides[f.id] || f.avatarUrl || '/aarambh-batch.jpeg';
        return {
          id: f.id,
          title: f.title,
          image: dp,
          isVideo: Boolean(dp.endsWith('.mp4') || dp.endsWith('.webm'))
        };
      });

    return [...builtIn, ...customRootBatches];
  }, [customFolders, folderDpOverrides, subjects]);

  const effectiveBatchView: BatchViewId = useMemo(() => {
    if (currentView !== 'root') return currentView;
    if (!selectedSubjectId) return 'root';
    if (selectedSubjectId === 'mps_works' || selectedSubjectId === 'mps') return 'mps';
    if (selectedSubjectId.startsWith('exclusive_')) return 'exclusive';
    if (
      selectedSubjectId === 'next_toppers' ||
      selectedSubjectId === 'pw' ||
      selectedSubjectId === 'science_and_fun'
    ) {
      return selectedSubjectId;
    }

    if (selectedSubjectId.startsWith('udaan_')) return 'udaan_10';
    if (selectedSubjectId.startsWith('p45_')) return 'project_45';
    if (selectedSubjectId.startsWith('abhay_')) return 'abhay_26';

    const matchingCustomFolder = customFolders.find((f) => f.id === selectedSubjectId);
    if (matchingCustomFolder) {
      if (matchingCustomFolder.kind === 'batch' || matchingCustomFolder.kind === 'sub_batch') {
        return matchingCustomFolder.id;
      }
      if (matchingCustomFolder.parentId) {
        return matchingCustomFolder.parentId;
      }
    }
    return 'aarambh';
  }, [currentView, selectedSubjectId, customFolders]);

  const activeParentBatchMeta = useMemo(() => {
    const getDp = (id: string, fallback: string) => folderDpOverrides[id] || fallback;
    switch (effectiveBatchView) {
      case 'next_toppers':
        return {
          id: 'next_toppers',
          title: 'Next Toppers',
          image: getDp('next_toppers', EXTRA_BATCH_DPS.next_toppers),
          isVideo: false
        };
      case 'aarambh':
        return {
          id: 'aarambh',
          title: '10TH AARAMBH BATCH 2.0',
          image: getDp('aarambh', '/aarambh-batch.jpeg'),
          isVideo: false
        };
      case 'abhay_26':
        return {
          id: 'abhay_26',
          title: '10TH ABHAY BATCH 2027',
          image: getDp('abhay_26', EXTRA_BATCH_DPS.abhay_26),
          isVideo: false
        };
      case 'pw':
        return {
          id: 'pw',
          title: 'Physics Wallah',
          image: getDp('pw', EXTRA_BATCH_DPS.pw),
          isVideo: false
        };
      case 'udaan_10':
        return {
          id: 'udaan_10',
          title: '10TH UDAAN BATCH 2027',
          image: getDp('udaan_10', EXTRA_BATCH_DPS.udaan_10),
          isVideo: false
        };
      case 'project_45':
        return {
          id: 'project_45',
          title: 'PROJECT 45 CLASS 10TH 2027',
          image: getDp('project_45', EXTRA_BATCH_DPS.project_45),
          isVideo: false
        };
      case 'science_and_fun':
        return {
          id: 'science_and_fun',
          title: 'Science and Fun',
          image: getDp('science_and_fun', EXTRA_BATCH_DPS.science_and_fun),
          isVideo: false
        };
      case 'mps': {
        const mpsOverride = folderDpOverrides['mps'] || folderDpOverrides['mps_works'];
        return {
          id: 'mps',
          title: 'MPS Works',
          image: mpsOverride || '/mps-poster.jpg',
          isVideo: !mpsOverride || mpsOverride.endsWith('.mp4') || mpsOverride.endsWith('.webm')
        };
      }
      case 'exclusive':
        return {
          id: 'exclusive',
          title: 'Exclusive Content',
          image:
            folderDpOverrides['exclusive'] ||
            folderDpOverrides['exclusive_content'] ||
            subjects.find((s) => s.id === 'exclusive_content')?.avatarUrl ||
            '/exclusive-content-dp.jpg',
          isVideo: false
        };
      default: {
        const customBatch = customFolders.find((f) => f.id === effectiveBatchView);
        if (customBatch) {
          const dp = folderDpOverrides[customBatch.id] || customBatch.avatarUrl || '/aarambh-batch.jpeg';
          return {
            id: customBatch.id,
            title: customBatch.title,
            image: dp,
            isVideo: Boolean(dp.endsWith('.mp4') || dp.endsWith('.webm'))
          };
        }
        return null;
      }
    }
  }, [effectiveBatchView, subjects, folderDpOverrides, customFolders]);

  const subBatchFolders = useMemo<SubBatchCardItem[]>(() => {
    const customSubBatches: SubBatchCardItem[] = customFolders
      .filter((f) => f.kind === 'sub_batch' && f.parentId === effectiveBatchView)
      .map((f) => ({
        id: f.id,
        title: f.title,
        image: folderDpOverrides[f.id] || f.avatarUrl || '/aarambh-batch.jpeg',
        languageTag: 'Hinglish',
        subtitleLine1: 'Complete Batch Lectures & Notes',
        subtitleLine2: 'Full Access • Watch Anytime'
      }));

    if (effectiveBatchView === 'next_toppers') {
      return [
        {
          id: 'aarambh',
          title: '10TH AARAMBH BATCH 2.0',
          image: folderDpOverrides['aarambh'] || '/aarambh-batch.jpeg',
          languageTag: 'Hinglish',
          subtitleLine1: 'Complete Batch Lectures & Notes',
          subtitleLine2: 'Full Access • Watch Anytime'
        },
        {
          id: 'abhay_26',
          title: '10TH ABHAY BATCH 2027',
          image: folderDpOverrides['abhay_26'] || EXTRA_BATCH_DPS.abhay_26,
          languageTag: 'Hinglish',
          subtitleLine1: 'Complete Batch Lectures & Notes',
          subtitleLine2: 'Full Access • Watch Anytime'
        },
        ...customSubBatches
      ];
    }
    if (effectiveBatchView === 'pw') {
      return [
        {
          id: 'udaan_10',
          title: '10TH UDAAN BATCH 2027',
          image: folderDpOverrides['udaan_10'] || EXTRA_BATCH_DPS.udaan_10,
          languageTag: 'Hinglish',
          subtitleLine1: 'Complete Batch Lectures & Notes',
          subtitleLine2: 'Full Access • Watch Anytime'
        },
        {
          id: 'project_45',
          title: 'PROJECT 45 CLASS 10TH 2027',
          image: folderDpOverrides['project_45'] || EXTRA_BATCH_DPS.project_45,
          languageTag: 'Hinglish',
          subtitleLine1: 'Complete Batch Lectures & Notes',
          subtitleLine2: 'Full Access • Watch Anytime'
        },
        ...customSubBatches
      ];
    }
    return customSubBatches;
  }, [effectiveBatchView, customFolders, folderDpOverrides]);

  const batchSubjectList = useMemo(() => {
    const customSubjectsForView = customFolders
      .filter((f) => f.kind === 'subject' && f.parentId === effectiveBatchView)
      .map((f) => ({
        id: f.id,
        title: f.title,
        code: f.code || 'SUBJ',
        description: f.description || `${f.title} Directory`,
        avatarUrl: folderDpOverrides[f.id] || f.avatarUrl || '/aarambh-batch.jpeg'
      }));

    const batchPrefixMap: Record<string, string> = {
      udaan_10: 'udaan_',
      project_45: 'p45_',
      abhay_26: 'abhay_'
    };
    const batchPrefix = batchPrefixMap[effectiveBatchView];

    if (effectiveBatchView !== 'aarambh' && !batchPrefix) {
      return customSubjectsForView;
    }

    const builtInBatchCourses =
      effectiveBatchView === 'aarambh'
        ? subjects.filter((s) => AARAMBH_CORE_SUBJECT_IDS.has(s.id.toLowerCase()))
        : subjects.filter((s) => s.id.toLowerCase().startsWith(batchPrefix));

    const existingIds = new Set(builtInBatchCourses.map((s) => s.id.toLowerCase()));
    const nonDuplicateCustom = customSubjectsForView.filter(
      (c) => !existingIds.has(c.id.toLowerCase())
    );

    return [...builtInBatchCourses, ...nonDuplicateCustom];
  }, [effectiveBatchView, subjects, customFolders, folderDpOverrides]);

  const handleOpenBatch = (batch: BatchViewId) => {
    if (batch === 'root') return;
    if (batch === 'aarambh' || batch === 'abhay_26') {
      saveNavLevelScrollPosition('batch-next_toppers');
    } else if (batch === 'udaan_10' || batch === 'project_45') {
      saveNavLevelScrollPosition('batch-pw');
    } else {
      saveNavLevelScrollPosition('batch-root');
    }

    if (batch === 'exclusive') {
      if (EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED) {
        playSound('pop', soundEnabled);
        triggerHaptic('medium', hapticsEnabled);
        setIsExclusiveMaintenanceOpen(true);
        return;
      }
      if (!isAdmin && !isExclusiveContentUnlocked()) {
        playSound('pop', soundEnabled);
        triggerHaptic('light', hapticsEnabled);
        setIsExclusiveSecretModalOpen(true);
        return;
      }
      openFolderWithLoading(() => {
        setCurrentView('exclusive');
        onSelectSubject('exclusive_content');
      });
      return;
    }

    const hasChildSubBatches =
      batch === 'next_toppers' ||
      batch === 'pw' ||
      customFolders.some((f) => f.kind === 'sub_batch' && f.parentId === batch);
    const hasChildSubjects =
      batch === 'aarambh' ||
      batch === 'udaan_10' ||
      batch === 'project_45' ||
      batch === 'abhay_26' ||
      customFolders.some((f) => f.kind === 'subject' && f.parentId === batch);
    const hasDirectMaterials = studyMaterials.some(
      (m) => m.subjectId.trim().toLowerCase() === batch.trim().toLowerCase()
    );

    openFolderWithLoading(() => {
      setCurrentView(batch);
      if (batch === 'mps') {
        onSelectSubject('mps_works');
      } else if (!hasChildSubBatches && !hasChildSubjects && hasDirectMaterials) {
        onSelectSubject(batch);
      } else {
        setSelectedSubjectId(null);
        setSelectedSubFolderId(null);
      }
    });
  };

  const handleResetToAllBatches = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    setCurrentView('root');
    restoreNavLevelScrollPosition('batch-root', 0);
  };

  const handleNavigateToParentBatch = (parentId: BatchViewId) => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    setCurrentView(parentId);
    restoreNavLevelScrollPosition(`batch-${parentId}`, 0);
  };

  const handleBackOneBatchLevel = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    if (effectiveBatchView === 'aarambh' || effectiveBatchView === 'abhay_26') {
      setCurrentView('next_toppers');
      restoreNavLevelScrollPosition('batch-next_toppers', 0);
      return;
    }
    if (effectiveBatchView === 'udaan_10' || effectiveBatchView === 'project_45') {
      setCurrentView('pw');
      restoreNavLevelScrollPosition('batch-pw', 0);
      return;
    }
    const customCurrent = customFolders.find((f) => f.id === effectiveBatchView);
    if (customCurrent?.parentId && customCurrent.parentId !== 'root') {
      setCurrentView(customCurrent.parentId);
      restoreNavLevelScrollPosition(`batch-${customCurrent.parentId}`, 0);
      return;
    }
    setCurrentView('root');
    restoreNavLevelScrollPosition('batch-root', 0);
  };

  const handleBackFromSubject = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    if (
      effectiveBatchView === 'mps' ||
      effectiveBatchView === 'exclusive' ||
      selectedSubjectId === effectiveBatchView
    ) {
      handleBackOneBatchLevel();
      return;
    }
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    restoreNavLevelScrollPosition(`batch-${effectiveBatchView}`, 0);
  };

  const handleSelectSubject = (subjectId: string) => {
    saveNavLevelScrollPosition(`batch-${effectiveBatchView}`);
    if (subjectId.startsWith('exclusive_')) {
      if (EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED) {
        playSound('pop', soundEnabled);
        triggerHaptic('medium', hapticsEnabled);
        setIsExclusiveMaintenanceOpen(true);
        return;
      }
      if (!isAdmin && !isExclusiveContentUnlocked()) {
        playSound('pop', soundEnabled);
        triggerHaptic('light', hapticsEnabled);
        setIsExclusiveSecretModalOpen(true);
        return;
      }
    }
    openFolderWithLoading(() => {
      onSelectSubject(subjectId);
    });
  };

  const filteredSubjects = useMemo(() => {
    return batchSubjectList.filter((s) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          s.title.toLowerCase().includes(q) || s.code.toLowerCase().includes(q);
        if (!match) return false;
      }

      if (
        effectiveBatchView === 'aarambh' ||
        effectiveBatchView === 'udaan_10' ||
        effectiveBatchView === 'project_45' ||
        effectiveBatchView === 'abhay_26'
      ) {
        const baseId = s.id.toLowerCase().replace(/^(udaan|p45|abhay)_/, '');
        if (selectedCategory === 'All (Class 10th)') return true;
        if (selectedCategory === 'Marathon') return baseId === 'marathon';
        if (selectedCategory === 'Science')
          return (
            baseId === 'science' ||
            baseId === 'physics' ||
            baseId === 'chemistry' ||
            baseId === 'biology'
          );
        if (selectedCategory === 'Mathematics') return baseId === 'math';
        if (selectedCategory === 'Languages')
          return (
            baseId === 'english' ||
            baseId === 'hindi' ||
            baseId === 'hindi_b' ||
            baseId === 'sanskrit'
          );
        if (selectedCategory === 'Social Science & IT')
          return baseId === 'sst' || baseId === 'it';
      }

      return true;
    });
  }, [batchSubjectList, searchQuery, effectiveBatchView, selectedCategory]);

  const gpuViewMotion = {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -6 },
    transition: { duration: 0.11, ease: GPU_VIEW_EASE }
  };

  const parentBreadcrumbInfo = useMemo(() => {
    if (effectiveBatchView === 'aarambh' || effectiveBatchView === 'abhay_26') {
      return {
        parentId: 'next_toppers',
        parentTitle: 'Next Toppers'
      };
    }
    if (effectiveBatchView === 'udaan_10' || effectiveBatchView === 'project_45') {
      return {
        parentId: 'pw',
        parentTitle: 'Physics Wallah'
      };
    }
    const customCurrent = customFolders.find((f) => f.id === effectiveBatchView);
    if (customCurrent?.parentId && customCurrent.parentId !== 'root') {
      const parentMatch =
        rootStudyBatches.find((b) => b.id === customCurrent.parentId) ||
        customFolders.find((f) => f.id === customCurrent.parentId);
      if (parentMatch) {
        return {
          parentId: parentMatch.id,
          parentTitle: parentMatch.title
        };
      }
    }
    return null;
  }, [effectiveBatchView, customFolders, rootStudyBatches]);

  // Renders sub-batch cards (Aarambh 2.0, Abhay 2027, Aarambh 2027, Udaan 2027, Project 45, S&F Topper Batch)
  // in the exact shape & layout of the provided screenshot
  const renderScreenshotStyledBatchCards = () => (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-5xl mx-auto">
      {subBatchFolders.map((sb) => (
        <motion.div
          key={sb.id}
          initial={{ opacity: 0, y: 8, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={CARD_SPRING}
          onClick={() => handleOpenBatch(sb.id)}
          className={`sapro-fast-pop-card group relative rounded-[28px] overflow-hidden cursor-pointer flex flex-col justify-between ${
            isOldUi
              ? 'bg-[#111111] border border-zinc-800/90 hover:border-emerald-500/55 shadow-[0_16px_40px_rgba(0,0,0,0.65)]'
              : isSudharshanUi
              ? 'bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/70 shadow-[0_18px_42px_rgba(0,0,0,0.68)]'
              : 'bg-white border border-slate-200/95 hover:border-indigo-300 shadow-[0_12px_36px_-10px_rgba(30,41,59,0.12)]'
          }`}
        >
          {/* Top 16:9 Banner Media */}
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-950">
            <ProgressiveFolderImage
              src={sb.image}
              fallbackSrc="/aarambh-batch.jpeg"
              alt={sb.title}
              priority="high"
              className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-100"
            />

            {/* Bottom-Left Hinglish Pill */}
            <span className="absolute bottom-3.5 left-3.5 z-10 px-3.5 py-1 rounded-xl bg-black/75 backdrop-blur-md border border-white/25 text-white text-xs font-bold">
              {sb.languageTag || 'Hinglish'}
            </span>
          </div>

          {/* Bottom Content Body */}
          <div className="p-5 sm:p-6 space-y-4">
            <h3
              className={`text-lg sm:text-xl font-black tracking-tight uppercase ${
                isOldUi
                  ? 'text-white group-hover:text-emerald-400'
                  : isSudharshanUi
                  ? 'text-white group-hover:text-amber-300'
                  : 'text-[#1E1B4B]'
              } transition-colors`}
            >
              {sb.title}
            </h3>

            <div className="space-y-2">
              <div
                className={`flex items-center gap-2.5 text-xs sm:text-sm font-semibold ${
                  isOldUi || isSudharshanUi ? 'text-zinc-300' : 'text-[#5A657D]'
                }`}
              >
                <User className="w-4 h-4 shrink-0 text-slate-400" />
                <span>{sb.subtitleLine1 || 'Complete Batch Lectures & Notes'}</span>
              </div>
              <div
                className={`flex items-center gap-2.5 text-xs sm:text-sm font-semibold ${
                  isOldUi || isSudharshanUi ? 'text-zinc-300' : 'text-[#5A657D]'
                }`}
              >
                <Calendar className="w-4 h-4 shrink-0 text-slate-400" />
                <span>{sb.subtitleLine2 || 'Full Access • Watch Anytime'}</span>
              </div>
            </div>

            {/* Dashed Divider + FREE Row */}
            <div
              className={`pt-3.5 border-t border-dashed flex items-center justify-between ${
                isOldUi
                  ? 'border-zinc-800'
                  : isSudharshanUi
                  ? 'border-amber-500/20'
                  : 'border-slate-200'
              }`}
            >
              <span
                className={`text-xl sm:text-2xl font-black tracking-tight ${
                  isOldUi
                    ? 'text-emerald-400'
                    : isSudharshanUi
                    ? 'text-amber-400'
                    : 'text-[#16A34A]'
                }`}
              >
                FREE
              </span>
              <span
                className={`px-3.5 py-1 rounded-full text-xs font-extrabold border ${
                  isOldUi
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : isSudharshanUi
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-[#ECFDF3] border-[#86EFAC] text-[#15803D]'
                }`}
              >
                100% Free
              </span>
            </div>

            {/* Action Button: Study Now */}
            <div className="pt-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenBatch(sb.id);
                }}
                className={`no-liquid w-full rounded-[16px] py-3.5 px-4 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors active:scale-[0.98] ${
                  isOldUi
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-[0_6px_18px_rgba(16,185,129,0.28)]'
                    : isSudharshanUi
                    ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 hover:brightness-105 text-[#09090B] shadow-[0_8px_20px_rgba(245,158,11,0.3)]'
                    : 'bg-[#4353FF] hover:bg-[#3544E8] text-white shadow-[0_8px_20px_rgba(67,83,255,0.28)]'
                }`}
              >
                <GraduationCap className="w-4 h-4 shrink-0" />
                <span>Study Now</span>
              </button>
            </div>
          </div>
        </motion.div>
      ))}
    </div>
  );

  if (isOldUi) {
    return (
      <div className="space-y-6 pb-16 md:pb-8 max-w-7xl mx-auto select-none font-sans">
        <AnimatePresence mode="wait" initial={false}>
          {effectiveBatchView === 'root' ? (
            <motion.div
              key="old-root-view"
              {...gpuViewMotion}
              style={{ willChange: 'transform, opacity' }}
              className="space-y-6"
            >
              {/* Clean Direct Hero Header */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, ease: GPU_VIEW_EASE }}
                style={{ willChange: 'transform, opacity' }}
                className="relative flex flex-col items-center justify-center text-center pt-4 pb-2 sm:pt-6 sm:pb-3 overflow-visible"
              >
                <div
                  aria-hidden="true"
                  className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[260px] sm:w-[340px] h-[72px] bg-emerald-500/14 blur-[52px] rounded-full pointer-events-none"
                />

                <h1 className="relative z-10 text-3xl sm:text-5xl font-black tracking-tighter text-center leading-none text-balance">
                  <span className="text-transparent bg-clip-text bg-gradient-to-b from-white to-zinc-400">
                    Welcome to{' '}
                  </span>
                  <span className="text-transparent bg-clip-text bg-gradient-to-br from-emerald-300 to-emerald-600 drop-shadow-[0_0_20px_rgba(16,185,129,0.45)]">
                    Study Alpha PRO
                  </span>
                </h1>

                <p className="relative z-10 mt-2.5 text-sm sm:text-base text-emerald-400 font-bold tracking-tight">
                  Study is the Key to success.
                </p>
              </motion.div>


              {/* Simple Section Title */}
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-zinc-900 border border-emerald-500/30 text-emerald-400">
                    <Folder className="w-4 h-4" />
                  </div>
                  <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
                    Study Batches
                  </h2>
                </div>
              </div>

              {/* Square-Shaped Root Study Batches Only with Curved Edges */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-5">
                {rootStudyBatches.map((batch) => (
                  <motion.div
                    key={batch.id}
                    initial={{ opacity: 0, y: 8, scale: 0.985 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={CARD_SPRING}
                    onClick={() => handleOpenBatch(batch.id)}
                    className="sapro-fast-pop-card group relative aspect-square w-full cursor-pointer bg-[#111111] border border-zinc-800/90 hover:border-emerald-500/60 rounded-[26px] sm:rounded-[30px] overflow-hidden shadow-[0_12px_28px_rgba(0,0,0,0.5)] hover:shadow-[0_14px_34px_rgba(16,185,129,0.18)] flex flex-col justify-between p-2.5 sm:p-3"
                  >
                    <div className="relative flex-1 w-full rounded-[20px] sm:rounded-[22px] overflow-hidden bg-black border border-zinc-800/80">
                      {batch.isVideo ? (
                        <MpsDpVideo
                          alt={batch.title}
                          className="w-full h-full object-cover object-center transition-transform duration-100 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <ProgressiveFolderImage
                          src={batch.image}
                          fallbackSrc={batch.image}
                          alt={batch.title}
                          priority="high"
                          className="w-full h-full object-cover object-center transition-transform duration-100 group-hover:scale-[1.03]"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-80 group-hover:opacity-95 transition-opacity duration-100" />
                    </div>

                    <div className="pt-2.5 px-1 flex items-center justify-between gap-2 shrink-0">
                      <h3 className="text-sm sm:text-base font-bold text-white group-hover:text-emerald-400 transition-colors truncate">
                        {batch.title}
                      </h3>
                      <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-emerald-500 group-hover:bg-emerald-400 text-black flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition-transform group-hover:translate-x-0.5">
                        <ArrowRight className="w-3.5 h-3.5 stroke-[3]" />
                      </span>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          ) : selectedSubjectId ? (
            <motion.div
              key={`old-subject-${selectedSubjectId}`}
              {...gpuViewMotion}
              style={{ willChange: 'transform, opacity' }}
            >
              <SubjectMaterialsPage
                activeBatchId={effectiveBatchView}
                activeBatchTitle={activeParentBatchMeta?.title || null}
                onBack={handleBackFromSubject}
                onResetToBatches={handleResetToAllBatches}
                onOpenAdmin={onOpenAdmin}
              />
            </motion.div>
          ) : (
            <motion.div
              key={`old-batch-${effectiveBatchView}`}
              {...gpuViewMotion}
              style={{ willChange: 'transform, opacity' }}
              className="space-y-5"
            >
              {/* Breadcrumb Top Bar */}
              <div className="rounded-2xl bg-[#111111] border border-zinc-800/80 px-3.5 py-2.5 sm:px-4 flex items-center justify-between gap-3 text-xs shadow-inner">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={handleBackOneBatchLevel}
                    className="no-liquid inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-emerald-500/40 px-2.5 py-1.5 font-bold text-zinc-200 hover:text-emerald-400 transition-colors cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Back</span>
                  </button>
                  <span className="text-zinc-700">|</span>
                  <button
                    type="button"
                    onClick={handleResetToAllBatches}
                    className="no-liquid text-zinc-400 hover:text-emerald-400 transition-colors cursor-pointer font-semibold shrink-0"
                  >
                    Batches
                  </button>
                  {parentBreadcrumbInfo && (
                    <>
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                      <button
                        type="button"
                        onClick={() => handleNavigateToParentBatch(parentBreadcrumbInfo.parentId)}
                        className="no-liquid text-zinc-400 hover:text-emerald-400 transition-colors cursor-pointer font-semibold truncate"
                      >
                        {parentBreadcrumbInfo.parentTitle}
                      </button>
                    </>
                  )}
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                  <span className="font-bold text-white truncate">
                    {activeParentBatchMeta?.title || 'Batch'}
                  </span>
                </div>
                <span className="hidden xs:inline text-[11px] font-bold uppercase tracking-wider text-emerald-400 shrink-0 tabular-nums">
                  {subBatchFolders.length > 0 && effectiveBatchView !== 'science_and_fun'
                    ? `${subBatchFolders.length} Batches`
                    : `${filteredSubjects.length} Courses`}
                </span>
              </div>

              {subBatchFolders.length > 0 && renderScreenshotStyledBatchCards()}

              {/* Render Class 10th Course Subject Folders (inside any sub-batch OR directly inside Science and Fun) */}
              {(subBatchFolders.length === 0 || effectiveBatchView === 'science_and_fun') && (
                <>
                  {batchSubjectList.length === 0 ? (
                    <div className="rounded-[22px] bg-[#111111] border border-zinc-800/80 p-8 sm:p-10 text-center space-y-2.5">
                      <div className="w-11 h-11 rounded-2xl bg-zinc-900 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto">
                        <Folder className="w-5 h-5" />
                      </div>
                      <h3 className="text-base font-bold text-white">No Content Uploaded Yet</h3>
                    </div>
                  ) : (
                    <>
                      {/* Search & Category Tabs */}
                      <div className="space-y-2.5 pt-1">
                        <div className="group flex items-center gap-2 bg-[#111111] border border-zinc-800/80 focus-within:border-emerald-500/50 p-1.5 rounded-2xl shadow-inner transition-colors">
                          <div className="relative flex-1">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 group-focus-within:text-emerald-500 transition-colors" />
                            <input
                              type="text"
                              data-bare="true"
                              value={searchQuery}
                              onChange={(e) => setSearchQuery(e.target.value)}
                              placeholder={`Search ${activeParentBatchMeta?.title || 'Batch'} courses...`}
                              className="w-full bg-transparent border-0 text-zinc-200 text-xs sm:text-sm rounded-xl pl-10 pr-4 py-2 placeholder:text-zinc-600 font-medium focus:outline-none"
                            />
                          </div>
                        </div>

                        {(effectiveBatchView === 'aarambh' ||
                          effectiveBatchView === 'udaan_10' ||
                          effectiveBatchView === 'project_45' ||
                          effectiveBatchView === 'abhay_26') && (
                          <ElasticScrollRow className="pb-1">
                            <div className="flex items-center gap-2">
                              {CATEGORY_TABS.map((cat) => {
                                const isActive = selectedCategory === cat;
                                return (
                                  <button
                                    key={cat}
                                    type="button"
                                    onClick={() => {
                                      setSelectedCategory(cat);
                                      playSound('click', soundEnabled);
                                    }}
                                    className={`no-liquid relative z-10 px-3.5 py-2 rounded-[12px] text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                                      isActive
                                        ? 'text-white'
                                        : 'text-zinc-400 hover:text-zinc-200 bg-[#111111]/70 border border-zinc-800/70'
                                    }`}
                                  >
                                    {isActive && (
                                      <motion.span
                                        layoutId="old-ui-category-tab"
                                        transition={{ type: 'spring', stiffness: 580, damping: 36, mass: 0.5 }}
                                        className="absolute inset-0 rounded-[12px] bg-zinc-900 border border-emerald-500/45 shadow-[0_0_20px_rgba(0,0,0,0.65)] -z-10"
                                      />
                                    )}
                                    <span>{cat}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </ElasticScrollRow>
                        )}
                      </div>

                      {/* Subject Folders Grid inside Batch — Rectangle-shaped with curved edges */}
                      <div className="sapro-folder-grid">
                        {filteredSubjects.map((s) => {
                          const isVideoUrl = Boolean(
                            s.avatarUrl?.endsWith('.mp4') ||
                              s.avatarUrl?.endsWith('.webm') ||
                              s.id === 'mps_works' ||
                              s.id === 'mps'
                          );
                          const fallbackDp =
                            s.id === 'marathon' ? '/marathon-cover.jpg' : '/mps-poster.jpg';
                          const dpImage = isVideoUrl ? '/mps-poster.jpg' : s.avatarUrl || fallbackDp;

                          return (
                            <motion.div
                              key={s.id}
                              initial={{ opacity: 0, y: 8, scale: 0.985 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              transition={CARD_SPRING}
                              onClick={() => handleSelectSubject(s.id)}
                              className="group sapro-portrait-folder old-ui-card-sheen relative bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] p-2.5 sm:p-3.5 cursor-pointer"
                            >
                              <div className="sapro-portrait-folder-media relative z-10 bg-black border border-zinc-800/75 flex items-center justify-center">
                                {isVideoUrl ? (
                                  <MpsDpVideo
                                    alt={s.title}
                                    className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-100"
                                  />
                                ) : effectiveBatchView !== 'aarambh' ? (
                                  <SubjectFolderFadedDp
                                    subjectId={s.id}
                                    title={s.title}
                                    blurredImageUrl={dpImage}
                                    darkSurface={true}
                                    className="w-full h-full group-hover:scale-[1.03] transition-transform duration-100"
                                  />
                                ) : (
                                  <ProgressiveFolderImage
                                    src={dpImage}
                                    fallbackSrc={fallbackDp}
                                    alt={s.title}
                                    priority="high"
                                    className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-100"
                                  />
                                )}
                                <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity duration-100 flex items-center justify-center pointer-events-none">
                                  <div className="w-9 h-9 sm:w-11 sm:h-11 bg-emerald-500 rounded-full flex items-center justify-center text-black shadow-lg">
                                    <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-black text-black ml-0.5" />
                                  </div>
                                </div>
                              </div>

                              <div className="relative z-10 min-w-0 w-full pt-3 pb-0.5 px-0.5 flex flex-col gap-2">
                                <div className="min-w-0">
                                  <h4 className="text-xs sm:text-sm md:text-[15px] font-bold text-white group-hover:text-emerald-400 transition-colors truncate tracking-tight">
                                    {s.title}
                                  </h4>
                                  <p className="hidden sm:block text-[11px] text-zinc-500 truncate mt-0.5">
                                    {s.code} · Lectures &amp; PDFs
                                  </p>
                                </div>

                                <div className="flex items-center justify-between pt-2 border-t border-zinc-800/70">
                                  <span className="text-[10px] sm:text-xs font-black text-emerald-400 uppercase tracking-widest drop-shadow-[0_0_8px_rgba(52,211,153,0.5)]">
                                    Free
                                  </span>
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 group-hover:bg-emerald-400 text-black text-[10px] sm:text-xs font-bold uppercase tracking-wide transition-colors shadow-[0_4px_10px_rgba(16,185,129,0.2)]">
                                    <span>Open</span>
                                    <ArrowRight className="w-3 h-3 stroke-[3]" />
                                  </span>
                                </div>
                              </div>
                            </motion.div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <ExclusiveMaintenanceModal
          isOpen={isExclusiveMaintenanceOpen}
          onClose={() => setIsExclusiveMaintenanceOpen(false)}
        />

        <ExclusiveSecretCodeModal
          isOpen={isExclusiveSecretModalOpen}
          onClose={() => setIsExclusiveSecretModalOpen(false)}
          onSuccess={() => {
            setIsExclusiveSecretModalOpen(false);
            openFolderWithLoading(() => {
              setCurrentView('exclusive');
              onSelectSubject('exclusive_content');
            });
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-16 md:pb-8 max-w-7xl mx-auto select-none">
      <div>
        <AnimatePresence mode="wait" initial={false}>
          {effectiveBatchView === 'root' ? (
            <motion.div
              key="root-view"
              {...gpuViewMotion}
              style={{ willChange: 'transform, opacity' }}
              className="space-y-6"
            >
              {/* Clean & Direct Hero Header */}
              <div className="pt-2 sm:pt-4 flex flex-col items-center text-center space-y-3">
                <div
                  className={`w-16 h-16 sm:w-20 sm:h-20 rounded-[24px] p-1.5 overflow-hidden ${
                    isSudharshanUi
                      ? 'bg-[#0E1015] border border-amber-500/35 shadow-[0_14px_34px_-8px_rgba(245,158,11,0.22)]'
                      : 'bg-white border border-slate-200/90 shadow-[0_14px_34px_-8px_rgba(15,23,42,0.14)]'
                  }`}
                >
                  <ProgressiveFolderImage
                    src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                    alt="Study Alpha pro"
                    priority="high"
                    wrapperClassName="w-full h-full overflow-hidden rounded-[18px]"
                    className="w-full h-full object-cover rounded-[18px]"
                  />
                </div>

                <div className="space-y-1.5 max-w-2xl">
                  <h1
                    className={`text-3xl xs:text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.12] text-balance ${
                      isSudharshanUi ? 'text-white' : 'text-[#14171F]'
                    }`}
                  >
                    Welcome to{' '}
                    <span
                      className={`bg-clip-text text-transparent ${
                        isSudharshanUi
                          ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-500'
                          : 'bg-gradient-to-r from-sky-500 to-blue-600'
                      }`}
                    >
                      Study Alpha pro
                    </span>
                  </h1>
                  <p
                    className={`text-sm sm:text-base font-bold ${
                      isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'
                    }`}
                  >
                    Study is the Key to success.
                  </p>
                </div>
              </div>

              {/* Simple Section Title */}
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-xl border shadow-xs ${
                      isSudharshanUi
                        ? 'bg-[#12151E] border-amber-500/30 text-amber-400'
                        : 'bg-white/90 border-slate-200/90 text-[#1A73E8]'
                    }`}
                  >
                    <Folder className="w-4 h-4" />
                  </div>
                  <h2
                    className={`text-base sm:text-lg font-bold tracking-tight ${
                      isSudharshanUi ? 'text-white' : 'text-[#14171F]'
                    }`}
                  >
                    Study Batches
                  </h2>
                </div>
              </div>

              {/* Square-Shaped Root Study Batches Only with Curved Edges */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-5">
                {rootStudyBatches.map((batch) => (
                  <motion.div
                    key={batch.id}
                    initial={{ opacity: 0, y: 8, scale: 0.985 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={CARD_SPRING}
                    data-cursor-target="card"
                    onClick={() => handleOpenBatch(batch.id)}
                    className={`group relative aspect-square w-full coloros-folder-card rounded-[26px] sm:rounded-[30px] p-2.5 sm:p-3 flex flex-col justify-between cursor-pointer overflow-hidden ${
                      isSudharshanUi
                        ? 'bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75 shadow-[0_14px_32px_rgba(0,0,0,0.6)]'
                        : 'liquid-acrylic-card hover:border-sky-400/75 shadow-[0_12px_28px_rgba(15,23,42,0.08)]'
                    }`}
                  >
                    <div
                      className={`relative flex-1 w-full rounded-[20px] sm:rounded-[22px] overflow-hidden flex items-center justify-center border ${
                        isSudharshanUi
                          ? 'bg-[#13161E] border-white/10'
                          : 'bg-slate-100 border-slate-200/80'
                      }`}
                    >
                      {batch.isVideo ? (
                        <MpsDpVideo
                          alt={batch.title}
                          className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-100"
                        />
                      ) : (
                        <ProgressiveFolderImage
                          src={batch.image}
                          fallbackSrc={batch.image}
                          alt={batch.title}
                          priority="high"
                          className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-100"
                        />
                      )}
                    </div>

                    <div className="pt-2.5 px-1 flex items-center justify-between gap-2 shrink-0">
                      <h3
                        className={`text-sm sm:text-base font-bold tracking-tight truncate transition-colors ${
                          isSudharshanUi
                            ? 'text-white group-hover:text-amber-300'
                            : 'text-[#14171F] group-hover:text-[#1A73E8]'
                        }`}
                      >
                        {batch.title}
                      </h3>
                      <span
                        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5 ${
                          isSudharshanUi
                            ? 'bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] shadow-[0_4px_12px_rgba(245,158,11,0.3)]'
                            : 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-[0_4px_12px_rgba(26,115,232,0.3)]'
                        }`}
                      >
                        <ArrowUpRight className="w-4 h-4 stroke-[2.5]" />
                      </span>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          ) : selectedSubjectId ? (
            <motion.div
              key={`subject-view-${selectedSubjectId}`}
              {...gpuViewMotion}
              style={{ willChange: 'transform, opacity' }}
            >
              <SubjectMaterialsPage
                activeBatchId={effectiveBatchView}
                activeBatchTitle={activeParentBatchMeta?.title || null}
                onBack={handleBackFromSubject}
                onResetToBatches={handleResetToAllBatches}
                onOpenAdmin={onOpenAdmin}
              />
            </motion.div>
          ) : (
            <motion.div
              key={`batch-view-${effectiveBatchView}`}
              {...gpuViewMotion}
              style={{ willChange: 'transform, opacity' }}
              className="space-y-5"
            >
              {/* Breadcrumb Top Bar */}
              <div
                className={`rounded-[24px] px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-3 text-xs ${
                  isSudharshanUi
                    ? 'bg-[#0E1015]/95 border border-amber-500/20 shadow-[0_10px_28px_rgba(0,0,0,0.45)]'
                    : 'liquid-acrylic-bar'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={handleBackOneBatchLevel}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 font-semibold transition-colors cursor-pointer shrink-0 ${
                      isSudharshanUi
                        ? 'bg-[#161922] border border-amber-500/25 hover:border-amber-400/60 text-white'
                        : 'liquid-acrylic-button hover:border-sky-400/50 text-[#14171F]'
                    }`}
                  >
                    <ArrowLeft className={`w-3.5 h-3.5 ${isSudharshanUi ? 'text-amber-400' : 'text-sky-600'}`} />
                    <span>Back</span>
                  </button>
                  <span className={isSudharshanUi ? 'text-zinc-700' : 'text-slate-300'}>|</span>
                  <button
                    type="button"
                    onClick={handleResetToAllBatches}
                    className={`transition-colors cursor-pointer shrink-0 ${
                      isSudharshanUi
                        ? 'text-zinc-400 hover:text-amber-300'
                        : 'text-[#5A6275] hover:text-sky-600'
                    }`}
                  >
                    Batches
                  </button>
                  {parentBreadcrumbInfo && (
                    <>
                      <ChevronRight className={`w-3.5 h-3.5 shrink-0 ${isSudharshanUi ? 'text-zinc-600' : 'text-[#5A6275]'}`} />
                      <button
                        type="button"
                        onClick={() => handleNavigateToParentBatch(parentBreadcrumbInfo.parentId)}
                        className={`transition-colors cursor-pointer truncate ${
                          isSudharshanUi
                            ? 'text-zinc-400 hover:text-amber-300'
                            : 'text-[#5A6275] hover:text-sky-600'
                        }`}
                      >
                        {parentBreadcrumbInfo.parentTitle}
                      </button>
                    </>
                  )}
                  <ChevronRight className={`w-3.5 h-3.5 shrink-0 ${isSudharshanUi ? 'text-zinc-600' : 'text-[#5A6275]'}`} />
                  <span className={`font-semibold truncate ${isSudharshanUi ? 'text-white' : 'text-[#14171F]'}`}>
                    {activeParentBatchMeta?.title || 'Batch'}
                  </span>
                </div>
                <span className={`hidden xs:inline text-[11px] font-medium shrink-0 tabular-nums ${isSudharshanUi ? 'text-amber-300' : 'text-[#5A6275]'}`}>
                  {subBatchFolders.length > 0 && effectiveBatchView !== 'science_and_fun'
                    ? `${subBatchFolders.length} Batches`
                    : `${filteredSubjects.length} Courses`}
                </span>
              </div>

              {/* Screenshot-Styled Sub-Batch Cards (Aarambh 2.0, Abhay 2027, Aarambh 2027, Udaan 2027, Project 45, S&F Topper 10th) */}
              {subBatchFolders.length > 0 && renderScreenshotStyledBatchCards()}

              {/* Render Class 10th Course Subject Folders (inside any sub-batch OR directly inside Science and Fun) */}
              {(subBatchFolders.length === 0 || effectiveBatchView === 'science_and_fun') && (
                <>
                  {batchSubjectList.length === 0 ? (
                    <div
                      className={`rounded-[22px] p-8 sm:p-10 text-center space-y-2.5 ${
                        isSudharshanUi
                          ? 'bg-[#0E1015] border border-amber-500/20'
                          : 'liquid-acrylic-card'
                      }`}
                    >
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center mx-auto border ${
                          isSudharshanUi
                            ? 'bg-amber-500/15 border-amber-500/35 text-amber-400'
                            : 'bg-sky-50 border-sky-200 text-[#1A73E8]'
                        }`}
                      >
                        <Folder className="w-5 h-5" />
                      </div>
                      <h3 className={`text-base font-bold ${isSudharshanUi ? 'text-white' : 'text-[#14171F]'}`}>
                        No Content Added Yet
                      </h3>
                    </div>
                  ) : (
                    <>
                      {/* Search Bar */}
                      <div className="relative pt-1">
                        <Search className={`absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 ${isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'}`} />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={`Search ${activeParentBatchMeta?.title || 'Class 10th'} courses & subjects...`}
                          className={`w-full rounded-xl pl-11 pr-4 py-3 text-sm font-medium focus:outline-none transition ${
                            isSudharshanUi
                              ? 'bg-[#0E1015] border border-amber-500/25 text-white placeholder-zinc-500 focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20'
                              : 'liquid-acrylic-input text-[#14171F] placeholder-slate-400 focus:border-sky-400 focus:ring-2 focus:ring-sky-500/20'
                          }`}
                        />
                      </div>

                      {/* Category Filter Pills */}
                      {(effectiveBatchView === 'aarambh' ||
                        effectiveBatchView === 'udaan_10' ||
                        effectiveBatchView === 'project_45' ||
                        effectiveBatchView === 'abhay_26') && (
                        <ElasticScrollRow className="pb-1">
                          <div
                            className={`inline-flex items-center gap-1.5 p-1 rounded-full ${
                              isSudharshanUi
                                ? 'bg-[#0E1015] border border-amber-500/20'
                                : 'liquid-acrylic-bar'
                            }`}
                          >
                            {CATEGORY_TABS.map((cat) => {
                              const isActive = selectedCategory === cat;
                              return (
                                <button
                                  key={cat}
                                  type="button"
                                  onClick={() => {
                                    setSelectedCategory(cat);
                                    playSound('click', soundEnabled);
                                    triggerHaptic('light', hapticsEnabled);
                                  }}
                                  className={`nav-segment-btn relative z-10 px-4 py-1.5 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                                    isActive
                                      ? isSudharshanUi
                                        ? 'text-[#09090B] font-extrabold'
                                        : 'text-white font-bold'
                                      : isSudharshanUi
                                      ? 'text-zinc-400 hover:text-amber-300 font-semibold'
                                      : 'text-[#5A6275] hover:text-[#14171F] font-semibold'
                                  }`}
                                >
                                  {isActive && (
                                    <motion.span
                                      layoutId="category-droplet-pill"
                                      transition={{ type: 'spring', stiffness: 450, damping: 28, mass: 0.85 }}
                                      className={`absolute inset-0 rounded-full -z-10 ${
                                        isSudharshanUi
                                          ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 shadow-[0_6px_16px_rgba(245,158,11,0.32)]'
                                          : 'bg-gradient-to-r from-sky-500 to-blue-600 shadow-[0_6px_16px_rgba(26,115,232,0.30)]'
                                      }`}
                                    />
                                  )}
                                  {cat}
                                </button>
                              );
                            })}
                          </div>
                        </ElasticScrollRow>
                      )}

                      {/* Subject Folders Grid inside Batch — Rectangle-shaped with curved edges */}
                      <div className="sapro-folder-grid">
                        {filteredSubjects.map((s) => {
                          const isVideoUrl = Boolean(
                            s.avatarUrl?.endsWith('.mp4') ||
                              s.avatarUrl?.endsWith('.webm') ||
                              s.id === 'mps_works' ||
                              s.id === 'mps'
                          );
                          const dpImage = isVideoUrl ? '/mps-poster.jpg' : s.avatarUrl || '/mps-poster.jpg';

                          return (
                            <motion.div
                              key={s.id}
                              initial={{ opacity: 0, y: 8, scale: 0.985 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              transition={CARD_SPRING}
                              data-cursor-target="card"
                              onClick={() => handleSelectSubject(s.id)}
                              className={`group sapro-portrait-folder coloros-folder-card relative p-2.5 sm:p-3.5 cursor-pointer overflow-visible ${
                                isSudharshanUi
                                  ? 'bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75'
                                  : 'liquid-acrylic-card'
                              }`}
                            >
                              <div
                                className={`sapro-portrait-folder-media relative z-10 flex items-center justify-center border ${
                                  isSudharshanUi
                                    ? 'bg-[#13161E] border-white/10'
                                    : 'bg-slate-200 border-black/[0.06]'
                                }`}
                              >
                                {isVideoUrl ? (
                                  <MpsDpVideo
                                    alt={s.title}
                                    className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-100"
                                  />
                                ) : effectiveBatchView !== 'aarambh' ? (
                                  <SubjectFolderFadedDp
                                    subjectId={s.id}
                                    title={s.title}
                                    blurredImageUrl={dpImage}
                                    darkSurface={isSudharshanUi}
                                    className="w-full h-full group-hover:scale-[1.03] transition-transform duration-100"
                                  />
                                ) : (
                                  <ProgressiveFolderImage
                                    src={dpImage}
                                    fallbackSrc={
                                      s.id === 'marathon' ? '/marathon-cover.jpg' : '/mps-poster.jpg'
                                    }
                                    alt={s.title}
                                    priority="high"
                                    className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-100"
                                  />
                                )}
                              </div>

                              <div className="relative z-10 min-w-0 w-full pt-3 pb-0.5 px-0.5">
                                <h4
                                  className={`text-xs sm:text-sm md:text-[15px] font-bold transition-colors truncate tracking-tight ${
                                    isSudharshanUi
                                      ? 'text-white group-hover:text-amber-300'
                                      : 'text-[#14171F] group-hover:text-sky-600'
                                  }`}
                                >
                                  {s.title}
                                </h4>
                                <div
                                  className={`flex items-center justify-between text-[11px] font-medium mt-1 ${
                                    isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'
                                  }`}
                                >
                                  <span>Open Folder</span>
                                  <ArrowRight
                                    className={`w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform ${
                                      isSudharshanUi ? 'text-amber-400' : 'text-sky-600'
                                    }`}
                                  />
                                </div>
                              </div>
                            </motion.div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <ExclusiveMaintenanceModal
        isOpen={isExclusiveMaintenanceOpen}
        onClose={() => setIsExclusiveMaintenanceOpen(false)}
      />

      <ExclusiveSecretCodeModal
        isOpen={isExclusiveSecretModalOpen}
        onClose={() => setIsExclusiveSecretModalOpen(false)}
        onSuccess={() => {
          setIsExclusiveSecretModalOpen(false);
          openFolderWithLoading(() => {
            setCurrentView('exclusive');
            onSelectSubject('exclusive_content');
          });
        }}
      />
    </div>
  );
};
