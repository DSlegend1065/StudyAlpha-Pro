import React, { useState, useEffect } from 'react';
import {
  Folder,
  PlayCircle,
  Play,
  Pause,
  FileText,
  Download,
  ChevronRight,
  ChevronLeft,
  Clock,
  Sparkles,
  BookOpen,
  CheckCircle,
  Layers,
  Video,
  ArrowRight,
  Search,
  Filter,
  CheckSquare,
  Share2,
  Bookmark,
  Maximize,
  Maximize2,
  ExternalLink,
  Trash2
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { SubjectId, SubFolderId, StudyMaterial } from '../types';
import { ALL_SUB_FOLDERS, THE_SUBJECTS } from '../utils/initialData';
import { ContentLoadingSpinner } from '../components/ContentLoadingSpinner';
import { SmartLectureThumbnail } from '../components/SmartLectureThumbnail';
import { CustomFolderDP } from '../components/CustomFolderDP';
import { browserAgent } from '../utils/browserAgent';
import { LecturePlayerModal } from '../components/LecturePlayerModal';
import { downloadStudyMaterial } from '../utils/downloadUtils';
import { getYouTubeVideoId } from '../utils/driveUtils';
import { isMmsUnlocked } from '../utils/mmsSecurity';
import { MmsAccessModal } from '../components/MmsAccessModal';
import { FullScreenImageModal } from '../components/FullScreenImageModal';

interface SubjectMaterialsPageProps {
  subjectId: SubjectId;
  onBack: () => void;
  onOpenKeyModal: () => void;
}

export const SubjectMaterialsPage: React.FC<SubjectMaterialsPageProps> = ({
  subjectId,
  onBack,
  onOpenKeyModal
}) => {
  const { studyMaterials, deleteStudyMaterial } = useStudy();
  const { isAccessExpired, isAdmin, soundEnabled, hapticsEnabled } = useAuth();
  const { showToast } = useToast();

  const currentSubject = THE_SUBJECTS.find((s) => s.id === subjectId) || THE_SUBJECTS[0];

  // Batch navigation tabs: Course Overview | Learning Materials
  const [activeTab, setActiveTab] = useState<'overview' | 'materials'>('materials');

  // If user tries to open MMS folder directly, return back immediately as MMS is temporarily removed
  useEffect(() => {
    if (subjectId === 'mms') {
      onBack();
    }
  }, [subjectId, onBack]);

  // Folder navigation state: null = root subfolders, otherwise active subfolder ID (e.g. 'lecture', 'notes')
  const [selectedSubFolder, setSelectedSubFolder] = useState<SubFolderId | null>(null);

  // Chapter filter state for Lecture subfolder
  const [selectedChapterFilter, setSelectedChapterFilter] = useState<string>('all');

  // Loading animation state for folder / file transitions
  const [isLoadingTransition, setIsLoadingTransition] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState({ title: 'Fetching course contents...', subtitle: 'Organizing modules and chapters' });

  // Video / Material preview modal and fullscreen reader mode
  const [activePreviewMaterial, setActivePreviewMaterial] = useState<StudyMaterial | null>(null);
  const [previewFullscreen, setPreviewFullscreen] = useState(false);

  // MMS 💀 Protected Access Modal State
  const [isMmsModalOpen, setIsMmsModalOpen] = useState<boolean>(
    subjectId === 'mms' && !isMmsUnlocked()
  );

  // Full Screen Profile Picture Lightbox State
  const [fullScreenImageSrc, setFullScreenImageSrc] = useState<string | null>(null);

  // Selected quality for video playback
  const [selectedQuality, setSelectedQuality] = useState<string>('Auto');

  const subjectMaterials = studyMaterials.filter((m) => m.subjectId === subjectId);

  // Helper to accurately filter materials per subfolder, preventing ACP from ever being counted as lecture
  const getMaterialsForFolder = (folderId: SubFolderId) => {
    if (subjectId === 'marathon' || subjectId === 'mms') {
      if (folderId !== 'lecture') return [];
      // Inside Marathon or MMS folder, only video lectures can be played; filter out pure PDF/notes items
      return subjectMaterials.filter((m) => {
        const isPdf = m.type === 'notes' || (m.pdfUrl && !m.driveUrl && !m.type?.includes('video'));
        return !isPdf;
      });
    }

    const filtered = subjectMaterials.filter((m) => {
      if (folderId === 'acp') {
        return m.subFolderId === 'acp' || /\b(acp)\b/i.test(m.title);
      }
      if (folderId === 'module') {
        return m.subFolderId === 'module' || /\b(module)\b/i.test(m.title);
      }
      if (folderId === 'lecture') {
        return (
          m.subFolderId === 'lecture' &&
          !/\b(acp|module)\b/i.test(m.title) &&
          !['acp', 'notes', 'dpp', 'module', 'test'].includes(m.subFolderId || '')
        );
      }
      if (folderId === 'dpp') {
        return m.subFolderId === 'dpp' || /\b(dpp)\b/i.test(m.title);
      }
      if (folderId === 'notes') {
        return (
          (m.subFolderId === 'notes' || (!m.subFolderId && m.type !== 'video')) &&
          !/\b(acp|dpp|module)\b/i.test(m.title)
        );
      }
      return m.subFolderId === folderId;
    });

    return filtered.sort((a, b) => {
      const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
      const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
      if (orderA !== orderB) return orderA - orderB;
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });
  };

  // All lectures for this subject: STRICTLY materials in 'lecture' subfolder (notes/ACP/DPP are excluded)
  const allSubjectLectures = getMaterialsForFolder('lecture');

  // Filter materials for the selected subfolder
  const activeFolderMaterials = selectedSubFolder
    ? getMaterialsForFolder(selectedSubFolder)
    : [];

  // Get distinct chapters for this subject's lectures (filtering out any generic 'General' tags)
  const distinctChapters = Array.from(
    new Set(
      allSubjectLectures
        .map((m) => m.chapter?.trim())
        .filter((c): c is string => Boolean(c && c.length > 0 && c.toLowerCase() !== 'general'))
    )
  );

  const handleOpenFolder = (folderId: SubFolderId, folderName: string) => {
    setLoadingMsg({
      title: `Fetching ${folderName}...`,
      subtitle: 'Organizing modules and chapters'
    });
    setIsLoadingTransition(true);

    const relevant = getMaterialsForFolder(folderId);
    browserAgent.auditDriveStreams(relevant);
    browserAgent.optimizeNotesReading(relevant);

    setTimeout(() => {
      setSelectedSubFolder(folderId);
      setIsLoadingTransition(false);
    }, 350);
  };

  const handleBackToFolders = () => {
    setLoadingMsg({
      title: 'Returning to course content...',
      subtitle: 'Syncing folders'
    });
    setIsLoadingTransition(true);
    setTimeout(() => {
      setSelectedSubFolder(null);
      setIsLoadingTransition(false);
    }, 250);
  };

  const handleOpenMaterial = (mat: StudyMaterial, fullscreen: boolean = false) => {
    if (subjectId === 'marathon' || subjectId === 'mms') {
      const isPdfData = mat.type === 'notes' || (mat.pdfUrl && !mat.driveUrl && mat.type !== 'video');
      if (isPdfData) {
        showToast(
          `PDF datas cannot be played in ${subjectId === 'mms' ? 'MMS 💀' : 'Marathon'} folder. Only video lectures are supported!`,
          'info'
        );
        return;
      }
    }

    // Open immediately in normal view (not forced fullscreen)
    setActivePreviewMaterial(mat);
    setPreviewFullscreen(Boolean(fullscreen));
  };

  // Play lecture in player modal - Starts in normal view (not fullscreen) as specified
  const handleLectureClick = (mat: StudyMaterial) => {
    if (subjectId === 'marathon' || subjectId === 'mms') {
      const isPdfData = mat.type === 'notes' || (mat.pdfUrl && !mat.driveUrl && mat.type !== 'video');
      if (isPdfData) {
        showToast(
          `PDF datas cannot be played in ${subjectId === 'mms' ? 'MMS 💀' : 'Marathon'} folder. Only video lectures are supported!`,
          'info'
        );
        return;
      }
    }

    // At the starting, the lecture will NOT be in full screen
    setActivePreviewMaterial(mat);
    setPreviewFullscreen(false);
  };

  // Direct download handler for study documents and PDF notes
  const handleDownload = async (mat: StudyMaterial) => {
    await downloadStudyMaterial(mat, currentSubject.title);
  };

  // Filter lectures based on chapter selector
  const filterLecturesList = (lectures: StudyMaterial[]) => {
    return lectures.filter((l) => {
      const matchChapter =
        selectedChapterFilter === 'all' || l.chapter === selectedChapterFilter;
      return matchChapter;
    });
  };

  // Helper to format real-time publish date under lecture title
  const formatPublishDate = (uploadDate?: string, createdAt?: string) => {
    const raw = uploadDate || createdAt;
    if (!raw) {
      return new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
    }
    try {
      const d = new Date(raw);
      if (!isNaN(d.getTime())) {
        return d.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric'
        });
      }
      return raw;
    } catch {
      return raw;
    }
  };

  /**
   * Renders each lecture as a distinct modern video window inspired by the provided reference
   * Blank educational backdrop (no teacher photo), top-left Lecture badge, centered circular play button,
   * duration pill, exact admin-written title, real-time publish date below it, and direct download.
   */
  const renderLectureWindowCard = (mat: StudyMaterial, idx: number) => {
    const duration = mat.duration;
    const publishDate = formatPublishDate(mat.uploadDate, mat.createdAt);

    return (
      <div
        key={mat.id}
        onClick={() => handleLectureClick(mat)}
        style={{ animationDelay: `${Math.min(idx * 45, 450)}ms` }}
        className="group file-pop-item interactive-card relative flex flex-col rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#0a0a0a] shadow-xs hover:shadow-xl hover:border-blue-500/60 dark:hover:border-blue-500/60 transition-all duration-300 overflow-hidden font-sans cursor-pointer"
      >
        {/* 1. Top Thumbnail Window (16:9 Aspect Ratio) */}
        <div className="relative aspect-video w-full overflow-hidden bg-slate-950 flex items-center justify-center group-hover:brightness-105 transition">
          {/* Smart YouTube Auto-Thumbnail or Educational Backdrop */}
          <SmartLectureThumbnail
            url={mat.driveUrl || mat.pdfUrl}
            thumbnailUrl={mat.thumbnailUrl}
            title={mat.title}
            chapter={mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : currentSubject.title}
          />

          {/* Top-Left Pill Badge: "▶ Lecture" */}
          <div className="absolute top-2.5 left-2.5 z-20 inline-flex items-center gap-1.5 rounded-full bg-white/95 dark:bg-slate-900/90 backdrop-blur-md px-3 py-1 text-[11px] font-black text-slate-900 dark:text-white shadow-md border border-white/20 dark:border-white/10">
            <Play className="w-3 h-3 text-blue-600 fill-blue-600" />
            <span>Lecture</span>
          </div>

          {/* Center Prominent Animated Play / Pause Control Button with smooth hover transition */}
          <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
            <div className="relative flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-white text-blue-600 shadow-2xl transition-all duration-300 ease-out border-2 border-white/80 group-hover:scale-125 group-hover:bg-rose-600 group-hover:text-white group-hover:border-rose-300 group-hover:shadow-[0_0_35px_rgba(225,29,72,0.85)]">
              {/* Expanding ping ripple ring on hover */}
              <span className="absolute inset-0 rounded-full bg-blue-500/0 group-hover:bg-rose-400/50 group-hover:animate-ping transition-all duration-500 pointer-events-none" />

              {/* Default State: Play Icon (scales out on hover) */}
              <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current ml-0.5 transition-all duration-300 ease-out group-hover:scale-0 group-hover:opacity-0 group-hover:rotate-12 absolute" />

              {/* Hover State: Pause Icon (springs in when mouse points on card with pulse) */}
              <Pause className="w-5 h-5 sm:w-6 sm:h-6 fill-current transition-all duration-300 ease-out scale-0 opacity-0 group-hover:scale-110 group-hover:opacity-100 absolute" />
            </div>
          </div>

          {/* Top-Right Mouse Pointed / Hovered PAUSE Indicator Badge */}
          <div className="absolute top-2.5 right-2.5 z-20 opacity-0 group-hover:opacity-100 transition-all duration-300 transform group-hover:translate-y-0 translate-y-1 pointer-events-none inline-flex items-center gap-1.5 rounded-full bg-rose-600/95 backdrop-blur-md px-3 py-1 text-[10px] font-black text-white shadow-lg border border-rose-400/60 shadow-[0_0_15px_rgba(225,29,72,0.6)]">
            <Pause className="w-3 h-3 fill-white animate-pulse" />
            <span>PAUSE LECTURE</span>
          </div>

          {/* Bottom-Right Duration Badge */}
          {duration && (
            <div className="absolute bottom-2.5 right-2.5 z-20 inline-flex items-center gap-1 text-[10px] font-mono font-bold bg-black/85 backdrop-blur-md px-2 py-0.5 rounded-md text-white border border-white/15 shadow-sm">
              <Clock className="w-3 h-3 text-sky-400" />
              <span>{duration}</span>
            </div>
          )}
        </div>

        {/* 2. Bottom Content Section */}
        <div className="p-4 sm:p-5 flex flex-col justify-between flex-1 space-y-3">
          <div>
            {/* Lecture Title (exact text written in admin portal) */}
            <h3
              className="text-sm sm:text-base font-black text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-sky-400 transition line-clamp-2 leading-snug tracking-tight"
              title={mat.title}
            >
              {mat.title}
            </h3>

            {/* Date of Published in real-time method */}
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-2">
              {publishDate}
            </p>
          </div>

          {/* Action Control: Play Video Button + Admin Delete */}
          <div className="pt-2 border-t border-slate-100 dark:border-white/10 flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleLectureClick(mat);
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white py-2.5 px-3 text-xs font-black shadow-md transition active:scale-95 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Play Video Lecture</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  playSound('tap', soundEnabled);
                  triggerHaptic('medium', hapticsEnabled);
                  await deleteStudyMaterial(mat.id);
                  showToast(`Permanently deleted: ${mat.title}`, 'info');
                }}
                className="flex items-center justify-center p-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-400 hover:text-white transition cursor-pointer shrink-0"
                title="Permanently Delete (Admin)"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  /**
   * Renders Marathon YouTube stream lectures in a compact, sleek small file format
   * matching the normal file format (Notes, DPP, etc.) so it's not oversized.
   */
  const renderMarathonSmallFileCard = (mat: StudyMaterial, idx: number) => {
    const duration = mat.duration;
    const publishDate = formatPublishDate(mat.uploadDate, mat.createdAt);
    const ytVideoId = getYouTubeVideoId(mat.driveUrl || mat.pdfUrl);

    return (
      <div
        key={mat.id}
        onClick={() => handleLectureClick(mat)}
        style={{ animationDelay: `${Math.min(idx * 45, 450)}ms` }}
        className="group file-pop-item folder-hover-premium relative flex flex-col justify-between rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-4 sm:p-5 shadow-xs hover:border-amber-500/80 dark:hover:border-amber-500/80 hover:shadow-lg cursor-pointer transition-all duration-300 font-sans"
      >
        <div>
          {/* Top Badges: Small Format Pill & Index */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="rounded-lg bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 text-[10px] font-black text-amber-500 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                <Play className="w-3 h-3 text-amber-500 fill-amber-500" />
                <span>YOUTUBE STREAM</span>
              </span>
              {duration && (
                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 px-2 py-0.5 rounded-md border border-slate-200/60 dark:border-white/10">
                  <Clock className="w-3 h-3 text-amber-500" />
                  <span>{duration}</span>
                </span>
              )}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono font-black bg-slate-100 dark:bg-slate-900 px-2.5 py-0.5 rounded-lg border border-slate-200/60 dark:border-white/10">
              #{idx + 1 < 10 ? `0${idx + 1}` : idx + 1}
            </span>
          </div>

          {/* Small File Format: Compact Thumbnail on Left + Title & Details on Right */}
          <div className="flex items-start gap-3 my-2">
            <div className="relative h-14 w-22 sm:h-16 sm:w-24 shrink-0 rounded-xl overflow-hidden bg-slate-950 border border-slate-200/80 dark:border-white/15 shadow-sm group-hover:scale-105 transition-transform flex items-center justify-center">
              {mat.thumbnailUrl || (ytVideoId ? `https://img.youtube.com/vi/${ytVideoId}/hqdefault.jpg` : '') ? (
                <img
                  src={mat.thumbnailUrl || `https://img.youtube.com/vi/${ytVideoId}/hqdefault.jpg`}
                  alt={mat.title}
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    target.onerror = null;
                    target.style.display = 'none';
                  }}
                />
              ) : null}
              {/* Sleek Play Badge */}
              <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                <div className="h-6 w-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow-md">
                  <Play className="w-3 h-3 fill-current ml-0.5" />
                </div>
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white group-hover:text-amber-500 dark:group-hover:text-amber-400 transition line-clamp-2 leading-snug">
                {mat.title}
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-1 font-bold">
                {mat.chapter || 'Marathon Session'} • {publishDate}
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Action Area: Compact Action Buttons */}
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-white/10 flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleLectureClick(mat);
            }}
            className="flex-1 flex items-center justify-center gap-1.5 text-xs font-black text-white bg-gradient-to-r from-amber-500 via-rose-600 to-red-600 hover:from-amber-600 hover:to-red-700 active:scale-95 py-2.5 px-3 rounded-xl transition cursor-pointer shadow-xs"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Play Stream</span>
          </button>

          {ytVideoId && (
            <a
              href={`https://www.youtube.com/watch?v=${ytVideoId}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-center gap-1 text-[11px] font-black text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/60 active:scale-95 py-2.5 px-3 rounded-xl transition cursor-pointer border border-red-200 dark:border-red-900/40"
              title="Open stream in YouTube"
            >
              <ExternalLink className="w-3 h-3" />
              <span>YouTube</span>
            </a>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={async (e) => {
                e.stopPropagation();
                playSound('tap', soundEnabled);
                triggerHaptic('medium', hapticsEnabled);
                await deleteStudyMaterial(mat.id);
                showToast(`Permanently deleted: ${mat.title}`, 'info');
              }}
              className="flex items-center justify-center p-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-400 hover:text-white transition cursor-pointer shrink-0"
              title="Permanently Delete (Admin)"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  };

  // Backwards compatibility alias
  const renderLectureCard3rdImageFormat = renderLectureWindowCard;

  return (
    <div className="space-y-6 pb-24 md:pb-12 max-w-7xl mx-auto select-none font-sans">
      
      {/* 1. BATCH HEADER BANNER */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-6 sm:p-8 shadow-xs transition-colors">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          
          {/* Left: Subject Title & Meta */}
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/50 px-2.5 py-0.5 text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase">
                CLASS 10TH
              </span>
              <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-100 dark:border-emerald-900/50 px-2.5 py-0.5 text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase">
                FREE CONTENT
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white uppercase tracking-tight">
              {currentSubject.title}
            </h1>

            <p className="text-xs text-slate-500 dark:text-slate-400 font-bold">
              {subjectId === 'marathon'
                ? '🎬 Special Marathon Folder — Video lectures playback only (PDF datas are excluded).'
                : subjectId === 'mms'
                ? '💀 Special MMS Folder — Video lectures playback only (PDF datas are excluded). Protected by Key.'
                : 'Browse chapters, video lectures, practice tests, and study notes below.'}
            </p>

            {subjectId === 'mms' && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setFullScreenImageSrc('/Girl.jpg')}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 hover:from-amber-600 hover:to-rose-700 text-white px-3.5 py-1.5 text-xs font-black shadow-md transition active:scale-95 cursor-pointer border border-amber-300/30"
                >
                  <Maximize2 className="w-3.5 h-3.5 text-amber-200" />
                  <span>View MMS Profile Picture in Native Full Screen</span>
                </button>
              </div>
            )}
          </div>

          {/* Right: Banner Artwork / Profile Picture */}
          <div
            onClick={() => setFullScreenImageSrc(currentSubject.avatarUrl || (subjectId === 'mms' ? '/Girl.jpg' : '/aarambh-batch.jpeg'))}
            className="relative h-24 w-48 sm:h-28 sm:w-64 rounded-2xl overflow-hidden bg-slate-950 border border-slate-200/90 dark:border-white/15 shadow-sm shrink-0 group cursor-pointer"
            title="Click to view full screen actual size profile image"
          >
            <img
              src={currentSubject.avatarUrl || (subjectId === 'mms' ? '/Girl.jpg' : '/aarambh-batch.jpeg')}
              alt={currentSubject.title}
              loading="eager"
              decoding="async"
              fetchPriority="high"
              className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                target.onerror = null;
                target.src = 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=800&auto=format&fit=crop&q=80';
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
            
            <div className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-blue-600/90 backdrop-blur-xs px-2 py-0.5 text-[9px] font-black text-white uppercase tracking-wider shadow">
              <Sparkles className="w-3 h-3 text-amber-300 fill-amber-300" />
              <span>{currentSubject.title} 10TH</span>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setFullScreenImageSrc(currentSubject.avatarUrl || (subjectId === 'mms' ? '/Girl.jpg' : '/aarambh-batch.jpeg'));
              }}
              className="absolute top-2 right-2 z-20 flex items-center gap-1 bg-black/80 hover:bg-black text-amber-300 border border-amber-400/40 px-2 py-0.5 rounded-lg text-[9px] font-black transition active:scale-95 cursor-pointer backdrop-blur-xs"
              title="View Full Screen Image in Actual Size"
            >
              <Maximize2 className="w-3 h-3 text-amber-300" />
              <span>FULLSCREEN</span>
            </button>

            <div className="absolute bottom-2 left-2.5 right-2.5 text-white">
              <span className="block text-[8px] font-mono text-sky-300 font-bold uppercase tracking-wider">
                AARAMBH 2.0 &bull; 2026-27
              </span>
              <span className="block text-xs font-black truncate uppercase">
                {currentSubject.title} Course Content
              </span>
            </div>
          </div>

        </div>
      </div>

      {/* 2. SUB-NAVIGATION TABS (Course Overview | Learning Materials) */}
      <div className="border-b border-slate-200/80 dark:border-white/10 flex items-center gap-6 text-xs sm:text-sm font-black text-slate-500 dark:text-slate-400">
        <button
          onClick={() => setActiveTab('overview')}
          className={`pb-3 transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'overview'
              ? 'border-b-2 border-blue-600 text-blue-600 dark:text-blue-400 font-black'
              : 'hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Course Overview</span>
        </button>

        <button
          onClick={() => setActiveTab('materials')}
          className={`pb-3 transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'materials'
              ? 'border-b-2 border-blue-600 text-blue-600 dark:text-blue-400 font-black'
              : 'hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Folder className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>Learning Materials</span>
        </button>
      </div>

      {/* 3. BREADCRUMBS BAR */}
      <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white/95 dark:bg-[#090909]/95 backdrop-blur-md p-3 sm:p-3.5 shadow-2xs flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 transition-all">
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5 swipe-motion-blur-x">
          <button
            onClick={() => {
              setSelectedSubFolder(null);
              if (activeTab !== 'materials') setActiveTab('materials');
            }}
            className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 shrink-0 font-black cursor-pointer hover:underline underline-offset-2 transition"
          >
            <Folder className="w-4 h-4 text-blue-500 fill-blue-500/20" />
            <span>Course Content</span>
          </button>

          <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-600 shrink-0" />

          <span className="text-slate-900 dark:text-white font-black shrink-0 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-900/80 border border-slate-200/60 dark:border-white/5">
            {currentSubject.title}
          </span>

          {activeTab === 'materials' && selectedSubFolder && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-600 shrink-0" />
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-blue-600 dark:text-sky-400 font-black capitalize px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/70 border border-blue-200/80 dark:border-blue-900/50">
                  {ALL_SUB_FOLDERS.find((f) => f.id === selectedSubFolder)?.title || selectedSubFolder}
                </span>
                <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 px-1.5 py-0.5 rounded-md">
                  {activeFolderMaterials.length} {selectedSubFolder === 'lecture' ? (activeFolderMaterials.length === 1 ? 'lecture' : 'lectures') : (activeFolderMaterials.length === 1 ? 'file' : 'files')}
                </span>
              </div>
            </>
          )}
        </div>

        {selectedSubFolder && (
          <button
            onClick={handleBackToFolders}
            className="flex items-center gap-1.5 text-[11px] font-black text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-white shrink-0 bg-slate-100 dark:bg-slate-900/90 hover:bg-slate-200 dark:hover:bg-slate-800 px-3 py-1.5 rounded-xl transition cursor-pointer border border-slate-200/90 dark:border-white/10 active:scale-95 shadow-2xs"
            title="Return to main folders"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Back to Folders</span>
          </button>
        )}
      </div>

      {/* 4. MAIN CONTENT AREA WITH LOADING TRANSITION */}
      {isLoadingTransition ? (
        <div className="rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#0a0a0a] shadow-xs">
          <ContentLoadingSpinner title={loadingMsg.title} subtitle={loadingMsg.subtitle} />
        </div>
      ) : activeTab === 'overview' ? (
        
        /* COURSE OVERVIEW TAB */
        <div className="rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-6 sm:p-8 space-y-6 font-sans transition-colors">
          <div className="flex flex-col lg:flex-row items-center gap-6">
            <div className="relative w-full lg:w-72 h-48 rounded-2xl overflow-hidden bg-slate-950 border border-slate-200/80 dark:border-white/10 shadow-md shrink-0">
              <img
                src="/aarambh-batch.jpeg"
                alt="Aarambh Batch Class 10th Profile"
                loading="eager"
                decoding="async"
                fetchPriority="high"
                className="w-full h-full object-cover object-top"
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  target.onerror = null;
                  target.src = 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=800&auto=format&fit=crop&q=80';
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-black/30" />
              <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-blue-600/90 backdrop-blur-xs px-2.5 py-0.5 text-[10px] font-black text-white uppercase tracking-wider">
                <Sparkles className="w-3 h-3 text-amber-300 fill-amber-300" />
                <span>Class 10th Batch</span>
              </div>
              <div className="absolute bottom-3 left-3 right-3 text-white">
                <span className="block text-[10px] font-mono text-sky-300 font-bold uppercase tracking-wider">
                  AARAMBH 2.0 2026-27
                </span>
                <span className="block text-sm font-black truncate">
                  {currentSubject.title} Course Content
                </span>
              </div>
            </div>

            <div className="flex-1 space-y-3">
              <h3 className="text-lg font-black text-slate-900 dark:text-white">About {currentSubject.title}</h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-bold">
                This comprehensive curriculum covers the complete syllabus for {currentSubject.title} Class 10th (2026-27). Features interactive chapter lectures, structured PDF revision notes, DPPs, and formula cheat sheets.
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-3 text-xs font-black text-slate-500">
                <span className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-100 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-300 px-2.5 py-1">✓ 100% Free Access</span>
                <span className="rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-800/50 text-blue-700 dark:text-blue-300 px-2.5 py-1">✓ Full Video Lectures</span>
                <span className="rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-800/50 text-indigo-700 dark:text-indigo-300 px-2.5 py-1">✓ Instant Notes Download</span>
              </div>
            </div>
          </div>
        </div>

      ) : selectedSubFolder === null ? (

        /* ROOT SUBFOLDERS GRID (Overview of ACP, Module, Notes, DPP, Test, Lecture) */
        <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-2.5 sm:gap-3 font-sans">
          {ALL_SUB_FOLDERS.filter((folder) => currentSubject.allowedSubFolders.includes(folder.id)).map((folder, idx) => {
            const folderMats = getMaterialsForFolder(folder.id);
            const count = folderMats.length;
            const isLectureFolder = folder.id === 'lecture';

            return (
              <div
                key={folder.id}
                onClick={() => handleOpenFolder(folder.id, folder.title)}
                style={{ animationDelay: `${Math.min(idx * 40, 360)}ms` }}
                className="group folder-pop-item folder-hover-premium relative flex flex-col items-center justify-between p-2.5 sm:p-3 text-center rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#0a0a0a] shadow-2xs hover:border-blue-500 hover:shadow-md cursor-pointer overflow-hidden transition-all duration-300"
              >
                {/* Premium Unique Custom Folder DP according to name & color */}
                <div className="my-auto flex items-center justify-center">
                  <CustomFolderDP
                    type="subfolder"
                    id={folder.id}
                    title={folder.title}
                    gradient={folder.gradient}
                    accentHex={folder.accentHex}
                    symbol={folder.symbol}
                    size="md"
                  />
                </div>

                {/* Folder Title */}
                <div className="min-w-0 w-full px-0.5 text-center mb-0.5">
                  <span className="text-[11px] sm:text-xs font-black text-slate-900 dark:text-white group-hover:text-blue-500 transition truncate block tracking-wider uppercase">
                    {folder.title}
                  </span>
                  <p className="text-[9px] font-bold text-slate-400 font-mono truncate mt-0.5">
                    {count > 0 ? (isLectureFolder ? `${count} Lects` : `${count} Files`) : '0 Files'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

      ) : (

        /* MATERIALS / LECTURES INSIDE SELECTED SUBFOLDER */
        <div className="space-y-4 font-sans">
          {activeFolderMaterials.length === 0 ? (
            <div className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-12 text-center space-y-3">
              {selectedSubFolder === 'lecture' ? (
                <Video className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
              ) : (
                <Folder className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
              )}
              <h3 className="text-base font-black text-slate-800 dark:text-white">Coming Soon</h3>
              <p className="text-xs text-slate-400 font-bold">
                {selectedSubFolder === 'lecture'
                  ? 'No lectures uploaded to this folder yet. Check back soon for new video lectures!'
                  : 'No files uploaded to this folder yet. Check back soon for new materials and notes!'}
              </p>
            </div>
          ) : selectedSubFolder === 'lecture' ? (
            
            /* LECTURES SUBFOLDER: Arranged in the Multiple Windows Grid Format */
            <div className="space-y-4">
              {/* Top Control Bar: Lectures Header and Chapter Selector (Search bar removed per user instructions) */}
              <div className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-4 sm:p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                      <Video className="w-5 h-5 text-blue-600" />
                      <span>{currentSubject.title} Lectures</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mt-0.5">
                      Showing {filterLecturesList(activeFolderMaterials).length} of {activeFolderMaterials.length} lectures
                    </p>
                  </div>
                </div>

                {/* Chapter Filter Pills if multiple chapters exist */}
                {distinctChapters.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pt-1 swipe-motion-blur-x">
                    <span className="text-[11px] font-black text-slate-400 uppercase tracking-wider shrink-0 flex items-center gap-1">
                      <Filter className="w-3 h-3" />
                      Chapter:
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedChapterFilter('all')}
                      className={`px-3 py-1 rounded-xl text-xs font-black shrink-0 transition cursor-pointer ${
                        selectedChapterFilter === 'all'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      All Chapters
                    </button>
                    {distinctChapters.map((chap) => (
                      <button
                        key={chap}
                        type="button"
                        onClick={() => setSelectedChapterFilter(chap)}
                        className={`px-3 py-1 rounded-xl text-xs font-black shrink-0 transition cursor-pointer truncate max-w-[220px] ${
                          selectedChapterFilter === chap
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        {chap}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {filterLecturesList(activeFolderMaterials).length === 0 ? (
                <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-12 text-center space-y-3">
                  <Video className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
                  <h3 className="text-base font-black text-slate-800 dark:text-white">No Lectures Found</h3>
                  <p className="text-xs text-slate-400 font-bold">
                    No lectures found for this chapter filter.
                  </p>
                </div>
              ) : subjectId === 'marathon' ? (
                /* Small File Format for Marathon YouTube Stream (matching normal files!) */
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                  {filterLecturesList(activeFolderMaterials).map((mat, idx) =>
                    renderMarathonSmallFileCard(mat, idx)
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
                  {filterLecturesList(activeFolderMaterials).map((mat, idx) =>
                    renderLectureWindowCard(mat, idx)
                  )}
                </div>
              )}
            </div>

          ) : (

            /* PDF / NOTES / ACP / MODULE / DPP / TEST SUBFOLDERS (Strictly PDF documents, NEVER "recorded lecture") */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {activeFolderMaterials.map((mat, idx) => {
                const getFolderBadge = () => {
                  if (mat.subFolderId === 'dpp') return 'DPP PRACTICE';
                  if (mat.subFolderId === 'acp') return 'ACP CONCEPT';
                  if (mat.subFolderId === 'module') return 'MODULE GUIDE';
                  if (mat.subFolderId === 'test') return 'TEST PAPER';
                  return 'PDF NOTES';
                };

                return (
                  <div
                    key={mat.id}
                    onClick={() => handleOpenMaterial(mat, false)}
                    style={{ animationDelay: `${Math.min(idx * 45, 450)}ms` }}
                    className="group file-pop-item folder-hover-premium relative flex flex-col justify-between rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-5 shadow-xs hover:border-blue-500/80 dark:hover:border-blue-500/80 hover:shadow-lg cursor-pointer transition-all duration-300"
                  >
                    <div>
                      {/* Top Badge: PDF Format Label & Number Index */}
                      <div className="flex items-center justify-between mb-3">
                        <span className="rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 px-2.5 py-1 text-[10px] font-black text-blue-700 dark:text-blue-300 uppercase tracking-wider flex items-center gap-1.5">
                          <FileText className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                          <span>{getFolderBadge()}</span>
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono font-black bg-slate-100 dark:bg-slate-900 px-2.5 py-0.5 rounded-lg border border-slate-200/60 dark:border-white/10">
                          #{idx + 1 < 10 ? `0${idx + 1}` : idx + 1}
                        </span>
                      </div>

                      {/* Title & Document Content Preview */}
                      <div className="flex items-start gap-3.5 my-2">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-rose-500/10 via-rose-500/15 to-orange-500/10 dark:from-rose-500/20 dark:to-orange-500/15 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-rose-900/50 group-hover:scale-105 transition-transform">
                          <BookOpen className="w-6 h-6" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-black text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-sky-400 transition line-clamp-2 leading-snug">
                            {mat.title}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 font-bold">
                            {mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : currentSubject.title}
                          </p>
                          {mat.content && (
                            <p className="text-[11px] text-slate-400 dark:text-slate-500 line-clamp-1 mt-1 font-mono">
                              {mat.content.replace(/[\n\r#=═]+/g, ' ').slice(0, 70)}...
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Bottom Action Area: Unconfusing, crystal-clear buttons for Reading, Full Screen & Download */}
                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/10 flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        {/* Primary Opener Button: Open PDF Reader */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat, false);
                          }}
                          className="flex-1 flex items-center justify-center gap-1.5 text-xs font-black text-white bg-blue-600 hover:bg-blue-500 active:scale-95 py-2.5 px-3 rounded-xl transition cursor-pointer shadow-xs"
                          title="Open PDF in Reader Mode"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Open PDF</span>
                        </button>

                        {/* Full Screen Reading Button */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat, true);
                          }}
                          className="flex items-center justify-center gap-1.5 text-xs font-black text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900 active:scale-95 py-2.5 px-3 rounded-xl transition cursor-pointer border border-sky-200 dark:border-sky-800/40"
                          title="Open PDF directly in Full Screen"
                        >
                          <Maximize className="w-3.5 h-3.5" />
                          <span>Full Screen</span>
                        </button>
                      </div>

                      {/* Secondary Download Button + Admin Delete */}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownload(mat);
                          }}
                          className="flex-1 flex items-center justify-center gap-1.5 text-[11px] font-black text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 active:scale-95 py-1.5 px-3 rounded-xl transition cursor-pointer border border-slate-200/80 dark:border-white/10"
                          title="Download file directly to your device"
                        >
                          <Download className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
                          <span>Download to Device</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              playSound('tap', soundEnabled);
                              triggerHaptic('medium', hapticsEnabled);
                              await deleteStudyMaterial(mat.id);
                              showToast(`Permanently deleted: ${mat.title}`, 'info');
                            }}
                            className="flex items-center justify-center p-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-400 hover:text-white transition cursor-pointer shrink-0"
                            title="Permanently Delete (Admin)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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

      {/* NATIVE FULLSCREEN HD LECTURE & DOCUMENT PLAYER MODAL */}
      {activePreviewMaterial && (
        <LecturePlayerModal
          material={activePreviewMaterial}
          selectedQuality={selectedQuality}
          initialFullscreen={previewFullscreen}
          onClose={() => {
            setActivePreviewMaterial(null);
            setPreviewFullscreen(false);
          }}
        />
      )}

      {/* MMS 💀 Protected Lock Passcode Modal */}
      <MmsAccessModal
        isOpen={isMmsModalOpen}
        onClose={() => {
          setIsMmsModalOpen(false);
          if (!isMmsUnlocked()) {
            onBack();
          }
        }}
        onSuccess={() => {
          setIsMmsModalOpen(false);
        }}
      />

      {/* Full Screen Image Lightbox Modal */}
      <FullScreenImageModal
        isOpen={!!fullScreenImageSrc}
        onClose={() => setFullScreenImageSrc(null)}
        src={fullScreenImageSrc || '/Girl.jpg'}
        title={`${currentSubject.title} Profile Picture — Full Resolution`}
      />

    </div>
  );
};
