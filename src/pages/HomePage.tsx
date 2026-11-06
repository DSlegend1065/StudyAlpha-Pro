import React, { useState } from 'react';
import { useStudy } from '../context/StudyContext';
import {
  Folder,
  ArrowRight,
  Search,
  ChevronRight,
  Sparkles,
  Heart
} from 'lucide-react';
import { FloatingHeartsBackground } from '../components/FloatingHeartsBackground';
import {
  ExclusiveSecretCodeModal,
  isExclusiveContentUnlocked
} from '../components/ExclusiveSecretCodeModal';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { VideoDp } from '../components/VideoDp';
import { FolderIcon } from '../components/FolderIcon';

interface HomePageProps {
  onSelectSubject: (subjectId: string) => void;
  onOpenAdmin: () => void;
}

const CATEGORY_TABS = [
  'All (Class 10th)',
  'Marathon',
  'Science',
  'Mathematics',
  'Languages',
  'Social Science & IT'
];

export const HomePage: React.FC<HomePageProps> = ({
  onSelectSubject,
  onOpenAdmin
}) => {
  const { subjects, studyMaterials, soundEnabled, hapticsEnabled, openFolderWithLoading } = useStudy();
  const [currentView, setCurrentView] = useState<'root' | 'aarambh' | 'mps' | 'exclusive'>('root');
  const [selectedCategory, setSelectedCategory] = useState<string>('All (Class 10th)');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isExclusiveSecretModalOpen, setIsExclusiveSecretModalOpen] = useState<boolean>(false);

  const handleOpenBatch = (batch: 'aarambh' | 'mps' | 'exclusive') => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    if (batch === 'exclusive') {
      if (!isExclusiveContentUnlocked()) {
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
    if (subjectId.startsWith('exclusive_') && !isExclusiveContentUnlocked()) {
      playSound('pop', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      setIsExclusiveSecretModalOpen(true);
      return;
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

  const aarambhMaterialsCount = studyMaterials.filter((m) => m.subjectId !== 'mps_works').length;
  const mpsMaterialsCount = studyMaterials.filter((m) => m.subjectId === 'mps_works').length;

  return (
    <div className="space-y-5 pb-16 md:pb-8 max-w-7xl mx-auto select-none font-bold">
      {/* VIEW LEVEL 1: ROOT DIRECTORY (Batches Grid) */}
      {currentView === 'root' && (
        <div key="root-view" className="space-y-5 animate-blur-transition animate-os-morph">
          {/* AUTHENTIC STUDY ALPHA PRO DASHBOARD HERO BANNER (from studyalphapro.netlify.app) */}
          <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0a0f1d]/90 p-6 sm:p-8 shadow-xl transition-colors">
            {/* Ambient Background Glows */}
            <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-blue-600/10 blur-3xl" />
            <div className="pointer-events-none absolute -left-20 -bottom-20 h-72 w-72 rounded-full bg-cyan-600/10 blur-3xl" />

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              {/* Left Column: Portal Badge, Main Heading & Subtitle */}
              <div className="space-y-3 max-w-2xl">
                <div className="inline-flex items-center gap-2 rounded-full bg-blue-950/60 border border-blue-900/50 px-3 py-1 text-xs font-black text-blue-400">
                  <span>★ 2026 - 27 Academic Batches Portal</span>
                </div>
                <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight leading-tight">
                  Unlock Your Potential with{' '}
                  <span className="text-blue-400">Study Alpha </span>
                  <span className="text-yellow-400 font-black drop-shadow-[0_0_12px_rgba(250,204,21,0.8)] uppercase">Pro</span>
                </h1>
                <p className="text-xs sm:text-sm text-slate-400 font-medium leading-relaxed max-w-xl">
                  Access premium recorded lectures, curated PDF study materials, interactive practice mock tests, and comprehensive revision notes crafted by expert faculty.
                </p>
              </div>

              {/* Right Column: Study Batches & Free Access Dashboard Stats Card */}
              <div className="flex items-center gap-4 sm:gap-6 bg-slate-900/60 border border-white/10 p-4 sm:p-5 rounded-2xl shrink-0">
                <div className="text-center px-3 border-r border-white/10">
                  <span className="block text-2xl sm:text-3xl font-black text-white font-mono">
                    STUDY
                  </span>
                  <span className="text-[10px] font-black tracking-wider text-slate-400 uppercase">
                    BATCHES 2026-27
                  </span>
                </div>
                <div className="text-center px-3">
                  <span className="block text-2xl sm:text-3xl font-black text-emerald-400 font-mono">
                    100%
                  </span>
                  <span className="text-[10px] font-black tracking-wider text-slate-400 uppercase">
                    FREE ACCESS
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Header Title */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <Folder className="w-5 h-5 text-cyan-400" />
              <h1 className="text-base sm:text-lg font-black text-white uppercase tracking-wider">
                Study Batches
              </h1>
            </div>
          </div>

          {/* Study Batches Folder */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {/* Aarambh Batch 2.0 Folder */}
            <div
              style={{ animationDelay: '0ms' }}
              onClick={() => handleOpenBatch('aarambh')}
              className="group folder-hover-premium animate-folder-pop interactive-card hardware-accelerated relative flex flex-col justify-between p-4 sm:p-5 rounded-3xl border border-white/10 hover:border-cyan-400 bg-[#0a0f1d]/90 backdrop-blur-2xl shadow-xl hover:shadow-[0_0_35px_rgba(6,182,212,0.25)] transition cursor-pointer overflow-hidden active:scale-95"
            >
              <div>
                {/* Main Big Picture (Clean, unobstructed thumbnail) */}
                <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-slate-900 border border-white/10 shrink-0">
                  <img
                    src="/aarambh-batch.jpeg"
                    alt="Aarambh Batch 2.0"
                    className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                  />
                </div>

                {/* Batch Information */}
                <div className="pt-3.5">
                  <h3 className="text-base sm:text-lg font-black text-white tracking-wide uppercase truncate group-hover:text-cyan-400 transition-colors">
                    Aarambh Batch 2.0
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-400 font-medium line-clamp-1 mt-0.5">
                    CBSE Board 2026-27 Complete Preparation
                  </p>
                </div>
              </div>

              {/* Card Footer */}
              <div className="flex items-center justify-between pt-3.5 mt-3 border-t border-white/10 text-xs">
                {/* Small Glass Frosted UI 'FREE' Badge */}
                <div className="relative inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg overflow-hidden backdrop-blur-md bg-cyan-500/10 border border-cyan-400/35 shadow-[0_0_12px_rgba(6,182,212,0.25)] select-none">
                  <span className="relative z-10 w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse shadow-[0_0_6px_#06b6d4]" />
                  <span className="relative z-10 text-[10px] sm:text-[11px] font-mono font-black uppercase tracking-wider text-cyan-400 drop-shadow-[0_0_6px_rgba(6,182,212,0.6)]">
                    Free
                  </span>
                </div>

                <span className="inline-flex items-center gap-1.5 text-xs font-black text-cyan-400 uppercase tracking-wider group-hover:translate-x-1 transition-transform">
                  <span>Open Aarambh</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>

            {/* MPS Works Folder */}
            <div
              style={{ animationDelay: '80ms' }}
              onClick={() => handleOpenBatch('mps')}
              className="group folder-hover-premium animate-folder-pop interactive-card hardware-accelerated relative flex flex-col justify-between p-4 sm:p-5 rounded-3xl border border-white/10 hover:border-rose-400 bg-[#0a0f1d]/90 backdrop-blur-2xl shadow-xl hover:shadow-[0_0_35px_rgba(244,63,94,0.25)] transition cursor-pointer overflow-hidden active:scale-95"
            >
              <div>
                {/* Main Big Picture / Video (Clean, unobstructed thumbnail) */}
                <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-slate-900 border border-white/10 shrink-0">
                  <VideoDp
                    src={subjects.find((s) => s.id === 'mps_works')?.avatarUrl || "/assets/aistudio/VID-20261106-WA0016_1__3ea47156.mp4"}
                    poster="/mps-poster.jpg"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>

                {/* Batch Information */}
                <div className="pt-3.5">
                  <h3 className="text-base sm:text-lg font-black text-white tracking-wide uppercase truncate group-hover:text-rose-400 transition-colors">
                    MPS Works
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-400 font-medium line-clamp-1 mt-0.5">
                    Lectures, Notes, Q&amp;A and Sample Papers
                  </p>
                </div>
              </div>

              {/* Card Footer */}
              <div className="flex items-center justify-between pt-3.5 mt-3 border-t border-white/10 text-xs">
                {/* Small Glass Frosted UI 'FREE' Badge */}
                <div className="relative inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg overflow-hidden backdrop-blur-md bg-rose-500/10 border border-rose-400/35 shadow-[0_0_12px_rgba(244,63,94,0.25)] select-none">
                  <span className="relative z-10 w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse shadow-[0_0_6px_#f43f5e]" />
                  <span className="relative z-10 text-[10px] sm:text-[11px] font-mono font-black uppercase tracking-wider text-rose-400 drop-shadow-[0_0_6px_rgba(244,63,94,0.6)]">
                    Free
                  </span>
                </div>

                <span className="inline-flex items-center gap-1.5 text-xs font-black text-rose-400 uppercase tracking-wider group-hover:translate-x-1 transition-transform">
                  <span>Open MPS Works</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>

            {/* Exclusive Content Folder */}
            <div
              style={{ animationDelay: '160ms' }}
              onClick={() => handleOpenBatch('exclusive')}
              className="group folder-hover-premium animate-folder-pop interactive-card hardware-accelerated relative flex flex-col justify-between p-4 sm:p-5 rounded-3xl border border-pink-500/30 bg-[#12071a]/90 backdrop-blur-2xl hover:border-pink-400 shadow-xl hover:shadow-[0_0_35px_rgba(244,63,94,0.3)] transition cursor-pointer overflow-hidden active:scale-95"
            >
              <div>
                {/* Main Big Picture (Clean, unobstructed DP thumbnail) */}
                <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-slate-900 border border-pink-500/30 shrink-0">
                  <img
                    src={subjects.find((s) => s.id === 'exclusive_content')?.avatarUrl || "/exclusive-content-dp.jpg"}
                    alt="Exclusive Content"
                    className="w-full h-full object-cover object-center scale-105 group-hover:scale-110 transition-transform duration-500"
                  />
                </div>

                {/* Batch Information */}
                <div className="pt-3.5">
                  <h3 className="text-base sm:text-lg font-black text-white tracking-wide uppercase truncate flex items-center gap-1.5 group-hover:text-pink-400 transition-colors">
                    <span>Exclusive Content</span>
                  </h3>
                  <p className="text-[11px] sm:text-xs text-pink-200/70 font-medium line-clamp-1 mt-0.5">
                    Videos &amp; Photos with Auto-Thumbnail Detection
                  </p>
                </div>
              </div>

              {/* Card Footer */}
              <div className="flex items-center justify-between pt-3.5 mt-3 border-t border-white/10 text-xs">
                {/* Small Glass Frosted UI 'PAID' Badge */}
                <div className="relative inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg overflow-hidden backdrop-blur-md bg-amber-500/15 border border-amber-400/40 shadow-[0_0_12px_rgba(245,158,11,0.3)] select-none">
                  <span className="relative z-10 w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shadow-[0_0_6px_#f59e0b]" />
                  <span className="relative z-10 text-[10px] sm:text-[11px] font-mono font-black uppercase tracking-wider text-amber-300 drop-shadow-[0_0_6px_rgba(245,158,11,0.6)]">
                    Paid
                  </span>
                </div>

                <span className="inline-flex items-center gap-1.5 text-xs font-black text-pink-400 uppercase tracking-wider group-hover:translate-x-1 transition-transform">
                  <span>Open Exclusive</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW LEVEL 2: SUBJECT DIRECTORY (Inside Aarambh Batch) */}
      {currentView !== 'root' && (
        <div key={currentView} className="space-y-4 animate-blur-transition animate-os-morph">
          {/* Breadcrumb Navigation Bar */}
          <div className="rounded-2xl border border-white/10 bg-[#080d20] p-3 flex items-center justify-between text-xs font-bold text-slate-300">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentView('root')}
                className="flex items-center gap-1.5 text-slate-400 hover:text-cyan-400 transition cursor-pointer"
              >
                <span>Batches</span>
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
              <span className="uppercase font-black text-cyan-400">
                {currentView === 'aarambh' ? 'Aarambh Batch 2.0' : 'MPS Works'}
              </span>
            </div>
            <button
              onClick={() => setCurrentView('root')}
              className="text-xs font-mono font-bold text-slate-400 hover:text-white transition cursor-pointer"
            >
              ← Back to Batches
            </button>
          </div>

          {/* Search Bar for Aarambh / Standard Subjects */}
          {currentView !== 'exclusive' && (
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search subjects..."
                className="w-full rounded-2xl border border-white/10 bg-slate-900/90 pl-10 pr-4 py-2.5 text-xs font-bold text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none transition"
              />
            </div>
          )}

          {/* Category Filter Pills (Aarambh Only) */}
          {currentView === 'aarambh' && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none text-xs font-bold">
              {CATEGORY_TABS.map((cat) => (
                <button
                  key={cat}
                  onClick={() => {
                    setSelectedCategory(cat);
                    playSound('click', soundEnabled);
                    triggerHaptic('light', hapticsEnabled);
                  }}
                  className={`px-3 py-1.5 rounded-full whitespace-nowrap transition cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-cyan-500 text-slate-950 font-black shadow-sm'
                      : 'bg-slate-900/90 text-slate-300 hover:text-white border border-white/10'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {/* Small Sized Subject Folders Arranged Next to Each Other in Compact Grid (Aarambh / MPS batches only; excluded in Exclusive Content where big dedicated cards are used) */}
          {currentView !== 'exclusive' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3.5">
              {filteredSubjects.map((s, idx) => {
                const allForSubject = studyMaterials.filter((m) => m.subjectId === s.id);
                const isVideoDp = Boolean(s.avatarUrl?.endsWith('.mp4') || s.avatarUrl?.endsWith('.webm') || s.id === 'mps_works' || s.id === 'mps');
                const dpImage = s.avatarUrl || '/mps-poster.jpg';

                return (
                  <div
                    key={s.id}
                    style={{ animationDelay: `${idx * 35}ms` }}
                    onClick={() => handleSelectSubject(s.id)}
                    className="group folder-hover-premium animate-folder-pop interactive-card hardware-accelerated cv-auto relative flex flex-col justify-between p-2.5 sm:p-3 rounded-2xl border border-white/10 hover:border-cyan-400/80 bg-[#0a0f1d]/90 backdrop-blur-xl shadow-md hover:shadow-cyan-500/10 transition-all duration-150 cursor-pointer overflow-hidden active:scale-95"
                  >
                    {/* Compact Folder Preview Image / Video */}
                    <div className="relative aspect-[16/11] w-full rounded-xl overflow-hidden bg-slate-950 border border-white/10 flex items-center justify-center shadow-inner group/img">
                      {isVideoDp ? (
                        <VideoDp
                          src={s.avatarUrl || '/assets/aistudio/VID-20261106-WA0016_1__3ea47156.mp4'}
                          poster="/mps-poster.jpg"
                          className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <img
                          src={dpImage}
                          alt={s.title}
                          loading="eager"
                          decoding="async"
                          onError={(e) => {
                            const target = e.currentTarget;
                            if (s.id === 'marathon' && !target.src.includes('marathon-cover.jpg')) {
                              target.src = '/marathon-cover.jpg';
                            } else if (!target.src.includes('mps-poster.jpg')) {
                              target.src = '/mps-poster.jpg';
                            }
                          }}
                          className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-200"
                        />
                      )}
                      {/* Subtle bottom gradient */}
                      <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />
                    </div>

                    {/* Clean Compact Subject Title & Count */}
                    <div className="min-w-0 w-full pt-2 pb-0.5">
                      <h4 className="text-xs sm:text-sm font-black text-white group-hover:text-cyan-400 transition truncate tracking-wide uppercase">
                        {s.title}
                      </h4>
                      <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-mono font-bold text-slate-400 mt-1">
                        <span>
                          {allForSubject.length > 0 ? `${allForSubject.length} Files` : '0 Files'}
                        </span>
                        <span className="text-cyan-400 font-black uppercase text-[10px] sm:text-xs group-hover:translate-x-0.5 transition-transform">
                          →
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Secret Code Verification Modal for Exclusive Content Folder */}
      <ExclusiveSecretCodeModal
        isOpen={isExclusiveSecretModalOpen}
        onClose={() => setIsExclusiveSecretModalOpen(false)}
        onSuccess={() => {
          openFolderWithLoading(() => {
            onSelectSubject('exclusive_content');
          });
        }}
      />
    </div>
  );
};
