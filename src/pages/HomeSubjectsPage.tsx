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
  Lock
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { useAuth } from '../context/AuthContext';
import { SubjectId } from '../types';
import { ContentLoadingSpinner } from '../components/ContentLoadingSpinner';
import { CustomFolderDP } from '../components/CustomFolderDP';
import { browserAgent } from '../utils/browserAgent';

interface HomeSubjectsPageProps {
  onSelectSubject: (subjectId: SubjectId) => void;
  onOpenKeyModal: () => void;
  onOpenAdModal?: () => void;
}

const CATEGORY_TABS = [
  'All (Class 10th)',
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

  // Root state: false = Aarambh Batch Class 10th main folder view; true = inside Class 10th subjects
  const [isInsideAarambhBatch, setIsInsideAarambhBatch] = useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('All (Class 10th)');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [loadingSubjectId, setLoadingSubjectId] = useState<SubjectId | null>(null);
  const [isRootBatchLoading, setIsRootBatchLoading] = useState<boolean>(false);

  const handleOpenAarambhBatch = () => {
    setIsRootBatchLoading(true);
    setTimeout(() => {
      setIsRootBatchLoading(false);
      setIsInsideAarambhBatch(true);
    }, 400);
  };

  const handleExploreSubjectClick = (subjectId: SubjectId) => {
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

  // Filter subjects based on search & category (Exclusively Class 10th)
  const filteredSubjects = subjects.filter((subj) => {
    const matchesSearch =
      subj.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      subj.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      subj.code.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;

    if (selectedCategory === 'All (Class 10th)') return true;
    if (selectedCategory === 'Science (Phy/Chem/Bio)') return subj.id === 'physics' || subj.id === 'chemistry' || subj.id === 'biology';
    if (selectedCategory === 'Mathematics') return subj.id === 'math';
    if (selectedCategory === 'Languages (Eng/Hindi)') return subj.id === 'english' || subj.id === 'hindi';
    if (selectedCategory === 'Social Science & IT') return subj.id === 'sst' || subj.id === 'it';
    return true;
  });

  const totalMaterialsCount = studyMaterials.length;
  const totalVideosCount = studyMaterials.filter((m) => m.type === 'video' || m.driveUrl).length;
  const totalNotesCount = studyMaterials.filter((m) => m.type !== 'video' && !m.driveUrl).length;

  return (
    <div className="space-y-6 pb-20 md:pb-12 max-w-7xl mx-auto select-none font-sans">
      
      {/* 1. HERO BANNER - Clean Class 10th AMOLED/Light styling */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-xs">
        
        {/* Subtle Background Glow */}
        <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-blue-100/60 blur-3xl" />
        <div className="pointer-events-none absolute -left-20 -bottom-20 h-72 w-72 rounded-full bg-sky-100/60 blur-3xl" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          
          {/* Left Text Column */}
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 border border-blue-100/80 px-3 py-1 text-xs font-black text-blue-600">
              <span>★ 2026 - 27 Class 10th Academic Batch</span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight leading-tight">
              Unlock Your Potential with <span className="text-blue-600">Study Alpha Pro</span>
            </h1>

            <p className="text-xs sm:text-sm text-slate-500 font-medium leading-relaxed max-w-xl">
              Access premium recorded lectures, curated PDF study materials, interactive practice mock tests, and comprehensive revision notes crafted by expert faculty.
            </p>

            {onOpenAdModal && (
              <div className="pt-2 flex flex-wrap items-center gap-3">
                {canGenerateKey ? (
                  <button
                    onClick={onOpenAdModal}
                    className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 px-4 py-2.5 text-xs font-black uppercase tracking-wider shadow-md transition active:scale-95"
                  >
                    <Sparkles className="w-4 h-4 fill-current" />
                    <span>Get 25h Free Key (Watch 4-Min Sponsored Ads)</span>
                  </button>
                ) : (
                  <button
                    onClick={onOpenAdModal}
                    className="flex items-center gap-2 rounded-2xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 px-4 py-2.5 text-xs font-black uppercase tracking-wider shadow-2xs transition active:scale-95"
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
          <div className="flex items-center gap-4 sm:gap-6 bg-slate-50/80 border border-slate-200/60 p-4 sm:p-5 rounded-2xl shrink-0">
            <div className="text-center px-3 border-r border-slate-200">
              <span className="block text-2xl sm:text-3xl font-black text-slate-900">CLASS 10TH</span>
              <span className="text-[10px] font-black tracking-wider text-slate-400 uppercase">AARAMBH 2.0 BATCH</span>
            </div>

            <div className="text-center px-3">
              <span className="block text-2xl sm:text-3xl font-black text-emerald-600">100%</span>
              <span className="text-[10px] font-black tracking-wider text-slate-400 uppercase">FREE ACCESS</span>
            </div>
          </div>

        </div>
      </div>

      {/* 2. ROOT VIEW: Main Folder "Aarambh Batch Class 10th" */}
      {!isInsideAarambhBatch ? (
        <div className="space-y-4 animate-fadeIn">
          
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Folder className="w-5 h-5 text-blue-600" />
              <h2 className="text-base sm:text-lg font-black text-slate-900">Class 10th Batch Folder</h2>
            </div>
            <span className="text-xs font-bold text-slate-400">Click folder to open batch subjects</span>
          </div>

          {/* MAIN FOLDER CARD: Aarambh Batch Class 10th */}
          <div
            onClick={handleOpenAarambhBatch}
            className="group folder-hover-premium relative rounded-3xl border-2 border-slate-200/90 bg-white p-5 sm:p-8 shadow-sm cursor-pointer overflow-hidden"
          >
            {/* Click Loading Overlay */}
            {isRootBatchLoading && (
              <div className="absolute inset-0 z-30 bg-white/95 backdrop-blur-xs flex items-center justify-center">
                <ContentLoadingSpinner
                  title="Opening Aarambh Batch Class 10th..."
                  subtitle="Loading subjects and lecture modules"
                />
              </div>
            )}

            <div className="flex flex-col md:flex-row items-center gap-6 sm:gap-8">
              
              {/* Batch Profile Picture & Thumbnail (Aarambh Batch Class 10th) */}
              <div className="relative w-full md:w-84 h-56 sm:h-64 rounded-3xl overflow-hidden bg-slate-950 border-2 border-slate-200/90 shadow-md shrink-0 flex items-center justify-center group/dp">
                <img
                  src="/aarambh-batch.jpeg"
                  alt="Aarambh Batch Class 10th Profile Picture"
                  className="w-full h-full object-cover object-top group-hover/dp:scale-105 transition-transform duration-500"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    if (!target.src.endsWith('/aarambh-batch.jpeg')) {
                      target.src = '/aarambh-batch.jpeg';
                    }
                  }}
                />
                
                {/* Visual Gradient Shading for Text Legibility */}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-black/20 pointer-events-none" />
                
                {/* Top Badges */}
                <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-blue-600/95 backdrop-blur-md px-3 py-1 text-[10px] font-black text-white uppercase tracking-wider shadow-md">
                  <Sparkles className="w-3 h-3 text-amber-300 fill-amber-300" />
                  <span>★ OFFICIAL BATCH</span>
                </div>

                <div className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-emerald-600/95 backdrop-blur-md px-2.5 py-1 text-[10px] font-black text-white uppercase tracking-wider shadow-md">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>VERIFIED</span>
                </div>

                {/* Bottom Overlay Label */}
                <div className="absolute bottom-3 left-3.5 right-3.5 text-white">
                  <h3 className="text-base sm:text-lg font-black tracking-tight uppercase text-white drop-shadow-sm">
                    Aarambh Batch Class 10th
                  </h3>
                </div>
              </div>

              {/* Right Content Column */}
              <div className="flex-1 w-full space-y-4">
                
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-blue-50 border border-blue-100 px-2.5 py-0.5 text-[10px] font-black text-blue-600 uppercase">
                      CLASS 10TH BATCH 2026-27
                    </span>
                    <span className="rounded-md bg-emerald-50 border border-emerald-100 px-2.5 py-0.5 text-[10px] font-black text-emerald-700 uppercase">
                      100% FREE ACCESS
                    </span>
                  </div>

                  <h3 className="text-xl sm:text-2xl font-black text-slate-900 group-hover:text-blue-600 transition">
                    Aarambh Batch Class 10th
                  </h3>

                  <p className="text-xs sm:text-sm text-slate-500 font-medium leading-relaxed">
                    Complete all-in-one academic batch for CBSE &amp; State Boards Class 10th. Includes Mathematics, Physics, Chemistry, Biology, English, Hindi, Social Science, and Information Technology.
                  </p>
                </div>

                {/* Open Action Button */}
                <div className="pt-2 flex items-center justify-between">
                  <span className="text-xs font-black text-blue-600 flex items-center gap-1 group-hover:translate-x-1 transition">
                    <span>Click folder to explore subjects</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenAarambhBatch();
                    }}
                    className="flex items-center gap-2 rounded-2xl bg-slate-900 group-hover:bg-blue-600 text-white px-6 py-3 text-xs font-black uppercase tracking-wider transition active:scale-95 shadow-md"
                  >
                    <span>OPEN BATCH</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

              </div>

            </div>
          </div>

        </div>
      ) : (
        
        /* 3. INSIDE AARAMBH BATCH: Subject Folders */
        <div className="space-y-5 animate-fadeIn">
          
          {/* Breadcrumb Navigation Bar */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs flex items-center justify-between text-xs font-bold text-slate-600">
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
              <button
                onClick={() => setIsInsideAarambhBatch(false)}
                className="flex items-center gap-1.5 text-slate-500 hover:text-blue-600 shrink-0 font-bold transition"
              >
                <Folder className="w-4 h-4 text-slate-400" />
                <span>Home</span>
              </button>

              <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />

              <span className="text-blue-600 font-black shrink-0">
                Aarambh Batch Class 10th
              </span>
            </div>

            <button
              onClick={() => setIsInsideAarambhBatch(false)}
              className="flex items-center gap-1 text-[11px] font-black text-slate-600 hover:text-slate-900 shrink-0 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl transition"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Back to Batch Folder</span>
            </button>
          </div>

          {/* Category Pills Bar & Search */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-slate-400">
                  Class 10th Batch Subjects
                </span>
                <span className="rounded-full bg-blue-100 text-blue-800 text-[10px] font-black px-2 py-0.5">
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
                  placeholder="Search subject (e.g. Science, Mathematics, SST...)"
                  className="w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-xs font-bold text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none transition shadow-2xs"
                />
              </div>
            </div>

            {/* Category Pills Bar */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none text-xs font-bold">
              {CATEGORY_TABS.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-1.5 rounded-full whitespace-nowrap transition border ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Subjects Grid with folder-hover-premium animation */}
          {filteredSubjects.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center space-y-3">
              <Folder className="w-10 h-10 mx-auto text-slate-300" />
              <h3 className="text-base font-black text-slate-800">No Subjects Found</h3>
              <p className="text-xs text-slate-400">
                Try changing your search term or category filters.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
              {filteredSubjects.map((subj, idx) => {
                const mats = studyMaterials.filter((m) => m.subjectId === subj.id);
                const totalCount = mats.length;
                const isCurrentLoading = loadingSubjectId === subj.id;

                return (
                  <div
                    key={subj.id}
                    onClick={() => handleExploreSubjectClick(subj.id)}
                    className="group folder-hover-premium relative aspect-square flex flex-col items-center justify-between p-3 sm:p-4 text-center rounded-2xl border border-slate-200/90 bg-white shadow-2xs hover:border-blue-500 hover:shadow-md cursor-pointer overflow-hidden"
                  >
                    {/* Click Loading Overlay */}
                    {isCurrentLoading && (
                      <div className="absolute inset-0 z-30 bg-white/95 backdrop-blur-xs flex items-center justify-center p-2">
                        <ContentLoadingSpinner
                          title="Loading..."
                          subtitle=""
                        />
                      </div>
                    )}

                    {/* Custom Mini Square Folder DP / Icon */}
                    <div className="flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-slate-900 via-blue-900 to-indigo-900 text-white shadow-xs group-hover:scale-105 transition duration-300">
                      <CustomFolderDP
                        type="subject"
                        id={subj.id}
                        title={subj.title}
                        gradient={subj.gradient}
                        accentHex={subj.accentHex}
                        symbol={subj.symbol}
                        size="md"
                      />
                    </div>

                    {/* Subject Title */}
                    <div className="min-w-0 w-full px-1 text-center my-1">
                      <h4 className="text-xs sm:text-sm font-black text-slate-900 group-hover:text-blue-600 transition truncate">
                        {subj.title}
                      </h4>
                      <p className="text-[10px] font-bold text-slate-400 truncate">
                        Class 10th
                      </p>
                    </div>

                    {/* Bottom Count Pill */}
                    <span className="text-[9px] sm:text-[10px] font-black font-mono text-slate-500 bg-slate-100 group-hover:bg-blue-50 group-hover:text-blue-600 px-2 py-0.5 rounded-full transition truncate max-w-full">
                      {totalCount > 0 ? `${totalCount} Files` : 'Free Batch'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

        </div>
      )}

    </div>
  );
};
