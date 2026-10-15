import React, { useState, useMemo } from 'react';
import { useStudy } from '../context/StudyContext';
import { StudyMaterial, SubFolder } from '../types';
import { FolderIcon } from '../components/FolderIcon';
import { LectureThumbnail } from '../components/LectureThumbnail';
import {
  ArrowLeft,
  Search,
  Play,
  FileText,
  ExternalLink,
  Trash2,
  Sparkles,
  Layers,
  ChevronRight,
  FolderOpen,
  Download,
  Share2,
  CheckCircle2,
  X,
  Video,
  Award,
  Clock,
  Pause,
  Zap,
  CheckSquare,
  AlertTriangle
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface SubjectMaterialsPageProps {
  onBack: () => void;
  onOpenMistakeModal?: () => void;
  onOpenAdmin?: () => void;
}

export const SubjectMaterialsPage: React.FC<SubjectMaterialsPageProps> = ({
  onBack,
  onOpenMistakeModal,
  onOpenAdmin
}) => {
  const {
    subjects,
    subFolders,
    studyMaterials,
    selectedSubjectId,
    selectedSubFolderId,
    setSelectedSubFolderId,
    setActivePreviewMaterial,
    deleteStudyMaterial,
    isAdmin,
    soundEnabled,
    hapticsEnabled,
    showToast
  } = useStudy();

  const [localSearch, setLocalSearch] = useState('');
  const [selectedChapter, setSelectedChapter] = useState<string>('all');
  const [isLoadingSubFolder, setIsLoadingSubFolder] = useState<string | null>(null);

  const subject = useMemo(() => {
    return subjects.find((s) => s.id === selectedSubjectId) || subjects[0];
  }, [subjects, selectedSubjectId]);

  // Allowed subfolders for this subject
  const currentSubFolders = useMemo(() => {
    return subFolders.filter((sf) => subject.allowedSubFolders.includes(sf.id));
  }, [subFolders, subject]);

  // Materials for this subject
  const subjectMaterials = useMemo(() => {
    return studyMaterials.filter((m) => m.subjectId === subject.id);
  }, [studyMaterials, subject.id]);

  // Unique chapters list
  const chapters = useMemo(() => {
    const set = new Set<string>();
    subjectMaterials.forEach((m) => {
      if (m.chapter && m.chapter.trim()) set.add(m.chapter.trim());
    });
    return Array.from(set);
  }, [subjectMaterials]);

  // Active subfolder materials
  const activeMaterials = useMemo(() => {
    if (!selectedSubFolderId) return [];

    return subjectMaterials
      .filter((m) => {
        const sub = m.subFolderId || 'notes';
        const matchesSub =
          selectedSubFolderId === 'acp'
            ? sub === 'acp' || /\bacp\b/i.test(m.title)
            : selectedSubFolderId === 'module'
            ? sub === 'module' || /\bmodule\b/i.test(m.title)
            : selectedSubFolderId === 'lecture'
            ? sub === 'lecture' || m.type === 'video' || /\.(mp4|webm)/i.test(m.driveUrl || '')
            : selectedSubFolderId === 'dpp'
            ? sub === 'dpp' || /\bdpp\b/i.test(m.title)
            : selectedSubFolderId === 'test'
            ? sub === 'test' || /\btest\b/i.test(m.title)
            : sub === selectedSubFolderId;

        if (!matchesSub) return false;

        // Chapter filter
        if (selectedChapter !== 'all' && m.chapter?.trim() !== selectedChapter) {
          return false;
        }

        // Search filter
        if (localSearch.trim()) {
          const q = localSearch.toLowerCase();
          const match =
            m.title.toLowerCase().includes(q) ||
            (m.chapter || '').toLowerCase().includes(q) ||
            (m.description || '').toLowerCase().includes(q);
          if (!match) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
        const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
        if (orderA !== orderB) return orderA - orderB;
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      });
  }, [subjectMaterials, selectedSubFolderId, selectedChapter, localSearch]);

  const handleSelectSubFolder = (sfId: string) => {
    setIsLoadingSubFolder(sfId);
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setTimeout(() => {
      setIsLoadingSubFolder(null);
      setSelectedSubFolderId(sfId);
      setSelectedChapter('all');
      setLocalSearch('');
    }, 220);
  };

  const handleOpenMaterial = (mat: StudyMaterial) => {
    setActivePreviewMaterial(mat);
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  const handleDownloadMaterial = (e: React.MouseEvent, mat: StudyMaterial) => {
    e.stopPropagation();
    const url = mat.driveUrl || mat.pdfUrl || '';
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
      showToast(`Downloading "${mat.title}"...`, 'info');
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (confirm('Permanently delete this study material from Cloud Firestore?')) {
      await deleteStudyMaterial(id);
      showToast('Material deleted successfully', 'info');
    }
  };

  const isLectureFolder = selectedSubFolderId === 'lecture';

  return (
    <div className="space-y-5 pb-24 md:pb-12 max-w-7xl mx-auto select-none font-bold animate-fadeIn px-1 sm:px-0">
      {/* Top Breadcrumb & Back Bar */}
      <div className="rounded-2xl border border-white/10 bg-[#080d20] p-3 shadow-md flex items-center justify-between text-xs font-bold text-slate-300">
        <div className="flex items-center gap-2 overflow-x-auto min-w-0 pr-2">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-slate-400 hover:text-cyan-400 shrink-0 font-bold transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-cyan-400" />
            <span className="hidden sm:inline">Batches</span>
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-600 shrink-0" />
          <span className="text-white font-black uppercase truncate shrink-0">
            {subject.title}
          </span>
          {selectedSubFolderId && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              <span className="text-cyan-400 font-black uppercase shrink-0">
                {subFolders.find((s) => s.id === selectedSubFolderId)?.title || selectedSubFolderId}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {selectedSubFolderId ? (
            <button
              onClick={() => setSelectedSubFolderId(null)}
              className="text-[11px] font-black text-cyan-300 hover:text-white bg-cyan-500/10 hover:bg-cyan-500/20 px-3 py-1.5 rounded-xl transition cursor-pointer border border-cyan-500/30"
            >
              All Folders
            </button>
          ) : (
            <span className="text-[10px] font-mono font-black text-cyan-400 bg-cyan-950/60 px-2 py-1 rounded-lg border border-cyan-800/60">
              {subjectMaterials.length} FILES
            </span>
          )}
        </div>
      </div>

      {/* Subject Identity Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-5 sm:p-7 shadow-lg">
        <div
          className={`pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-gradient-to-br ${subject.gradient} opacity-20 blur-3xl`}
        />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative w-20 h-20 sm:w-28 sm:h-28 md:w-32 md:h-32 rounded-3xl overflow-hidden border-3 border-white/20 shadow-xl shrink-0 flex items-center justify-center bg-slate-950">
              {subject.avatarUrl ? (
                subject.avatarUrl.endsWith('.mp4') || subject.id === 'mps' ? (
                  <video
                    src={subject.avatarUrl.endsWith('.mp4') ? subject.avatarUrl : '/mps-video.mp4'}
                    poster="/mps-poster.jpg"
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="w-full h-full object-cover object-center"
                  />
                ) : (
                  <img
                    src={subject.avatarUrl}
                    alt={subject.title}
                    loading="eager"
                    decoding="async"
                    onError={(e) => {
                      const target = e.currentTarget;
                      if (subject.id === 'marathon' && !target.src.includes('marathon-cover.jpg')) {
                        target.src = '/marathon-cover.jpg';
                      } else if (!target.src.includes('mps-poster.jpg')) {
                        target.src = '/mps-poster.jpg';
                      }
                    }}
                    className="w-full h-full object-cover object-center"
                  />
                )
              ) : (
                <div className={`w-full h-full bg-gradient-to-br ${subject.gradient} flex items-center justify-center text-white shadow-inner`}>
                  <FolderIcon type="subject" id={subject.id} title={subject.title} size="xl" />
                </div>
              )}
            </div>
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-lg text-xs font-mono font-black uppercase tracking-wider bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
                  {subject.code}
                </span>
              </div>
              <h1 className="text-xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight uppercase">
                {subject.title}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenMistakeModal && (
              <button
                type="button"
                onClick={() => {
                  playSound('pop', soundEnabled);
                  triggerHaptic('light', hapticsEnabled);
                  onOpenMistakeModal();
                }}
                className="flex items-center gap-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 px-3.5 py-2 text-xs sm:text-sm font-black text-rose-300 transition active:scale-95 cursor-pointer shadow-sm"
                title="Log tricky question or mistake in notebook"
              >
                <AlertTriangle className="w-4 h-4 text-rose-400" />
                <span>Log Mistake</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* SUBFOLDER DIRECTORY: Enlarged Folder Cards */}
      {!selectedSubFolderId ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-cyan-400" />
              <h2 className="text-sm sm:text-base font-black text-white uppercase tracking-wider">
                Select Subfolder
              </h2>
            </div>
            <span className="text-xs text-slate-400 font-bold">
              Tap a folder below to explore files
            </span>
          </div>

          {/* Enlarged Subfolder Cards Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5 font-bold">
            {currentSubFolders.map((sf, index) => {
              const count = subjectMaterials.filter((m) => {
                const sub = m.subFolderId || 'notes';
                if (sf.id === 'acp') return sub === 'acp' || /\bacp\b/i.test(m.title);
                if (sf.id === 'module') return sub === 'module' || /\bmodule\b/i.test(m.title);
                if (sf.id === 'lecture') return sub === 'lecture' || m.type === 'video' || /\.(mp4|webm)/i.test(m.driveUrl || '');
                if (sf.id === 'dpp') return sub === 'dpp' || /\bdpp\b/i.test(m.title);
                if (sf.id === 'test') return sub === 'test' || /\btest\b/i.test(m.title);
                return sub === sf.id;
              }).length;

              const isLecture = sf.id === 'lecture';
              const isOpeningThis = isLoadingSubFolder === sf.id;

              return (
                <div
                  key={sf.id}
                  onClick={() => handleSelectSubFolder(sf.id)}
                  style={{ animationDelay: `${Math.min(index * 40, 360)}ms` }}
                  className="group folder-pop-item folder-hover-premium relative w-full flex flex-col items-center justify-between p-3.5 sm:p-4 text-center rounded-2xl sm:rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#0a0a0a] shadow-md hover:border-blue-500 hover:shadow-xl cursor-pointer overflow-hidden transition-all duration-300"
                >
                  {isOpeningThis && (
                    <div className="absolute inset-0 z-20 bg-white/95 dark:bg-black/95 backdrop-blur-xs flex items-center justify-center">
                      <div className="w-6 h-6 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
                    </div>
                  )}

                  {/* 3D Glass Refraction Mini Square Folder Icon */}
                  <div className="my-2 flex items-center justify-center">
                    <FolderIcon
                      type="subfolder"
                      id={sf.id}
                      title={sf.title}
                      symbol={sf.symbol}
                      size="md"
                    />
                  </div>

                  {/* Clean Simple Title & Count */}
                  <div className="min-w-0 w-full px-1 text-center mt-1">
                    <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white group-hover:text-blue-400 transition truncate block tracking-wider uppercase">
                      {sf.title}
                    </span>
                    <p className="text-[10px] sm:text-xs font-bold text-slate-400 font-mono truncate mt-0.5">
                      {count > 0 ? (isLecture ? `${count} Lects` : `${count} Files`) : '0 Files'}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Materials Stream for Selected SubFolder */
        <div className="space-y-4 animate-fadeIn">
          {/* Search Bar & Chapter Pills */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder={`Search ${selectedSubFolderId.toUpperCase()} materials...`}
                  className="w-full rounded-2xl border border-white/10 bg-slate-900/90 pl-10 pr-9 py-2.5 text-xs font-bold text-white placeholder-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 focus:outline-none transition shadow-sm"
                />
                {localSearch && (
                  <button
                    onClick={() => setLocalSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-black text-cyan-400 bg-cyan-950/60 px-2.5 py-1 rounded-xl border border-cyan-800/60">
                  {activeMaterials.length} Items
                </span>
              </div>
            </div>

            {/* Chapter Horizontal Slider */}
            {chapters.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5">
                <button
                  onClick={() => setSelectedChapter('all')}
                  className={`px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    selectedChapter === 'all'
                      ? 'bg-cyan-500 text-slate-950 font-black'
                      : 'bg-slate-900/80 text-slate-400 hover:text-white border border-white/10'
                  }`}
                >
                  All Chapters ({activeMaterials.length})
                </button>
                {chapters.map((ch) => (
                  <button
                    key={ch}
                    onClick={() => setSelectedChapter(ch)}
                    className={`px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                      selectedChapter === ch
                        ? 'bg-cyan-500 text-slate-950 font-black'
                        : 'bg-slate-900/80 text-slate-400 hover:text-white border border-white/10'
                    }`}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Empty State */}
          {activeMaterials.length === 0 ? (
            <div className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-12 text-center space-y-3">
              <Layers className="w-10 h-10 mx-auto text-slate-400 dark:text-slate-600" />
              <h3 className="text-base font-black text-slate-800 dark:text-white">
                {isLectureFolder ? 'No Lectures Found' : 'No Files Found'}
              </h3>
              <p className="text-xs text-slate-400 font-bold">
                {localSearch
                  ? 'No items matched your search query.'
                  : isLectureFolder
                  ? 'No lectures uploaded to this folder yet. Check back soon for new video lectures!'
                  : 'No files uploaded to this folder yet. Check back soon for new materials and notes!'}
              </p>
            </div>
          ) : isLectureFolder ? (
            /* ============================================================== */
            /* CASE 1: LECTURE STREAM WITH VIDEO DP / THUMBNAIL (From Netlify) */
            /* ============================================================== */
            <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
              {activeMaterials.map((mat, idx) => (
                <div
                  key={mat.id}
                  onClick={() => handleOpenMaterial(mat)}
                  style={{ animationDelay: `${Math.min(idx * 45, 450)}ms` }}
                  className="group file-pop-item interactive-card relative flex flex-col rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#0a0a0a] shadow-xs hover:shadow-xl hover:border-blue-500/60 dark:hover:border-blue-500/60 transition-all duration-300 overflow-hidden font-sans cursor-pointer"
                >
                  {/* Video Thumbnail DP Viewport */}
                  <div className="relative aspect-video w-full overflow-hidden bg-slate-950 flex items-center justify-center group-hover:brightness-105 transition">
                    <LectureThumbnail
                      url={mat.driveUrl || mat.pdfUrl}
                      thumbnailUrl={mat.thumbnailUrl}
                      title={mat.title}
                      chapter={mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : subject.title}
                    />

                    {/* Top-Left Badge: Lecture */}
                    <div className="absolute top-2.5 left-2.5 z-20 inline-flex items-center gap-1.5 rounded-full bg-white/95 dark:bg-slate-900/90 backdrop-blur-md px-3 py-1 text-[11px] font-black text-slate-900 dark:text-white shadow-md border border-white/20 dark:border-white/10">
                      <Play className="w-3 h-3 text-blue-600 fill-blue-600" />
                      <span>Lecture</span>
                    </div>

                    {/* Center Animated Hover Play Button */}
                    <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
                      <div className="relative flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-white text-blue-600 shadow-2xl transition-all duration-300 ease-out border-2 border-white/80 group-hover:scale-125 group-hover:bg-rose-600 group-hover:text-white group-hover:border-rose-300 group-hover:shadow-[0_0_35px_rgba(225,29,72,0.85)]">
                        <span className="absolute inset-0 rounded-full bg-blue-500/0 group-hover:bg-rose-400/50 group-hover:animate-ping transition-all duration-500 pointer-events-none" />
                        <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current ml-0.5 transition-all duration-300 ease-out group-hover:scale-0 group-hover:opacity-0 group-hover:rotate-12 absolute" />
                        <Pause className="w-5 h-5 sm:w-6 sm:h-6 fill-current transition-all duration-300 ease-out scale-0 opacity-0 group-hover:scale-110 group-hover:opacity-100 absolute" />
                      </div>
                    </div>

                    {/* Duration / Quality Badge */}
                    <div className="absolute bottom-2.5 right-2.5 z-20 inline-flex items-center gap-1 text-[10px] font-mono font-bold bg-black/85 backdrop-blur-md px-2 py-0.5 rounded-md text-white border border-white/15 shadow-sm">
                      <Clock className="w-3 h-3 text-sky-400" />
                      <span>1080p HD</span>
                    </div>
                  </div>

                  {/* Card Content & Action Bar */}
                  <div className="p-4 sm:p-5 flex flex-col justify-between flex-1 space-y-3">
                    <div>
                      <h3
                        className="text-sm sm:text-base font-black text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-sky-400 transition line-clamp-2 leading-snug tracking-tight"
                        title={mat.title}
                      >
                        {mat.title}
                      </h3>
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-2 truncate">
                        {mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : subject.title}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-white/10 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenMaterial(mat);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white py-2.5 px-3 text-xs font-black shadow-md transition active:scale-95 cursor-pointer"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>Play Video Lecture</span>
                      </button>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={(e) => handleDelete(e, mat.id)}
                          className="flex items-center justify-center p-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-400 hover:text-white transition cursor-pointer shrink-0"
                          title="Permanently Delete (Admin)"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* ============================================================== */
            /* CASE 2: PDF / NOTES / ACP / MODULE WITH OWN DP (From Netlify)   */
            /* ============================================================== */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {activeMaterials.map((mat, idx) => {
                const subTag =
                  mat.subFolderId === 'dpp'
                    ? 'DPP PRACTICE'
                    : mat.subFolderId === 'acp'
                    ? 'ACP CONCEPT'
                    : mat.subFolderId === 'module'
                    ? 'MODULE GUIDE'
                    : mat.subFolderId === 'test'
                    ? 'TEST PAPER'
                    : 'PDF NOTES';

                return (
                  <div
                    key={mat.id}
                    onClick={() => handleOpenMaterial(mat)}
                    style={{ animationDelay: `${Math.min(idx * 45, 450)}ms` }}
                    className="group file-pop-item folder-hover-premium relative flex flex-col justify-between rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-5 shadow-xs hover:border-blue-500/80 dark:hover:border-blue-500/80 hover:shadow-lg cursor-pointer transition-all duration-300"
                  >
                    <div>
                      {/* Top Header Row with Index & Tag */}
                      <div className="flex items-center justify-between mb-3">
                        <span className="rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 px-2.5 py-1 text-[10px] font-black text-blue-700 dark:text-blue-300 uppercase tracking-wider flex items-center gap-1.5">
                          <FileText className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                          <span>{subTag}</span>
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono font-black bg-slate-100 dark:bg-slate-900 px-2.5 py-0.5 rounded-lg border border-slate-200/60 dark:border-white/10">
                          #{idx + 1 < 10 ? `0${idx + 1}` : idx + 1}
                        </span>
                      </div>

                      {/* Main Info Row with PDF Profile Picture (DP) */}
                      <div className="flex items-start gap-3.5 my-2">
                        {/* PDF's Own DP / Profile Picture Container */}
                        <div className="flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-rose-500/10 via-rose-500/15 to-orange-500/10 dark:from-rose-500/20 dark:to-orange-500/15 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-rose-900/50 overflow-hidden shadow-xs">
                          {mat.thumbnailUrl ? (
                            <img
                              src={mat.thumbnailUrl}
                              alt={mat.title}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover rounded-[inherit]"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <FileText className="w-6 h-6" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-black text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-sky-400 transition line-clamp-2 leading-snug">
                            {mat.title}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 font-bold">
                            {mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : subject.title}
                          </p>
                          {mat.description && (
                            <p className="text-[11px] text-slate-400 dark:text-slate-500 line-clamp-1 mt-1 font-mono">
                              {mat.description}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Bottom Actions Row */}
                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/10 flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className="flex-1 flex items-center justify-center gap-1.5 text-xs font-black text-white bg-blue-600 hover:bg-blue-500 active:scale-95 py-2.5 px-3 rounded-xl transition cursor-pointer shadow-xs"
                          title="Open PDF in Reader Mode"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Open PDF</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => handleDownloadMaterial(e, mat)}
                          className="flex-1 flex items-center justify-center gap-1.5 text-[11px] font-black text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 active:scale-95 py-2 px-3 rounded-xl transition cursor-pointer border border-slate-200/80 dark:border-white/10"
                          title="Download file directly to your device"
                        >
                          <Download className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
                          <span>Download to Device</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className="flex items-center justify-center p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-400 hover:text-white transition cursor-pointer shrink-0"
                            title="Permanently Delete (Admin)"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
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
