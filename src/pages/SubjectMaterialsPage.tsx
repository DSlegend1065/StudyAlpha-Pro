import React, { useState, useMemo, useEffect } from 'react';
import { useStudy } from '../context/StudyContext';
import { StudyMaterial, SubFolder } from '../types';
import { FolderIcon } from '../components/FolderIcon';
import { LectureThumbnail } from '../components/LectureThumbnail';
import { resolveMediaUrl } from '../utils/driveUtils';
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
  AlertTriangle,
  Image as ImageIcon,
  Heart,
  Maximize2
} from 'lucide-react';
import { FloatingHeartsBackground } from '../components/FloatingHeartsBackground';
import { DeviceAccessKeyModal } from '../components/DeviceAccessKeyModal';
import { ExclusiveVideoUploadModal } from '../components/ExclusiveVideoUploadModal';
import {
  ExclusiveSecretCodeModal,
  isExclusiveContentUnlocked
} from '../components/ExclusiveSecretCodeModal';
import { isDeviceVerified } from '../utils/deviceKeyVerification';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { VideoDp } from '../components/VideoDp';

const SUBFOLDER_DEFAULT_DPS: Record<string, string> = {
  lecture: '/lecture-dp.jpg',
  test: '/test-dp.jpg',
  module: '/module-dp.jpg',
  notes: '/notes-dp.jpg',
  acp: '/acp-dp.jpg',
  dpp: '/dpp-dp.jpg'
};

interface SubjectMaterialsPageProps {
  onBack: () => void;
  onOpenMistakeModal?: () => void;
  onOpenAdmin?: () => void;
}

