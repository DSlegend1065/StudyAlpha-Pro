import React, { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import {
  Folder,
  ArrowLeft,
  ArrowRight,
  Search,
  ChevronRight,
  Play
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
import { MpsDpVideo } from '../components/MpsDpVideo';
import { useMotionBlur } from '../context/MotionBlurContext';
import { analyzeLinkAgainstMaterials } from '../utils/linkIntelligence';
import { DuplicateLinkAlertBanner } from '../components/DuplicateLinkAlertBanner';
import { openStudyMaterialMeme } from '../components/StudyMaterialMemeWidget';

interface HomePageProps {
  onSelectSubject: (subjectId: string) => void;
  onOpenAdmin: () => void;
  currentView?: 'root' | 'aarambh' | 'mps' | 'exclusive';
  onViewChange?: (view: 'root' | 'aarambh' | 'mps' | 'exclusive') => void;
}

const CATEGORY_TABS = [
  'All (Class 10th)',
  'Marathon',
  'Science',
  'Mathematics',
  'Languages',
  'Social Science & IT'
];

const CARD_SPRING = { type: 'spring' as const, stiffness: 620, damping: 36, mass: 0.52 };

export const HomePage: React.FC<HomePageProps> = ({
  onSelectSubject,
  currentView: controlledView,
  onViewChange
}) => {
  const {
    subjects,
    subFolders,
    studyMaterials,
    soundEnabled,
    hapticsEnabled,
    openFolderWithLoading,
    uiMode,
    isAdmin
  } = useStudy();
  const { isLowEndDevice } = useMotionBlur();
  const isOldUi = uiMode === 'old';
  const cardTransition = isLowEndDevice
    ? { duration: 0.14, ease: [0.2, 0, 0, 1] as const }
    : CARD_SPRING;
  const [internalView, setInternalView] = useState<'root' | 'aarambh' | 'mps' | 'exclusive'>('root');
  const currentView = controlledView ?? internalView;
  const setCurrentView = (next: 'root' | 'aarambh' | 'mps' | 'exclusive') => {
    setInternalView(next);
    onViewChange?.(next);
  };
  const [selectedCategory, setSelectedCategory] = useState<string>('All (Class 10th)');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isExclusiveSecretModalOpen, setIsExclusiveSecretModalOpen] = useState<boolean>(false);
  const [isExclusiveMaintenanceOpen, setIsExclusiveMaintenanceOpen] = useState<boolean>(false);

  const handleOpenBatch = (batch: 'aarambh' | 'mps' | 'exclusive') => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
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
        onSelectSubject('exclusive_content');
      });
      return;
    }
    openFolderWithLoading(() => {
      if (batch === 'mps') {
        onSelectSubject('mps_works');
      } else {
        setCurrentView('aarambh');
      }
    });
  };

  const handleSelectSubject = (subjectId: string) => {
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
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    openFolderWithLoading(() => {
      onSelectSubject(subjectId);
    });
  };

  const pastedLinkAnalysis = useMemo(
    () =>
      analyzeLinkAgainstMaterials(searchQuery, studyMaterials, subjects, subFolders, {
        includeExclusive: isAdmin || isExclusiveContentUnlocked()
      }),
    [searchQuery, studyMaterials, subjects, subFolders, isAdmin]
  );

  const filteredSubjects = subjects.filter((s) => {
    if (currentView === 'aarambh' && (s.id === 'mps_works' || s.id.startsWith('exclusive_'))) return false;
    if (currentView === 'mps' && s.id !== 'mps_works') return false;
    if (currentView === 'exclusive' && !s.id.startsWith('exclusive_')) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match =
        s.title.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q);
      if (!match) return false;
    }

    if (currentView === 'aarambh') {
      if (selectedCategory === 'All (Class 10th)') return true;
      if (selectedCategory === 'Marathon') return s.id === 'marathon';
      if (selectedCategory === 'Science')
        return s.id === 'physics' || s.id === 'chemistry' || s.id === 'biology';
      if (selectedCategory === 'Mathematics') return s.id === 'math';
      if (selectedCategory === 'Languages')
        return s.id === 'english' || s.id === 'hindi';
      if (selectedCategory === 'Social Science & IT')
        return s.id === 'sst' || s.id === 'it';
    }

    return true;
  });

  const aarambhSubjectsCount = subjects.filter(
    (s) => s.id !== 'mps_works' && !s.id.startsWith('exclusive_')
  ).length;

  if (isOldUi) {
    return (
      <div className="space-y-7 pb-16 md:pb-8 max-w-7xl mx-auto select-none font-sans">
        {currentView === 'root' ? (
          <div className="space-y-8">
            {/* StudyPanda NextToppers Centered Glowing Emerald Hero */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="relative flex flex-col items-center justify-center text-center pt-4 pb-2 sm:pt-6 sm:pb-4 overflow-visible"
            >
              <div
                aria-hidden="true"
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[260px] sm:w-[340px] h-[80px] bg-emerald-500/15 blur-[52px] rounded-full pointer-events-none"
              />

              <span className="relative z-10 inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-zinc-900 border border-emerald-500/30 text-emerald-400 text-[10px] sm:text-xs font-bold uppercase tracking-widest mb-3 shadow-[0_0_15px_rgba(16,185,129,0.18)]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>2026–27 Batch · 100% Free Access</span>
              </span>

              <h1 className="relative z-10 text-3xl sm:text-5xl font-black tracking-tighter text-center leading-none">
                <span className="text-transparent bg-clip-text bg-gradient-to-b from-white to-zinc-400">
                  STUDY ALPHA{' '}
                </span>
                <span className="text-transparent bg-clip-text bg-gradient-to-br from-emerald-300 to-emerald-600 drop-shadow-[0_0_20px_rgba(16,185,129,0.5)]">
                  PRO
                </span>
              </h1>

              <p className="relative z-10 mt-3 text-xs sm:text-sm text-zinc-400 max-w-xl leading-relaxed font-medium">
                Class 10th CBSE &amp; MPS Portal — Direct HD video lectures, PDF study notes, DPPs, Q&amp;A banks, and sample papers.
              </p>
            </motion.div>

            {/* Study Batches Section Header */}
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-zinc-900 border border-emerald-500/30 text-emerald-400 shadow-[0_0_14px_rgba(16,185,129,0.15)]">
                  <Folder className="w-4 h-4" />
                </div>
                <h2 className="text-base sm:text-lg font-black tracking-tight text-white uppercase">
                  Study Batches
                </h2>
              </div>
              <span className="hidden sm:inline text-xs font-bold uppercase tracking-wider text-zinc-500">
                Select a batch to study
              </span>
            </div>

            {/* Study Batches Grid — StudyPanda Obsidian & Emerald Cards */}
            <div className="sapro-batch-grid">
              {/* Aarambh Batch 2.0 */}
              <motion.div
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.28, delay: 0.03, ease: [0.16, 1, 0.36, 1] }}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => handleOpenBatch('aarambh')}
                className="group old-ui-card-sheen relative flex flex-col justify-between h-full min-w-0 cursor-pointer bg-[#111111] border border-zinc-800/80 rounded-[18px] sm:rounded-[22px] overflow-hidden transition-all duration-200 hover:border-emerald-500/50 hover:shadow-[0_10px_30px_rgba(16,185,129,0.14)]"
              >
                <div>
                  <div className="relative aspect-video w-full overflow-hidden bg-black border-b border-zinc-800/70">
                    <ProgressiveFolderImage
                      src="/aarambh-batch.jpeg"
                      fallbackSrc="/aarambh-batch.jpeg"
                      alt="Aarambh Batch 2.0"
                      priority="high"
                      className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center pointer-events-none">
                      <div className="w-11 h-11 sm:w-12 sm:h-12 bg-emerald-500 rounded-full flex items-center justify-center text-black shadow-[0_0_24px_rgba(16,185,129,0.55)]">
                        <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-black text-black ml-0.5" />
                      </div>
                    </div>
                  </div>
                  <div className="p-4 pb-2 sm:p-5 sm:pb-3">
                    <span className="inline-block text-[10px] font-black uppercase tracking-widest text-emerald-400/90 mb-1">
                      {aarambhSubjectsCount} Subjects · 2026–27
                    </span>
                    <h3 className="text-base sm:text-lg font-bold text-white group-hover:text-emerald-400 transition-colors line-clamp-2 leading-snug">
                      Aarambh Batch 2.0
                    </h3>
                    <p className="text-xs text-zinc-400 line-clamp-1 mt-1">
                      CBSE Board 2026–27 Complete Preparation
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 px-4 pb-4 pt-3 sm:px-5 sm:pb-5 mt-2 border-t border-zinc-800/70">
                  <div className="flex flex-col min-w-0">
                    <span className="text-[8px] sm:text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-0.5">
                      Access
                    </span>
                    <span className="text-[14px] sm:text-lg font-black text-emerald-400 uppercase tracking-widest leading-none drop-shadow-[0_0_10px_rgba(52,211,153,0.6)] truncate">
                      Free
                    </span>
                  </div>
                  <span className="flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 sm:px-4 sm:py-2.5 bg-emerald-500 group-hover:bg-emerald-400 text-black rounded-lg sm:rounded-xl font-bold text-[11px] sm:text-xs uppercase tracking-wide transition-colors shadow-[0_4px_12px_rgba(16,185,129,0.22)] shrink-0">
                    <span>Study</span>
                    <ArrowRight className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                </div>
              </motion.div>

              {/* MPS Works */}
              <motion.div
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.28, delay: 0.08, ease: [0.16, 1, 0.36, 1] }}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => handleOpenBatch('mps')}
                className="group old-ui-card-sheen relative flex flex-col justify-between h-full min-w-0 cursor-pointer bg-[#111111] border border-zinc-800/80 rounded-[18px] sm:rounded-[22px] overflow-hidden transition-all duration-200 hover:border-emerald-500/50 hover:shadow-[0_10px_30px_rgba(16,185,129,0.14)]"
              >
                <div>
                  <div className="relative aspect-video w-full overflow-hidden bg-black border-b border-zinc-800/70">
                    <MpsDpVideo
                      alt="MPS Works"
                      className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center pointer-events-none">
                      <div className="w-11 h-11 sm:w-12 sm:h-12 bg-emerald-500 rounded-full flex items-center justify-center text-black shadow-[0_0_24px_rgba(16,185,129,0.55)]">
                        <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-black text-black ml-0.5" />
                      </div>
                    </div>
                  </div>
                  <div className="p-4 pb-2 sm:p-5 sm:pb-3">
                    <span className="inline-block text-[10px] font-black uppercase tracking-widest text-emerald-400/90 mb-1">
                      4 Folders · Lectures &amp; Notes
                    </span>
                    <h3 className="text-base sm:text-lg font-bold text-white group-hover:text-emerald-400 transition-colors line-clamp-2 leading-snug">
                      MPS Works
                    </h3>
                    <p className="text-xs text-zinc-400 line-clamp-1 mt-1">
                      Lectures, Notes, Q&amp;A and Sample Papers
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 px-4 pb-4 pt-3 sm:px-5 sm:pb-5 mt-2 border-t border-zinc-800/70">
                  <div className="flex flex-col min-w-0">
                    <span className="text-[8px] sm:text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-0.5">
                      Access
                    </span>
                    <span className="text-[14px] sm:text-lg font-black text-emerald-400 uppercase tracking-widest leading-none drop-shadow-[0_0_10px_rgba(52,211,153,0.6)] truncate">
                      Free
                    </span>
                  </div>
                  <span className="flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 sm:px-4 sm:py-2.5 bg-emerald-500 group-hover:bg-emerald-400 text-black rounded-lg sm:rounded-xl font-bold text-[11px] sm:text-xs uppercase tracking-wide transition-colors shadow-[0_4px_12px_rgba(16,185,129,0.22)] shrink-0">
                    <span>Study</span>
                    <ArrowRight className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                </div>
              </motion.div>

              {/* Exclusive Content (Code Required) */}
              <motion.div
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.28, delay: 0.13, ease: [0.16, 1, 0.36, 1] }}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => handleOpenBatch('exclusive')}
                className="group old-ui-card-sheen relative flex flex-col justify-between h-full min-w-0 cursor-pointer bg-[#111111] border border-zinc-800/80 rounded-[18px] sm:rounded-[22px] overflow-hidden transition-all duration-200 hover:border-emerald-500/50 hover:shadow-[0_10px_30px_rgba(16,185,129,0.14)]"
              >
                <div>
                  <div className="relative aspect-video w-full overflow-hidden bg-black border-b border-zinc-800/70">
                    <ProgressiveFolderImage
                      src={subjects.find((s) => s.id === 'exclusive_content')?.avatarUrl || '/exclusive-content-dp.jpg'}
                      fallbackSrc="/exclusive-content-dp.jpg"
                      alt="Exclusive Content"
                      priority="high"
                      className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center pointer-events-none">
                      <div className="w-11 h-11 sm:w-12 sm:h-12 bg-emerald-500 rounded-full flex items-center justify-center text-black shadow-[0_0_24px_rgba(16,185,129,0.55)]">
                        <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-black text-black ml-0.5" />
                      </div>
                    </div>
                  </div>
                  <div className="p-4 pb-2 sm:p-5 sm:pb-3">
                    <span className="inline-block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1">
                      {EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED ? 'Under Maintenance' : 'Protected Vault'}
                    </span>
                    <h3 className="text-base sm:text-lg font-bold text-white group-hover:text-emerald-400 transition-colors line-clamp-2 leading-snug">
                      Exclusive Content
                    </h3>
                    <p className="text-xs text-zinc-400 line-clamp-1 mt-1">
                      Videos, Documents &amp; Photos Vault
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 px-4 pb-4 pt-3 sm:px-5 sm:pb-5 mt-2 border-t border-zinc-800/70">
                  <div className="flex flex-col min-w-0">
                    <span className="text-[8px] sm:text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-0.5">
                      Vault
                    </span>
                    <span className="text-[12px] sm:text-sm font-black text-emerald-400 uppercase tracking-wider leading-none truncate">
                      {EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED ? 'Maintenance' : 'Code Locked'}
                    </span>
                  </div>
                  <span className="flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 sm:px-4 sm:py-2.5 bg-zinc-900 border border-emerald-500/35 group-hover:bg-emerald-500 group-hover:text-black text-emerald-400 rounded-lg sm:rounded-xl font-bold text-[11px] sm:text-xs uppercase tracking-wide transition-all shrink-0">
                    <span>{EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED ? 'Notice' : 'Open'}</span>
                    <ArrowRight className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                </div>
              </motion.div>

              {/* Study Material 🌚 Main Folder */}
              <motion.div
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.28, delay: 0.18, ease: [0.16, 1, 0.36, 1] }}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.985 }}
                data-meme-widget="true"
                onClick={() => openStudyMaterialMeme()}
                className="group old-ui-card-sheen relative flex flex-col justify-between h-full min-w-0 cursor-pointer bg-[#111111] border border-zinc-800/80 rounded-[18px] sm:rounded-[22px] overflow-hidden transition-all duration-200 hover:border-pink-500/55 hover:shadow-[0_10px_30px_rgba(236,72,153,0.16)]"
              >
                <div>
                  <div
                    className="relative aspect-video w-full overflow-hidden bg-black border-b border-zinc-800/70 select-none"
                    style={{ touchAction: 'pan-x pan-y' }}
                  >
                    <ProgressiveFolderImage
                      src="/assets/aistudio/image_379a9d7d_92b7634e.jpg"
                      fallbackSrc="/assets/aistudio/image_379a9d7d_92b7634e.jpg"
                      alt="Study Material"
                      priority="high"
                      className="w-full h-full object-cover object-center scale-[1.36]"
                      imgStyle={{ transformOrigin: '49% 46%' }}
                    />
                    <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center pointer-events-none">
                      <div className="w-11 h-11 sm:w-12 sm:h-12 bg-pink-500 rounded-full flex items-center justify-center text-white shadow-[0_0_24px_rgba(236,72,153,0.55)]">
                        <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-white text-white ml-0.5" />
                      </div>
                    </div>
                  </div>
                  <div className="p-4 pb-2 sm:p-5 sm:pb-3">
                    <span className="inline-block text-[10px] font-black uppercase tracking-widest text-pink-400/95 mb-1">
                      Special Folder
                    </span>
                    <h3 className="text-base sm:text-lg font-bold text-white group-hover:text-pink-400 transition-colors line-clamp-2 leading-snug">
                      Study Material 🌚
                    </h3>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 px-4 pb-4 pt-3 sm:px-5 sm:pb-5 mt-2 border-t border-zinc-800/70">
                  <div className="flex flex-col min-w-0">
                    <span className="text-[8px] sm:text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-0.5">
                      Access
                    </span>
                    <span className="text-[14px] sm:text-lg font-black text-pink-400 uppercase tracking-widest leading-none drop-shadow-[0_0_10px_rgba(236,72,153,0.55)]">
                      Free
                    </span>
                  </div>
                  <span className="flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 sm:px-4 sm:py-2.5 bg-pink-500 group-hover:bg-pink-400 text-white rounded-lg sm:rounded-xl font-bold text-[11px] sm:text-xs uppercase tracking-wide transition-colors shadow-[0_4px_12px_rgba(236,72,153,0.28)] shrink-0">
                    <span>Open</span>
                    <ArrowRight className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                </div>
              </motion.div>
            </div>
          </div>
        ) : (
          /* OLD UI LEVEL 2: STUDYPANDA SUBJECT DIRECTORY */
          <div className="space-y-5">
            {/* StudyPanda Navigation & Breadcrumb Bar */}
            <div className="rounded-2xl bg-[#111111] border border-zinc-800/80 px-3.5 py-2.5 sm:px-4 flex items-center justify-between gap-3 text-xs shadow-inner">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    playSound('click', soundEnabled);
                    setCurrentView('root');
                  }}
                  className="no-liquid inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 px-3 py-1.5 text-xs font-black uppercase tracking-wide text-black shrink-0 cursor-pointer transition-all shadow-[0_4px_12px_rgba(16,185,129,0.2)]"
                >
                  <ArrowLeft className="w-3.5 h-3.5 stroke-[3]" />
                  <span>Back</span>
                </button>

                <span className="h-4 w-px bg-zinc-800 shrink-0" />

                <div className="flex items-center gap-1.5 min-w-0 truncate">
                  <button
                    type="button"
                    onClick={() => {
                      playSound('click', soundEnabled);
                      setCurrentView('root');
                    }}
                    className="no-liquid text-zinc-400 hover:text-white font-semibold cursor-pointer shrink-0 transition-colors"
                  >
                    Batches
                  </button>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                  <span className="font-bold text-white truncate">
                    {currentView === 'aarambh' ? 'Aarambh Batch 2.0' : 'MPS Works'}
                  </span>
                </div>
              </div>

              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-400 shrink-0">
                {filteredSubjects.length} Folders
              </span>
            </div>

            {/* StudyPanda Dark Search Container */}
            {currentView !== 'exclusive' && (
              <div className="space-y-2.5">
                <div className="group flex items-center gap-2 bg-[#111111] border border-zinc-800/80 focus-within:border-emerald-500/50 p-1.5 rounded-2xl shadow-inner transition-colors">
                  <div className="relative flex-1">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 group-focus-within:text-emerald-500 transition-colors" />
                    <input
                      type="text"
                      data-bare="true"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search subjects or paste a link to check..."
                      className="w-full bg-transparent border-0 text-zinc-200 text-xs sm:text-sm rounded-xl pl-10 pr-4 py-2 placeholder:text-zinc-600 font-medium focus:outline-none"
                    />
                  </div>
                </div>
                {pastedLinkAnalysis.fingerprint.isLikelyLink && (
                  <DuplicateLinkAlertBanner
                    analysis={pastedLinkAnalysis}
                    variant="old"
                    compact
                    onClearLink={() => setSearchQuery('')}
                    onInspectMatch={(match) => {
                      setSearchQuery('');
                      handleSelectSubject(match.material.subjectId);
                    }}
                    inspectButtonLabel="Open Folder"
                  />
                )}
              </div>
            )}

            {/* StudyPanda Animated Category Filter Tabs */}
            {currentView === 'aarambh' && (
              <div className="flex items-center gap-2 sm:gap-2.5 overflow-x-auto no-scrollbar pb-1">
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
                      className={`no-liquid relative z-10 px-3.5 sm:px-4 py-2 rounded-[12px] sm:rounded-[14px] text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200 bg-[#111111]/70 border border-zinc-800/70'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="old-ui-category-tab"
                          transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.8 }}
                          className="absolute inset-0 rounded-[12px] sm:rounded-[14px] bg-zinc-900 border border-emerald-500/45 shadow-[0_0_20px_rgba(0,0,0,0.65)] -z-10"
                        />
                      )}
                      <span>{cat}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Subject Folders Grid — Same Portrait Curved Shape as Varom UI */}
            {currentView !== 'exclusive' && (
              <div className="sapro-folder-grid">
                {filteredSubjects.map((s, idx) => {
                  const isVideoUrl = Boolean(
                    s.avatarUrl?.endsWith('.mp4') ||
                      s.avatarUrl?.endsWith('.webm') ||
                      s.id === 'mps_works' ||
                      s.id === 'mps'
                  );
                  const fallbackDp = s.id === 'marathon' ? '/marathon-cover.jpg' : '/mps-poster.jpg';
                  const dpImage = isVideoUrl ? '/mps-poster.jpg' : s.avatarUrl || fallbackDp;

                  return (
                    <motion.div
                      key={s.id}
                      initial={{ opacity: 0, y: 12, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{
                        duration: 0.24,
                        delay: Math.min(idx * 0.035, 0.24),
                        ease: [0.16, 1, 0.36, 1]
                      }}
                      whileHover={{ y: -4 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => handleSelectSubject(s.id)}
                      className="group sapro-portrait-folder old-ui-card-sheen relative bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] p-2.5 sm:p-3.5 cursor-pointer transition-all duration-200"
                    >
                      <div className="sapro-portrait-folder-media relative z-10 bg-black border border-zinc-800/75 flex items-center justify-center">
                        {isVideoUrl ? (
                          <MpsDpVideo
                            alt={s.title}
                            className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                          />
                        ) : (
                          <ProgressiveFolderImage
                            src={dpImage}
                            fallbackSrc={fallbackDp}
                            alt={s.title}
                            priority="high"
                            className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                          />
                        )}
                        <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center pointer-events-none">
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
            )}
          </div>
        )}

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
        {currentView === 'root' ? (
          <motion.div
            key="root-view"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            className="space-y-7"
          >
            {/* Living Flow Bento Hero (Varom UI) */}
            {(
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-5 items-stretch">
                {/* Primary Hero Bento Tile */}
                <div className="lg:col-span-8 relative overflow-hidden rounded-[24px] sm:rounded-[28px] liquid-acrylic-card p-4 xs:p-5 sm:p-8 flex flex-col justify-between min-w-0">
                  {/* Ambient Luminous Inner Gradient Orb */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-14 -top-14 h-64 w-64 rounded-full"
                    style={{
                      background: 'radial-gradient(circle, rgba(14,165,233,0.16) 0%, rgba(16,185,129,0.06) 45%, transparent 72%)'
                    }}
                  />
                  <div className="relative z-10 space-y-2.5 sm:space-y-3 max-w-2xl min-w-0">
                    <div className="inline-flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-sky-700 dark:text-sky-400 tracking-wide">
                      <span className="rounded-lg bg-sky-500/15 border border-sky-500/30 px-2 py-0.5 font-mono font-bold text-sky-700 dark:text-sky-300 shrink-0">
                        2026–27 Batch
                      </span>
                      <span className="opacity-60">·</span>
                      <span className="break-words">Class 10th CBSE &amp; MPS Portal</span>
                    </div>
                    <h1 className="text-xl xs:text-2xl sm:text-4xl font-bold text-[#14171F] dark:text-[#F2F4F8] tracking-tight leading-tight text-balance break-words">
                      Unlock Your Potential with{' '}
                      <span className="text-sky-600 dark:text-sky-400">Study Alpha </span>
                      <span className="text-amber-600 dark:text-amber-400">pro</span>
                    </h1>
                    <p className="text-xs xs:text-sm sm:text-[15px] text-[#5A6275] dark:text-[#9AA3B8] leading-relaxed max-w-xl">
                      Direct HD video lectures, curated PDF study notes, practice sheets, Q&amp;A banks, and sample papers in a fluid, distraction-free workspace.
                    </p>
                  </div>
                </div>

                {/* Companion Bento Stats Tile */}
                <div className="lg:col-span-4 rounded-[24px] sm:rounded-[28px] liquid-acrylic-card p-4 xs:p-5 sm:p-6 flex flex-col justify-between gap-3.5 sm:gap-4 min-w-0">
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-3 h-full">
                    <div className="rounded-2xl liquid-acrylic-tile p-3 xs:p-3.5 sm:p-4 flex flex-col justify-between min-w-0">
                      <span className="text-[11px] sm:text-xs font-medium text-[#5A6275] dark:text-[#9AA3B8] truncate">
                        Academic Batch
                      </span>
                      <div className="mt-1 min-w-0">
                        <span className="block text-lg xs:text-xl sm:text-2xl xl:text-3xl font-bold text-[#14171F] dark:text-[#F2F4F8] font-mono tabular-nums tracking-tight whitespace-nowrap">
                          2026–27
                        </span>
                        <span className="block text-[10px] sm:text-[11px] font-semibold text-sky-600 dark:text-sky-400 truncate mt-0.5">
                          2026–27 Batch
                        </span>
                      </div>
                    </div>

                    <div className="rounded-2xl liquid-acrylic-tile p-3 xs:p-3.5 sm:p-4 flex flex-col justify-between min-w-0">
                      <span className="text-[11px] sm:text-xs font-medium text-[#5A6275] dark:text-[#9AA3B8] truncate">
                        Student Access
                      </span>
                      <div className="mt-1 min-w-0">
                        <span className="block text-lg xs:text-xl sm:text-2xl xl:text-3xl font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums tracking-tight whitespace-nowrap">
                          100%
                        </span>
                        <span className="block text-[10px] sm:text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 truncate mt-0.5">
                          Direct Free
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] sm:text-xs text-[#5A6275] dark:text-[#9AA3B8] pt-1">
                    <span className="truncate">{aarambhSubjectsCount} Core Subjects</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#14171F] dark:text-[#F2F4F8] truncate">
                      CBSE &amp; MPS Portal
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Study Batches Section Header */}
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-2xl border bg-sky-500/12 border-sky-500/20">
                  <Folder className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                </div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-[#14171F] dark:text-[#F2F4F8]">
                  Study Batches
                </h2>
              </div>
              <span className="hidden sm:inline text-xs font-medium text-[#5A6275] dark:text-[#9AA3B8]">
                Select a batch to open folders
              </span>
            </div>

            {/* Study Batches Grid */}
            <div className="sapro-batch-grid">
              {/* Aarambh Batch 2.0 */}
              <motion.div
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ ...CARD_SPRING, delay: 0.03 }}
                data-cursor-target="card"
                onClick={() => handleOpenBatch('aarambh')}
                className="group h-full min-w-0 coloros-folder-card liquid-acrylic-card rounded-[26px] p-4 sm:p-5 flex flex-col justify-between cursor-pointer overflow-visible"
              >
                <div className="relative z-10">
                  <div className="relative aspect-video w-full rounded-[16px] overflow-hidden bg-slate-200 dark:bg-slate-900 border border-black/[0.06] dark:border-white/[0.08]">
                    <ProgressiveFolderImage
                      src="/aarambh-batch.jpeg"
                      alt="Aarambh Batch 2.0"
                      priority="high"
                      className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="pt-4">
                    <h3 className="text-base sm:text-lg font-bold text-[#14171F] dark:text-[#F2F4F8] tracking-tight truncate group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
                      Aarambh Batch 2.0
                    </h3>
                    <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] line-clamp-1 mt-1">
                      CBSE Board 2026–27 Complete Preparation
                    </p>
                  </div>
                </div>

                <div className="relative z-10 flex items-center justify-between gap-2 pt-3.5 mt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 truncate">
                    Free Access · {aarambhSubjectsCount} Subjects
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/12 border border-sky-500/25 px-3.5 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 group-hover:bg-sky-500 group-hover:text-white transition-colors shrink-0">
                    <span>Open</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </motion.div>

              {/* MPS Works */}
              <motion.div
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ ...CARD_SPRING, delay: 0.09 }}
                data-cursor-target="card"
                onClick={() => handleOpenBatch('mps')}
                className="group h-full min-w-0 coloros-folder-card liquid-acrylic-card rounded-[26px] p-4 sm:p-5 flex flex-col justify-between cursor-pointer overflow-visible"
              >
                <div className="relative z-10">
                  <div className="relative aspect-video w-full rounded-[16px] overflow-hidden bg-slate-200 dark:bg-slate-900 border border-black/[0.06] dark:border-white/[0.08]">
                    <MpsDpVideo
                      alt="MPS Works"
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="pt-4">
                    <h3 className="text-base sm:text-lg font-bold text-[#14171F] dark:text-[#F2F4F8] tracking-tight truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                      MPS Works
                    </h3>
                    <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] line-clamp-1 mt-1">
                      Lectures, Notes, Q&amp;A and Sample Papers
                    </p>
                  </div>
                </div>

                <div className="relative z-10 flex items-center justify-between gap-2 pt-3.5 mt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 truncate">
                    Free Access · 4 Folders
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 border border-emerald-500/25 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 group-hover:bg-emerald-500 group-hover:text-white transition-colors shrink-0">
                    <span>Open</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </motion.div>

              {/* Exclusive Content */}
              <motion.div
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ ...CARD_SPRING, delay: 0.15 }}
                data-cursor-target="card"
                onClick={() => handleOpenBatch('exclusive')}
                className="group h-full min-w-0 coloros-folder-card liquid-acrylic-card rounded-[26px] p-4 sm:p-5 flex flex-col justify-between cursor-pointer overflow-visible"
              >
                <div className="relative z-10">
                  <div className="relative aspect-video w-full rounded-[16px] overflow-hidden bg-slate-200 dark:bg-slate-900 border border-black/[0.06] dark:border-white/[0.08]">
                    <ProgressiveFolderImage
                      src={subjects.find((s) => s.id === 'exclusive_content')?.avatarUrl || '/exclusive-content-dp.jpg'}
                      alt="Exclusive Content"
                      priority="high"
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="pt-4">
                    <h3 className="text-base sm:text-lg font-bold text-[#14171F] dark:text-[#F2F4F8] tracking-tight truncate group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
                      Exclusive Content
                    </h3>
                    <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] line-clamp-1 mt-1">
                      Videos, Documents &amp; Photos Vault
                    </p>
                  </div>
                </div>

                <div className="relative z-10 flex items-center justify-between gap-2 pt-3.5 mt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400 truncate">
                    {EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED ? 'Under Maintenance' : 'Protected Vault'}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/12 border border-amber-500/25 px-3.5 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 group-hover:bg-amber-500 group-hover:text-white transition-colors shrink-0">
                    <span>{EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED ? 'Repair Notice' : 'Open'}</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </motion.div>

              {/* Study Material 🌚 Main Folder */}
              <motion.div
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ ...CARD_SPRING, delay: 0.2 }}
                data-cursor-target="card"
                data-meme-widget="true"
                onClick={() => openStudyMaterialMeme()}
                className="group h-full min-w-0 coloros-folder-card liquid-acrylic-card rounded-[26px] p-4 sm:p-5 flex flex-col justify-between cursor-pointer overflow-visible"
              >
                <div className="relative z-10">
                  <div
                    className="relative aspect-video w-full rounded-[16px] overflow-hidden bg-black border border-black/[0.06] dark:border-white/[0.08] select-none"
                    style={{ touchAction: 'pan-x pan-y' }}
                  >
                    <ProgressiveFolderImage
                      src="/assets/aistudio/image_379a9d7d_92b7634e.jpg"
                      fallbackSrc="/assets/aistudio/image_379a9d7d_92b7634e.jpg"
                      alt="Study Material"
                      priority="high"
                      className="w-full h-full object-cover object-center scale-[1.36]"
                      imgStyle={{ transformOrigin: '49% 46%' }}
                    />
                  </div>
                  <div className="pt-4">
                    <h3 className="text-base sm:text-lg font-bold text-[#14171F] dark:text-[#F2F4F8] tracking-tight truncate group-hover:text-pink-600 dark:group-hover:text-pink-400 transition-colors">
                      Study Material 🌚
                    </h3>
                  </div>
                </div>

                <div className="relative z-10 flex items-center justify-between gap-2 pt-3.5 mt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <span className="text-xs font-medium text-pink-700 dark:text-pink-400 truncate">
                    Free Access
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-pink-500/12 border border-pink-500/25 px-3.5 py-1.5 text-xs font-semibold text-pink-700 dark:text-pink-300 group-hover:bg-pink-500 group-hover:text-white transition-colors shrink-0">
                    <span>Open</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </motion.div>
            </div>
          </motion.div>
        ) : (
          /* VIEW LEVEL 2: SUBJECT DIRECTORY (Inside Aarambh Batch) */
          <motion.div
            key={currentView}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            className="space-y-5"
          >
            {/* Unified Curved-Edge Liquid Acrylic Navigation Bar */}
            <div className="rounded-[24px] liquid-acrylic-bar px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  onClick={() => {
                    playSound('click', soundEnabled);
                    triggerHaptic('light', hapticsEnabled);
                    setCurrentView('root');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/12 border border-sky-500/25 px-3.5 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>

                <span className="h-4 w-px bg-black/10 dark:bg-white/15 shrink-0" />

                <div className="flex items-center gap-1.5 min-w-0 truncate">
                  <button
                    onClick={() => {
                      playSound('click', soundEnabled);
                      triggerHaptic('light', hapticsEnabled);
                      setCurrentView('root');
                    }}
                    className="nav-segment-btn text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white font-medium cursor-pointer shrink-0"
                  >
                    Batches
                  </button>
                  <ChevronRight className="w-3.5 h-3.5 text-[#5A6275]/60 dark:text-[#9AA3B8]/60 shrink-0" />
                  <span className="font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">
                    {currentView === 'aarambh' ? 'Aarambh Batch 2.0' : 'MPS Works'}
                  </span>
                </div>
              </div>

              <span className="text-[11px] font-medium text-[#5A6275] dark:text-[#9AA3B8] shrink-0">
                All Folders
              </span>
            </div>

            {/* Liquid Acrylic Search Bar */}
            {currentView !== 'exclusive' && (
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5A6275] dark:text-[#9AA3B8]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search subjects or paste a link to check..."
                    className="w-full rounded-full liquid-acrylic-input pl-11 pr-4 py-3 text-sm font-medium text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 transition"
                  />
                </div>
                {pastedLinkAnalysis.fingerprint.isLikelyLink && (
                  <DuplicateLinkAlertBanner
                    analysis={pastedLinkAnalysis}
                    variant="adaptive"
                    compact
                    onClearLink={() => setSearchQuery('')}
                    onInspectMatch={(match) => {
                      setSearchQuery('');
                      handleSelectSubject(match.material.subjectId);
                    }}
                    inspectButtonLabel="Open Folder"
                  />
                )}
              </div>
            )}

            {/* Elastic Swipe Category Filter Tabs with Shared Liquid Droplet Indicator */}
            {currentView === 'aarambh' && (
              <ElasticScrollRow className="pb-1">
                <div className="inline-flex items-center gap-1.5 p-1 rounded-full liquid-acrylic-bar">
                  {CATEGORY_TABS.map((cat) => {
                    const isActive = selectedCategory === cat;
                    return (
                      <button
                        key={cat}
                        onClick={() => {
                          setSelectedCategory(cat);
                          playSound('click', soundEnabled);
                          triggerHaptic('light', hapticsEnabled);
                        }}
                        className={`nav-segment-btn relative z-10 px-4 py-1.5 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          isActive
                            ? 'text-white font-semibold'
                            : 'text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white font-medium'
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="category-droplet-pill"
                            transition={{ type: 'spring', stiffness: 450, damping: 28, mass: 0.85 }}
                            className="absolute inset-0 rounded-full -z-10 bg-gradient-to-r from-sky-500 to-cyan-500 shadow-[0_6px_16px_rgba(14,165,233,0.32)]"
                          />
                        )}
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </ElasticScrollRow>
            )}

            {/* Subject Folders Staggered Bento Grid — 90° Portrait Rectangle Folders with Curved Corners */}
            {currentView !== 'exclusive' && (
              <div className="sapro-folder-grid">
                {filteredSubjects.map((s, idx) => {
                  const isVideoUrl = Boolean(s.avatarUrl?.endsWith('.mp4') || s.avatarUrl?.endsWith('.webm') || s.id === 'mps_works' || s.id === 'mps');
                  const dpImage = isVideoUrl ? '/mps-poster.jpg' : (s.avatarUrl || '/mps-poster.jpg');

                  return (
                    <motion.div
                      key={s.id}
                      initial={{ opacity: 0, y: isLowEndDevice ? 2 : 8, scale: isLowEndDevice ? 1 : 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={isLowEndDevice ? cardTransition : { ...CARD_SPRING, delay: Math.min(idx * 0.012, 0.07) }}
                      data-cursor-target="card"
                      onClick={() => handleSelectSubject(s.id)}
                      className="group sapro-portrait-folder coloros-folder-card liquid-acrylic-card relative p-2.5 sm:p-3.5 cursor-pointer overflow-visible"
                    >
                      <div className="sapro-portrait-folder-media relative z-10 bg-slate-200 dark:bg-slate-900 border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center">
                        {isVideoUrl ? (
                          <MpsDpVideo
                            alt={s.title}
                            className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-200"
                          />
                        ) : (
                          <ProgressiveFolderImage
                            src={dpImage}
                            fallbackSrc={s.id === 'marathon' ? '/marathon-cover.jpg' : '/mps-poster.jpg'}
                            alt={s.title}
                            priority="high"
                            className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-200"
                          />
                        )}
                      </div>

                      <div className="relative z-10 min-w-0 w-full pt-3 pb-0.5 px-0.5">
                        <h4 className="text-xs sm:text-sm md:text-[15px] font-bold text-[#14171F] dark:text-[#F2F4F8] group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors truncate tracking-tight">
                          {s.title}
                        </h4>
                        <div className="flex items-center justify-between text-[11px] font-medium text-[#5A6275] dark:text-[#9AA3B8] mt-1">
                          <span>Open Folder</span>
                          <ArrowRight className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </div>

      {/* Under Construction / Maintenance Notice Modal for Temporarily Blocked Exclusive Content */}
      <ExclusiveMaintenanceModal
        isOpen={isExclusiveMaintenanceOpen}
        onClose={() => setIsExclusiveMaintenanceOpen(false)}
      />

      {/* Secret Code Verification Modal for Exclusive Content Folder */}
      <ExclusiveSecretCodeModal
        isOpen={isExclusiveSecretModalOpen}
        onClose={() => setIsExclusiveSecretModalOpen(false)}
        onSuccess={() => {
          setIsExclusiveSecretModalOpen(false);
          openFolderWithLoading(() => {
            onSelectSubject('exclusive_content');
          });
        }}
      />
    </div>
  );
};
