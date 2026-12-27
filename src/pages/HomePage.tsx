import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { EXTRA_BATCH_DPS, NEXT_TOPPERS_SUBJECT_DPS } from '../data/initialData';
import {
  doesMaterialBelongToSubject,
  isSeparateScienceBranch,
  isSeparateLanguageCourseFolder,
  resolveMaterialPrimarySubFolderId
} from '../utils/scienceConsolidation';
import {
  Folder,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Search,
  ChevronRight,
  User,
  Calendar,
  GraduationCap,
  X,
  BookmarkCheck,
  BookmarkPlus,
  Lock,
  SlidersHorizontal
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { ElasticScrollRow } from '../components/ElasticScrollRow';
import { ProgressiveFolderImage } from '../components/ProgressiveFolderImage';
import { SubjectFolderFadedDp } from '../components/FolderIcon';
import { MpsDpVideo } from '../components/MpsDpVideo';
import { InstagramLiveFollowersCard } from '../components/InstagramLiveFollowersCard';
import { useMotionBlur, emitCrispBlurTransition } from '../context/MotionBlurContext';
import { SubjectMaterialsPage } from './SubjectMaterialsPage';
import {
  NextToppersBatchCourseTabs,
  NextToppersCourseTab
} from '../components/NextToppersBatchCourseTabs';
import {
  saveNavLevelScrollPosition,
  restoreNavLevelScrollPosition
} from '../App';
import { DeviceAccessKeyModal } from '../components/DeviceAccessKeyModal';
import { AdminPinModal } from '../components/AdminPinModal';
import { isDeviceVerified } from '../utils/deviceKeyVerification';
import { LiquidTouchBatchCard } from '../components/LiquidTouchBatchCard';
import { DeviceProfileModal } from '../components/DeviceProfileModal';
import {
  isMissionJeetTarget,
  isMissionJeetUnlocked,
  unlockMissionJeetSession
} from '../utils/protectedAccess';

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
  'abhay_science',
  'abhay_math',
  'abhay_sst',
  'abhay_english',
  'abhay_hindi',
  'abhay_sanskrit',
  'abhay_it',
  'abhay_ai'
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
    pwKeyCodeRequired,
    customFolders,
    folderDpOverrides,
    showToast
  } = useStudy();
  const { isLowEndDevice } = useMotionBlur();
  const isOldUi = uiMode === 'old';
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
  const [ntCourseTab, setNtCourseTab] = useState<NextToppersCourseTab>('content');
  const [isPwKeyModalOpen, setIsPwKeyModalOpen] = useState<boolean>(false);
  const [pendingPwUnlockTarget, setPendingPwUnlockTarget] = useState<{
    id: BatchViewId;
    title: string;
  } | null>(null);
  const [missionJeetUnlocked, setMissionJeetUnlocked] = useState<boolean>(() =>
    isMissionJeetUnlocked()
  );
  const [isMissionJeetPinModalOpen, setIsMissionJeetPinModalOpen] = useState<boolean>(false);
  const [pendingMissionJeetTarget, setPendingMissionJeetTarget] = useState<{
    kind: 'batch' | 'subject';
    id: string;
    title: string;
  } | null>(null);
  const [devOptionVisible, setDevOptionVisible] = useState<boolean>(false);
  const [isDevProfileOpen, setIsDevProfileOpen] = useState<boolean>(false);
  const logoTapCountRef = useRef<number>(0);
  const logoTapResetRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (logoTapResetRef.current !== null) {
        window.clearTimeout(logoTapResetRef.current);
      }
    };
  }, []);

  const handleStudyAlphaLogoTap = () => {
    if (logoTapResetRef.current !== null) {
      window.clearTimeout(logoTapResetRef.current);
    }
    logoTapCountRef.current += 1;
    if (logoTapCountRef.current >= 7) {
      logoTapCountRef.current = 0;
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
      setDevOptionVisible(true);
      showToast('Dev. Option', 'info', { title: 'Unlocked', durationMs: 3200 });
      return;
    }
    logoTapResetRef.current = window.setTimeout(() => {
      logoTapCountRef.current = 0;
      logoTapResetRef.current = null;
    }, 3000);
  };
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
    const cappedIdx = Math.min(idx, 7);
    if (!playInitialFolderPop) {
      return {
        initial: { opacity: 0, scale: 0.96, y: 10 },
        animate: { opacity: 1, scale: 1, y: 0 },
        transition: {
          duration: 0.22,
          ease: FAST_EASE,
          delay: cappedIdx * 0.025
        }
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
          !idLow.startsWith('exclusive_') &&
          !isSeparateLanguageCourseFolder(f.id) &&
          !isSeparateLanguageCourseFolder(f.title)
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
    if (currentView === 'udaan_10') return 'pw';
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

    if (selectedSubjectId.startsWith('udaan_')) return 'pw';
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

  useEffect(() => {
    if (!pwKeyCodeRequired && isPwKeyModalOpen) {
      const target = pendingPwUnlockTarget;
      setIsPwKeyModalOpen(false);
      setPendingPwUnlockTarget(null);
      if (target?.id) {
        handleOpenBatch(target.id);
      }
    }
  }, [pwKeyCodeRequired, isPwKeyModalOpen, pendingPwUnlockTarget]);

  // Prevent cached navigation or direct state from opening Missionjeet without Admin Portal code
  useEffect(() => {
    if (isAdmin || missionJeetUnlocked) return;
    const isBlockedBatch =
      effectiveBatchView !== 'root' && isMissionJeetTarget(effectiveBatchView, customFolders);
    const isBlockedSubject =
      Boolean(selectedSubjectId) && isMissionJeetTarget(selectedSubjectId, customFolders);
    if (isBlockedBatch || isBlockedSubject) {
      setSelectedSubjectId(null);
      setSelectedSubFolderId(null);
      setCurrentView('root');
    }
  }, [isAdmin, missionJeetUnlocked, effectiveBatchView, selectedSubjectId, customFolders]);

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
      .filter(
        (f) =>
          f.kind === 'sub_batch' &&
          f.parentId === effectiveBatchView &&
          !isSeparateLanguageCourseFolder(f.id) &&
          !isSeparateLanguageCourseFolder(f.title)
      )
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
            !isSeparateScienceBranch(f.title) &&
            !isSeparateLanguageCourseFolder(f.id) &&
            !isSeparateLanguageCourseFolder(f.title)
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
          title: '10TH Abhay Batch 2027 (Without Brahmastra)',
          image: folderDpOverrides['abhay_26'] || EXTRA_BATCH_DPS.abhay_26,
          languageTag: 'Hinglish',
          subtitleLine1: `${abhayFolderCount} Subjects · Live & Recorded · Valid till 30 Apr 2027`,
          subtitleLine2: 'Without Brahmastra • Free Digital Access'
        },
        ...customSubBatches
      ];
    }
    if (effectiveBatchView === 'pw') {
      const pwCustomSubBatches = customSubBatches.filter(
        (f) => f.id.toLowerCase() !== 'udaan_10'
      );
      return [
        {
          id: 'project_45',
          title: 'PROJECT 45 CLASS 10TH 2027',
          image: folderDpOverrides['project_45'] || EXTRA_BATCH_DPS.project_45,
          languageTag: 'Hinglish',
          subtitleLine1: 'Complete Batch Lectures & Notes',
          subtitleLine2: 'Full Access • Watch Anytime'
        },
        ...pwCustomSubBatches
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
          !isSeparateScienceBranch(f.title) &&
          !isSeparateLanguageCourseFolder(f.id) &&
          !isSeparateLanguageCourseFolder(f.title)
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
    let tests = 0;
    const folderSet = new Set<string>();
    for (const m of studyMaterials) {
      if (!doesMaterialBelongToSubject(m.subjectId, subjectId, customFolders)) continue;
      const primarySub = resolveMaterialPrimarySubFolderId(m);
      if (primarySub) {
        folderSet.add(primarySub);
      }
      if (primarySub === 'lecture' || m.type === 'video') {
        lectures += 1;
      } else if (primarySub === 'online_mcq' || primarySub === 'qna' || primarySub === 'test' || m.type === 'link') {
        tests += 1;
      } else {
        docs += 1;
      }
    }
    return {
      folders: folderSet.size,
      lectures,
      docs,
      tests,
      total: lectures + docs + tests
    };
  };

  const proceedOpenBatch = (batch: BatchViewId) => {
    if (batch === 'root' || batch === 'udaan_10') return;
    if (batch === 'aarambh' || batch === 'abhay_26') {
      saveNavLevelScrollPosition('batch-next_toppers');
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
      setSearchQuery('');
      setSelectedCategory('All (Class 10th)');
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

  const handleOpenBatch = (batch: BatchViewId) => {
    if (batch === 'root' || batch === 'udaan_10') return;
    const matchedBatchMeta =
      rootStudyBatches.find((b) => b.id === batch) ||
      customFolders.find((f) => f.id === batch);
    if (
      !isAdmin &&
      !missionJeetUnlocked &&
      isMissionJeetTarget(batch, customFolders, matchedBatchMeta?.title)
    ) {
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      emitCrispBlurTransition('micro');
      setPendingMissionJeetTarget({
        kind: 'batch',
        id: batch,
        title: matchedBatchMeta?.title || 'Missionjeet Batch'
      });
      setIsMissionJeetPinModalOpen(true);
      return;
    }

    const isPwBatchTarget =
      batch === 'project_45' ||
      effectiveBatchView === 'pw' ||
      customFolders.some(
        (f) => f.id === batch && (f.parentId || '').trim().toLowerCase() === 'pw'
      );
    if (isPwBatchTarget && !isAdmin && pwKeyCodeRequired && !isDeviceVerified()) {
      const folderTitle =
        batch === 'project_45'
          ? 'PROJECT 45 CLASS 10TH 2027'
          : customFolders.find((f) => f.id === batch)?.title || 'Physics Wallah Batch';
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      emitCrispBlurTransition('micro');
      setPendingPwUnlockTarget({
        id: batch,
        title: `Physics Wallah · ${folderTitle}`
      });
      setIsPwKeyModalOpen(true);
      return;
    }
    proceedOpenBatch(batch);
  };

  const handleResetToAllBatches = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    emitCrispBlurTransition('crisp');
    setSearchQuery('');
    setSelectedCategory('All (Class 10th)');
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    setCurrentView('root');
    restoreNavLevelScrollPosition('batch-root', 0);
  };

  const handleNavigateToParentBatch = (parentId: BatchViewId) => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    emitCrispBlurTransition('crisp');
    setSearchQuery('');
    setSelectedCategory('All (Class 10th)');
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    setCurrentView(parentId);
    restoreNavLevelScrollPosition(`batch-${parentId}`, 0);
  };

  const handleBackOneBatchLevel = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    emitCrispBlurTransition('crisp');
    setSearchQuery('');
    setSelectedCategory('All (Class 10th)');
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
    emitCrispBlurTransition('crisp');
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    restoreNavLevelScrollPosition(`batch-${effectiveBatchView}`, 0);
  };

  const handleSelectSubject = (subjectId: string) => {
    const subjMeta =
      subjects.find((s) => s.id === subjectId) ||
      customFolders.find((f) => f.id === subjectId);
    if (
      !isAdmin &&
      !missionJeetUnlocked &&
      isMissionJeetTarget(subjectId, customFolders, subjMeta?.title)
    ) {
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      emitCrispBlurTransition('micro');
      setPendingMissionJeetTarget({
        kind: 'subject',
        id: subjectId,
        title: subjMeta?.title || 'Missionjeet Batch'
      });
      setIsMissionJeetPinModalOpen(true);
      return;
    }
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
            baseId === 'sanskrit'
          );
        if (selectedCategory === 'Social Science & IT')
          return baseId === 'sst' || baseId === 'it';
      }

      return true;
    });
  }, [batchSubjectList, searchQuery, effectiveBatchView, selectedCategory]);

  const gpuViewMotion = {};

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

  // Renders sub-batch cards (Aarambh 2.0, Abhay 2027, Project 45, etc.)
  const renderScreenshotStyledBatchCards = () => (
    <div
      className={
        subBatchFolders.length === 1
          ? 'grid grid-cols-1 gap-6 max-w-xl mx-auto'
          : 'grid grid-cols-1 md:grid-cols-2 gap-6 max-w-5xl mx-auto'
      }
    >
      {subBatchFolders.map((sb, idx) => {
        const cardClassName =
          'sapro-fast-pop-card solid-liquid-glass-card group relative rounded-[28px] overflow-hidden cursor-pointer flex flex-col justify-between';

        const ctaClassName = `no-liquid w-full rounded-[16px] py-3.5 px-4 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors active:scale-[0.98] ${
          isSudharshanUi
            ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 hover:brightness-105 text-[#09090B] shadow-[0_8px_20px_rgba(245,158,11,0.3)]'
            : 'bg-[#4353FF] hover:bg-[#3544E8] dark:bg-gradient-to-r dark:from-sky-500 dark:to-blue-600 dark:hover:brightness-105 text-white shadow-[0_8px_20px_rgba(67,83,255,0.28)]'
        }`;

        const cardBody = (
          <>
            {/* Top 16:9 Banner Media */}
            <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100 dark:bg-slate-900">
              <ProgressiveFolderImage
                src={sb.image}
                fallbackSrc={EXTRA_BATCH_DPS.aarambh}
                alt={sb.title}
                priority="high"
                wrapperClassName="absolute inset-0 w-full h-full overflow-hidden"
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
                  isSudharshanUi
                    ? 'text-white group-hover:text-amber-300'
                    : 'text-[#1E1B4B] dark:text-white dark:group-hover:text-sky-300'
                } transition-colors`}
              >
                {sb.title}
              </h3>

              <div className="space-y-2">
                <div
                  className={`flex items-center gap-2.5 text-xs sm:text-sm font-semibold ${
                    isSudharshanUi ? 'text-zinc-300' : 'text-[#5A657D] dark:text-slate-300'
                  }`}
                >
                  <User className="w-4 h-4 shrink-0 text-slate-400" />
                  <span>{sb.subtitleLine1 || 'Complete Batch Lectures & Notes'}</span>
                </div>
                <div
                  className={`flex items-center gap-2.5 text-xs sm:text-sm font-semibold ${
                    isSudharshanUi ? 'text-zinc-300' : 'text-[#5A657D] dark:text-slate-300'
                  }`}
                >
                  <Calendar className="w-4 h-4 shrink-0 text-slate-400" />
                  <span>{sb.subtitleLine2 || 'Full Access • Watch Anytime'}</span>
                </div>
              </div>

              {/* Dashed Divider + FREE Row */}
              <div
                className={`pt-3.5 border-t border-dashed flex items-center justify-between ${
                  isSudharshanUi
                    ? 'border-amber-500/20'
                    : 'border-slate-200 dark:border-white/15'
                }`}
              >
                <span
                  className={`text-xl sm:text-2xl font-black tracking-tight ${
                    isSudharshanUi
                      ? 'text-amber-400'
                      : 'text-[#16A34A] dark:text-emerald-400'
                  }`}
                >
                  FREE
                </span>
                <span
                  className={`px-3.5 py-1 rounded-full text-xs font-extrabold border ${
                    isSudharshanUi
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      : 'bg-[#ECFDF3] border-[#86EFAC] text-[#048A58] dark:bg-emerald-500/15 dark:border-emerald-400/35 dark:text-emerald-300'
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
                  className={ctaClassName}
                >
                  <GraduationCap className="w-4 h-4 shrink-0" />
                  <span>Study Now</span>
                </button>
              </div>
            </div>
          </>
        );

        return (
          <motion.div
            key={sb.id}
            {...getFolderPopMotion(idx)}
            onClick={() => handleOpenBatch(sb.id)}
            className={cardClassName}
          >
            {cardBody}
          </motion.div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-6 pb-16 md:pb-8 max-w-7xl mx-auto select-none">
      <div>
          {effectiveBatchView === 'root' ? (
            <motion.div
              key="root-view"
              {...gpuViewMotion}
              className="sapro-crisp-blur-in space-y-6 sm:space-y-7"
            >
              {/* Clean Minimal Hero */}
              <div className="pt-3 sm:pt-5 pb-1 flex flex-col items-center text-center space-y-2.5">
                <button
                  type="button"
                  onClick={handleStudyAlphaLogoTap}
                  aria-label="Study Alpha Pro"
                  className="no-liquid solid-liquid-glass-card w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-[22px] p-1.5 overflow-hidden cursor-pointer active:scale-95 transition-transform"
                >
                  <ProgressiveFolderImage
                    src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                    alt="Study Alpha Pro"
                    priority="high"
                    wrapperClassName="w-full h-full overflow-hidden rounded-[16px]"
                    className="w-full h-full object-cover rounded-[16px]"
                  />
                </button>

                {devOptionVisible && (
                  <button
                    type="button"
                    onClick={() => {
                      playSound('click', soundEnabled);
                      triggerHaptic('light', hapticsEnabled);
                      setIsDevProfileOpen(true);
                    }}
                    className="no-liquid inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold shadow-md hover:opacity-90 active:scale-95 cursor-pointer transition"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Dev. Option</span>
                  </button>
                )}

                <div className="space-y-1 max-w-xl">
                  <h1 className="text-2xl xs:text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white text-balance">
                    Study Alpha Pro
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium">
                    Study is the key to success
                  </p>
                </div>
              </div>

              {/* Real-Time Instagram & Telegram Live Box */}
              <InstagramLiveFollowersCard />

              {/* Clean Section Label */}
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  Study Batches
                </h2>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  {rootStudyBatches.length} Batches
                </span>
              </div>

              {/* Liquid Touch & Glass Batch Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-5">
                {rootStudyBatches.map((batch, idx) => {
                  const isLockedMissionJeet =
                    !isAdmin &&
                    !missionJeetUnlocked &&
                    isMissionJeetTarget(batch.id, customFolders, batch.title);
                  return (
                    <LiquidTouchBatchCard
                      key={batch.id}
                      batchId={batch.id}
                      motionProps={getRootFolderPopMotion(idx)}
                      onClick={() => handleOpenBatch(batch.id)}
                      className="aspect-square w-full rounded-[26px] sm:rounded-[28px] p-2.5 sm:p-3"
                    >
                      <div className="relative flex-1 min-h-0 w-full rounded-[18px] sm:rounded-[20px] overflow-hidden bg-white/70 dark:bg-slate-900/75 border border-white/80 dark:border-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                        {batch.isVideo ? (
                          <MpsDpVideo
                            alt={batch.title}
                            className="w-full h-full object-cover object-center group-hover:scale-[1.04] transition-transform duration-300 ease-out"
                          />
                        ) : (
                          <ProgressiveFolderImage
                            src={batch.image}
                            fallbackSrc={EXTRA_BATCH_DPS.aarambh}
                            alt={batch.title}
                            priority="high"
                            wrapperClassName="absolute inset-0 w-full h-full overflow-hidden"
                            className="w-full h-full object-cover object-center transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                          />
                        )}
                      </div>

                      <div className="pt-2.5 px-1 flex items-center justify-between gap-2 shrink-0">
                        <h3 className="text-sm sm:text-[15px] font-bold tracking-tight text-slate-900 dark:text-slate-100 group-hover:text-slate-950 dark:group-hover:text-white truncate transition-colors">
                          {batch.title}
                        </h3>
                        <span
                          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full border flex items-center justify-center shrink-0 transition-all shadow-sm ${
                            isLockedMissionJeet
                              ? 'bg-amber-500/15 border-amber-400/45 text-amber-600 dark:text-amber-300'
                              : 'bg-white/75 dark:bg-white/10 border-white/90 dark:border-white/15 group-hover:bg-white dark:group-hover:bg-white/20 text-slate-700 dark:text-slate-200 group-hover:text-slate-950 dark:group-hover:text-white group-hover:translate-x-0.5'
                          }`}
                          title={isLockedMissionJeet ? 'Admin code required to unlock' : undefined}
                        >
                          {isLockedMissionJeet ? (
                            <Lock className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          )}
                        </span>
                      </div>
                    </LiquidTouchBatchCard>
                  );
                })}
              </div>
            </motion.div>
          ) : selectedSubjectId ? (
            <motion.div
              key={`subject-view-${selectedSubjectId}`}
              {...gpuViewMotion}
              className="sapro-crisp-blur-in"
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
              key={`nt-portal-view-${effectiveBatchView}`}
              {...gpuViewMotion}
              className="sapro-crisp-blur-in relative min-h-[78vh] max-w-6xl mx-auto px-0.5 sm:px-2 text-[#0F172A] dark:text-slate-100"
            >
              <div className="relative z-10 space-y-4 sm:space-y-5 pb-10">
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
                  {/* Sticky Next Toppers Portal Header Bar */}
                  <div className="sticky top-0 sm:top-[max(0.5rem,env(safe-area-inset-top))] z-40 nt-web-bar -mx-3 sm:mx-0 rounded-none sm:rounded-2xl border-x-0 border-t-0 sm:border px-4 sm:px-5 py-2.5 flex flex-nowrap items-center justify-between gap-2 sm:gap-3">
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={handleResetToAllBatches}
                        className="no-liquid flex items-center gap-2.5 min-w-0 cursor-pointer"
                      >
                        <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-[12px] sm:rounded-xl overflow-hidden border border-[#D4EFE0] dark:border-white/15 bg-slate-900 shrink-0 shadow-xs">
                          <img
                            src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                            alt="StudyAlpha Pro"
                            loading="eager"
                            onError={(e) => {
                              const target = e.currentTarget;
                              if (target.dataset.fallbackApplied === '1') return;
                              target.dataset.fallbackApplied = '1';
                              target.src = '/pwa-192x192.png';
                            }}
                            className="w-full h-full object-cover"
                          />
                        </span>
                        <span className="text-[17px] sm:text-base font-extrabold text-[#0F172A] dark:text-white truncate tracking-tight">
                          StudyAlpha <span className="text-[#059669] dark:text-emerald-400">Pro</span>
                        </span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleBackOneBatchLevel}
                      className="no-liquid inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-[#E9FBF1] dark:bg-slate-800 dark:hover:bg-emerald-500/20 border border-[#BFEAD2] hover:border-[#10B981] dark:border-white/15 h-9 px-3.5 sm:px-4 text-[13px] font-semibold sm:font-bold text-[#059669] sm:text-[#0F172A] dark:text-white cursor-pointer transition-colors whitespace-nowrap shrink-0 shadow-[0_2px_8px_-3px_rgba(16,185,129,0.22)] sm:shadow-sm"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 text-[#059669] dark:text-emerald-400 shrink-0" />
                      <span>All Batches</span>
                    </button>
                  </div>

                  {/* Crisp Official Course Header + Search + Tabs */}
                  <div className="nt-web-panel rounded-[20px] sm:rounded-[22px] p-4 sm:p-6 space-y-3.5 sm:space-y-5">
                    <div className="flex flex-col md:flex-row md:items-end justify-between gap-3.5 sm:gap-4">
                      <div className="space-y-1 min-w-0">
                        <h2 className="text-[22px] sm:text-3xl font-extrabold sm:font-bold tracking-tight text-[#0F172A] dark:text-white text-balance">
                          Next <span className="text-[#059669] dark:text-emerald-400">Toppers</span>
                        </h2>
                        <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 max-w-xl leading-relaxed">
                          Organized lectures, crisp notes, DPPs, and timetables in one clean learning space.
                        </p>
                      </div>

                      <div className="relative w-full md:w-72 shrink-0">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#64748B] dark:text-slate-400 pointer-events-none" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search courses..."
                          className="nt-web-input w-full h-10 rounded-xl pl-10 pr-9 text-xs sm:text-sm font-medium text-[#0F172A] dark:text-white placeholder:text-[#94A3B8] dark:placeholder:text-slate-500 focus:outline-none transition-all"
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            aria-label="Clear search"
                            className="no-liquid absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Clean Segmented Switcher */}
                    <div className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 p-1 rounded-xl bg-[#F4F6F9] dark:bg-slate-900/90 border border-[#E2E8F0] dark:border-white/10 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => {
                          if (ntBatchTab !== 'all') emitCrispBlurTransition('micro');
                          setNtBatchTab('all');
                          playSound('click', soundEnabled);
                        }}
                        className={`no-liquid inline-flex items-center justify-center gap-2 rounded-lg h-9 px-3.5 sm:px-5 text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                          ntBatchTab === 'all'
                            ? 'bg-[#059669] text-white shadow-[0_6px_16px_-6px_rgba(5,166,107,0.55)]'
                            : 'text-[#64748B] hover:text-[#0F172A] hover:bg-white dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        <span className="truncate">All Courses</span>
                        <span className="text-xs font-semibold tabular-nums opacity-85">
                          ({subBatchFolders.length})
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (ntBatchTab !== 'my') emitCrispBlurTransition('micro');
                          setNtBatchTab('my');
                          playSound('click', soundEnabled);
                        }}
                        className={`no-liquid inline-flex items-center justify-center gap-2 rounded-lg h-9 px-3.5 sm:px-5 text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                          ntBatchTab === 'my'
                            ? 'bg-[#059669] text-white shadow-[0_6px_16px_-6px_rgba(5,166,107,0.55)]'
                            : 'text-[#64748B] hover:text-[#0F172A] hover:bg-white dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        <span className="truncate">My Courses</span>
                        <span className="text-xs font-semibold tabular-nums opacity-85">
                          ({enrolledNtCount})
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Crisp Next Toppers Course Cards */}
                  {visibleNtBatches.length === 0 ? (
                    <div
                      key={`nt-empty-${ntBatchTab}`}
                      className="sapro-subtab-blur-in nt-web-panel rounded-[20px] p-10 sm:p-14 text-center space-y-3"
                    >
                      <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                        {ntBatchTab === 'my' && !searchQuery.trim()
                          ? 'No Enrolled Courses Yet'
                          : 'No Courses Found'}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400">
                        {ntBatchTab === 'my' && !searchQuery.trim()
                          ? 'Save your favorite courses to find them quickly here.'
                          : 'Try another search phrase to see available batches.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          emitCrispBlurTransition('micro');
                          if (ntBatchTab === 'my' && !searchQuery.trim()) {
                            setNtBatchTab('all');
                          } else {
                            setSearchQuery('');
                          }
                        }}
                        className="no-liquid inline-flex items-center justify-center rounded-xl bg-[#059669] hover:bg-[#047857] h-10 px-5 text-xs sm:text-sm font-semibold text-white cursor-pointer transition-colors shadow-[0_8px_18px_-8px_rgba(5,166,107,0.5)]"
                      >
                        {ntBatchTab === 'my' && !searchQuery.trim()
                          ? 'Explore All Courses'
                          : 'Clear Search'}
                      </button>
                    </div>
                  ) : (
                    <div
                      key={`nt-grid-${ntBatchTab}`}
                      className="sapro-subtab-blur-in grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5"
                    >
                      {visibleNtBatches.map((sb, idx) => {
                        const isEnrolled = enrolledNtBatches.includes(sb.id);
                        return (
                          <motion.div
                            key={sb.id}
                            {...getFolderPopMotion(idx)}
                            onClick={() => handleOpenBatch(sb.id)}
                            className="nt-web-card nt-3d-card group rounded-[20px] overflow-hidden cursor-pointer flex flex-col"
                          >
                            {/* Pure Unobstructed 16:9 Official Batch Poster */}
                            <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#F1F5F9] dark:bg-slate-900 border-b border-[#E2E8F0] dark:border-white/10">
                              <ProgressiveFolderImage
                                src={sb.image}
                                fallbackSrc={EXTRA_BATCH_DPS.aarambh}
                                alt={sb.title}
                                priority="high"
                                wrapperClassName="absolute inset-0 w-full h-full overflow-hidden"
                                className="w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                              />
                            </div>

                            {/* Clean Course Title & Actions */}
                            <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                              <h3 className="text-base sm:text-[17px] font-bold tracking-tight text-[#0F172A] dark:text-white group-hover:text-[#059669] dark:group-hover:text-emerald-300 transition-colors leading-snug">
                                {sb.title}
                              </h3>

                              <div className="grid grid-cols-[1.35fr_1fr] sm:flex sm:items-center gap-2.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenBatch(sb.id);
                                  }}
                                  className="no-liquid sm:flex-1 rounded-xl h-10 px-4 text-xs sm:text-sm font-semibold text-white bg-[#059669] hover:bg-[#047857] active:scale-[0.98] flex items-center justify-center cursor-pointer transition-all whitespace-nowrap shadow-[0_8px_18px_-10px_rgba(5,166,107,0.55)]"
                                >
                                  <span>Begin Learning</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleEnrollNtBatch(sb.id, sb.title);
                                  }}
                                  className={`no-liquid sm:shrink-0 rounded-xl h-10 px-4 text-xs sm:text-sm font-semibold border active:scale-[0.98] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                                    isEnrolled
                                      ? 'bg-[#DCFCE7] border-[#34D399] text-[#047857] hover:bg-[#D5F2EB] dark:bg-emerald-500/15 dark:border-emerald-500/35 dark:text-emerald-300 dark:hover:bg-emerald-500/25'
                                      : 'bg-white hover:bg-[#F8FAFC] border-[#E2E8F0] text-[#475569] dark:bg-white/[0.06] dark:hover:bg-white/[0.12] dark:border-white/15 dark:text-slate-200'
                                  }`}
                                >
                                  {isEnrolled ? (
                                    <BookmarkCheck className="w-4 h-4 shrink-0" />
                                  ) : (
                                    <BookmarkPlus className="w-4 h-4 shrink-0" />
                                  )}
                                  <span>{isEnrolled ? 'Saved' : 'Save'}</span>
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
                let totalBatchLectures = 0;
                let totalBatchDocs = 0;
                for (const s of batchSubjectList) {
                  const st = getNextToppersFolderStats(s.id);
                  totalBatchLectures += st.lectures;
                  totalBatchDocs += st.docs;
                }

                const ntContentSlot = (
                  <>
                    {/* Optional Subject Search Bar (clean & compact) */}
                    {batchSubjectList.length > 4 && (
                      <div className="relative">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6B7280] dark:text-slate-400 pointer-events-none" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search subjects..."
                          className="nt-web-input w-full h-10 rounded-xl pl-10 pr-9 text-xs sm:text-sm font-medium text-[#111827] dark:text-white placeholder:text-[#9CA3AF] dark:placeholder:text-slate-500 focus:outline-none transition-all"
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            aria-label="Clear search"
                            className="no-liquid absolute right-3.5 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#111827] dark:text-slate-400 dark:hover:text-white cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}

                    {/* Single-Column Full-Width Subject Rows */}
                    {filteredNtSubjects.length === 0 ? (
                      <div className="nt-web-panel rounded-2xl p-8 text-center">
                        <p className="text-sm font-medium text-[#6B7280] dark:text-slate-400">
                          No subjects found
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5 sm:space-y-3">
                        {filteredNtSubjects.map((s, idx) => {
                          const stats = getNextToppersFolderStats(s.id);
                          const customOverrideDp = folderDpOverrides[s.id];
                          const officialNtDp = NEXT_TOPPERS_SUBJECT_DPS[s.id.toLowerCase()];
                          const dpImage =
                            customOverrideDp || officialNtDp || s.avatarUrl || EXTRA_BATCH_DPS.aarambh;

                          const statsSummary = `Folders: ${stats.folders}, PDFs: ${stats.docs}, Videos: ${stats.lectures}, Tests: ${stats.tests}`;

                          return (
                            <motion.div
                              key={s.id}
                              {...getFolderPopMotion(idx)}
                              data-cursor-target="card"
                              onClick={() => handleSelectSubject(s.id)}
                              className="nt-web-card group w-full rounded-[18px] sm:rounded-2xl px-3 py-2.5 sm:p-3.5 flex items-center gap-3 sm:gap-4 cursor-pointer"
                            >
                              <div className="relative w-[72px] h-[46px] sm:w-[114px] sm:h-auto sm:aspect-[3/2] overflow-hidden rounded-[12px] sm:rounded-xl border border-[#DCEEE4] dark:border-white/15 bg-[#0F172A] shrink-0 shadow-xs">
                                <ProgressiveFolderImage
                                  src={dpImage}
                                  fallbackSrc={EXTRA_BATCH_DPS.aarambh}
                                  alt={s.title}
                                  priority="high"
                                  wrapperClassName="absolute inset-0 w-full h-full overflow-hidden"
                                  className="w-full h-full object-cover object-center transition-transform duration-200 ease-out group-hover:scale-[1.04]"
                                />
                              </div>

                              <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-1">
                                <h4 className="text-[14.5px] sm:text-[16px] font-bold text-[#0F172A] dark:text-white group-hover:text-[#059669] dark:group-hover:text-emerald-300 transition-colors leading-snug line-clamp-2 sm:truncate">
                                  {s.title}
                                </h4>
                                <p className="text-[12px] sm:text-[12.5px] font-normal sm:font-medium text-[#64748B] dark:text-slate-400 leading-snug tabular-nums line-clamp-2 sm:truncate">
                                  {statsSummary}
                                </p>
                              </div>

                              <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] sm:rounded-xl bg-white dark:bg-[#131F30] border border-[#D4EFE0] dark:border-slate-700 text-[#059669] sm:text-[#10B981] dark:text-emerald-300 group-hover:bg-[#EAF8F0] dark:group-hover:bg-[#064E3B] group-hover:border-[#A7F3D0] dark:group-hover:border-[#34D399]/60 flex items-center justify-center shrink-0 transition-all group-hover:translate-x-0.5 shadow-[0_1px_4px_rgba(16,185,129,0.10)]">
                                <ChevronRight className="w-4 h-4 stroke-[2.2]" />
                              </span>
                            </motion.div>
                          );
                        })}
                      </div>
                    )}
                  </>
                );

                const courseFullTitle =
                  effectiveBatchView === 'aarambh'
                    ? '10TH Aarambh Batch 2.0'
                    : '10TH Abhay Batch 2027 (Without Brahmastra)';

                return (
                <>
                  {/* Minimal Sticky Top Header */}
                  <div className="sticky top-0 sm:top-[max(0.5rem,env(safe-area-inset-top))] z-40 nt-web-bar -mx-3 sm:mx-0 rounded-none sm:rounded-2xl border-x-0 border-t-0 sm:border px-4 sm:px-5 py-2.5 flex flex-nowrap items-center justify-between gap-2 sm:gap-3">
                    <button
                      type="button"
                      onClick={handleResetToAllBatches}
                      className="no-liquid flex items-center gap-2.5 sm:gap-3 min-w-0 cursor-pointer"
                    >
                      <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-[12px] sm:rounded-xl overflow-hidden border border-[#D4EFE0] dark:border-white/15 bg-slate-900 shrink-0 shadow-xs">
                        <img
                          src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                          alt="StudyAlpha Pro"
                          loading="eager"
                          onError={(e) => {
                            const target = e.currentTarget;
                            if (target.dataset.fallbackApplied === '1') return;
                            target.dataset.fallbackApplied = '1';
                            target.src = '/pwa-192x192.png';
                          }}
                          className="w-full h-full object-cover"
                        />
                      </span>
                      <span className="text-[17px] sm:text-base font-extrabold text-[#0F172A] dark:text-white truncate tracking-tight">
                        StudyAlpha <span className="text-[#059669] dark:text-emerald-400">Pro</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleBackOneBatchLevel}
                      className="no-liquid inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-[#E9FBF1] dark:bg-slate-800 dark:hover:bg-emerald-500/20 border border-[#BFEAD2] hover:border-[#10B981] dark:border-white/15 h-9 px-3.5 sm:px-4 text-[13px] font-semibold sm:font-bold text-[#059669] sm:text-[#0F172A] dark:text-white cursor-pointer transition-colors whitespace-nowrap shrink-0 shadow-[0_2px_8px_-3px_rgba(16,185,129,0.22)] sm:shadow-sm"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 text-[#059669] dark:text-emerald-400 shrink-0" />
                      <span>All Batches</span>
                    </button>
                  </div>

                  {/* Crisp White Course Header Box Card */}
                  <div className="nt-web-panel rounded-[22px] sm:rounded-2xl px-4 py-4 sm:px-6 sm:py-5 space-y-2.5 sm:space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 rounded-full sm:rounded-none bg-[#EEFBF3] sm:bg-transparent border border-[#C6EBD6] sm:border-0 px-3 py-1 sm:px-0 sm:py-0 text-[12px] sm:text-[13px] font-medium sm:font-semibold text-[#475569] sm:text-[#64748B] dark:text-slate-400">
                      <button
                        type="button"
                        onClick={handleBackOneBatchLevel}
                        className="no-liquid hover:text-[#059669] dark:hover:text-emerald-400 transition-colors cursor-pointer"
                      >
                        View Course
                      </button>
                      <ChevronRight className="w-3.5 h-3.5 opacity-60 shrink-0" />
                      <span className="font-semibold sm:font-bold text-[#059669] sm:text-[#0F172A] dark:text-slate-200">Details</span>
                    </div>
                    <h1 className="text-[21px] sm:text-[26px] font-extrabold text-[#0F172A] dark:text-white tracking-[-0.02em] sm:tracking-tight leading-[1.22] sm:leading-snug text-balance">
                      {courseFullTitle}
                    </h1>
                  </div>

                  {/* Boxed Sliding 4-Tab Bar (Overview · Time Table · Content · Live) */}
                  <NextToppersBatchCourseTabs
                    batchId={effectiveBatchView}
                    batchTitle={activeParentBatchMeta?.title || 'Batch'}
                    batchImage={activeParentBatchMeta?.image}
                    subjects={batchSubjectList}
                    totalLectures={totalBatchLectures}
                    totalDocs={totalBatchDocs}
                    activeTab={ntCourseTab}
                    onTabChange={(nextTab) => {
                      setNtCourseTab(nextTab);
                      playSound('click', soundEnabled);
                    }}
                    onSelectSubject={handleSelectSubject}
                    liveMaterials={[]}
                    contentSlot={ntContentSlot}
                  />
                </>
                );
              })()}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={`batch-view-${effectiveBatchView}`}
              {...gpuViewMotion}
              className="sapro-crisp-blur-in space-y-5"
            >
              {/* Breadcrumb Top Bar */}
              <div className="solid-liquid-glass-bar rounded-[24px] px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={handleBackOneBatchLevel}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 font-semibold transition-colors cursor-pointer shrink-0 whitespace-nowrap border ${
                      isSudharshanUi
                        ? 'bg-white/[0.08] border-amber-400/30 hover:border-amber-400/65 hover:bg-white/[0.14] text-white'
                        : 'bg-white/65 hover:bg-white/90 border-white/85 hover:border-sky-400/50 text-[#14171F] dark:bg-white/[0.08] dark:hover:bg-white/[0.15] dark:border-white/15 dark:hover:border-sky-400/50 dark:text-slate-100'
                    }`}
                  >
                    <ArrowLeft className={`w-3.5 h-3.5 ${isSudharshanUi ? 'text-amber-400' : 'text-sky-600 dark:text-sky-400'}`} />
                    <span>Back</span>
                  </button>
                  <span className={isSudharshanUi ? 'text-zinc-700' : 'text-slate-300 dark:text-slate-700'}>|</span>
                  <button
                    type="button"
                    onClick={handleResetToAllBatches}
                    className={`transition-colors cursor-pointer shrink-0 ${
                      isSudharshanUi
                        ? 'text-zinc-400 hover:text-amber-300'
                        : 'text-[#5A6275] hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-300'
                    }`}
                  >
                    Batches
                  </button>
                  {parentBreadcrumbInfo && (
                    <>
                      <ChevronRight className={`w-3.5 h-3.5 shrink-0 ${isSudharshanUi ? 'text-zinc-600' : 'text-[#5A6275] dark:text-slate-500'}`} />
                      <button
                        type="button"
                        onClick={() => handleNavigateToParentBatch(parentBreadcrumbInfo.parentId)}
                        className={`transition-colors cursor-pointer truncate ${
                          isSudharshanUi
                            ? 'text-zinc-400 hover:text-amber-300'
                            : 'text-[#5A6275] hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-300'
                        }`}
                      >
                        {parentBreadcrumbInfo.parentTitle}
                      </button>
                    </>
                  )}
                  <ChevronRight className={`w-3.5 h-3.5 shrink-0 ${isSudharshanUi ? 'text-zinc-600' : 'text-[#5A6275] dark:text-slate-500'}`} />
                  <span className={`font-semibold truncate ${isSudharshanUi ? 'text-white' : 'text-[#14171F] dark:text-white'}`}>
                    {activeParentBatchMeta?.title || 'Batch'}
                  </span>
                </div>
                <span className={`hidden xs:inline text-[11px] font-medium shrink-0 tabular-nums ${isSudharshanUi ? 'text-amber-300' : 'text-[#5A6275] dark:text-slate-400'}`}>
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
                    <div className="solid-liquid-glass-surface rounded-[22px] p-8 sm:p-10 text-center space-y-2.5">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center mx-auto border ${
                          isSudharshanUi
                            ? 'bg-amber-500/15 border-amber-500/35 text-amber-400'
                            : 'bg-sky-50 border-sky-200 text-[#1A73E8] dark:bg-sky-500/15 dark:border-sky-400/30 dark:text-sky-400'
                        }`}
                      >
                        <Folder className="w-5 h-5" />
                      </div>
                      <h3 className={`text-base font-bold ${isSudharshanUi ? 'text-white' : 'text-[#14171F] dark:text-white'}`}>
                        No Content Added Yet
                      </h3>
                    </div>
                  ) : (
                    <>
                      {/* Search Bar */}
                      <div className="relative pt-1">
                        <Search className={`absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 ${isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275] dark:text-slate-400'}`} />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={`Search ${activeParentBatchMeta?.title || 'Class 10th'} courses & subjects...`}
                          className={`w-full rounded-xl pl-11 pr-4 py-3 text-sm font-medium focus:outline-none transition ${
                            isSudharshanUi
                              ? 'bg-[#0E1015] border border-amber-500/25 text-white placeholder-zinc-500 focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20'
                              : 'liquid-acrylic-input text-[#14171F] dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:border-sky-400 focus:ring-2 focus:ring-sky-500/20'
                          }`}
                        />
                      </div>

                      {/* Category Filter Pills */}
                      {(effectiveBatchView === 'aarambh' ||
                        effectiveBatchView === 'udaan_10' ||
                        effectiveBatchView === 'project_45' ||
                        effectiveBatchView === 'abhay_26') && (
                        <ElasticScrollRow className="pb-1">
                          <div className="solid-liquid-glass-dock inline-flex isolate relative items-center gap-1.5 p-1 rounded-full">
                            {CATEGORY_TABS.map((cat) => {
                              const isActive = selectedCategory === cat;
                              return (
                                <button
                                  key={cat}
                                  type="button"
                                  onClick={() => {
                                    if (selectedCategory !== cat) {
                                      emitCrispBlurTransition('micro');
                                    }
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
                                      : 'text-[#5A6275] hover:text-[#14171F] dark:text-slate-300 dark:hover:text-white font-semibold'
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
                      <div key={`clean-subj-grid-${selectedCategory}`} className="sapro-folder-grid sapro-subtab-blur-in">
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
                              className="solid-liquid-glass-card group sapro-portrait-folder coloros-folder-card relative p-2.5 sm:p-3.5 cursor-pointer overflow-visible"
                            >
                              <div
                                className={`sapro-portrait-folder-media relative z-10 flex items-center justify-center border ${
                                  isSudharshanUi
                                    ? 'bg-[#13161E] border-white/10'
                                    : 'bg-slate-200 dark:bg-slate-900 border-black/[0.06] dark:border-white/10'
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
                                    darkSurface={isOldUi || isSudharshanUi}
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
                                    wrapperClassName="absolute inset-0 w-full h-full overflow-hidden"
                                    className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-100"
                                  />
                                )}
                              </div>

                              <div className="relative z-10 min-w-0 w-full pt-3 pb-0.5 px-0.5">
                                <h4
                                  className={`text-xs sm:text-sm md:text-[15px] font-bold transition-colors truncate tracking-tight ${
                                    isSudharshanUi
                                      ? 'text-white group-hover:text-amber-300'
                                      : 'text-[#14171F] dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-400'
                                  }`}
                                >
                                  {s.title}
                                </h4>
                                <div
                                  className={`flex items-center justify-between text-[11px] font-medium mt-1 ${
                                    isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275] dark:text-slate-400'
                                  }`}
                                >
                                  <span>Open Folder</span>
                                  <ArrowRight
                                    className={`w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform ${
                                      isSudharshanUi ? 'text-amber-400' : 'text-sky-600 dark:text-sky-400'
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

      {!isAdmin && (
        <>
          <DeviceAccessKeyModal
            isOpen={isPwKeyModalOpen}
            onClose={() => {
              setIsPwKeyModalOpen(false);
              setPendingPwUnlockTarget(null);
            }}
            onSuccess={() => {
              const target = pendingPwUnlockTarget;
              setIsPwKeyModalOpen(false);
              setPendingPwUnlockTarget(null);
              if (target?.id) {
                showToast('Keycode verified! Unlocking batch...', 'success');
                const batchId = target.id;
                openFolderWithLoading(() => {
                  setSearchQuery('');
                  setSelectedCategory('All (Class 10th)');
                  setCurrentView(batchId);
                  setSelectedSubjectId(null);
                  setSelectedSubFolderId(null);
                  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                });
              }
            }}
            targetTitle={pendingPwUnlockTarget?.title}
          />

          <AdminPinModal
            isOpen={isMissionJeetPinModalOpen}
            onClose={() => {
              setIsMissionJeetPinModalOpen(false);
              setPendingMissionJeetTarget(null);
            }}
            onSuccess={() => {
              const target = pendingMissionJeetTarget;
              unlockMissionJeetSession();
              setMissionJeetUnlocked(true);
              setIsMissionJeetPinModalOpen(false);
              setPendingMissionJeetTarget(null);
              showToast(`${target?.title || 'Missionjeet Batch'} unlocked!`, 'success');
              if (target?.kind === 'subject') {
                saveNavLevelScrollPosition(`batch-${effectiveBatchView}`);
                openFolderWithLoading(() => {
                  onSelectSubject(target.id);
                });
              } else if (target?.id) {
                proceedOpenBatch(target.id);
              }
            }}
            title={pendingMissionJeetTarget?.title || 'Missionjeet Batch Locked'}
            subtitle="Enter Admin Portal keycode to unlock Missionjeet batch"
            verifyOnly={true}
            soundEnabled={soundEnabled}
            hapticsEnabled={hapticsEnabled}
            showToast={showToast}
          />
        </>
      )}

      <DeviceProfileModal
        isOpen={isDevProfileOpen}
        onClose={() => setIsDevProfileOpen(false)}
      />
    </div>
  );
};
