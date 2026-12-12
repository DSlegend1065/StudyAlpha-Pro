import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { EXTRA_BATCH_DPS, NEXT_TOPPERS_SUBJECT_DPS } from '../data/initialData';
import {
  doesMaterialBelongToSubject,
  isSeparateScienceBranch,
  resolveMaterialPrimarySubFolderId
} from '../utils/scienceConsolidation';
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
  GraduationCap,
  X,
  BookmarkCheck,
  BookmarkPlus,
  Check
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { ElasticScrollRow } from '../components/ElasticScrollRow';
import { ProgressiveFolderImage } from '../components/ProgressiveFolderImage';
import { SubjectFolderFadedDp } from '../components/FolderIcon';
import { MpsDpVideo } from '../components/MpsDpVideo';
import { InstagramLiveFollowersCard } from '../components/InstagramLiveFollowersCard';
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

const FAST_EASE = [0.16, 1, 0.3, 1] as const;
const CARD_SPRING = { duration: 0.14, ease: FAST_EASE };
const GPU_VIEW_EASE = FAST_EASE;

// Plays the root folder pop-up animation ONCE per app open (not on subsequent back/forth visits)
let hasPlayedFirstOpenFolderPop = false;

const AARAMBH_EXACT_FOLDER_ORDER = [
  'next_chapter_talks',
  'marathon',
  'hindi',
  'english',
  'it_ai_doubt_test',
  'nt_test',
  'ai',
  'it',
  'science',
  'math',
  'sst',
  'sanskrit'
] as const;