// Dedicated Liquid UI Design Themes for Subfolders (DPP, Notes, Lectures, etc.)
const SUBFOLDER_CARD_LIQUID_STYLES: Record<string, {
  cardBg: string;
  cardBorder: string;
  cardGlow: string;
  titleColor: string;
  titleHover: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  ambientDrop: string;
}> = {
  corn: {
    cardBg: 'bg-gradient-to-b from-amber-500/20 via-yellow-950/30 to-[#180e03]/90',
    cardBorder: 'border-amber-400/50 hover:border-amber-300',
    cardGlow: 'hover:shadow-[0_8px_32px_rgba(245,158,11,0.4)]',
    titleColor: 'text-amber-200',
    titleHover: 'group-hover:text-amber-300',
    badgeBg: 'bg-amber-500/20',
    badgeBorder: 'border-amber-500/40',
    badgeText: 'text-amber-300',
    ambientDrop: 'bg-amber-500/30'
  },
  leaks: {
    cardBg: 'bg-gradient-to-b from-cyan-500/20 via-blue-950/30 to-[#031020]/90',
    cardBorder: 'border-cyan-400/50 hover:border-cyan-300',
    cardGlow: 'hover:shadow-[0_8px_32px_rgba(6,182,212,0.4)]',
    titleColor: 'text-cyan-200',
    titleHover: 'group-hover:text-cyan-300',
    badgeBg: 'bg-cyan-500/20',
    badgeBorder: 'border-cyan-500/40',
    badgeText: 'text-cyan-300',
    ambientDrop: 'bg-cyan-500/30'
  },
  dpp: {
    cardBg: 'bg-gradient-to-b from-rose-500/15 via-pink-950/20 to-[#0c0512]/90',
    cardBorder: 'border-rose-400/40 hover:border-rose-400',
    cardGlow: 'hover:shadow-[0_8px_32px_rgba(244,63,94,0.35)]',
    titleColor: 'text-rose-100',
    titleHover: 'group-hover:text-rose-400',
    badgeBg: 'bg-rose-500/20',
    badgeBorder: 'border-rose-500/40',
    badgeText: 'text-rose-300',
    ambientDrop: 'bg-rose-500/25'
  },
  notes: {
    cardBg: 'bg-gradient-to-b from-emerald-500/15 via-teal-950/20 to-[#03150e]/90',
    cardBorder: 'border-emerald-400/40 hover:border-emerald-400',
    cardGlow: 'hover:shadow-[0_8px_32px_rgba(16,185,129,0.35)]',
    titleColor: 'text-emerald-100',
    titleHover: 'group-hover:text-emerald-400',
    badgeBg: 'bg-emerald-500/20',
    badgeBorder: 'border-emerald-500/40',
    badgeText: 'text-emerald-300',
    ambientDrop: 'bg-emerald-500/25'
  },
  lecture: {
    cardBg: 'bg-gradient-to-b from-cyan-500/15 via-sky-950/20 to-[#041220]/90',
    cardBorder: 'border-cyan-400/40 hover:border-cyan-400',
    cardGlow: 'hover:shadow-[0_8px_32px_rgba(6,182,212,0.35)]',
    titleColor: 'text-cyan-100',
    titleHover: 'group-hover:text-cyan-400',
    badgeBg: 'bg-cyan-500/20',
    badgeBorder: 'border-cyan-500/40',
    badgeText: 'text-cyan-300',
    ambientDrop: 'bg-cyan-500/25'
  },
  module: {
    cardBg: 'bg-gradient-to-b from-amber-500/15 via-orange-950/20 to-[#180e03]/90',
    cardBorder: 'border-amber-400/40 hover:border-amber-400',
    cardGlow: 'hover:shadow-[0_8px_32px_rgba(245,158,11,0.35)]',
    titleColor: 'text-amber-100',
    titleHover: 'group-hover:text-amber-400',
    badgeBg: 'bg-amber-500/20',
    badgeBorder: 'border-amber-500/40',
    badgeText: 'text-amber-300',
    ambientDrop: 'bg-amber-500/25'
  },
  acp: {
    cardBg: 'bg-gradient-to-b from-violet-500/15 via-purple-950/20 to-[#120520]/90',
    cardBorder: 'border-violet-400/40 hover:border-violet-400',
    cardGlow: 'hover:shadow-[0_8px_32px_rgba(139,92,246,0.35)]',
    titleColor: 'text-violet-100',
    titleHover: 'group-hover:text-violet-400',
    badgeBg: 'bg-violet-500/20',
    badgeBorder: 'border-violet-500/40',
    badgeText: 'text-violet-300',
    ambientDrop: 'bg-violet-500/25'
  },
  test: {
    cardBg: 'bg-gradient-to-b from-blue-500/15 via-indigo-950/20 to-[#060c22]/90',
    cardBorder: 'border-blue-400/40 hover:border-blue-400',
    cardGlow: 'hover:shadow-[0_8px_32px_rgba(59,130,246,0.35)]',
    titleColor: 'text-blue-100',
    titleHover: 'group-hover:text-blue-400',
    badgeBg: 'bg-blue-500/20',
    badgeBorder: 'border-blue-500/40',
    badgeText: 'text-blue-300',
    ambientDrop: 'bg-blue-500/25'
  },
  qna: {
    cardBg: 'bg-gradient-to-b from-orange-500/15 via-rose-950/20 to-[#190a04]/90',
    cardBorder: 'border-orange-400/40 hover:border-orange-400',
    cardGlow: 'hover:shadow-[0_8px_32px_rgba(249,115,22,0.35)]',
    titleColor: 'text-orange-100',
    titleHover: 'group-hover:text-orange-400',
    badgeBg: 'bg-orange-500/20',
    badgeBorder: 'border-orange-500/40',
    badgeText: 'text-orange-300',
    ambientDrop: 'bg-orange-500/25'
  },
  sample_papers: {
    cardBg: 'bg-gradient-to-b from-fuchsia-500/15 via-purple-950/20 to-[#1c031d]/90',
    cardBorder: 'border-fuchsia-400/40 hover:border-fuchsia-400',
    cardGlow: 'hover:shadow-[0_8px_32px_rgba(217,70,239,0.35)]',
    titleColor: 'text-fuchsia-100',
    titleHover: 'group-hover:text-fuchsia-400',
    badgeBg: 'bg-fuchsia-500/20',
    badgeBorder: 'border-fuchsia-500/40',
    badgeText: 'text-fuchsia-300',
    ambientDrop: 'bg-fuchsia-500/25'
  },
  photos: {
    cardBg: 'bg-gradient-to-b from-pink-500/15 via-rose-950/20 to-[#180312]/90',
    cardBorder: 'border-pink-400/40 hover:border-pink-400',
    cardGlow: 'hover:shadow-[0_8px_32px_rgba(236,72,153,0.35)]',
    titleColor: 'text-pink-100',
    titleHover: 'group-hover:text-pink-400',
    badgeBg: 'bg-pink-500/20',
    badgeBorder: 'border-pink-500/40',
    badgeText: 'text-pink-300',
    ambientDrop: 'bg-pink-500/25'
  }
};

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
    showToast,
    openFolderWithLoading
  } = useStudy();

  const [localSearch, setLocalSearch] = useState('');
  const [selectedChapter, setSelectedChapter] = useState<string>('all');
  const [isLoadingSubFolder, setIsLoadingSubFolder] = useState<string | null>(null);
  const [isDeviceKeyModalOpen, setIsDeviceKeyModalOpen] = useState<boolean>(false);
  const [isExclusiveUploadModalOpen, setIsExclusiveUploadModalOpen] = useState<boolean>(false);
  const [pendingMaterial, setPendingMaterial] = useState<StudyMaterial | null>(null);
  const [exclusiveCategory, setExclusiveCategory] = useState<'corn' | 'leaks' | null>(null);
  const [isExclusiveLocked, setIsExclusiveLocked] = useState<boolean>(() => {
    return selectedSubjectId?.startsWith('exclusive_') ? !isExclusiveContentUnlocked() : false;
  });

  useEffect(() => {
    if (selectedSubjectId?.startsWith('exclusive_')) {
      setIsExclusiveLocked(!isExclusiveContentUnlocked());
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [selectedSubFolderId, selectedSubjectId]);

  const subject = useMemo(() => {
    return subjects.find((s) => s.id === selectedSubjectId) || subjects[0];
  }, [subjects, selectedSubjectId]);

  const isExclusiveSubject = subject.id.startsWith('exclusive_');

  // Allowed subfolders for this subject with real-world folder rules
  const currentSubFolders = useMemo(() => {
    return subFolders.filter((sf) => {
      if (!subject) return true;
      const sid = (subject.id || '').toLowerCase();
      if (isExclusiveSubject) {
        return sf.id === 'lecture' || sf.id === 'photos';
      }
      // Math: hide ACP folder
      if (['math', 'maths'].includes(sid) && sf.id === 'acp') return false;
      // Physics, Chemistry, Biology: hide Module folder
      if (['physics', 'chemistry', 'biology'].includes(sid) && sf.id === 'module') return false;
      // English, Hindi, SST: hide both ACP and Module folders
      if (['english', 'hindi', 'sst', 'social'].includes(sid) && ['acp', 'module'].includes(sf.id)) return false;
      return subject.allowedSubFolders ? subject.allowedSubFolders.includes(sf.id) : true;
    });
  }, [subFolders, subject, isExclusiveSubject]);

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
        // Category filtering for Exclusive Content
        if (isExclusiveSubject && exclusiveCategory) {
          const itemCat = m.categoryFolderId || 'corn'; // Fallback to corn for legacy items
          if (itemCat !== exclusiveCategory) return false;
        }

        const sub = m.subFolderId || 'notes';
        const matchesSub =
          selectedSubFolderId === 'acp'
            ? sub === 'acp' || /\bacp\b/i.test(m.title)
            : selectedSubFolderId === 'module'
            ? sub === 'module' || /\bmodule\b/i.test(m.title)
            : selectedSubFolderId === 'lecture'
            ? sub === 'lecture' || m.type === 'video' || /\.(mp4|webm)/i.test(m.driveUrl || '')
            : selectedSubFolderId === 'photos'
            ? sub === 'photos' || m.type === 'photo'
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
    if (sfId === selectedSubFolderId) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    openFolderWithLoading(() => {
      setSelectedSubFolderId(sfId);
      setSelectedChapter('all');
      setLocalSearch('');
    });
  };

  const handleOpenMaterial = (mat: StudyMaterial) => {
    // Instant Check on Click: verify if this specific Device Name is unlocked
    if (!isDeviceVerified()) {
      setPendingMaterial(mat);
      setIsDeviceKeyModalOpen(true);
      return;
    }

    setActivePreviewMaterial(mat);
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  const handleDownloadMaterial = (e: React.MouseEvent, mat: StudyMaterial) => {
    e.stopPropagation();
    if (!isDeviceVerified()) {
      setPendingMaterial(mat);
      setIsDeviceKeyModalOpen(true);
      return;
    }

    const resolved = resolveMediaUrl(mat.driveUrl || mat.pdfUrl);
    const targetUrl = resolved.openInNativeUrl || mat.driveUrl || mat.pdfUrl || '';
    if (targetUrl) {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      showToast(`Opening "${mat.title}"...`, 'info');
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    }
  };

  const handleDeviceKeySuccess = () => {
    setIsDeviceKeyModalOpen(false);
    if (pendingMaterial) {
      setActivePreviewMaterial(pendingMaterial);
      setPendingMaterial(null);
    }
    showToast('Device verified successfully! Content unlocked.', 'success');
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (confirm('Permanently delete this study material from Cloud Firestore?')) {
      await deleteStudyMaterial(id);
      showToast('Material deleted successfully', 'info');
    }
  };

  const isLectureFolder = selectedSubFolderId === 'lecture';
  const isPhotosFolder = selectedSubFolderId === 'photos';
  const isMpsSubject = subject.id === 'mps_works' || subject.id === 'mps';

  // Strict Secret Code Gate for Exclusive Content Folder
  if (isExclusiveSubject && isExclusiveLocked) {
    return (
      <ExclusiveSecretCodeModal
        isOpen={true}
        onClose={onBack}
        onSuccess={() => setIsExclusiveLocked(false)}
      />
    );
  }

  return (
    <div key={selectedSubjectId} className={`space-y-5 pb-24 md:pb-12 max-w-7xl mx-auto select-none font-bold animate-fadeIn animate-blur-transition ${isExclusiveSubject ? 'animate-spring-balance' : ''} px-1 sm:px-0 relative`}>
      {/* Floating Hearts Loop Animation for Pink Love Theme */}
      {isExclusiveSubject && <FloatingHeartsBackground />}

      {/* Top Breadcrumb & Back Bar - 100% Opaque Solid */}
      <div className={`rounded-2xl border ${isExclusiveSubject ? 'border-pink-500/40 bg-[#12041c]' : 'border-white/10 bg-[#080d20]'} p-3 shadow-md flex items-center justify-between text-xs font-bold text-slate-300`}>
        <div className="flex items-center gap-2 overflow-x-auto min-w-0 pr-2">
          <button
            onClick={() => {
              if (selectedSubFolderId) {
                setSelectedSubFolderId(null);
                return;
              }
              if (isExclusiveSubject && exclusiveCategory) {
                setExclusiveCategory(null);
                return;
              }
              onBack();
            }}
            className="flex items-center gap-1.5 text-slate-400 hover:text-cyan-400 shrink-0 font-bold transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-cyan-400" />
            <span className="hidden sm:inline">Back</span>
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-600 shrink-0" />
          <div className="flex items-center gap-2 shrink-0">
            {subject.id === 'mps_works' || subject.avatarUrl?.endsWith('.mp4') ? (
              <div className="w-6 h-6 rounded-lg overflow-hidden border border-rose-400 shrink-0 shadow-[0_0_10px_rgba(244,63,94,0.4)]">
                <VideoDp
                  src={subject.avatarUrl || '/assets/aistudio/VID-20261106-WA0016_1__3ea47156.mp4'}
                  poster="/mps-poster.jpg"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : subject.avatarUrl ? (
              <div className="w-6 h-6 rounded-lg overflow-hidden border border-cyan-400/60 shrink-0 shadow-[0_0_10px_rgba(6,182,212,0.3)]">
                <img
                  src={subject.avatarUrl}
                  alt={subject.title}
                  className="w-full h-full object-cover"
                />
              </div>
            ) : null}

            <button
              onClick={() => {
                setSelectedSubFolderId(null);
                if (isExclusiveSubject) setExclusiveCategory(null);
              }}
              className={`${isExclusiveSubject ? 'text-pink-400' : 'text-white'} font-black uppercase truncate shrink-0 cursor-pointer hover:underline`}
            >
              {subject.title}
            </button>
          </div>

          {isExclusiveSubject && exclusiveCategory && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              <button
                onClick={() => setSelectedSubFolderId(null)}
                className="text-pink-300 font-black uppercase shrink-0 cursor-pointer hover:underline"
              >
                {exclusiveCategory === 'corn' ? 'Corn' : 'Leaks'}
              </button>
            </>
          )}

          {selectedSubFolderId && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              <span className={`${isExclusiveSubject ? 'text-pink-400' : 'text-cyan-400'} font-black uppercase shrink-0`}>
                {selectedSubFolderId === 'lecture'
                  ? 'Videos'
                  : selectedSubFolderId === 'photos'
                  ? 'Photos'
                  : subFolders.find((s) => s.id === selectedSubFolderId)?.title || selectedSubFolderId}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {selectedSubFolderId ? (
            <button
              onClick={() => setSelectedSubFolderId(null)}
              className={`text-[11px] font-black ${
                isExclusiveSubject
                  ? 'text-pink-300 hover:text-white bg-[#250833] hover:bg-[#340b47] border border-pink-500/40'
                  : 'text-cyan-300 hover:text-white bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30'
              } px-3 py-1.5 rounded-xl transition cursor-pointer`}
            >
              {isExclusiveSubject ? (exclusiveCategory === 'corn' ? 'Corn Folders' : 'Leaks Folders') : 'All Folders'}
            </button>
          ) : isExclusiveSubject && exclusiveCategory ? (
            <button
              onClick={() => setExclusiveCategory(null)}
              className="text-[11px] font-black text-pink-300 hover:text-white bg-[#250833] hover:bg-[#340b47] border border-pink-500/40 px-3 py-1.5 rounded-xl transition cursor-pointer"
            >
              All Categories
            </button>
          ) : (
            <span className={`text-[10px] font-mono font-black ${
              isExclusiveSubject
                ? 'text-pink-300 bg-[#250833] border border-pink-500/40'
                : 'text-cyan-400 bg-cyan-950/60 border border-cyan-800/60'
            } px-2 py-1 rounded-lg`}>
              {subjectMaterials.length} FILES
            </span>
          )}
        </div>
      </div>



      {/* EXCLUSIVE CONTENT LEVEL 1: Corn & Leaks Folders Grid */}
      {isExclusiveSubject && !exclusiveCategory ? (
        <div key="exclusive-categories-grid" className="space-y-4 animate-blur-transition animate-os-morph">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-pink-400" />
              <h2 className="text-sm sm:text-base font-black text-white uppercase tracking-wider">
                Exclusive Content Folders
              </h2>
            </div>
            <span className="text-xs text-pink-300/70 font-bold">
              Tap a folder below to explore
            </span>
          </div>

          <div className="grid grid-cols-2 max-w-lg mx-auto sm:max-w-xl gap-3 sm:gap-5 font-bold">
            {/* Corn Folder Card */}
            <div
              style={{ animationDelay: '0ms' }}
              onClick={() => {
                playSound('pop', soundEnabled);
                triggerHaptic('light', hapticsEnabled);
                setExclusiveCategory('corn');
              }}
              className="group folder-hover-premium animate-folder-pop active:scale-95 relative w-full flex flex-col items-center justify-center p-4 text-center rounded-2xl border border-amber-500/30 bg-[#000000] hover:border-amber-400 shadow-xl hover:shadow-[0_0_25px_rgba(245,158,11,0.25)] cursor-pointer overflow-hidden transition-all duration-150 select-none"
            >
              <div className="absolute top-0 inset-x-0 h-1/3 liquid-specular-arc opacity-60 pointer-events-none" />
              <div className="relative z-10 my-1 flex items-center justify-center">
                <FolderIcon type="subfolder" id="corn" title="Corn" size="sm" />
              </div>
              <div className="relative z-10 min-w-0 w-full px-0.5 text-center mt-1.5">
                <span className="text-sm sm:text-base font-black text-amber-200 group-hover:text-amber-100 transition truncate block tracking-wide uppercase">
                  Corn
                </span>
                <span className="text-[11px] text-amber-300/70 font-medium block mt-0.5">
                  Videos &amp; Photos
                </span>
              </div>
            </div>

            {/* Leaks Folder Card */}
            <div
              style={{ animationDelay: '80ms' }}
              onClick={() => {
                playSound('pop', soundEnabled);
                triggerHaptic('light', hapticsEnabled);
                setExclusiveCategory('leaks');
              }}
              className="group folder-hover-premium animate-folder-pop active:scale-95 relative w-full flex flex-col items-center justify-center p-4 text-center rounded-2xl border border-cyan-500/30 bg-[#000000] hover:border-cyan-400 shadow-xl hover:shadow-[0_0_25px_rgba(6,182,212,0.25)] cursor-pointer overflow-hidden transition-all duration-150 select-none"
            >
              <div className="absolute top-0 inset-x-0 h-1/3 liquid-specular-arc opacity-60 pointer-events-none" />
              <div className="relative z-10 my-1 flex items-center justify-center">
                <FolderIcon type="subfolder" id="leaks" title="Leaks" size="sm" />
              </div>
              <div className="relative z-10 min-w-0 w-full px-0.5 text-center mt-1.5">
                <span className="text-sm sm:text-base font-black text-cyan-200 group-hover:text-cyan-100 transition truncate block tracking-wide uppercase">
                  Leaks
                </span>
                <span className="text-[11px] text-cyan-300/70 font-medium block mt-0.5">
                  Videos &amp; Photos
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : !selectedSubFolderId ? (
        /* SUBFOLDER DIRECTORY: Enlarged Folder Cards */
        <div key="subfolder-grid" className="space-y-4 animate-blur-transition animate-os-morph">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-cyan-400" />
              <h2 className="text-sm sm:text-base font-black text-white uppercase tracking-wider">
                {isExclusiveSubject && exclusiveCategory ? `${exclusiveCategory === 'corn' ? 'Corn' : 'Leaks'} Subfolders` : 'Select Subfolder'}
              </h2>
            </div>
            <span className="text-xs text-slate-400 font-bold">
              Tap a folder below to explore files
            </span>
          </div>

          {/* Subfolder Cards Grid: Configured exactly like Subject Folders design */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3.5">
            {currentSubFolders.map((sf, index) => {
              const count = subjectMaterials.filter((m) => {
                if (isExclusiveSubject && exclusiveCategory) {
                  const itemCat = m.categoryFolderId || 'corn';
                  if (itemCat !== exclusiveCategory) return false;
                }

                const sub = m.subFolderId || 'notes';
                if (sf.id === 'acp') return sub === 'acp' || /\bacp\b/i.test(m.title);
                if (sf.id === 'module') return sub === 'module' || /\bmodule\b/i.test(m.title);
                if (sf.id === 'lecture') return sub === 'lecture' || m.type === 'video' || /\.(mp4|webm)/i.test(m.driveUrl || '');
                if (sf.id === 'photos') return sub === 'photos' || m.type === 'photo';
                if (sf.id === 'dpp') return sub === 'dpp' || /\bdpp\b/i.test(m.title);
                if (sf.id === 'test') return sub === 'test' || /\btest\b/i.test(m.title);
                return sub === sf.id;
              }).length;

              const isLecture = sf.id === 'lecture';
              const isPhotos = sf.id === 'photos';
              const displayTitle = isExclusiveSubject && sf.id === 'lecture' ? 'Videos' : sf.title;
              const dpImage = isMpsSubject ? null : (sf.avatarUrl || SUBFOLDER_DEFAULT_DPS[sf.id]);

              return (
                <div
                  key={sf.id}
                  style={{ animationDelay: `${index * 35}ms` }}
                  onClick={() => handleSelectSubFolder(sf.id)}
                  className={`group folder-hover-premium animate-folder-pop interactive-card hardware-accelerated cv-auto relative flex flex-col justify-between p-2.5 sm:p-3 rounded-2xl border ${
                    isMpsSubject
                      ? 'border-cyan-500/30 bg-[#0d1630] hover:border-cyan-400 shadow-none'
                      : 'border-white/10 hover:border-cyan-400/80 bg-[#0a0f1d]/90 shadow-md hover:shadow-cyan-500/10'
                  } backdrop-blur-xl transition-all duration-150 cursor-pointer overflow-hidden active:scale-95`}
                >
                  {/* Folder Preview Image (Exact Subject Folder aspect ratio & border) */}
                  <div className="relative aspect-[16/11] w-full rounded-xl overflow-hidden bg-slate-950 border border-white/10 flex items-center justify-center shadow-inner group/img">
                    {dpImage ? (
                      <img
                        src={dpImage}
                        alt={displayTitle}
                        loading="eager"
                        decoding="async"
                        className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-200"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-slate-900">
                        <FolderIcon
                          type="subfolder"
                          id={sf.id}
                          title={displayTitle}
                          symbol={sf.symbol}
                          size="md"
                          noGlow={isMpsSubject}
                        />
                      </div>
                    )}
                    {/* Subtle bottom gradient */}
                    <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />
                  </div>

                  {/* Clean Compact Subfolder Title & Count with Arrow */}
                  <div className="min-w-0 w-full pt-2 pb-0.5">
                    <h4 className="text-xs sm:text-sm font-black text-white group-hover:text-cyan-400 transition truncate tracking-wide uppercase">
                      {displayTitle}
                    </h4>
                    <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-mono font-bold text-slate-400 mt-1">
                      <span>{count > 0 ? `${count} Files` : '0 Files'}</span>
                      <span className="text-cyan-400 font-black uppercase text-[10px] sm:text-xs group-hover:translate-x-1 transition-transform">
                        →
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Materials Stream for Selected SubFolder */
        <div key={selectedSubFolderId} className="space-y-4 animate-blur-transition animate-os-morph">
          {/* Quick Liquid Subfolder Switcher Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs font-bold">
            {currentSubFolders.map((sf) => {
              const isActive = sf.id === selectedSubFolderId;
              const liquid = SUBFOLDER_CARD_LIQUID_STYLES[sf.id] || SUBFOLDER_CARD_LIQUID_STYLES['notes'];
              return (
                <button
                  key={sf.id}
                  onClick={() => handleSelectSubFolder(sf.id)}
                  className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-all duration-150 cursor-pointer flex items-center gap-1.5 text-xs font-black ${
                    isActive
                      ? isExclusiveSubject
                        ? 'bg-[#280838] text-pink-200 border border-pink-400/60 shadow-md'
                        : `${liquid.cardBg} ${liquid.titleColor} border ${liquid.cardBorder} shadow-sm`
                      : isExclusiveSubject
                      ? 'bg-[#150520] text-pink-300/70 hover:text-white border border-pink-500/30'
                      : 'bg-slate-900/80 text-slate-400 hover:text-white border border-white/10'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${isActive ? (isExclusiveSubject ? 'bg-pink-400 animate-pulse' : 'bg-cyan-400 animate-pulse') : 'bg-slate-600'}`} />
                  <span>{isExclusiveSubject && sf.id === 'lecture' ? 'Videos' : sf.title}</span>
                </button>
              );
            })}
          </div>

          {/* Search Bar & Chapter Pills */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 ${isExclusiveSubject ? 'text-pink-400' : 'text-slate-400'}`} />
                <input
                  type="text"
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder={`Search ${isExclusiveSubject && selectedSubFolderId === 'lecture' ? 'VIDEOS' : selectedSubFolderId.toUpperCase()} materials...`}
                  className={`w-full rounded-2xl border ${
                    isExclusiveSubject
                      ? 'border-pink-500/40 bg-[#14061a] text-white placeholder-pink-300/40 focus:border-pink-400 focus:ring-2 focus:ring-pink-500/20'
                      : 'border-white/10 bg-slate-900/90 text-white placeholder-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20'
                  } pl-10 pr-9 py-2.5 text-xs font-bold focus:outline-none transition shadow-sm`}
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
                {isExclusiveSubject && (
                  <button
                    type="button"
                    onClick={() => {
                      playSound('pop', soundEnabled);
                      triggerHaptic('light', hapticsEnabled);
                      setIsExclusiveUploadModalOpen(true);
                    }}
                    className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 text-white px-3 py-1.5 text-xs font-black transition shadow-md shadow-pink-600/30 cursor-pointer active:scale-95 border border-pink-400/40"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-pink-200 animate-pulse" />
                    <span>Upload Lecture</span>
                  </button>
                )}
                <span className={`text-xs font-mono font-black ${
                  isExclusiveSubject
                    ? 'text-pink-300 bg-[#250833] border border-pink-500/40'
                    : 'text-cyan-400 bg-cyan-950/60 border border-cyan-800/60'
                } px-2.5 py-1 rounded-xl`}>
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
                      ? isExclusiveSubject
                        ? 'bg-pink-600 text-white font-black shadow-md shadow-pink-600/30'
                        : 'bg-cyan-500 text-slate-950 font-black'
                      : isExclusiveSubject
                      ? 'bg-[#150520] text-pink-300/70 hover:text-white border border-pink-500/30'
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
                        ? isExclusiveSubject
                          ? 'bg-pink-600 text-white font-black shadow-md shadow-pink-600/30'
                          : 'bg-cyan-500 text-slate-950 font-black'
                        : isExclusiveSubject
                        ? 'bg-[#150520] text-pink-300/70 hover:text-white border border-pink-500/30'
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
            <div className={`rounded-3xl border ${
              isExclusiveSubject
                ? 'border-pink-500/30 bg-[#14061a]'
                : 'border-white/10 bg-[#0a0f1d]/90'
            } p-12 text-center space-y-3`}>
              <Layers className={`w-10 h-10 mx-auto ${isExclusiveSubject ? 'text-pink-400' : 'text-slate-500'}`} />
              <h3 className="text-base font-black text-white">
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
                  style={{ animationDelay: `${idx * 35}ms` }}
                  onClick={() => handleOpenMaterial(mat)}
                  className={`group file-pop-item animate-file-pop interactive-card hardware-accelerated cv-auto relative flex flex-col rounded-3xl border ${
                    isExclusiveSubject
                      ? 'border-pink-500/40 bg-[#14061a] hover:border-pink-400 hover:shadow-[0_0_30px_rgba(244,63,94,0.3)]'
                      : 'border-white/10 bg-[#0a0f1d]/90 shadow-md hover:border-cyan-400/80'
                  } transition-all duration-300 overflow-hidden font-sans cursor-pointer active:scale-95`}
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
                    <div className={`absolute top-2.5 left-2.5 z-20 inline-flex items-center gap-1.5 rounded-full ${
                      isExclusiveSubject
                        ? 'bg-[#250833] text-pink-300 border border-pink-500/40'
                        : 'bg-slate-900/90 backdrop-blur-md text-white border border-white/10'
                    } px-3 py-1 text-[11px] font-black shadow-md`}>
                      <Play className={`w-3 h-3 ${isExclusiveSubject ? 'text-pink-400 fill-pink-400' : 'text-blue-600 fill-blue-600'}`} />
                      <span>{isExclusiveSubject ? 'Video Lecture' : 'Lecture'}</span>
                    </div>

                    {/* Center Animated Hover Play Button */}
                    <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
                      <div className={`relative flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full ${
                        isExclusiveSubject
                          ? 'bg-[#250833] text-pink-400 border-2 border-pink-400/80 group-hover:scale-125 group-hover:bg-pink-600 group-hover:text-white group-hover:border-pink-300 group-hover:shadow-[0_0_35px_rgba(244,63,94,0.85)]'
                          : 'bg-slate-900 text-cyan-400 border-2 border-cyan-400/80 group-hover:scale-125 group-hover:bg-cyan-500 group-hover:text-slate-950 group-hover:border-cyan-200 group-hover:shadow-[0_0_35px_rgba(6,182,212,0.85)]'
                      } shadow-2xl transition-all duration-300 ease-out`}>
                        <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current ml-0.5 transition-all duration-300 ease-out group-hover:scale-0 group-hover:opacity-0 group-hover:rotate-12 absolute" />
                        <Pause className="w-5 h-5 sm:w-6 sm:h-6 fill-current transition-all duration-300 ease-out scale-0 opacity-0 group-hover:scale-110 group-hover:opacity-100 absolute" />
                      </div>
                    </div>

                    {/* Duration / Quality Badge */}
                    <div className={`absolute bottom-2.5 right-2.5 z-20 inline-flex items-center gap-1 text-[10px] font-mono font-bold ${
                      isExclusiveSubject
                        ? 'bg-[#150520] text-pink-300 border border-pink-500/30'
                        : 'bg-black/85 backdrop-blur-md text-white border border-white/15'
                    } px-2 py-0.5 rounded-md shadow-sm`}>
                      <Clock className={`w-3 h-3 ${isExclusiveSubject ? 'text-pink-400' : 'text-sky-400'}`} />
                      <span>1080p HD</span>
                    </div>
                  </div>

                  {/* Card Content & Action Bar */}
                  <div className="p-4 sm:p-5 flex flex-col justify-between flex-1 space-y-3">
                    <div>
                      <h3
                        className={`text-sm sm:text-base font-black ${
                          isExclusiveSubject
                            ? 'text-white group-hover:text-pink-400'
                            : 'text-white group-hover:text-cyan-400'
                        } transition line-clamp-2 leading-snug tracking-tight`}
                        title={mat.title}
                      >
                        {mat.title}
                      </h3>
                      <p className={`text-xs font-semibold ${isExclusiveSubject ? 'text-pink-200/70' : 'text-slate-400'} mt-2 truncate`}>
                        {mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : subject.title}
                      </p>
                    </div>

                    <div className={`pt-2 border-t ${isExclusiveSubject ? 'border-pink-500/20' : 'border-white/10'} flex items-center gap-2`}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenMaterial(mat);
                        }}
                        className={`open-lecture flex-1 inline-flex items-center justify-center gap-2 rounded-xl ${
                          isExclusiveSubject
                            ? 'bg-pink-600 hover:bg-pink-500 text-white shadow-md shadow-pink-600/30'
                            : 'bg-blue-600 hover:bg-blue-700 text-white shadow-md'
                        } py-2.5 px-3 text-xs font-black transition active:scale-95 cursor-pointer`}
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
          ) : isPhotosFolder ? (
            /* ============================================================== */
            /* CASE 2: PHOTOS GALLERY STREAM WITH STUDYALPHAPRO PHOTOS PREVIEW */
            /* ============================================================== */
            <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
              {activeMaterials.map((mat, idx) => (
                <div
                  key={mat.id}
                  style={{ animationDelay: `${idx * 35}ms` }}
                  onClick={() => handleOpenMaterial(mat)}
                  className="group file-pop-item animate-file-pop interactive-card hardware-accelerated cv-auto relative flex flex-col rounded-3xl border border-pink-500/40 bg-[#14061a] shadow-md hover:shadow-[0_0_30px_rgba(244,63,94,0.3)] hover:border-pink-400 transition-all duration-300 overflow-hidden font-sans cursor-pointer active:scale-95"
                >
                  {/* Photo Preview Thumbnail Viewport */}
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-950 flex items-center justify-center group-hover:brightness-110 transition">
                    <img
                      src={mat.thumbnailUrl || mat.driveUrl || mat.pdfUrl || 'https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=600&q=80'}
                      alt={mat.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=600&q=80';
                      }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent pointer-events-none" />

                    {/* Top-Left Badge: Photo Preview - 100% Opaque Solid */}
                    <div className="absolute top-2.5 left-2.5 z-20 inline-flex items-center gap-1.5 rounded-full bg-[#250833] px-3 py-1 text-[10px] font-black text-pink-300 shadow-md border border-pink-500/40">
                      <ImageIcon className="w-3 h-3 text-pink-400" />
                      <span>Photo Preview</span>
                    </div>

                    {/* Center Animated Hover Zoom Icon */}
                    <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="h-12 w-12 rounded-full bg-pink-600 text-white flex items-center justify-center shadow-[0_0_25px_rgba(244,63,94,0.8)] border border-pink-300">
                        <ImageIcon className="w-5 h-5" />
                      </div>
                    </div>

                    {/* Duration / Quality Badge - 100% Opaque Solid */}
                    <div className="absolute bottom-2.5 right-2.5 z-20 inline-flex items-center gap-1 text-[10px] font-mono font-bold bg-[#150520] px-2 py-0.5 rounded-md text-pink-300 border border-pink-500/30 shadow-sm">
                      <span>{mat.size || 'Ultra-HD'}</span>
                    </div>
                  </div>

                  {/* Card Content & Action Bar */}
                  <div className="p-4 sm:p-5 flex flex-col justify-between flex-1 space-y-3">
                    <div>
                      <h3
                        className="text-sm sm:text-base font-black text-white group-hover:text-pink-400 transition line-clamp-2 leading-snug tracking-tight"
                        title={mat.title}
                      >
                        {mat.title}
                      </h3>
                      <p className="text-xs font-semibold text-pink-200/70 mt-1.5 truncate">
                        {mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : subject.title}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-pink-500/20 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenMaterial(mat);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-pink-600 hover:bg-pink-500 text-white py-2.5 px-3 text-xs font-black shadow-md shadow-pink-600/30 transition active:scale-95 cursor-pointer"
                      >
                        <ImageIcon className="w-4 h-4" />
                        <span>StudyAlphaPro Photos preview</span>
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
            /* CASE 3: PDF / NOTES / ACP / MODULE WITH OWN DP (From Netlify)   */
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
                    style={{ animationDelay: `${idx * 35}ms` }}
                    onClick={() => handleOpenMaterial(mat)}
                    className={`group file-pop-item animate-file-pop folder-hover-premium hardware-accelerated cv-auto relative flex flex-col justify-between rounded-3xl border ${
                      isMpsSubject
                        ? 'border-cyan-500/30 bg-[#0d1630] shadow-none hover:border-cyan-400'
                        : 'border-white/10 bg-[#0a0f1d]/90 shadow-md hover:border-cyan-400/80'
                    } p-5 cursor-pointer transition-all duration-300 active:scale-95`}
                  >
                    <div>
                      {/* Top Header Row with Tag */}
                      <div className="flex items-center justify-between mb-3">
                        <span className="rounded-lg bg-blue-950/60 border border-blue-800/60 px-2.5 py-1 text-[10px] font-black text-blue-300 uppercase tracking-wider flex items-center gap-1.5">
                          <FileText className="w-3 h-3 text-blue-400" />
                          <span>{subTag}</span>
                        </span>
                      </div>

                      {/* Main Info Row with PDF Profile Picture (DP) */}
                      <div className="flex items-start gap-3.5 my-2">
                        {/* PDF's Own DP / Profile Picture Container */}
                        <div className="flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-rose-500/20 to-orange-500/15 text-rose-400 border border-rose-900/50 overflow-hidden shadow-xs">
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
                          <h4 className="text-sm font-black text-white group-hover:text-cyan-400 transition line-clamp-2 leading-snug">
                            {mat.title}
                          </h4>
                          <p className="text-xs text-slate-400 truncate mt-0.5 font-bold">
                            {mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : subject.title}
                          </p>
                          {mat.description && (
                            <p className="text-[11px] text-slate-500 line-clamp-1 mt-1 font-mono">
                              {mat.description}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Bottom Actions Row */}
                    <div className="mt-4 pt-3 border-t border-white/10 flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className="open-doc flex-1 flex items-center justify-center gap-1.5 text-xs font-black text-white bg-blue-600 hover:bg-blue-500 active:scale-95 py-2.5 px-3 rounded-xl transition cursor-pointer shadow-xs"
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
                          className="flex-1 flex items-center justify-center gap-1.5 text-[11px] font-black text-slate-300 bg-slate-900 hover:bg-slate-800 active:scale-95 py-2 px-3 rounded-xl transition cursor-pointer border border-white/10"
                          title="Download file directly to your device"
                        >
                          <Download className="w-3.5 h-3.5 text-blue-400" />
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

      {/* Device-Name-Only Access Key Verification Modal */}
      <DeviceAccessKeyModal
        isOpen={isDeviceKeyModalOpen}
        onClose={() => {
          setIsDeviceKeyModalOpen(false);
          setPendingMaterial(null);
        }}
        onSuccess={handleDeviceKeySuccess}
        targetTitle={pendingMaterial?.title}
      />

      {/* Exclusive Video Upload & Auto Thumbnail Recognizer Modal (Exclusive Content Only) */}
      {isExclusiveSubject && (
        <ExclusiveVideoUploadModal
          isOpen={isExclusiveUploadModalOpen}
          onClose={() => setIsExclusiveUploadModalOpen(false)}
          currentSubFolderId={selectedSubFolderId}
        />
      )}
    </div>
  );
};
