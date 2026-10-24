import React, { useState } from 'react';
import { useStudy } from '../context/StudyContext';
import {
  Folder,
  ArrowRight,
  Search,
  ChevronRight
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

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
  const [currentView, setCurrentView] = useState<'root' | 'aarambh' | 'mps'>('root');
  const [selectedCategory, setSelectedCategory] = useState<string>('All (Class 10th)');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const handleOpenBatch = (batch: 'aarambh' | 'mps') => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    openFolderWithLoading(() => {
      if (batch === 'mps') {
        onSelectSubject('mps_works');
      } else {
        setCurrentView('aarambh');
      }
    });
  };

  const handleSelectSubject = (subjectId: string) => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    openFolderWithLoading(() => {
      onSelectSubject(subjectId);
    });
  };

  const filteredSubjects = subjects.filter((s) => {
    if (currentView === 'aarambh' && s.id === 'mps_works') return false;
    if (currentView === 'mps' && s.id !== 'mps_works') return false;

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
          <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-6 sm:p-8 shadow-xs transition-colors">
            {/* Ambient Background Glows */}
            <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-blue-100/60 dark:bg-blue-600/10 blur-3xl" />
            <div className="pointer-events-none absolute -left-20 -bottom-20 h-72 w-72 rounded-full bg-sky-100/60 dark:bg-cyan-600/10 blur-3xl" />

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              {/* Left Column: Portal Badge, Main Heading & Subtitle */}
              <div className="space-y-3 max-w-2xl">
                <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-100/80 dark:border-blue-900/50 px-3 py-1 text-xs font-black text-blue-600 dark:text-blue-400">
                  <span>★ 2026 - 27 Academic Batches Portal</span>
                </div>
                <h1 className="text-2xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight leading-tight">
                  Unlock Your Potential with{' '}
                  <span className="text-blue-500 dark:text-blue-400">Study Alpha </span>
                  <span className="text-yellow-400 font-black drop-shadow-[0_0_12px_rgba(250,204,21,0.8)] uppercase">Pro</span>
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium leading-relaxed max-w-xl">
                  Access premium recorded lectures, curated PDF study materials, interactive practice mock tests, and comprehensive revision notes crafted by expert faculty.
                </p>
              </div>

              {/* Right Column: Study Batches & Free Access Dashboard Stats Card */}
              <div className="flex items-center gap-4 sm:gap-6 bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200/60 dark:border-white/10 p-4 sm:p-5 rounded-2xl shrink-0">
                <div className="text-center px-3 border-r border-slate-200 dark:border-white/10">
                  <span className="block text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono">
                    STUDY
                  </span>
                  <span className="text-[10px] font-black tracking-wider text-slate-400 uppercase">
                    BATCHES 2026-27
                  </span>
                </div>
                <div className="text-center px-3">
                  <span className="block text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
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

          {/* Symmetrical, Same Size Folders for Aarambh Batch & MPS Works */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
            {/* Aarambh Batch Folder */}
            <div
              onClick={() => handleOpenBatch('aarambh')}
              className="group folder-hover-premium animate-bouncy-subfolder interactive-card hardware-accelerated relative flex flex-col justify-between p-4 sm:p-5 rounded-3xl border border-white/10 bg-[#0a0f1d]/90 backdrop-blur-2xl hover:border-cyan-400/80 shadow-xl hover:shadow-cyan-500/10 transition cursor-pointer overflow-hidden active:scale-95"
            >
              <div className="relative aspect-video sm:aspect-[16/10] md:aspect-video w-full rounded-2xl overflow-hidden bg-slate-950 border border-white/10 flex items-center justify-center shadow-inner shrink-0 group/cover">
                <img
                  src="/aarambh-batch.jpeg"
                  alt="Aarambh Batch 2.0"
                  loading="eager"
                  decoding="async"
                  className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/90 via-black/30 to-transparent pointer-events-none" />

                <div className="absolute bottom-3 left-3 right-3 z-10 flex items-center justify-between">
                  <div>
                    <h3 className="text-base sm:text-lg font-black text-white tracking-wide uppercase truncate">
                      Aarambh Batch 2.0
                    </h3>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3.5 mt-3 border-t border-white/10 text-xs">
                {/* Small Glass Frosted UI 'FREE' Badge with Reflection and Refraction */}
                <div className="relative inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg overflow-hidden backdrop-blur-md bg-emerald-500/10 border border-emerald-400/35 shadow-[0_0_12px_rgba(16,185,129,0.2)] select-none">
                  <span className="relative z-10 w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_6px_#34d399]" />
                  <span className="relative z-10 text-[10px] sm:text-[11px] font-mono font-black uppercase tracking-wider text-emerald-400 drop-shadow-[0_0_6px_rgba(52,211,153,0.6)]">
                    Free
                  </span>
                </div>

                <span className="inline-flex items-center gap-1.5 text-xs font-black text-cyan-400 uppercase tracking-wider group-hover:translate-x-1 transition-transform">
                  <span>Open Batch</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>

            {/* MPS Works Folder - EXACT SAME SIZE */}
            <div
              onClick={() => handleOpenBatch('mps')}
              className="group folder-hover-premium animate-bouncy-subfolder interactive-card hardware-accelerated relative flex flex-col justify-between p-4 sm:p-5 rounded-3xl border border-white/10 bg-[#0a0f1d]/90 backdrop-blur-2xl hover:border-rose-400/80 shadow-xl hover:shadow-rose-500/10 transition cursor-pointer overflow-hidden active:scale-95"
              style={{ animationDelay: '40ms' }}
            >
              <div className="relative aspect-video sm:aspect-[16/10] md:aspect-video w-full rounded-2xl overflow-hidden bg-slate-950 border border-white/10 flex items-center justify-center shadow-inner shrink-0 group/cover">
                <video
                  src="/mps-video.mp4"
                  poster="/mps-poster.jpg"
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/90 via-black/30 to-transparent pointer-events-none" />

                <div className="absolute bottom-3 left-3 right-3 z-10 flex items-center justify-between">
                  <div>
                    <h3 className="text-base sm:text-lg font-black text-white tracking-wide uppercase truncate">
                      MPS Works
                    </h3>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3.5 mt-3 border-t border-white/10 text-xs">
                {/* Small Glass Frosted UI 'FREE' Badge with Reflection and Refraction */}
                <div className="relative inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg overflow-hidden backdrop-blur-md bg-emerald-500/10 border border-emerald-400/35 shadow-[0_0_12px_rgba(16,185,129,0.2)] select-none">
                  <span className="relative z-10 w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_6px_#34d399]" />
                  <span className="relative z-10 text-[10px] sm:text-[11px] font-mono font-black uppercase tracking-wider text-emerald-400 drop-shadow-[0_0_6px_rgba(52,211,153,0.6)]">
                    Free
                  </span>
                </div>

                <span className="inline-flex items-center gap-1.5 text-xs font-black text-rose-400 uppercase tracking-wider group-hover:translate-x-1 transition-transform">
                  <span>Open Folder</span>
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
              <span className="text-cyan-400 uppercase">
                {currentView === 'aarambh' ? 'Aarambh Batch 2.0' : 'MPS Works'}
              </span>
            </div>
            <button
              onClick={() => setCurrentView('root')}
              className="text-xs font-mono font-bold text-slate-400 hover:text-white transition cursor-pointer"
            >
              ← Back
            </button>
          </div>

          {/* Search Bar */}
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

          {/* Small Sized Subject Folders Arranged Next to Each Other in Compact Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3.5">
            {filteredSubjects.map((s, idx) => {
              const allForSubject = studyMaterials.filter((m) => m.subjectId === s.id);
              const lectureCount = allForSubject.filter(
                (m) =>
                  m.subFolderId === 'lecture' ||
                  m.type === 'video' ||
                  /\.(mp4|webm)/i.test(m.driveUrl || '')
              ).length;
              const isVideoDp = s.avatarUrl?.endsWith('.mp4') || s.id === 'mps';
              const dpImage = s.avatarUrl || '/mps-poster.jpg';

              return (
                <div
                  key={s.id}
                  style={{ animationDelay: `${idx * 30}ms` }}
                  onClick={() => handleSelectSubject(s.id)}
                  className="group folder-hover-premium animate-bouncy-subfolder interactive-card hardware-accelerated cv-auto relative flex flex-col justify-between p-2.5 sm:p-3 rounded-2xl border border-white/10 hover:border-cyan-400/80 bg-[#0a0f1d]/90 backdrop-blur-xl shadow-md hover:shadow-cyan-500/10 transition-all duration-150 cursor-pointer overflow-hidden active:scale-95"
                >
                  {/* Compact Folder Preview Image / Video */}
                  <div className="relative aspect-[16/11] w-full rounded-xl overflow-hidden bg-slate-950 border border-white/10 flex items-center justify-center shadow-inner group/img">
                    {isVideoDp ? (
                      <video
                        src={s.avatarUrl || '/mps-video.mp4'}
                        poster="/mps-poster.jpg"
                        autoPlay
                        loop
                        muted
                        playsInline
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
                        {allForSubject.length > 0
                          ? (lectureCount > 0 ? `${lectureCount} Lects` : `${allForSubject.length} Files`)
                          : '0 Files'}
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
        </div>
      )}
    </div>
  );
};
