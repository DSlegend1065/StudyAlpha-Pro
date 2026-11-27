import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import {
  Folder,
  ArrowLeft,
  ArrowRight,
  Search,
  ChevronRight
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
import { useMotionBlur } from '../context/MotionBlurContext';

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
  const { subjects, soundEnabled, hapticsEnabled, openFolderWithLoading, uiMode, isAdmin } = useStudy();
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
      <div className="space-y-6 pb-16 md:pb-8 max-w-7xl mx-auto select-none font-sans">
        {currentView === 'root' ? (
          <div className="space-y-6">
            {/* Simple Classy Dark Banner (Green, Blue & Black) */}
            <div className="rounded-2xl bg-[#070B12] border border-blue-900/60 p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs font-semibold text-emerald-400 tracking-wide">
                  2026 – 27 Academic Portal · Class 10th CBSE &amp; MPS
                </p>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight">
                  Unlock Your Potential with{' '}
                  <span className="text-blue-400">Study Alpha</span>{' '}
                  <span className="text-emerald-400">pro</span>
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Direct HD video lectures, PDF study notes, practice sheets, Q&amp;A banks, and sample papers with free access in classic dark mode.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 shrink-0 w-full md:w-auto md:min-w-[230px]">
                <div className="rounded-xl bg-[#0B121D] border border-blue-900/50 p-3.5">
                  <span className="text-[11px] font-medium text-slate-400">Edition</span>
                  <span className="block text-lg font-bold text-blue-400 mt-0.5">2026–27</span>
                </div>
                <div className="rounded-xl bg-[#0B121D] border border-emerald-900/50 p-3.5">
                  <span className="text-[11px] font-medium text-slate-400">Access</span>
                  <span className="block text-lg font-bold text-emerald-400 mt-0.5">100% Free</span>
                </div>
              </div>
            </div>

            {/* Study Batches Section Header */}
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600/15 border border-blue-500/35">
                  <Folder className="w-4 h-4 text-blue-400" />
                </div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-white">
                  Study Batches
                </h2>
              </div>
              <span className="hidden sm:inline text-xs font-medium text-slate-400">
                Select a batch to open folders
              </span>
            </div>

            {/* Study Batches Grid — Same Present DPs, Simple Classy Opaque Dark Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {/* Aarambh Batch 2.0 */}
              <div
                onClick={() => handleOpenBatch('aarambh')}
                className="group rounded-2xl bg-[#080D15] border border-blue-900/60 hover:border-blue-500/80 p-4 flex flex-col justify-between cursor-pointer transition-colors"
              >
                <div>
                  <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border border-blue-950/80">
                    <ProgressiveFolderImage
                      src="/aarambh-batch.jpeg"
                      alt="Aarambh Batch 2.0"
                      priority="high"
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                  <div className="pt-3.5">
                    <h3 className="text-base sm:text-lg font-bold text-white tracking-tight truncate group-hover:text-blue-400 transition-colors">
                      Aarambh Batch 2.0
                    </h3>
                    <p className="text-xs text-slate-400 line-clamp-1 mt-1">
                      CBSE Board 2026–27 Complete Preparation
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3.5 mt-4 border-t border-blue-950/80">
                  <span className="text-xs font-semibold text-emerald-400">
                    Free Access · {aarambhSubjectsCount} Subjects
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 group-hover:bg-blue-500 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors">
                    <span>Open</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>

              {/* MPS Works */}
              <div
                onClick={() => handleOpenBatch('mps')}
                className="group rounded-2xl bg-[#080D15] border border-blue-900/60 hover:border-emerald-500/80 p-4 flex flex-col justify-between cursor-pointer transition-colors"
              >
                <div>
                  <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border border-blue-950/80">
                    <ProgressiveFolderImage
                      src="/mps-poster.jpg"
                      alt="MPS Works"
                      priority="high"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="pt-3.5">
                    <h3 className="text-base sm:text-lg font-bold text-white tracking-tight truncate group-hover:text-emerald-400 transition-colors">
                      MPS Works
                    </h3>
                    <p className="text-xs text-slate-400 line-clamp-1 mt-1">
                      Lectures, Notes, Q&amp;A and Sample Papers
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3.5 mt-4 border-t border-blue-950/80">
                  <span className="text-xs font-semibold text-emerald-400">
                    Free Access · 4 Folders
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 group-hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors">
                    <span>Open</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>

              {/* Exclusive Content (Code Required) */}
              <div
                onClick={() => handleOpenBatch('exclusive')}
                className="group rounded-2xl bg-[#080D15] border border-blue-900/60 hover:border-blue-500/80 p-4 flex flex-col justify-between cursor-pointer transition-colors"
              >
                <div>
                  <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border border-blue-950/80">
                    <ProgressiveFolderImage
                      src={subjects.find((s) => s.id === 'exclusive_content')?.avatarUrl || '/exclusive-content-dp.jpg'}
                      alt="Exclusive Content"
                      priority="high"
                      className="w-full h-full object-cover object-center"
                    />
                  </div>
                  <div className="pt-3.5">
                    <h3 className="text-base sm:text-lg font-bold text-white tracking-tight truncate group-hover:text-blue-400 transition-colors">
                      Exclusive Content
                    </h3>
                    <p className="text-xs text-slate-400 line-clamp-1 mt-1">
                      Videos, Documents &amp; Photos Vault
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3.5 mt-4 border-t border-blue-950/80">
                  <span className="text-xs font-semibold text-blue-400">
                    {EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED ? 'Under Maintenance' : 'Protected Vault'}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1A2C] border border-blue-700/60 group-hover:bg-blue-600 group-hover:border-blue-500 px-3.5 py-1.5 text-xs font-semibold text-blue-300 group-hover:text-white transition-colors">
                    <span>{EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED ? 'Repair Notice' : 'Open'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* OLD UI LEVEL 2: CLASSY SIMPLE SUBJECT DIRECTORY WITH PRESENT DPs */
          <div className="space-y-5">
            {/* Simple Opaque Navigation Bar */}
            <div className="rounded-xl bg-[#070B12] border border-blue-900/60 px-3.5 py-2.5 sm:px-4 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    playSound('click', soundEnabled);
                    setCurrentView('root');
                  }}
                  className="no-liquid inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 px-3 py-1.5 text-xs font-semibold text-white shrink-0 cursor-pointer transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>

                <span className="h-4 w-px bg-blue-900/70 shrink-0" />

                <div className="flex items-center gap-1.5 min-w-0 truncate">
                  <button
                    type="button"
                    onClick={() => {
                      playSound('click', soundEnabled);
                      setCurrentView('root');
                    }}
                    className="no-liquid text-slate-400 hover:text-white font-medium cursor-pointer shrink-0"
                  >
                    Batches
                  </button>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="font-bold text-white truncate">
                    {currentView === 'aarambh' ? 'Aarambh Batch 2.0' : 'MPS Works'}
                  </span>
                </div>
              </div>

              <span className="text-[11px] font-medium text-emerald-400 shrink-0">
                {filteredSubjects.length} Folders
              </span>
            </div>

            {/* Clean Dark Search Input */}
            {currentView !== 'exclusive' && (
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search subjects..."
                  className="w-full rounded-xl bg-[#080D15] border border-blue-900/60 pl-10 pr-4 py-2.5 text-sm font-medium text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
                />
              </div>
            )}

            {/* Simple Category Filter Tabs */}
            {currentView === 'aarambh' && (
              <div className="flex flex-wrap items-center gap-2">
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
                      className={`no-liquid px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-[#080D15] border-blue-900/60 text-slate-300 hover:border-blue-500/70 hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Subject Folders Grid — Same Present DPs */}
            {currentView !== 'exclusive' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
                {filteredSubjects.map((s) => {
                  const isVideoUrl = Boolean(
                    s.avatarUrl?.endsWith('.mp4') ||
                      s.avatarUrl?.endsWith('.webm') ||
                      s.id === 'mps_works' ||
                      s.id === 'mps'
                  );
                  const dpImage = isVideoUrl ? '/mps-poster.jpg' : s.avatarUrl || '/mps-poster.jpg';

                  return (
                    <div
                      key={s.id}
                      onClick={() => handleSelectSubject(s.id)}
                      className="group rounded-2xl bg-[#080D15] border border-blue-900/60 hover:border-emerald-500/75 p-3 flex flex-col justify-between cursor-pointer transition-colors"
                    >
                      <div className="aspect-[16/11] w-full rounded-xl overflow-hidden bg-black border border-blue-950/80 flex items-center justify-center">
                        <ProgressiveFolderImage
                          src={dpImage}
                          fallbackSrc={s.id === 'marathon' ? '/marathon-cover.jpg' : '/mps-poster.jpg'}
                          alt={s.title}
                          priority="high"
                          className="w-full h-full object-cover object-center"
                        />
                      </div>

                      <div className="min-w-0 w-full pt-3 pb-0.5">
                        <h4 className="text-xs sm:text-sm font-bold text-white group-hover:text-emerald-400 transition-colors truncate tracking-tight">
                          {s.title}
                        </h4>
                        <div className="flex items-center justify-between text-[11px] font-medium text-slate-400 mt-1">
                          <span>Open Folder</span>
                          <ArrowRight className="w-3.5 h-3.5 text-blue-400 group-hover:text-emerald-400 transition-colors" />
                        </div>
                      </div>
                    </div>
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
            {/* Hero Section: Classic Obsidian Banner (Old UI dark) vs Living Flow Bento Hero (Varom UI beta) */}
            {isOldUi ? (
              <div className="rounded-2xl bg-[#0b1222] border border-amber-500/25 p-6 sm:p-8 shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-2.5 max-w-2xl">
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    2026 – 27 Academic Portal · Class 10th CBSE &amp; MPS
                  </p>
                  <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
                    Unlock Your Potential with{' '}
                    <span className="text-sky-400">Study Alpha </span>
                    <span className="text-amber-400">pro</span>
                  </h1>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Direct HD video lectures, curated PDF study notes, practice sheets, Q&amp;A banks, and sample papers in the classic dark interface.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 shrink-0 w-full md:w-auto md:min-w-[230px]">
                  <div className="rounded-xl bg-[#070b16] border border-white/10 p-3.5">
                    <span className="text-[11px] font-medium text-slate-400">Edition</span>
                    <span className="block text-xl font-bold text-amber-400 font-mono mt-0.5">2026–27</span>
                  </div>
                  <div className="rounded-xl bg-[#070b16] border border-white/10 p-3.5">
                    <span className="text-[11px] font-medium text-slate-400">Access</span>
                    <span className="block text-xl font-bold text-sky-400 font-mono mt-0.5">
                      100% Free
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
                {/* Primary Hero Bento Tile */}
                <div className="lg:col-span-8 relative overflow-hidden rounded-[28px] liquid-acrylic-card p-6 sm:p-8 flex flex-col justify-between">
                  {/* Ambient Luminous Inner Gradient Orb */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-14 -top-14 h-64 w-64 rounded-full"
                    style={{
                      background: 'radial-gradient(circle, rgba(14,165,233,0.16) 0%, rgba(16,185,129,0.06) 45%, transparent 72%)'
                    }}
                  />
                  <div className="relative z-10 space-y-3 max-w-2xl">
                    <p className="text-xs font-semibold text-sky-700 dark:text-sky-400 tracking-wide">
                      2026 – 27 Academic Portal · Class 10th CBSE &amp; MPS
                    </p>
                    <h1 className="text-2xl sm:text-4xl font-bold text-[#14171F] dark:text-[#F2F4F8] tracking-tight leading-tight text-balance">
                      Unlock Your Potential with{' '}
                      <span className="text-sky-600 dark:text-sky-400">Study Alpha </span>
                      <span className="text-amber-600 dark:text-amber-400">pro</span>
                    </h1>
                    <p className="text-sm sm:text-[15px] text-[#5A6275] dark:text-[#9AA3B8] leading-relaxed max-w-xl">
                      Direct HD video lectures, curated PDF study notes, practice sheets, Q&amp;A banks, and sample papers in a fluid, distraction-free workspace.
                    </p>
                  </div>
                </div>

                {/* Companion Bento Stats Tile */}
                <div className="lg:col-span-4 rounded-[28px] liquid-acrylic-card p-6 flex flex-col justify-between gap-4">
                  <div className="grid grid-cols-2 gap-3 h-full">
                    <div className="rounded-2xl liquid-acrylic-tile p-4 flex flex-col justify-between">
                      <span className="text-xs font-medium text-[#5A6275] dark:text-[#9AA3B8]">
                        Batches
                      </span>
                      <div>
                        <span className="block text-2xl sm:text-3xl font-bold text-[#14171F] dark:text-[#F2F4F8] font-mono tabular-nums">
                          2026–27
                        </span>
                        <span className="text-[11px] font-medium text-sky-600 dark:text-sky-400">
                          Active Edition
                        </span>
                      </div>
                    </div>

                    <div className="rounded-2xl liquid-acrylic-tile p-4 flex flex-col justify-between">
                      <span className="text-xs font-medium text-[#5A6275] dark:text-[#9AA3B8]">
                        Student Access
                      </span>
                      <div>
                        <span className="block text-2xl sm:text-3xl font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                          100%
                        </span>
                        <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                          Direct Free
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-[#5A6275] dark:text-[#9AA3B8] pt-1">
                    <span>{aarambhSubjectsCount} Core Subjects</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#14171F] dark:text-[#F2F4F8]">
                      CBSE &amp; MPS Portal
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Study Batches Section Header */}
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-2xl border ${
                    isOldUi
                      ? 'bg-amber-500/15 border-amber-500/30'
                      : 'bg-sky-500/12 border-sky-500/20'
                  }`}
                >
                  <Folder className={`w-4 h-4 ${isOldUi ? 'text-amber-400' : 'text-sky-600 dark:text-sky-400'}`} />
                </div>
                <h2
                  className={`text-base sm:text-lg font-bold tracking-tight ${
                    isOldUi ? 'text-white' : 'text-[#14171F] dark:text-[#F2F4F8]'
                  }`}
                >
                  Study Batches
                </h2>
              </div>
              <span className={`hidden sm:inline text-xs font-medium ${isOldUi ? 'text-slate-400' : 'text-[#5A6275] dark:text-[#9AA3B8]'}`}>
                Select a batch to open folders
              </span>
            </div>

            {/* Study Batches Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
              {/* Aarambh Batch 2.0 */}
              <motion.div
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ ...CARD_SPRING, delay: 0.03 }}
                data-cursor-target="card"
                onClick={() => handleOpenBatch('aarambh')}
                className="group coloros-folder-card liquid-acrylic-card rounded-[26px] p-4 sm:p-5 flex flex-col justify-between cursor-pointer overflow-visible"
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

                <div className="relative z-10 flex items-center justify-between pt-3.5 mt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Free Access · {aarambhSubjectsCount} Subjects
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/12 border border-sky-500/25 px-3.5 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 group-hover:bg-sky-500 group-hover:text-white transition-colors">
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
                className="group coloros-folder-card liquid-acrylic-card rounded-[26px] p-4 sm:p-5 flex flex-col justify-between cursor-pointer overflow-visible"
              >
                <div className="relative z-10">
                  <div className="relative aspect-video w-full rounded-[16px] overflow-hidden bg-slate-200 dark:bg-slate-900 border border-black/[0.06] dark:border-white/[0.08]">
                    <ProgressiveFolderImage
                      src="/mps-poster.jpg"
                      alt="MPS Works"
                      priority="high"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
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

                <div className="relative z-10 flex items-center justify-between pt-3.5 mt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Free Access · 4 Folders
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 border border-emerald-500/25 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 group-hover:bg-emerald-500 group-hover:text-white transition-colors">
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
                className="group coloros-folder-card liquid-acrylic-card rounded-[26px] p-4 sm:p-5 flex flex-col justify-between cursor-pointer overflow-visible"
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

                <div className="relative z-10 flex items-center justify-between pt-3.5 mt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                    {EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED ? 'Under Maintenance' : 'Protected Vault'}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/12 border border-amber-500/25 px-3.5 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 group-hover:bg-amber-500 group-hover:text-white transition-colors">
                    <span>{EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED ? 'Repair Notice' : 'Open'}</span>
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
            initial={isOldUi ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={isOldUi ? { opacity: 1 } : { opacity: 1, y: 0 }}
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
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5A6275] dark:text-[#9AA3B8]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search subjects..."
                  className="w-full rounded-full liquid-acrylic-input pl-11 pr-4 py-3 text-sm font-medium text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 transition"
                />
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
                            ? isOldUi
                              ? 'text-slate-950 font-bold'
                              : 'text-white font-semibold'
                            : 'text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white font-medium'
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="category-droplet-pill"
                            transition={{ type: 'spring', stiffness: 450, damping: 28, mass: 0.85 }}
                            className={`absolute inset-0 rounded-full -z-10 ${
                              isOldUi
                                ? 'bg-gradient-to-r from-amber-500 to-orange-500 shadow-[0_6px_16px_rgba(245,158,11,0.34)]'
                                : 'bg-gradient-to-r from-sky-500 to-cyan-500 shadow-[0_6px_16px_rgba(14,165,233,0.32)]'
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

            {/* Subject Folders Staggered Bento Grid */}
            {currentView !== 'exclusive' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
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
                      className="group coloros-folder-card liquid-acrylic-card relative flex flex-col justify-between p-3 rounded-[24px] cursor-pointer overflow-visible"
                    >
                      <div className="relative z-10 aspect-[16/11] w-full rounded-[16px] overflow-hidden bg-slate-200 dark:bg-slate-900 border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center">
                        <ProgressiveFolderImage
                          src={dpImage}
                          fallbackSrc={s.id === 'marathon' ? '/marathon-cover.jpg' : '/mps-poster.jpg'}
                          alt={s.title}
                          priority="high"
                          className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-200"
                        />
                      </div>

                      <div className="relative z-10 min-w-0 w-full pt-3 pb-0.5">
                        <h4 className="text-xs sm:text-sm font-bold text-[#14171F] dark:text-[#F2F4F8] group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors truncate tracking-tight">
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
