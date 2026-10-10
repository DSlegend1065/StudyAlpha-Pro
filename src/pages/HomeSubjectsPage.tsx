import React, { useState } from 'react';
import {
  Search,
  ArrowRight,
  Folder,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  PlayCircle,
  FileText,
  Clock,
  Layers,
  BookOpen,
  Award,
  CheckCircle2,
  Lock,
  Maximize2,
  Flower2
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { useAuth } from '../context/AuthContext';
import { SubjectId, StudyMaterial } from '../types';
import { ContentLoadingSpinner } from '../components/ContentLoadingSpinner';
import { CustomFolderDP } from '../components/CustomFolderDP';
import { browserAgent } from '../utils/browserAgent';
import { isMmsUnlocked } from '../utils/mmsSecurity';
import { MmsAccessModal } from '../components/MmsAccessModal';
import { FullScreenImageModal } from '../components/FullScreenImageModal';

interface HomeSubjectsPageProps {
  onSelectSubject: (subjectId: SubjectId) => void;
  onOpenKeyModal: () => void;
  onOpenAdModal?: () => void;
}

const AARAMBH_CATEGORY_TABS = [
  'All (Class 10th)',
  'Marathon 🏃',
  'Science (Phy/Chem/Bio)',
  'Mathematics',
  'Languages (Eng/Hindi)',
  'Social Science & IT'
];

export const HomeSubjectsPage: React.FC<HomeSubjectsPageProps> = ({
  onSelectSubject,
  onOpenKeyModal,
  onOpenAdModal
}) => {
  const { subjects, studyMaterials } = useStudy();
  const { profile, isAdmin, isAccessExpired, canGenerateKey } = useAuth();

  const [activeBatch, setActiveBatch] = useState<'root' | 'aarambh' | 'mps'>('root');
  const [selectedCategory, setSelectedCategory] = useState<string>('All (Class 10th)');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [loadingSubjectId, setLoadingSubjectId] = useState<SubjectId | null>(null);
  const [isBatchLoading, setIsBatchLoading] = useState<string | null>(null);

  // MMS 💀 Passcode Modal State
  const [isMmsModalOpen, setIsMmsModalOpen] = useState<boolean>(false);
  const [pendingMmsSubjectId, setPendingMmsSubjectId] = useState<SubjectId | null>(null);

  // Full Screen Profile Picture Lightbox State
  const [fullScreenImageSrc, setFullScreenImageSrc] = useState<string | null>(null);

  const handleOpenBatch = (batchId: 'aarambh' | 'mps') => {
    setIsBatchLoading(batchId);
    setTimeout(() => {
      setIsBatchLoading(null);
      setActiveBatch(batchId);
    }, 400);
  };

  const handleExploreSubjectClick = (subjectId: SubjectId) => {
    if (subjectId === 'mms') {
      return;
    }

    setLoadingSubjectId(subjectId);
    
    // Secret background browser agent pre-audits and indexes the streams silently
    const relevantMaterials = studyMaterials.filter((m) => m.subjectId === subjectId);
    browserAgent.auditDriveStreams(relevantMaterials);
    browserAgent.optimizeNotesReading(relevantMaterials);

    // Smooth pleasant loading transition
    setTimeout(() => {
      setLoadingSubjectId(null);
      onSelectSubject(subjectId);
    }, 400);
  };

  // Filter subjects based on active batch, search & category
  const filteredSubjects = subjects.filter((subj) => {
    // Temporarily remove MMS folder from the web as requested
    if (subj.id === 'mms') return false;

    if (activeBatch === 'aarambh' && subj.id === 'mps_works') return false;
    if (activeBatch === 'mps' && subj.id !== 'mps_works') return false;

    const matchesSearch =
      subj.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      subj.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      subj.code.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;

    if (activeBatch === 'aarambh') {
      if (selectedCategory === 'All (Class 10th)') return true;
      if (selectedCategory === 'Marathon 🏃') return subj.id === 'marathon';
      if (selectedCategory === 'Science (Phy/Chem/Bio)') return subj.id === 'physics' || subj.id === 'chemistry' || subj.id === 'biology';
      if (selectedCategory === 'Mathematics') return subj.id === 'math';
      if (selectedCategory === 'Languages (Eng/Hindi)') return subj.id === 'english' || subj.id === 'hindi';
      if (selectedCategory === 'Social Science & IT') return subj.id === 'sst' || subj.id === 'it';
    }

    return true;
  });

  return (
    <div className="space-y-6 pb-20 md:pb-12 max-w-7xl mx-auto select-none font-sans">
      
      {/* 1. HERO BANNER - Clean Class 10th AMOLED/Light styling */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-6 sm:p-8 shadow-xs transition-colors">
        
        {/* Subtle Background Glow */}
        <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-blue-100/60 dark:bg-blue-600/10 blur-3xl" />
        <div className="pointer-events-none absolute -left-20 -bottom-20 h-72 w-72 rounded-full bg-sky-100/60 dark:bg-cyan-600/10 blur-3xl" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          
          {/* Left Text Column */}
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-100/80 dark:border-blue-900/50 px-3 py-1 text-xs font-black text-blue-600 dark:text-blue-400">
              <span>★ 2026 - 27 Academic Batches Portal</span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight leading-tight">
              Unlock Your Potential with <span className="text-blue-600 dark:text-blue-400">Study Alpha Pro</span>
            </h1>

            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium leading-relaxed max-w-xl">
              Access premium recorded lectures, curated PDF study materials, interactive practice mock tests, and comprehensive revision notes crafted by expert faculty.
            </p>

            {onOpenAdModal && (
              <div className="pt-2 flex flex-wrap items-center gap-3">
                {canGenerateKey ? (
                  <button
                    onClick={onOpenAdModal}
                    className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 px-4 py-2.5 text-xs font-black uppercase tracking-wider shadow-md transition active:scale-95 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 fill-current" />
                    <span>Get 25h Free Key (Watch 4-Min Sponsored Ads)</span>
                  </button>
                ) : (
                  <button
                    onClick={onOpenAdModal}
                    className="flex items-center gap-2 rounded-2xl bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-300 dark:border-white/10 text-slate-700 dark:text-slate-300 px-4 py-2.5 text-xs font-black uppercase tracking-wider shadow-2xs transition active:scale-95 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5 text-rose-500" />
                    <span>Key Active (Locked Until Expiry)</span>
                  </button>
                )}
                <span className="text-[11px] font-bold text-slate-400">
                  {canGenerateKey ? '⚡ 100% Free instant access pass' : '🔒 1 key per cycle active'}
                </span>
              </div>
            )}
          </div>

          {/* Right Statistics Badges Box */}
          <div className="flex items-center gap-4 sm:gap-6 bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200/60 dark:border-white/10 p-4 sm:p-5 rounded-2xl shrink-0">
            <div className="text-center px-3 border-r border-slate-200 dark:border-white/10">
              <span className="block text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">STUDY</span>
              <span className="text-[10px] font-black tracking-wider text-slate-400 dark:text-slate-400 uppercase">BATCHES 2026-27</span>
            </div>

            <div className="text-center px-3">
              <span className="block text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">100%</span>
              <span className="text-[10px] font-black tracking-wider text-slate-400 dark:text-slate-400 uppercase">FREE ACCESS</span>
            </div>
          </div>

        </div>
      </div>

      {/* 2. ROOT VIEW: Available Batch Folders */}
      {activeBatch === 'root' ? (
        <div className="space-y-5 animate-fadeIn">
          
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Folder className="w-5 h-5 text-blue-600" />
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">Study Batches</h2>
            </div>
            <span className="text-xs font-bold text-slate-400">Select a batch folder to explore subjects</span>
          </div>

          {/* BATCH FOLDERS GRID */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

            {/* BATCH CARD 1: Aarambh Batch Class 10th */}
            <div
              onClick={() => handleOpenBatch('aarambh')}
              className="group folder-hover-premium folder-pop-item interactive-card relative rounded-3xl border-2 border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-5 sm:p-6 shadow-sm cursor-pointer overflow-hidden transition-all flex flex-col justify-between"
            >
              {/* Click Loading Overlay */}
              {isBatchLoading === 'aarambh' && (
                <div className="absolute inset-0 z-30 bg-white/95 dark:bg-black/95 backdrop-blur-xs flex items-center justify-center">
                  <ContentLoadingSpinner
                    title="Opening Aarambh Batch Class 10th..."
                    subtitle="Loading subjects and lecture modules"
                  />
                </div>
              )}

              <div className="space-y-4">
                {/* Batch Image Banner */}
                <div className="relative w-full h-48 sm:h-56 rounded-2xl overflow-hidden bg-slate-950 border border-slate-200/90 dark:border-white/15 shadow-sm group/dp">
                  <img
                    src="/aarambh-batch.jpeg"
                    alt="Aarambh Batch Class 10th Profile Picture"
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                    className="w-full h-full object-cover object-top group-hover/dp:scale-105 transition-transform duration-500"
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      target.onerror = null;
                      target.src = 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=800&auto=format&fit=crop&q=80';
                    }}
                  />
                  
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-black/20 pointer-events-none" />
                  
                  <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-blue-600/95 backdrop-blur-md px-3 py-1 text-[10px] font-black text-white uppercase tracking-wider shadow-md">
                    <Sparkles className="w-3 h-3 text-amber-300 fill-amber-300" />
                    <span>★ OFFICIAL BATCH</span>
                  </div>

                  <div className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-emerald-600/95 backdrop-blur-md px-2.5 py-1 text-[10px] font-black text-white uppercase tracking-wider shadow-md">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>VERIFIED</span>
                  </div>

                  <div className="absolute bottom-3 left-3.5 right-3.5 text-white">
                    <h3 className="text-base sm:text-lg font-black tracking-tight uppercase text-white drop-shadow-sm">
                      Aarambh Batch Class 10th
                    </h3>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-800/60 px-2.5 py-0.5 text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase">
                      CLASS 10TH BATCH 2026-27
                    </span>
                    <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-100 dark:border-emerald-800/60 px-2.5 py-0.5 text-[10px] font-black text-emerald-700 dark:text-emerald-300 uppercase">
                      100% FREE
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
                    Complete all-in-one academic batch for CBSE &amp; State Boards Class 10th. Includes Mathematics, Physics, Chemistry, Biology, English, Hindi, Social Science, Information Technology, Marathon &amp; MMS 💀.
                  </p>
                </div>
              </div>

              <div className="pt-4 flex items-center justify-between border-t border-slate-100 dark:border-white/10 mt-4">
                <span className="text-xs font-black text-blue-600 dark:text-blue-400 flex items-center gap-1 group-hover:translate-x-1 transition">
                  <span>Explore Class 10th subjects</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenBatch('aarambh');
                  }}
                  className="flex items-center gap-2 rounded-2xl bg-slate-900 dark:bg-blue-600 group-hover:bg-blue-600 text-white px-5 py-2.5 text-xs font-black uppercase tracking-wider transition active:scale-95 shadow-md cursor-pointer"
                >
                  <span>OPEN BATCH</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* BATCH CARD 2: MPS Batch 🥀 */}
            <div
              onClick={() => handleOpenBatch('mps')}
              style={{ animationDelay: '80ms' }}
              className="group folder-hover-premium folder-pop-item interactive-card relative rounded-3xl border-2 border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-5 sm:p-6 shadow-sm cursor-pointer overflow-hidden transition-all flex flex-col justify-between"
            >
              {/* Click Loading Overlay */}
              {isBatchLoading === 'mps' && (
                <div className="absolute inset-0 z-30 bg-white/95 dark:bg-black/95 backdrop-blur-xs flex items-center justify-center">
                  <ContentLoadingSpinner
                    title="Opening MPS Batch 🥀..."
                    subtitle="Loading MPS works, lectures, notes & sample papers"
                  />
                </div>
              )}

              <div className="space-y-4">
                {/* Batch Image Banner */}
                <div className="relative w-full h-48 sm:h-56 rounded-2xl overflow-hidden bg-gradient-to-tr from-rose-950 via-pink-950 to-purple-950 border border-rose-500/30 shadow-sm flex items-center justify-center p-4 text-center group/dp">
                  <div className="absolute inset-0 bg-[radial-gradient(#f43f5e_1px,transparent_1px)] [background-size:16px_16px] opacity-20" />
                  
                  <div className="relative z-10 flex flex-col items-center justify-center space-y-2">
                    <div className="h-14 w-14 rounded-2xl bg-rose-500/20 border border-rose-400/40 flex items-center justify-center text-rose-300 shadow-lg">
                      <Flower2 className="w-8 h-8 text-rose-400 animate-pulse" />
                    </div>
                    <h3 className="text-xl font-black text-white tracking-wider uppercase drop-shadow-md">
                      MPS BATCH 🥀
                    </h3>
                    <p className="text-[10px] font-mono text-rose-300 font-bold uppercase">
                      Exclusive MPS Works &amp; Modules
                    </p>
                  </div>

                  <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-rose-600/95 backdrop-blur-md px-3 py-1 text-[10px] font-black text-white uppercase tracking-wider shadow-md">
                    <Sparkles className="w-3 h-3 text-amber-300 fill-amber-300" />
                    <span>🥀 MPS EXCLUSIVE</span>
                  </div>

                  <div className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-emerald-600/95 backdrop-blur-md px-2.5 py-1 text-[10px] font-black text-white uppercase tracking-wider shadow-md">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>VERIFIED</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-rose-50 dark:bg-rose-950/60 border border-rose-200/80 dark:border-rose-800/60 px-2.5 py-0.5 text-[10px] font-black text-rose-600 dark:text-rose-400 uppercase">
                      MPS BATCH 2026-27
                    </span>
                    <span className="rounded-md bg-purple-50 dark:bg-purple-950/60 border border-purple-200/80 dark:border-purple-800/60 px-2.5 py-0.5 text-[10px] font-black text-purple-700 dark:text-purple-300 uppercase">
                      EXCLUSIVE ACCESS
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
                    Dedicated batch for MPS works. Includes 🎬 Lecture, 📝 Notes, ❓ Q and A, and 💀 Sample papers 💀 subfolders.
                  </p>
                </div>
              </div>

              <div className="pt-4 flex items-center justify-between border-t border-slate-100 dark:border-white/10 mt-4">
                <span className="text-xs font-black text-rose-600 dark:text-rose-400 flex items-center gap-1 group-hover:translate-x-1 transition">
                  <span>Explore MPS batch folders</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenBatch('mps');
                  }}
                  className="flex items-center gap-2 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white px-5 py-2.5 text-xs font-black uppercase tracking-wider transition active:scale-95 shadow-md cursor-pointer"
                >
                  <span>OPEN MPS BATCH</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

          </div>

        </div>
      ) : (
        
        /* 3. INSIDE BATCH VIEW: Subject Folders */
        <div className="space-y-5 animate-fadeIn">
          
          {/* Breadcrumb Navigation Bar */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-3.5 shadow-2xs flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
              <button
                onClick={() => setActiveBatch('root')}
                className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 shrink-0 font-bold transition cursor-pointer"
              >
                <Folder className="w-4 h-4 text-slate-400" />
                <span>Home</span>
              </button>

              <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 shrink-0" />

              <span className="text-blue-600 dark:text-blue-400 font-black shrink-0">
                {activeBatch === 'aarambh' ? 'Aarambh Batch Class 10th' : 'MPS Batch 🥀'}
              </span>
            </div>

            <button
              onClick={() => setActiveBatch('root')}
              className="flex items-center gap-1 text-[11px] font-black text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shrink-0 bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 px-3 py-1.5 rounded-xl transition cursor-pointer border border-slate-200/80 dark:border-white/10"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Back to Batches</span>
            </button>
          </div>

          {/* Category Pills Bar & Search */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {activeBatch === 'aarambh' ? 'Class 10th Subjects' : 'MPS Batch Folders'}
                </span>
                <span className="rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 text-[10px] font-black px-2 py-0.5 border border-blue-200/50 dark:border-blue-800/60">
                  {filteredSubjects.length}
                </span>
              </div>

              {/* Search Bar */}
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search subject or folder..."
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-xs font-bold text-slate-800 dark:text-white placeholder-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/40 focus:outline-none transition shadow-2xs"
                />
              </div>
            </div>

            {/* Category Pills Bar for Aarambh Batch */}
            {activeBatch === 'aarambh' && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none text-xs font-bold swipe-motion-blur-x">
                {AARAMBH_CATEGORY_TABS.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-1.5 rounded-full whitespace-nowrap transition border cursor-pointer interactive-card ${
                      selectedCategory === cat
                        ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600 shadow-xs'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Subjects Grid */}
          {filteredSubjects.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-12 text-center space-y-3">
              <Folder className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
              <h3 className="text-base font-black text-slate-800 dark:text-white">No Subjects Found</h3>
              <p className="text-xs text-slate-400 font-bold">
                Try changing your search term or category filters.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 gap-5">
              {filteredSubjects.map((subj, idx) => {
                const mats = studyMaterials.filter((m) => m.subjectId === subj.id);
                const totalCount = mats.length;
                const videoCount = mats.filter(
                  (m) => m.subFolderId === 'lecture' || (!m.subFolderId && m.type === 'video' && !['acp', 'notes', 'dpp', 'module', 'test'].includes(m.subFolderId || ''))
                ).length;
                const pdfCount = mats.filter(
                  (m) => m.subFolderId !== 'lecture' && m.type !== 'video'
                ).length;

                const isCurrentLoading = loadingSubjectId === subj.id;

                return (
                  <div
                    key={subj.id}
                    onClick={() => handleExploreSubjectClick(subj.id)}
                    style={{ animationDelay: `${Math.min(idx * 45, 450)}ms` }}
                    className="group folder-hover-premium folder-pop-item interactive-card relative aspect-square flex flex-col justify-between rounded-3xl border-2 border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-4 sm:p-5 shadow-sm hover:border-blue-500 hover:shadow-xl transition-all duration-300 cursor-pointer overflow-hidden"
                  >
                    {/* Click Loading Overlay */}
                    {isCurrentLoading && (
                      <div className="absolute inset-0 z-30 bg-white/95 dark:bg-black/95 backdrop-blur-xs flex items-center justify-center p-3">
                        <ContentLoadingSpinner
                          title={`Loading ${subj.title}...`}
                          subtitle="Preparing video lectures and notes"
                        />
                      </div>
                    )}

                    {/* 1. Top Badges Row */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 px-2 py-0.5 text-[10px] font-mono font-black text-slate-600 dark:text-slate-300">
                        {idx + 1 < 10 ? `0${idx + 1}` : idx + 1}
                      </span>
                      <span className="rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/60 px-2 py-0.5 text-[10px] font-black text-emerald-700 dark:text-emerald-300 tracking-wider">
                        ★ FREE
                      </span>
                    </div>

                    {/* 2. Middle Subject Profile Banner Graphic */}
                    <div className="relative my-2 h-28 sm:h-32 w-full rounded-2xl overflow-hidden bg-gradient-to-tr from-slate-900 via-blue-950 to-indigo-950 border border-slate-100/20 flex items-center justify-center p-3 text-center shrink-0">
                      {(subj.avatarUrl || subj.id === 'mms') ? (
                        <>
                          <img
                            src={subj.avatarUrl || '/Girl.jpg'}
                            alt={subj.title}
                            loading="eager"
                            decoding="async"
                            fetchPriority="high"
                            className="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
                          
                          {/* Full Screen Image Button Badge */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFullScreenImageSrc(subj.avatarUrl || '/Girl.jpg');
                            }}
                            className="absolute top-2 right-2 z-20 flex items-center gap-1 bg-black/70 hover:bg-black/90 text-amber-300 border border-amber-400/40 px-2 py-1 rounded-lg text-[10px] font-bold transition active:scale-95 cursor-pointer backdrop-blur-xs"
                            title="View Full Screen Profile Image in Actual Size"
                          >
                            <Maximize2 className="w-3 h-3 text-amber-300" />
                            <span className="hidden xs:inline">FULLSCREEN</span>
                          </button>
                        </>
                      ) : (
                        <div className="absolute inset-0 opacity-20 bg-[radial-gradient(#38bdf8_1px,transparent_1px)] [background-size:14px_16px]" />
                      )}
                      
                      <div className="relative z-10 text-center space-y-1">
                        <span className="inline-block px-2 py-0.5 rounded bg-blue-500/30 border border-blue-400/40 text-[9px] font-black text-sky-200 uppercase tracking-widest backdrop-blur-xs">
                          {subj.id === 'mms' ? '🔒 PROTECTED FOLDER' : subj.id === 'mps_works' ? '🥀 MPS BATCH' : 'CLASS 10TH • 2026-27'}
                        </span>
                        <h3 className="text-base sm:text-lg font-black text-white tracking-wide uppercase drop-shadow-md">
                          {subj.title}
                        </h3>
                        <p className="text-[10px] font-bold text-sky-300 font-mono uppercase drop-shadow">
                          {subj.id === 'mms' ? (isMmsUnlocked() ? 'UNLOCKED' : 'ENTER PASSCODE') : subj.id === 'mps_works' ? 'MPS Works 🥀' : 'Class 10th'}
                        </p>
                      </div>
                    </div>

                    {/* 3. Subject Full Title & Real-Time Counts */}
                    <div className="space-y-1 my-1">
                      <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition truncate uppercase">
                        {subj.title}
                      </h4>

                      <p className="text-[10px] sm:text-[11px] font-black text-slate-500 dark:text-slate-400 font-mono tracking-tight truncate">
                        {totalCount > 0
                          ? `${videoCount > 0 ? `${videoCount} LECTURES • ` : ''}${pdfCount} FILES`
                          : 'STUDY MATERIALS READY'}
                      </p>
                    </div>

                    {/* 4. Bottom Row: Code & Explore Action Button */}
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/10 shrink-0">
                      <span className="text-[10px] sm:text-[11px] font-black text-slate-500 dark:text-slate-400 font-mono">
                        {subj.code}
                      </span>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleExploreSubjectClick(subj.id);
                        }}
                        className="flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-blue-600 dark:hover:bg-blue-600 text-white px-3.5 py-1.5 text-[11px] font-black uppercase tracking-wider transition active:scale-95 shadow-xs cursor-pointer border border-transparent dark:border-white/10"
                      >
                        <span>EXPLORE</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                  </div>
                );
              })}
            </div>
          )}

        </div>
      )}

      {/* MMS 💀 Protected Access Passcode Modal */}
      <MmsAccessModal
        isOpen={isMmsModalOpen}
        onClose={() => {
          setIsMmsModalOpen(false);
          setPendingMmsSubjectId(null);
        }}
        onSuccess={() => {
          setIsMmsModalOpen(false);
          if (pendingMmsSubjectId) {
            handleExploreSubjectClick(pendingMmsSubjectId);
            setPendingMmsSubjectId(null);
          }
        }}
      />

      {/* Full Screen Image Lightbox Modal */}
      <FullScreenImageModal
        isOpen={!!fullScreenImageSrc}
        onClose={() => setFullScreenImageSrc(null)}
        src={fullScreenImageSrc || '/Girl.jpg'}
        title="Profile Picture — Full Resolution Actual Size"
      />

    </div>
  );
};