const ABHAY_EXACT_FOLDER_ORDER = [
  'abhay_it',
  'abhay_ai',
  'abhay_english',
  'abhay_hindi',
  'abhay_math',
  'abhay_science',
  'abhay_sst'
] as const;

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
    folderDpOverrides,
    showToast
  } = useStudy();
  const { isLowEndDevice } = useMotionBlur();
  const isOldUi = false;
  const isSudharshanUi = false;

  const cardTransition = isLowEndDevice
    ? { duration: 0.14, ease: [0.2, 0, 0, 1] as const }
    : CARD_SPRING;
  const [internalView, setInternalView] = useState<BatchViewId>('root');
  const currentView = controlledView ?? internalView;
  const setCurrentView = (next: BatchViewId) => {
    setInternalView(next);
    onViewChange?.(next);
  };
  const [playInitialFolderPop] = useState<boolean>(() => !hasPlayedFirstOpenFolderPop);
  const [selectedCategory, setSelectedCategory] = useState<string>('All (Class 10th)');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [ntBatchTab, setNtBatchTab] = useState<'all' | 'my'>('all');
  const [enrolledNtBatches, setEnrolledNtBatches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('sapro_nt_enrolled_batches_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((id): id is string => typeof id === 'string');
        }
      }
    } catch {}
    return [];
  });

  const toggleEnrollNtBatch = (batchId: string, batchTitle: string) => {
    const isCurrentlyEnrolled = enrolledNtBatches.includes(batchId);
    const next = isCurrentlyEnrolled
      ? enrolledNtBatches.filter((id) => id !== batchId)
      : [...enrolledNtBatches, batchId];
    setEnrolledNtBatches(next);
    try {
      localStorage.setItem('sapro_nt_enrolled_batches_v1', JSON.stringify(next));
    } catch {}
    playSound(isCurrentlyEnrolled ? 'click' : 'success', soundEnabled);
    triggerHaptic(isCurrentlyEnrolled ? 'light' : 'medium', hapticsEnabled);
    showToast(
      isCurrentlyEnrolled
        ? `Removed "${batchTitle}" from My Batches.`
        : `Enrolled in "${batchTitle}"! Added to My Batches.`,
      isCurrentlyEnrolled ? 'info' : 'success'
    );
  };

  const getFolderPopMotion = (idx: number) => {
    const cappedIdx = Math.min(idx, 7);
    if (isLowEndDevice) {
      return {
        initial: { opacity: 0, scale: 0.86, y: 14 },
        animate: { opacity: 1, scale: 1, y: 0 },
        transition: { duration: 0.25, ease: FAST_EASE, delay: 0.03 + cappedIdx * 0.045 }
      };
    }
    return {
      initial: { opacity: 0, scale: 0.74, y: 26 },
      animate: { opacity: 1, scale: 1, y: 0 },
      transition: {
        type: 'spring' as const,
        stiffness: 430,
        damping: 17,
        mass: 0.7,
        delay: 0.04 + cappedIdx * 0.06
      }
    };
  };

  const getRootFolderPopMotion = (idx: number) => {
    if (!playInitialFolderPop) {
      return {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        transition: cardTransition
      };
    }
    return getFolderPopMotion(idx);
  };

  const rootStudyBatches = useMemo(() => {
    const builtIn = BASE_ROOT_STUDY_BATCHES.map((b) => {
      const overrideDp =
        folderDpOverrides[b.id] ||
        (b.id === 'mps' ? folderDpOverrides['mps_works'] : undefined);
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
      .filter((f) => {
        const idLow = (f.id || '').toLowerCase();
        return (
          f.kind === 'batch' &&
          (!f.parentId || f.parentId === 'root') &&
          idLow !== 'exclusive' &&
          !idLow.startsWith('exclusive_')
        );
      })
      .map((f) => {
        const dp = folderDpOverrides[f.id] || f.avatarUrl || EXTRA_BATCH_DPS.aarambh;
        return {
          id: f.id,
          title: f.title,
          image: dp,
          isVideo: Boolean(dp.endsWith('.mp4') || dp.endsWith('.webm'))
        };
      });

    return [...builtIn, ...customRootBatches];
  }, [customFolders, folderDpOverrides]);

  const effectiveBatchView: BatchViewId = useMemo(() => {
    if (currentView !== 'root') return currentView;
    if (!selectedSubjectId) return 'root';
    if (selectedSubjectId === 'mps_works' || selectedSubjectId === 'mps') return 'mps';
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

  useEffect(() => {
    if (!playInitialFolderPop || effectiveBatchView !== 'root') return;
    const timer = window.setTimeout(() => {
      hasPlayedFirstOpenFolderPop = true;
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [playInitialFolderPop, effectiveBatchView]);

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
      case 'aarambh': {
        const customAarambhDp = folderDpOverrides['aarambh'];
        const normalizedAarambhDp =
          customAarambhDp &&
          !customAarambhDp.includes('aarambh-batch') &&
          !customAarambhDp.includes('aarambh-2027-batch') &&
          !customAarambhDp.includes('/assets/aistudio/') &&
          !customAarambhDp.includes('ytimg.com')
            ? customAarambhDp
            : EXTRA_BATCH_DPS.aarambh;
        return {
          id: 'aarambh',
          title: '10TH AARAMBH BATCH 2.0',
          image: normalizedAarambhDp,
          isVideo: false
        };
      }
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
      case 'udaan_10': {
        const customUdaanDp = folderDpOverrides['udaan_10'];
        const normalizedUdaanDp =
          customUdaanDp &&
          !customUdaanDp.includes('udaan-10th-batch') &&
          !customUdaanDp.includes('/assets/aistudio/') &&
          !customUdaanDp.includes('ytimg.com')
            ? customUdaanDp
            : EXTRA_BATCH_DPS.udaan_10;
        return {
          id: 'udaan_10',
          title: '10TH UDAAN BATCH 2027',
          image: normalizedUdaanDp,
          isVideo: false
        };
      }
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
      default: {
        const customBatch = customFolders.find((f) => f.id === effectiveBatchView);
        if (customBatch) {
          const dp = folderDpOverrides[customBatch.id] || customBatch.avatarUrl || EXTRA_BATCH_DPS.aarambh;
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
        image: folderDpOverrides[f.id] || f.avatarUrl || EXTRA_BATCH_DPS.aarambh,
        languageTag: 'Hinglish',
        subtitleLine1: 'Complete Batch Lectures & Notes',
        subtitleLine2: 'Full Access • Watch Anytime'
      }));

    if (effectiveBatchView === 'next_toppers') {
      const aarambhOverride = folderDpOverrides['aarambh'];
      const aarambhImage =
        aarambhOverride &&
        !aarambhOverride.includes('aarambh-batch') &&
        !aarambhOverride.includes('aarambh-2027-batch') &&
        !aarambhOverride.includes('/assets/aistudio/') &&
        !aarambhOverride.includes('ytimg.com')
          ? aarambhOverride
          : EXTRA_BATCH_DPS.aarambh;

      const countBatchFolders = (parentBatchId: 'aarambh' | 'abhay_26', orderList: readonly string[]) => {
        const subjectIds = new Set(subjects.map((s) => s.id.toLowerCase()));
        const builtInIds = orderList.filter((id) => subjectIds.has(id.toLowerCase()));
        const builtInSet = new Set(builtInIds.map((id) => id.toLowerCase()));
        const extraCustomCount = customFolders.filter(
          (f) =>
            f.kind === 'subject' &&
            f.parentId === parentBatchId &&
            !builtInSet.has(f.id.toLowerCase()) &&
            !isSeparateScienceBranch(f.id) &&
            !isSeparateScienceBranch(f.title)
        ).length;
        return builtInIds.length + extraCustomCount;
      };

      const aarambhFolderCount = countBatchFolders('aarambh', AARAMBH_EXACT_FOLDER_ORDER);
      const abhayFolderCount = countBatchFolders('abhay_26', ABHAY_EXACT_FOLDER_ORDER);

      return [
        {
          id: 'aarambh',
          title: '10TH AARAMBH BATCH 2.0',
          image: aarambhImage,
          languageTag: 'Hinglish',
          subtitleLine1: `${aarambhFolderCount} Study Folders • Lectures & Notes`,
          subtitleLine2: 'Full Access • Watch Anytime'
        },
        {
          id: 'abhay_26',
          title: '10TH ABHAY BATCH 2027',
          image: folderDpOverrides['abhay_26'] || EXTRA_BATCH_DPS.abhay_26,
          languageTag: 'Hinglish',
          subtitleLine1: `${abhayFolderCount} Study Folders • Lectures & Notes`,
          subtitleLine2: 'Full Access • Watch Anytime'
        },
        ...customSubBatches
      ];
    }
    if (effectiveBatchView === 'pw') {
      const udaanOverride = folderDpOverrides['udaan_10'];
      const udaanImage =
        udaanOverride &&
        !udaanOverride.includes('udaan-10th-batch') &&
        !udaanOverride.includes('/assets/aistudio/') &&
        !udaanOverride.includes('ytimg.com')
          ? udaanOverride
          : EXTRA_BATCH_DPS.udaan_10;
      return [
        {
          id: 'udaan_10',
          title: '10TH UDAAN BATCH 2027',
          image: udaanImage,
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
  }, [effectiveBatchView, customFolders, folderDpOverrides, subjects]);

  const batchSubjectList = useMemo(() => {
    const customSubjectsForView = customFolders
      .filter(
        (f) =>
          f.kind === 'subject' &&
          f.parentId === effectiveBatchView &&
          !isSeparateScienceBranch(f.id) &&
          !isSeparateScienceBranch(f.title)
      )
      .map((f) => ({
        id: f.id,
        title: f.title,
        code: f.code || 'SUBJ',
        description: f.description || `${f.title} Directory`,
        avatarUrl: folderDpOverrides[f.id] || f.avatarUrl || EXTRA_BATCH_DPS.aarambh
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

    if (effectiveBatchView === 'aarambh') {
      const subjectById = new Map(subjects.map((s) => [s.id.toLowerCase(), s]));
      const builtIn = AARAMBH_EXACT_FOLDER_ORDER.map((id) => subjectById.get(id)).filter(
        (s): s is (typeof subjects)[number] => Boolean(s)
      );
      const existingIds = new Set(builtIn.map((s) => s.id.toLowerCase()));
      const nonDuplicateCustom = customSubjectsForView.filter(
        (c) => !existingIds.has(c.id.toLowerCase())
      );
      return [...builtIn, ...nonDuplicateCustom];
    }

    if (effectiveBatchView === 'abhay_26') {
      const subjectById = new Map(subjects.map((s) => [s.id.toLowerCase(), s]));
      const builtIn = ABHAY_EXACT_FOLDER_ORDER.map((id) => subjectById.get(id)).filter(
        (s): s is (typeof subjects)[number] => Boolean(s)
      );
      const existingIds = new Set(builtIn.map((s) => s.id.toLowerCase()));
      const nonDuplicateCustom = customSubjectsForView.filter(
        (c) => !existingIds.has(c.id.toLowerCase())
      );
      return [...builtIn, ...nonDuplicateCustom];
    }

    const builtInBatchCourses = subjects.filter((s) =>
      s.id.toLowerCase().startsWith(batchPrefix)
    );

    const existingIds = new Set(builtInBatchCourses.map((s) => s.id.toLowerCase()));
    const nonDuplicateCustom = customSubjectsForView.filter(
      (c) => !existingIds.has(c.id.toLowerCase())
    );

    return [...builtInBatchCourses, ...nonDuplicateCustom];
  }, [effectiveBatchView, subjects, customFolders, folderDpOverrides]);

  const isNextToppersView =
    effectiveBatchView === 'next_toppers' ||
    effectiveBatchView === 'aarambh' ||
    effectiveBatchView === 'abhay_26';

  const getNextToppersFolderStats = (subjectId: string) => {
    let lectures = 0;
    let docs = 0;
    for (const m of studyMaterials) {
      if (!doesMaterialBelongToSubject(m.subjectId, subjectId, customFolders)) continue;
      const primarySub = resolveMaterialPrimarySubFolderId(m);
      if (primarySub === 'lecture') {
        lectures += 1;
      } else {
        docs += 1;
      }
    }
    return { lectures, docs, total: lectures + docs };
  };

  const handleOpenBatch = (batch: BatchViewId) => {
    if (batch === 'root') return;
    if (batch === 'aarambh' || batch === 'abhay_26') {
      saveNavLevelScrollPosition('batch-next_toppers');
    } else if (batch === 'udaan_10' || batch === 'project_45') {
      saveNavLevelScrollPosition('batch-pw');
    } else {
      saveNavLevelScrollPosition('batch-root');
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
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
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
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    transition: { duration: 0.12, ease: GPU_VIEW_EASE }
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
      {subBatchFolders.map((sb, idx) => (
        <motion.div
          key={sb.id}
          {...getFolderPopMotion(idx)}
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
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100">
            <ProgressiveFolderImage
              src={sb.image}
              fallbackSrc={EXTRA_BATCH_DPS.aarambh}
              alt={sb.title}
              priority="high"
              className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-200 ease-out"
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
          {effectiveBatchView === 'root' ? (
            <motion.div
              key="old-root-view"
              {...gpuViewMotion}
              className="space-y-6"
            >
              {/* Clean Simple Hero */}
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, ease: GPU_VIEW_EASE }}
                className="flex flex-col items-center justify-center text-center pt-5 pb-2 space-y-2"
              >
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white text-balance">
                  Study Alpha Pro
                </h1>
                <p className="text-sm text-zinc-400 font-medium">
                  Choose a batch to start studying
                </p>
              </motion.div>

              {/* Simple Section Title */}
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-semibold text-zinc-300">
                  Study Batches
                </h2>
              </div>

              {/* Simple Solid Liquid Glass Batch Tiles */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-5">
                {rootStudyBatches.map((batch, idx) => (
                  <motion.div
                    key={batch.id}
                    {...getRootFolderPopMotion(idx)}
                    onClick={() => handleOpenBatch(batch.id)}
                    className="solid-liquid-glass-card group relative aspect-square w-full cursor-pointer rounded-[26px] sm:rounded-[28px] overflow-hidden flex flex-col justify-between p-2.5 sm:p-3"
                  >
                    <div className="relative flex-1 min-h-0 w-full rounded-[18px] sm:rounded-[20px] overflow-hidden bg-black/60 border border-white/[0.08]">
                      {batch.isVideo ? (
                        <MpsDpVideo
                          alt={batch.title}
                          className="w-full h-full object-cover object-center transition-transform duration-200 ease-out group-hover:scale-[1.03]"
                        />
                      ) : (
                        <ProgressiveFolderImage
                          src={batch.image}
                          fallbackSrc={EXTRA_BATCH_DPS.aarambh}
                          alt={batch.title}
                          priority="high"
                          className="w-full h-full object-cover object-center transition-transform duration-200 ease-out group-hover:scale-[1.03]"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                    </div>

                    <div className="pt-2.5 px-1 flex items-center justify-between gap-2 shrink-0">
                      <h3 className="text-sm sm:text-[15px] font-semibold text-zinc-100 group-hover:text-white transition-colors truncate">
                        {batch.title}
                      </h3>
                      <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/10 border border-white/15 group-hover:bg-white/20 text-zinc-100 flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5">
                        <ArrowRight className="w-3.5 h-3.5" />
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
                            <div className="flex isolate relative items-center gap-2">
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
                        {filteredSubjects.map((s, idx) => {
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
                              {...getFolderPopMotion(idx)}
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
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-16 md:pb-8 max-w-7xl mx-auto select-none">
      <div>
          {effectiveBatchView === 'root' ? (
            <motion.div
              key="root-view"
              {...gpuViewMotion}
              className="space-y-6"
            >
              {/* Simple Clean Light Solid Hero */}
              <div className="pt-4 sm:pt-6 pb-1 flex flex-col items-center text-center space-y-2.5">
                <div className="solid-liquid-glass-card w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-[22px] p-1.5 overflow-hidden">
                  <ProgressiveFolderImage
                    src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                    alt="Study Alpha Pro"
                    priority="high"
                    wrapperClassName="w-full h-full overflow-hidden rounded-[16px]"
                    className="w-full h-full object-cover rounded-[16px]"
                  />
                </div>

                <div className="space-y-1 max-w-xl">
                  <h1 className="text-2xl xs:text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
                    Study Alpha Pro
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-500 font-medium">
                    Study is the key to success
                  </p>
                </div>
              </div>

              {/* Real-Time Instagram Followers Live Box */}
              <InstagramLiveFollowersCard />

              {/* Clean Section Label */}
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm sm:text-base font-semibold tracking-tight text-slate-800">
                  Study Batches
                </h2>
              </div>

              {/* Clean Light Solid Batch Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-5">
                {rootStudyBatches.map((batch, idx) => (
                  <motion.div
                    key={batch.id}
                    {...getRootFolderPopMotion(idx)}
                    data-cursor-target="card"
                    onClick={() => handleOpenBatch(batch.id)}
                    className="solid-liquid-glass-card group relative aspect-square w-full rounded-[26px] sm:rounded-[28px] p-2.5 sm:p-3 flex flex-col justify-between cursor-pointer overflow-hidden"
                  >
                    <div className="relative flex-1 min-h-0 w-full rounded-[18px] sm:rounded-[20px] overflow-hidden flex items-center justify-center bg-slate-100 border border-slate-200/80">
                      {batch.isVideo ? (
                        <MpsDpVideo
                          alt={batch.title}
                          className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-200 ease-out"
                        />
                      ) : (
                        <ProgressiveFolderImage
                          src={batch.image}
                          fallbackSrc={EXTRA_BATCH_DPS.aarambh}
                          alt={batch.title}
                          priority="high"
                          className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-200 ease-out"
                        />
                      )}
                    </div>

                    <div className="pt-2.5 px-1 flex items-center justify-between gap-2 shrink-0">
                      <h3 className="text-sm sm:text-[15px] font-semibold tracking-tight text-slate-900 group-hover:text-blue-700 truncate transition-colors">
                        {batch.title}
                      </h3>
                      <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-slate-100 border border-slate-200 group-hover:bg-blue-50 group-hover:border-blue-200 text-slate-700 group-hover:text-blue-700 flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5">
                        <ArrowUpRight className="w-3.5 h-3.5" />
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
            >
              <SubjectMaterialsPage
                activeBatchId={effectiveBatchView}
                activeBatchTitle={activeParentBatchMeta?.title || null}
                onBack={handleBackFromSubject}
                onResetToBatches={handleResetToAllBatches}
                onOpenAdmin={onOpenAdmin}
              />
            </motion.div>
          ) : isNextToppersView ? (
            <motion.div
              key={`nt-neo-view-${effectiveBatchView}`}
              {...gpuViewMotion}
              className="nt-dotted-canvas rounded-[20px] sm:rounded-[28px] border-[2.5px] sm:border-[3px] border-[#111322] shadow-[4px_4px_0_#111322] sm:shadow-[6px_6px_0_#111322] p-3 sm:p-6 space-y-3.5 sm:space-y-5 text-[#111322] overflow-hidden"
            >
              {effectiveBatchView === 'next_toppers' ? (() => {
                const enrolledNtCount = subBatchFolders.filter((sb) =>
                  enrolledNtBatches.includes(sb.id)
                ).length;
                const visibleNtBatches = subBatchFolders.filter((sb) => {
                  if (ntBatchTab === 'my' && !enrolledNtBatches.includes(sb.id)) {
                    return false;
                  }
                  if (searchQuery.trim()) {
                    return sb.title.toLowerCase().includes(searchQuery.trim().toLowerCase());
                  }
                  return true;
                });

                return (
                <>
                  {/* Next Toppers Neo-Brutalist Top Bar — Strict Single-Row Horizontal */}
                  <div className="bg-white border-[2.5px] sm:border-[3px] border-[#111322] rounded-[16px] sm:rounded-[20px] px-2.5 py-2 sm:px-4 sm:py-3 shadow-[3px_3px_0_#111322] sm:shadow-[4px_4px_0_#111322] flex flex-nowrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={handleBackOneBatchLevel}
                        className="no-liquid inline-flex items-center justify-center gap-1 rounded-xl bg-[#FFD43B] hover:bg-[#FCC419] border-[2px] sm:border-[2.5px] border-[#111322] h-8 sm:h-9 px-2.5 sm:px-3 text-[11px] sm:text-xs font-black text-[#111322] shadow-[2px_2px_0_#111322] sm:shadow-[3px_3px_0_#111322] active:translate-x-[1.5px] active:translate-y-[1.5px] active:shadow-none transition-all cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        <ArrowLeft className="w-3.5 h-3.5 stroke-[2.8]" />
                        <span>Back</span>
                      </button>
                      <div className="flex items-center gap-1 text-[11px] sm:text-xs font-extrabold text-[#111322] min-w-0 overflow-hidden">
                        <button
                          type="button"
                          onClick={handleResetToAllBatches}
                          className="no-liquid hidden min-[370px]:inline text-[#4B5563] hover:text-[#7C3AED] transition-colors cursor-pointer shrink-0"
                        >
                          Batches
                        </button>
                        <ChevronRight className="hidden min-[370px]:inline w-3.5 h-3.5 text-[#111322] shrink-0" />
                        <span className="truncate font-black text-[#111322]">Next Toppers</span>
                      </div>
                    </div>
                    <span className="inline-flex items-center justify-center h-7 sm:h-8 px-2.5 sm:px-3 rounded-lg sm:rounded-xl bg-[#DDD6FE] border-[2px] border-[#111322] text-[11px] sm:text-xs font-black text-[#111322] shadow-[2px_2px_0_#111322] tabular-nums whitespace-nowrap shrink-0">
                      {visibleNtBatches.length} {visibleNtBatches.length === 1 ? 'Batch' : 'Batches'}
                    </span>
                  </div>

                  {/* Next Toppers Compact Hero + Segmented Tabs (All Batches / My Batches) & Search */}
                  <div className="bg-white border-[2.5px] sm:border-[3px] border-[#111322] rounded-[18px] sm:rounded-[22px] shadow-[4px_4px_0_#111322] sm:shadow-[5px_5px_0_#111322] overflow-hidden">
                    <div className="h-[5px] sm:h-[6px] w-full bg-gradient-to-r from-[#7C3AED] via-[#FF6B2C] to-[#FFD43B] border-b-[2.5px] sm:border-b-[3px] border-[#111322]" />
                    <div className="p-3 sm:p-5 space-y-3 sm:space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                        <div className="flex items-center justify-between sm:flex-col sm:items-start gap-2 min-w-0">
                          <h2 className="text-base min-[380px]:text-lg sm:text-2xl font-black tracking-tight text-[#111322] truncate sm:order-2">
                            Next Toppers Batches
                          </h2>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[#FFD43B] border-[2px] border-[#111322] text-[10px] sm:text-[11px] font-black uppercase tracking-wide text-[#111322] whitespace-nowrap shrink-0 sm:order-1">
                            10th • 2026-27
                          </span>
                        </div>

                        <div className="relative w-full sm:w-64 shrink-0">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#111322]" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search batches..."
                            className="w-full h-10 sm:h-11 rounded-xl bg-[#F5F3FF] focus:bg-white border-[2px] sm:border-[2.5px] border-[#111322] focus:border-[#7C3AED] focus:shadow-[3px_3px_0_#7C3AED] pl-9 pr-8 text-xs sm:text-sm font-bold text-[#111322] placeholder:text-[#6B7280] focus:outline-none transition-all"
                          />
                          {searchQuery && (
                            <button
                              type="button"
                              onClick={() => setSearchQuery('')}
                              aria-label="Clear search"
                              className="no-liquid absolute right-2.5 top-1/2 -translate-y-1/2 text-[#111322] hover:text-[#7C3AED] cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* StudyBeePro-Style All Batches / My Batches — Perfectly Balanced 2-Col Horizontal Row on Mobile */}
                      <div className="grid grid-cols-2 sm:inline-flex items-center gap-2 w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={() => {
                            setNtBatchTab('all');
                            playSound('click', soundEnabled);
                          }}
                          className={`no-liquid inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl h-10 sm:h-11 px-2.5 sm:px-4 text-xs sm:text-sm font-black border-[2px] sm:border-[2.5px] border-[#111322] transition-all cursor-pointer whitespace-nowrap ${
                            ntBatchTab === 'all'
                              ? 'bg-[#FFD43B] text-[#111322] shadow-[2.5px_2.5px_0_#111322] sm:shadow-[3px_3px_0_#111322]'
                              : 'bg-[#F5F3FF] text-[#374151] hover:bg-white'
                          }`}
                        >
                          <span className="truncate">All Batches</span>
                          <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-white border-[2px] border-[#111322] text-[10px] sm:text-[11px] font-black text-[#111322] tabular-nums shrink-0">
                            {subBatchFolders.length}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setNtBatchTab('my');
                            playSound('click', soundEnabled);
                          }}
                          className={`no-liquid inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl h-10 sm:h-11 px-2.5 sm:px-4 text-xs sm:text-sm font-black border-[2px] sm:border-[2.5px] border-[#111322] transition-all cursor-pointer whitespace-nowrap ${
                            ntBatchTab === 'my'
                              ? 'bg-[#34D399] text-[#111322] shadow-[2.5px_2.5px_0_#111322] sm:shadow-[3px_3px_0_#111322]'
                              : 'bg-[#F5F3FF] text-[#374151] hover:bg-white'
                          }`}
                        >
                          <BookmarkCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.6] shrink-0" />
                          <span className="truncate">My Batches</span>
                          <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-white border-[2px] border-[#111322] text-[10px] sm:text-[11px] font-black text-[#111322] tabular-nums shrink-0">
                            {enrolledNtCount}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Next Toppers Compact Batch Cards (or Empty State) */}
                  {visibleNtBatches.length === 0 ? (
                    <div className="bg-white border-[2.5px] sm:border-[3px] border-[#111322] rounded-[18px] sm:rounded-[22px] shadow-[4px_4px_0_#111322] sm:shadow-[5px_5px_0_#111322] p-6 sm:p-10 text-center space-y-3">
                      <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[#DDD6FE] border-[2.5px] border-[#111322] shadow-[3px_3px_0_#111322] flex items-center justify-center mx-auto">
                        <BookmarkPlus className="w-5 h-5 sm:w-6 sm:h-6 text-[#111322]" />
                      </div>
                      <h3 className="text-base sm:text-lg font-black text-[#111322]">
                        {ntBatchTab === 'my' && !searchQuery.trim()
                          ? 'No Enrolled Batches Yet'
                          : 'No Matching Batches'}
                      </h3>
                      <p className="text-xs sm:text-sm font-semibold text-[#4B5563] max-w-md mx-auto">
                        {ntBatchTab === 'my' && !searchQuery.trim()
                          ? 'Tap Enroll on any batch in All Batches to save it here inside My Batches.'
                          : 'Try clearing your search filter to view your available batches.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          if (ntBatchTab === 'my' && !searchQuery.trim()) {
                            setNtBatchTab('all');
                          } else {
                            setSearchQuery('');
                          }
                        }}
                        className="no-liquid inline-flex items-center justify-center gap-2 rounded-xl bg-[#FFD43B] hover:bg-[#FCC419] border-[2.5px] border-[#111322] shadow-[3px_3px_0_#111322] h-10 px-5 text-xs sm:text-sm font-black text-[#111322] cursor-pointer transition-all"
                      >
                        <span>
                          {ntBatchTab === 'my' && !searchQuery.trim()
                            ? 'Explore All Batches'
                            : 'Clear Search'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-5">
                      {visibleNtBatches.map((sb, idx) => {
                        const isAarambhCard = sb.id === 'aarambh';
                        const isEnrolled = enrolledNtBatches.includes(sb.id);
                        return (
                          <motion.div
                            key={sb.id}
                            {...getFolderPopMotion(idx)}
                            onClick={() => handleOpenBatch(sb.id)}
                            className="group bg-white border-[2.5px] sm:border-[3px] border-[#111322] rounded-[18px] sm:rounded-[20px] shadow-[4px_4px_0_#111322] sm:shadow-[5px_5px_0_#111322] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[6px_6px_0_#111322] transition-all duration-150 overflow-hidden cursor-pointer flex flex-col"
                          >
                            <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#F5F3FF] border-b-[2.5px] sm:border-b-[3px] border-[#111322]">
                              <ProgressiveFolderImage
                                src={sb.image}
                                fallbackSrc={EXTRA_BATCH_DPS.aarambh}
                                alt={sb.title}
                                priority="high"
                                className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-200 ease-out"
                              />
                              <span
                                className={`absolute top-2 left-2 sm:top-2.5 sm:left-2.5 z-10 px-2 py-0.5 rounded-lg border-[2px] border-[#111322] shadow-[2px_2px_0_#111322] text-[10px] font-black uppercase tracking-wide ${
                                  isAarambhCard
                                    ? 'bg-[#FF6B2C] text-white'
                                    : 'bg-[#FFD43B] text-[#111322]'
                                }`}
                              >
                                {isAarambhCard ? 'Trending' : '2027 Batch'}
                              </span>
                              {isEnrolled && (
                                <span className="absolute top-2 right-2 sm:top-2.5 sm:right-2.5 z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#34D399] border-[2px] border-[#111322] shadow-[2px_2px_0_#111322] text-[10px] font-black text-[#111322]">
                                  <Check className="w-3 h-3 stroke-[3]" />
                                  <span>Enrolled</span>
                                </span>
                              )}
                              <span className="absolute bottom-2 left-2 sm:bottom-2.5 sm:left-2.5 z-10 px-2 py-0.5 rounded-lg bg-white border-[2px] border-[#111322] shadow-[2px_2px_0_#111322] text-[#111322] text-[10px] font-black">
                                {sb.languageTag || 'Hinglish'}
                              </span>
                            </div>

                            <div className="p-3 sm:p-4 space-y-2.5 sm:space-y-3">
                              <div className="space-y-1">
                                <h3 className="text-[15px] sm:text-lg font-black tracking-tight uppercase text-[#111322] group-hover:text-[#7C3AED] transition-colors truncate">
                                  {sb.title}
                                </h3>
                                <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs font-bold text-[#4B5563]">
                                  <span className="truncate">
                                    {sb.subtitleLine1 || 'Complete Batch Lectures & Notes'}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-lg bg-[#D1FAE5] border-[2px] border-[#111322] text-[10px] font-black text-[#065F46] shrink-0 whitespace-nowrap">
                                    100% Free
                                  </span>
                                </div>
                              </div>

                              <div className="grid grid-cols-[1.3fr_1fr] sm:flex sm:items-center gap-2 sm:gap-2.5 pt-0.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenBatch(sb.id);
                                  }}
                                  className="no-liquid sm:flex-1 rounded-xl sm:rounded-[14px] h-10 sm:h-11 px-2.5 sm:px-4 text-xs sm:text-sm font-black uppercase tracking-wide text-white bg-gradient-to-r from-[#7C3AED] via-[#EC4899] to-[#FF6B2C] border-[2px] sm:border-[2.5px] border-[#111322] shadow-[2.5px_2.5px_0_#111322] sm:shadow-[3px_3px_0_#111322] active:translate-x-[1.5px] active:translate-y-[1.5px] active:shadow-none flex items-center justify-center gap-1.5 cursor-pointer transition-all whitespace-nowrap"
                                >
                                  <GraduationCap className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                                  <span>Study Now</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleEnrollNtBatch(sb.id, sb.title);
                                  }}
                                  className={`no-liquid sm:shrink-0 rounded-xl sm:rounded-[14px] h-10 sm:h-11 px-2.5 sm:px-4 text-xs sm:text-sm font-black border-[2px] sm:border-[2.5px] border-[#111322] shadow-[2.5px_2.5px_0_#111322] sm:shadow-[3px_3px_0_#111322] active:translate-x-[1.5px] active:translate-y-[1.5px] active:shadow-none inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                                    isEnrolled
                                      ? 'bg-[#FEE2E2] hover:bg-[#FECACA] text-[#991B1B]'
                                      : 'bg-white hover:bg-[#FFD43B] text-[#111322]'
                                  }`}
                                >
                                  {isEnrolled ? (
                                    <BookmarkCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                                  ) : (
                                    <BookmarkPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                                  )}
                                  <span>{isEnrolled ? 'Unenroll' : 'Enroll'}</span>
                                </button>
                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  )}
                </>
                );
              })() : (() => {
                const filteredNtSubjects = batchSubjectList.filter((s) =>
                  !searchQuery.trim()
                    ? true
                    : s.title.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
                      s.code.toLowerCase().includes(searchQuery.trim().toLowerCase())
                );
                return (
                <>
                  {/* Inside Aarambh 2.0 or Abhay 2027 — Clean Single-Row Mobile Top Bar */}
                  <div className="bg-white border-[2.5px] sm:border-[3px] border-[#111322] rounded-[16px] sm:rounded-[20px] px-2.5 py-2 sm:px-4 sm:py-3 shadow-[3px_3px_0_#111322] sm:shadow-[4px_4px_0_#111322] flex flex-nowrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 overflow-x-auto scrollbar-none whitespace-nowrap">
                      <button
                        type="button"
                        onClick={handleBackOneBatchLevel}
                        className="no-liquid inline-flex items-center justify-center gap-1 rounded-xl bg-[#FFD43B] hover:bg-[#FCC419] border-[2px] sm:border-[2.5px] border-[#111322] h-8 sm:h-9 px-2.5 sm:px-3 text-[11px] sm:text-xs font-black text-[#111322] shadow-[2px_2px_0_#111322] sm:shadow-[3px_3px_0_#111322] active:translate-x-[1.5px] active:translate-y-[1.5px] active:shadow-none transition-all cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        <ArrowLeft className="w-3.5 h-3.5 stroke-[2.8]" />
                        <span>Back</span>
                      </button>

                      <div className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-extrabold text-[#111322] min-w-0">
                        <button
                          type="button"
                          onClick={handleResetToAllBatches}
                          className="no-liquid hidden sm:inline text-[#4B5563] hover:text-[#7C3AED] cursor-pointer shrink-0"
                        >
                          Batches
                        </button>
                        <ChevronRight className="hidden sm:inline w-3.5 h-3.5 shrink-0" />
                        <button
                          type="button"
                          onClick={() => handleNavigateToParentBatch('next_toppers')}
                          className="no-liquid text-[#4B5563] hover:text-[#7C3AED] cursor-pointer shrink-0"
                        >
                          Next Toppers
                        </button>
                        <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                        <span className="font-black text-[#7C3AED] truncate">
                          {effectiveBatchView === 'aarambh' ? 'Aarambh 2.0' : 'Abhay 2027'}
                        </span>
                      </div>
                    </div>

                    <span className="inline-flex items-center justify-center h-7 sm:h-8 px-2.5 rounded-lg sm:rounded-xl bg-[#DDD6FE] border-[2px] border-[#111322] text-[11px] sm:text-xs font-black text-[#111322] shadow-[2px_2px_0_#111322] tabular-nums whitespace-nowrap shrink-0">
                      {searchQuery.trim()
                        ? `${filteredNtSubjects.length}/${batchSubjectList.length}`
                        : `${batchSubjectList.length} Folders`}
                    </span>
                  </div>

                  {/* Inside Aarambh 2.0 or Abhay 2027 — Compact Horizontal Hero Banner */}
                  <div className="bg-white border-[2.5px] sm:border-[3px] border-[#111322] rounded-[18px] sm:rounded-[22px] shadow-[4px_4px_0_#111322] sm:shadow-[5px_5px_0_#111322] overflow-hidden">
                    <div className="h-[5px] sm:h-[6px] w-full bg-gradient-to-r from-[#7C3AED] via-[#FF6B2C] to-[#FFD43B] border-b-[2.5px] sm:border-b-[3px] border-[#111322]" />
                    <div className="p-3 sm:p-5 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <h2 className="text-[15px] min-[380px]:text-base sm:text-2xl font-black tracking-tight uppercase text-[#111322] leading-snug truncate">
                          {activeParentBatchMeta?.title || 'Batch'}
                        </h2>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-lg bg-[#FEF3C7] border-[2px] border-[#111322] text-[10px] sm:text-xs font-black text-[#111322] whitespace-nowrap">
                            Class 10th
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-[#D1FAE5] border-[2px] border-[#111322] text-[10px] sm:text-xs font-black text-[#065F46] whitespace-nowrap">
                            100% Free
                          </span>
                        </div>
                      </div>

                      {activeParentBatchMeta?.image && (
                        <div className="w-20 sm:w-40 aspect-[16/9] rounded-xl sm:rounded-2xl border-[2px] sm:border-[3px] border-[#111322] shadow-[2.5px_2.5px_0_#111322] sm:shadow-[4px_4px_0_#111322] overflow-hidden bg-[#F5F3FF] shrink-0">
                          <ProgressiveFolderImage
                            src={activeParentBatchMeta.image}
                            fallbackSrc={EXTRA_BATCH_DPS.aarambh}
                            alt={activeParentBatchMeta.title}
                            priority="high"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Neo-Brutalist Folder Search Bar */}
                  <div className="relative">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#111322]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={`Search inside ${effectiveBatchView === 'aarambh' ? 'Aarambh 2.0' : 'Abhay 2027'}...`}
                      className="w-full h-10 sm:h-12 rounded-[14px] sm:rounded-2xl bg-white border-[2.5px] sm:border-[3px] border-[#111322] shadow-[3px_3px_0_#111322] sm:shadow-[4px_4px_0_#111322] focus:border-[#7C3AED] focus:shadow-[3px_3px_0_#7C3AED] pl-10 pr-9 text-xs sm:text-sm font-bold text-[#111322] placeholder:text-[#6B7280] focus:outline-none transition-all"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="no-liquid absolute right-3 top-1/2 -translate-y-1/2 text-[#111322] hover:text-[#7C3AED] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Compact Non-Elongated Landscape Folder Grid */}
                  {filteredNtSubjects.length === 0 ? (
                    <div className="bg-white border-[2.5px] sm:border-[3px] border-[#111322] rounded-[18px] sm:rounded-[20px] shadow-[4px_4px_0_#111322] p-6 sm:p-8 text-center space-y-2">
                      <Folder className="w-8 h-8 mx-auto text-[#7C3AED]" />
                      <h3 className="text-sm sm:text-base font-black text-[#111322]">No Matching Folders</h3>
                      <p className="text-xs font-semibold text-[#4B5563]">
                        Try clearing your search filter to see all batch folders.
                      </p>
                    </div>
                  ) : (
                    <div className="nt-folder-grid">
                      {filteredNtSubjects.map((s, idx) => {
                        const stats = getNextToppersFolderStats(s.id);
                        const customOverrideDp = folderDpOverrides[s.id];
                        const officialNtDp = NEXT_TOPPERS_SUBJECT_DPS[s.id.toLowerCase()];
                        const dpImage =
                          customOverrideDp || officialNtDp || s.avatarUrl || EXTRA_BATCH_DPS.aarambh;

                        const summaryLabel =
                          stats.total > 0
                            ? [
                                stats.lectures > 0
                                  ? `${stats.lectures} ${stats.lectures === 1 ? 'Lec' : 'Lecs'}`
                                  : null,
                                stats.docs > 0
                                  ? `${stats.docs} ${stats.docs === 1 ? 'PDF' : 'PDFs'}`
                                  : null
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            : 'Empty';

                        return (
                          <motion.div
                            key={s.id}
                            {...getFolderPopMotion(idx)}
                            data-cursor-target="card"
                            onClick={() => handleSelectSubject(s.id)}
                            className="group nt-folder-card p-1.5 sm:p-2.5 gap-1.5 sm:gap-2 cursor-pointer"
                          >
                            <div className="relative aspect-[16/9] w-full overflow-hidden rounded-[10px] sm:rounded-[12px] border-[2px] border-[#111322] bg-[#F5F3FF] shrink-0">
                              <ProgressiveFolderImage
                                src={dpImage}
                                fallbackSrc={EXTRA_BATCH_DPS.aarambh}
                                alt={s.title}
                                priority="high"
                                className="w-full h-full object-cover object-center group-hover:scale-[1.04] transition-transform duration-150"
                              />
                            </div>

                            <div className="pt-0.5 px-0.5 flex items-center justify-between gap-1.5 min-w-0">
                              <div className="min-w-0 flex-1">
                                <h4 className="text-xs sm:text-sm font-black text-[#111322] group-hover:text-[#7C3AED] transition-colors truncate leading-tight">
                                  {s.title}
                                </h4>
                                <p className="text-[10px] sm:text-[11px] font-bold text-[#4B5563] tabular-nums truncate mt-0.5">
                                  {summaryLabel}
                                </p>
                              </div>
                              <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-[#F5F3FF] group-hover:bg-[#FFD43B] border-[2px] border-[#111322] flex items-center justify-center shrink-0 transition-colors">
                                <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#111322] stroke-[2.8]" />
                              </span>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  )}
                </>
                );
              })()}
            </motion.div>
          ) : (
            <motion.div
              key={`batch-view-${effectiveBatchView}`}
              {...gpuViewMotion}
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
                            className={`inline-flex isolate relative items-center gap-1.5 p-1 rounded-full ${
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
                                      layoutDependency={selectedCategory}
                                      initial={false}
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
                        {filteredSubjects.map((s, idx) => {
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
                              {...getFolderPopMotion(idx)}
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
      </div>
    </div>
  );
};
