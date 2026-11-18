import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { StudyMaterial } from '../types';
import { FolderIcon } from '../components/FolderIcon';
import { LectureThumbnail } from '../components/LectureThumbnail';
import { ElasticScrollRow } from '../components/ElasticScrollRow';
import { resolveMediaUrl } from '../utils/driveUtils';
import {
  ArrowLeft,
  ArrowRight,
  Search,
  Play,
  FileText,
  Trash2,
  Sparkles,
  Layers,
  ChevronRight,
  Download,
  X,
  Clock,
  Pause,
  Image as ImageIcon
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
import { ProgressiveFolderImage } from '../components/ProgressiveFolderImage';
import { MPS_GLASS_SOURCES } from '../assets/mpsGlassAssets';
import { useMotionBlur } from '../context/MotionBlurContext';

const SUBFOLDER_DEFAULT_DPS: Record<string, string> = {
  lecture: '/lecture-dp.jpg',
  test: '/test-dp.jpg',
  module: '/module-dp.jpg',
  notes: '/notes-dp.jpg',
  acp: '/acp-dp.jpg',
  dpp: '/dpp-dp.jpg'
};

const MPS_GLASS_DPS: Record<string, string> = {
  notes: MPS_GLASS_SOURCES.notes.fallback,
  lecture: MPS_GLASS_SOURCES.lecture.fallback,
  qna: MPS_GLASS_SOURCES.qna.fallback,
  sample_papers: MPS_GLASS_SOURCES.sample_papers.fallback
};

const FLUID_SPRING = { type: 'spring' as const, stiffness: 540, damping: 32, mass: 0.65 };

interface SubjectMaterialsPageProps {
  onBack: () => void;
  onOpenMistakeModal?: () => void;
  onOpenAdmin?: () => void;
}

export const SubjectMaterialsPage: React.FC<SubjectMaterialsPageProps> = ({
  onBack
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
    openFolderWithLoading,
    isCatalogSyncing
  } = useStudy();
  const { isLowEndDevice } = useMotionBlur();

  const [localSearch, setLocalSearch] = useState('');
  const [selectedChapter, setSelectedChapter] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState<number>(24);
  const [isDeviceKeyModalOpen, setIsDeviceKeyModalOpen] = useState<boolean>(false);
  const [isExclusiveUploadModalOpen, setIsExclusiveUploadModalOpen] = useState<boolean>(false);
  const [pendingMaterial, setPendingMaterial] = useState<StudyMaterial | null>(null);
  const [exclusiveCategory, setExclusiveCategory] = useState<'corn' | 'leaks' | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isExclusiveLocked, setIsExclusiveLocked] = useState<boolean>(() => {
    return selectedSubjectId?.startsWith('exclusive_') ? !isExclusiveContentUnlocked() : false;
  });

  useEffect(() => {
    if (selectedSubjectId?.startsWith('exclusive_')) {
      setIsExclusiveLocked(!isExclusiveContentUnlocked());
    }
    setVisibleCount(24);
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [selectedSubFolderId, selectedSubjectId]);

  useEffect(() => {
    setVisibleCount(24);
  }, [selectedChapter, localSearch, exclusiveCategory]);

  const subject = useMemo(() => {
    return subjects.find((s) => s.id === selectedSubjectId) || subjects[0];
  }, [subjects, selectedSubjectId]);

  const isExclusiveSubject = subject.id.startsWith('exclusive_');
  const isMpsSubject = subject.id === 'mps_works' || subject.id === 'mps';

  const currentSubFolders = useMemo(() => {
    return subFolders.filter((sf) => {
      if (!subject) return true;
      const sid = (subject.id || '').toLowerCase();
      if (isExclusiveSubject) {
        return sf.id === 'lecture' || sf.id === 'photos';
      }
      if (['math', 'maths'].includes(sid) && sf.id === 'acp') return false;
      if (['physics', 'chemistry', 'biology'].includes(sid) && sf.id === 'module') return false;
      if (['english', 'hindi', 'sst', 'social'].includes(sid) && ['acp', 'module'].includes(sf.id)) return false;
      return subject.allowedSubFolders ? subject.allowedSubFolders.includes(sf.id) : true;
    });
  }, [subFolders, subject, isExclusiveSubject]);

  const subjectMaterials = useMemo(() => {
    return studyMaterials.filter((m) => m.subjectId === subject.id);
  }, [studyMaterials, subject.id]);

  const chapters = useMemo(() => {
    const set = new Set<string>();
    subjectMaterials.forEach((m) => {
      if (m.chapter && m.chapter.trim()) set.add(m.chapter.trim());
    });
    return Array.from(set);
  }, [subjectMaterials]);

  const activeMaterials = useMemo(() => {
    if (!selectedSubFolderId) return [];

    return subjectMaterials
      .filter((m) => {
        if (isExclusiveSubject && exclusiveCategory) {
          const itemCat = m.categoryFolderId || 'corn';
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

        if (selectedChapter !== 'all' && m.chapter?.trim() !== selectedChapter) {
          return false;
        }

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
  }, [subjectMaterials, selectedSubFolderId, selectedChapter, localSearch, isExclusiveSubject, exclusiveCategory]);

  const visibleMaterials = useMemo(() => {
    return activeMaterials.slice(0, visibleCount);
  }, [activeMaterials, visibleCount]);

  const handleSelectSubFolder = (sfId: string) => {
    if (sfId === selectedSubFolderId) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    openFolderWithLoading(() => {
      setSelectedSubFolderId(sfId);
      setSelectedChapter('all');
      setLocalSearch('');
    });
  };

  const isExclusiveMaterial = (mat: StudyMaterial) =>
    isExclusiveSubject || (mat.subjectId || '').startsWith('exclusive_');

  const handleOpenMaterial = (mat: StudyMaterial) => {
    if (!isExclusiveMaterial(mat) && !isDeviceVerified()) {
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
    if (!isExclusiveMaterial(mat) && !isDeviceVerified()) {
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
    showToast('Device verified! Content unlocked.', 'success');
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (confirmDeleteId === id) {
      await deleteStudyMaterial(id);
      setConfirmDeleteId(null);
      showToast('Material deleted', 'info');
    } else {
      setConfirmDeleteId(id);
      showToast('Tap delete again to confirm removal', 'info');
      setTimeout(() => setConfirmDeleteId((curr) => (curr === id ? null : curr)), 3200);
    }
  };

  const isLectureFolder = selectedSubFolderId === 'lecture';
  const isPhotosFolder = selectedSubFolderId === 'photos';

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
    <div key={selectedSubjectId} className="space-y-5 pb-24 md:pb-12 max-w-7xl mx-auto select-none px-1 sm:px-0 relative">
      {isExclusiveSubject && <FloatingHeartsBackground />}

      {/* Unified Varom UI Curved-Edge Liquid Acrylic Navigation Bar */}
      <div className="rounded-[24px] liquid-acrylic-bar px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 overflow-x-auto min-w-0 pr-2 scrollbar-none">
          <button
            onClick={() => {
              playSound('click', soundEnabled);
              triggerHaptic('light', hapticsEnabled);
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
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold shrink-0 cursor-pointer border ${
              isExclusiveSubject
                ? 'bg-rose-500/12 border-rose-500/25 text-rose-700 dark:text-rose-300'
                : 'bg-sky-500/12 border-sky-500/25 text-sky-700 dark:text-sky-300'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Back</span>
          </button>

          <span className="h-4 w-px bg-black/10 dark:bg-white/15 shrink-0" />

          <div className="flex items-center gap-2 shrink-0">
            {subject.id === 'mps_works' || subject.avatarUrl?.endsWith('.mp4') ? (
              <div className="w-6 h-6 rounded-xl overflow-hidden border border-black/10 dark:border-white/15 shrink-0">
                <VideoDp
                  src={subject.avatarUrl || '/assets/aistudio/VID-20261106-WA0016_1__3ea47156.mp4'}
                  poster="/mps-poster.jpg"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : subject.avatarUrl ? (
              <div className="w-6 h-6 rounded-xl overflow-hidden border border-black/10 dark:border-white/15 shrink-0">
                <ProgressiveFolderImage
                  src={subject.avatarUrl}
                  alt={subject.title}
                  priority="high"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : null}

            <button
              onClick={() => {
                setSelectedSubFolderId(null);
                if (isExclusiveSubject) setExclusiveCategory(null);
              }}
              className="nav-segment-btn text-[#14171F] dark:text-[#F2F4F8] font-bold truncate shrink-0 cursor-pointer hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
            >
              {subject.title}
            </button>
          </div>

          {isExclusiveSubject && exclusiveCategory && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-[#5A6275]/60 dark:text-[#9AA3B8]/60 shrink-0" />
              <button
                onClick={() => setSelectedSubFolderId(null)}
                className="nav-segment-btn text-rose-600 dark:text-rose-400 font-semibold shrink-0 cursor-pointer"
              >
                {exclusiveCategory === 'corn' ? 'Corn' : 'Leaks'}
              </button>
            </>
          )}

          {selectedSubFolderId && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-[#5A6275]/60 dark:text-[#9AA3B8]/60 shrink-0" />
              <span className="text-sky-600 dark:text-sky-400 font-semibold shrink-0">
                {selectedSubFolderId === 'lecture' && isExclusiveSubject
                  ? 'Corn'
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
              className="rounded-full bg-black/[0.05] dark:bg-white/[0.08] border border-black/[0.08] dark:border-white/[0.12] px-3.5 py-1.5 text-xs font-semibold text-[#14171F] dark:text-[#F2F4F8] cursor-pointer"
            >
              All Folders
            </button>
          ) : isExclusiveSubject && exclusiveCategory ? (
            <button
              onClick={() => setExclusiveCategory(null)}
              className="rounded-full bg-black/[0.05] dark:bg-white/[0.08] border border-black/[0.08] dark:border-white/[0.12] px-3.5 py-1.5 text-xs font-semibold text-[#14171F] dark:text-[#F2F4F8] cursor-pointer"
            >
              All Categories
            </button>
          ) : (
            <span className="text-[11px] font-medium text-[#5A6275] dark:text-[#9AA3B8]">
              Browse Folders
            </span>
          )}
        </div>
      </div>

      <div>
        {isExclusiveSubject && !exclusiveCategory ? (
          <motion.div
            key="exclusive-categories-grid"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={FLUID_SPRING}
            className="space-y-4"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-rose-500" />
                <h2 className="text-sm sm:text-base font-bold text-[#14171F] dark:text-[#F2F4F8]">
                  Exclusive Vault Folders
                </h2>
              </div>
              <span className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                Tap a folder to explore
              </span>
            </div>

            <div className="grid grid-cols-2 max-w-lg mx-auto sm:max-w-xl gap-4">
              <motion.div
                whileTap={{ scale: 0.965 }}
                onClick={() => {
                  playSound('pop', soundEnabled);
                  triggerHaptic('light', hapticsEnabled);
                  setExclusiveCategory('corn');
                }}
                className="group coloros-folder-card liquid-acrylic-card rounded-[24px] p-5 flex flex-col items-center text-center cursor-pointer overflow-hidden"
              >
                <div className="my-1">
                  <FolderIcon type="subfolder" id="corn" title="Corn" size="sm" />
                </div>
                <span className="text-sm sm:text-base font-bold text-[#14171F] dark:text-[#F2F4F8] mt-2">
                  Corn
                </span>
                <span className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-0.5">
                  Corn &amp; Photos
                </span>
              </motion.div>

              <motion.div
                whileTap={{ scale: 0.965 }}
                onClick={() => {
                  playSound('pop', soundEnabled);
                  triggerHaptic('light', hapticsEnabled);
                  setExclusiveCategory('leaks');
                }}
                className="group coloros-folder-card liquid-acrylic-card rounded-[24px] p-5 flex flex-col items-center text-center cursor-pointer overflow-hidden"
              >
                <div className="my-1">
                  <FolderIcon type="subfolder" id="leaks" title="Leaks" size="sm" />
                </div>
                <span className="text-sm sm:text-base font-bold text-[#14171F] dark:text-[#F2F4F8] mt-2">
                  Leaks
                </span>
                <span className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-0.5">
                  Corn &amp; Photos
                </span>
              </motion.div>
            </div>
          </motion.div>
        ) : !selectedSubFolderId ? (
          /* SUBFOLDER DIRECTORY */
          <motion.div
            key="subfolder-grid"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={FLUID_SPRING}
            className="space-y-4"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h2 className="text-sm sm:text-base font-bold text-[#14171F] dark:text-[#F2F4F8] tracking-tight">
                  {isExclusiveSubject && exclusiveCategory
                    ? `${exclusiveCategory === 'corn' ? 'Corn' : 'Leaks'} Folders`
                    : 'Select Folder'}
                </h2>
              </div>
              <span className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                Tap a folder to open files
              </span>
            </div>

            <div className={`grid ${isMpsSubject ? 'grid-cols-2 sm:grid-cols-2 lg:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'} gap-3.5 sm:gap-4`}>
              {currentSubFolders.map((sf, index) => {
                const displayTitle = isExclusiveSubject && sf.id === 'lecture' ? 'Corn' : sf.title;

                // STRICT RULE: Only for MPS Works area, use the 4 custom Liquid UI glass images
                const customMpsGlassDp = isMpsSubject ? MPS_GLASS_DPS[sf.id] : undefined;
                const standardDpImage = isMpsSubject ? customMpsGlassDp : (sf.avatarUrl || SUBFOLDER_DEFAULT_DPS[sf.id]);

                return (
                  <motion.div
                    key={sf.id}
                    initial={{ opacity: 0, y: isLowEndDevice ? 2 : 8, scale: isLowEndDevice ? 1 : 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={isLowEndDevice ? { duration: 0.14 } : { ...FLUID_SPRING, delay: Math.min(index * 0.012, 0.06) }}
                    whileTap={isLowEndDevice ? undefined : { scale: 0.965 }}
                    onClick={() => handleSelectSubFolder(sf.id)}
                    className="group coloros-folder-card liquid-acrylic-card relative flex flex-col justify-between p-3 sm:p-3.5 rounded-[24px] cursor-pointer overflow-hidden"
                  >
                    <div className="relative z-10 aspect-[16/11] w-full rounded-[16px] overflow-hidden bg-slate-200 dark:bg-slate-900 border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center">
                      {standardDpImage ? (
                        <ProgressiveFolderImage
                          src={standardDpImage}
                          alt={displayTitle}
                          priority="high"
                          className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-slate-100 dark:bg-slate-900">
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
                    </div>

                    <div className="relative z-10 min-w-0 w-full pt-3 pb-0.5">
                      <h4 className="text-xs sm:text-sm font-bold text-[#14171F] dark:text-[#F2F4F8] group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors truncate tracking-tight">
                        {displayTitle}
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
          </motion.div>
        ) : (
          /* MATERIALS LIST INSIDE SELECTED SUBFOLDER */
          <motion.div
            key={selectedSubFolderId}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={FLUID_SPRING}
            className="space-y-5"
          >
            {/* Elastic Liquid Droplet Subfolder Quick Switcher */}
            <ElasticScrollRow className="pb-1">
              <div className="inline-flex items-center gap-1.5 p-1 rounded-full liquid-acrylic-bar">
                {currentSubFolders.map((sf) => {
                  const isActive = sf.id === selectedSubFolderId;
                  return (
                    <button
                      key={sf.id}
                      onClick={() => handleSelectSubFolder(sf.id)}
                      className={`nav-segment-btn relative z-10 px-4 py-1.5 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        isActive
                          ? 'text-white font-semibold'
                          : 'text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white font-medium'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="subfolder-droplet-pill"
                          transition={{ type: 'spring', stiffness: 450, damping: 28, mass: 0.85 }}
                          className={`absolute inset-0 rounded-full -z-10 ${
                            isExclusiveSubject
                              ? 'bg-gradient-to-r from-rose-500 to-pink-500 shadow-[0_6px_16px_rgba(244,63,94,0.3)]'
                              : 'bg-gradient-to-r from-sky-500 to-cyan-500 shadow-[0_6px_16px_rgba(14,165,233,0.3)]'
                          }`}
                        />
                      )}
                      {isExclusiveSubject && sf.id === 'lecture' ? 'Corn' : sf.title}
                    </button>
                  );
                })}
              </div>
            </ElasticScrollRow>

            {/* Search & Chapter Filter Controls */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5A6275] dark:text-[#9AA3B8]" />
                  <input
                    type="text"
                    value={localSearch}
                    onChange={(e) => setLocalSearch(e.target.value)}
                    placeholder={`Search ${isExclusiveSubject && selectedSubFolderId === 'lecture' ? 'corn' : selectedSubFolderId} materials...`}
                    className="w-full rounded-full liquid-acrylic-input pl-11 pr-9 py-2.5 text-sm font-medium text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 transition"
                  />
                  {localSearch && (
                    <button
                      onClick={() => setLocalSearch('')}
                      className="no-liquid absolute right-3.5 top-1/2 -translate-y-1/2 text-[#5A6275] hover:text-[#14171F] dark:text-[#9AA3B8] dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {isExclusiveSubject && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        playSound('pop', soundEnabled);
                        triggerHaptic('light', hapticsEnabled);
                        setIsExclusiveUploadModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-rose-500 to-pink-500 text-white px-4 py-2 text-xs font-semibold shadow-md cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Upload Corn</span>
                    </button>
                  </div>
                )}
              </div>

              {chapters.length > 0 && (
                <ElasticScrollRow className="py-0.5">
                  <div className="inline-flex items-center gap-1.5 p-1 rounded-full liquid-acrylic-bar">
                    <button
                      onClick={() => setSelectedChapter('all')}
                      className={`nav-segment-btn relative z-10 px-3.5 py-1 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedChapter === 'all'
                          ? 'text-white font-semibold'
                          : 'text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white font-medium'
                      }`}
                    >
                      {selectedChapter === 'all' && (
                        <motion.span
                          layoutId="chapter-droplet-pill"
                          transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                          className="absolute inset-0 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 -z-10"
                        />
                      )}
                      All Chapters
                    </button>
                    {chapters.map((ch) => {
                      const active = selectedChapter === ch;
                      return (
                        <button
                          key={ch}
                          onClick={() => setSelectedChapter(ch)}
                          className={`nav-segment-btn relative z-10 px-3.5 py-1 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'text-white font-semibold'
                              : 'text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white font-medium'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="chapter-droplet-pill"
                              transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                              className="absolute inset-0 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 -z-10"
                            />
                          )}
                          {ch}
                        </button>
                      );
                    })}
                  </div>
                </ElasticScrollRow>
              )}
            </div>

            {/* Materials Grid */}
            {isCatalogSyncing && activeMaterials.length === 0 ? (
              <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="rounded-[26px] liquid-acrylic-card overflow-hidden p-4 space-y-3 animate-pulse"
                  >
                    <div className="aspect-video w-full rounded-[18px] bg-slate-800/60" />
                    <div className="h-4 w-3/4 rounded-full bg-slate-700/50" />
                    <div className="h-3 w-1/2 rounded-full bg-slate-700/40" />
                    <div className="h-8 w-full rounded-full bg-slate-700/35 mt-2" />
                  </div>
                ))}
              </div>
            ) : activeMaterials.length === 0 ? (
              <div className="rounded-[28px] liquid-acrylic-card p-12 text-center space-y-2.5">
                <Layers className="w-9 h-9 mx-auto text-[#5A6275] dark:text-[#9AA3B8]" />
                <h3 className="text-base font-bold text-[#14171F] dark:text-[#F2F4F8]">
                  {isLectureFolder ? (isExclusiveSubject ? 'No Corn Found' : 'No Lectures Found') : 'No Files Found'}
                </h3>
                <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                  {localSearch
                    ? 'No items matched your search query.'
                    : 'No materials have been added to this folder yet.'}
                </p>
              </div>
            ) : isLectureFolder ? (
              <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
                {visibleMaterials.map((mat, idx) => (
                  <motion.div
                    key={mat.id}
                    initial={{ opacity: 0, y: isLowEndDevice ? 2 : 16, scale: isLowEndDevice ? 1 : 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={isLowEndDevice ? { duration: 0.14 } : { ...CARD_SPRING_DELAY(idx) }}
                    whileTap={isLowEndDevice ? undefined : { scale: 0.965 }}
                    onClick={() => handleOpenMaterial(mat)}
                    className="group coloros-folder-card liquid-acrylic-card relative flex flex-col rounded-[26px] overflow-hidden cursor-pointer"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-slate-900 flex items-center justify-center">
                      <LectureThumbnail
                        url={mat.driveUrl || mat.pdfUrl}
                        thumbnailUrl={mat.thumbnailUrl}
                        title={mat.title}
                        chapter={mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : subject.title}
                      />

                      <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90 dark:bg-slate-900/90 text-sky-600 dark:text-sky-400 shadow-lg group-hover:scale-110 transition-transform duration-300">
                          <Play className="w-5 h-5 fill-current ml-0.5 group-hover:hidden" />
                          <Pause className="w-5 h-5 fill-current hidden group-hover:block" />
                        </div>
                      </div>

                      <div className="absolute bottom-2.5 right-2.5 z-20 inline-flex items-center gap-1 text-[10px] font-mono font-semibold bg-black/70 backdrop-blur-md text-white px-2.5 py-0.5 rounded-full">
                        <Clock className="w-3 h-3 text-sky-400" />
                        <span>1080p HD</span>
                      </div>
                    </div>

                    <div className="p-4 flex flex-col justify-between flex-1 space-y-3">
                      <div>
                        <h3 className="text-sm font-bold text-[#14171F] dark:text-[#F2F4F8] group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors line-clamp-2 leading-snug">
                          {mat.title}
                        </h3>
                        <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1.5 truncate">
                          {mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : subject.title}
                        </p>
                      </div>

                      <div className="pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white py-2 px-4 text-xs font-semibold shadow-sm cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>{isExclusiveSubject ? 'Watch Corn' : 'Watch Lecture'}</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`flex items-center justify-center h-8 w-8 rounded-full border transition cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-rose-500/12 border-rose-500/25 text-rose-600 dark:text-rose-400'
                            }`}
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            ) : isPhotosFolder ? (
              <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
                {visibleMaterials.map((mat, idx) => (
                  <motion.div
                    key={mat.id}
                    initial={{ opacity: 0, y: 16, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ ...CARD_SPRING_DELAY(idx) }}
                    whileTap={{ scale: 0.965 }}
                    onClick={() => handleOpenMaterial(mat)}
                    className="group coloros-folder-card liquid-acrylic-card relative flex flex-col rounded-[26px] overflow-hidden cursor-pointer"
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900">
                      <ProgressiveFolderImage
                        src={mat.thumbnailUrl || mat.driveUrl || mat.pdfUrl || MPS_GLASS_SOURCES.notes.fallback}
                        alt={mat.title}
                        priority={idx < 4 ? 'high' : 'auto'}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                    <div className="p-4 flex flex-col justify-between flex-1 space-y-3">
                      <div>
                        <h3 className="text-sm font-bold text-[#14171F] dark:text-[#F2F4F8] line-clamp-2">
                          {mat.title}
                        </h3>
                        <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1 truncate">
                          {mat.chapter || subject.title}
                        </p>
                      </div>

                      <div className="pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-rose-500 to-pink-500 text-white py-2 px-4 text-xs font-semibold shadow-sm cursor-pointer"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>View Photo</span>
                        </button>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            ) : (
              /* PDF / Notes / Q&A / Sample Papers / DPP Cards */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {visibleMaterials.map((mat, idx) => {
                  const subTag =
                    mat.subFolderId === 'dpp'
                      ? 'DPP Practice'
                      : mat.subFolderId === 'acp'
                      ? 'ACP Concept'
                      : mat.subFolderId === 'module'
                      ? 'Module Guide'
                      : mat.subFolderId === 'test'
                      ? 'Test Paper'
                      : mat.subFolderId === 'qna'
                      ? 'Q & A Bank'
                      : mat.subFolderId === 'sample_papers'
                      ? 'Sample Paper'
                      : 'PDF Notes';

                  return (
                    <motion.div
                      key={mat.id}
                      initial={{ opacity: 0, y: isLowEndDevice ? 2 : 16, scale: isLowEndDevice ? 1 : 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={isLowEndDevice ? { duration: 0.14 } : { ...CARD_SPRING_DELAY(idx) }}
                      whileTap={isLowEndDevice ? undefined : { scale: 0.965 }}
                      onClick={() => handleOpenMaterial(mat)}
                      className="group coloros-folder-card liquid-acrylic-card relative flex flex-col justify-between rounded-[26px] p-5 cursor-pointer overflow-hidden"
                    >
                      <div className="relative z-10">
                        <div className="flex items-center gap-2 text-[11px] font-medium text-[#5A6275] dark:text-[#9AA3B8] mb-3">
                          <span>{subTag}</span>
                          <span aria-hidden="true">·</span>
                          <span>{mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : subject.title}</span>
                        </div>

                        <div className="flex items-start gap-3.5">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] liquid-acrylic-tile text-sky-600 dark:text-sky-400 overflow-hidden">
                            {mat.thumbnailUrl ? (
                              <ProgressiveFolderImage
                                src={mat.thumbnailUrl}
                                alt={mat.title}
                                priority="auto"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <FileText className="w-5 h-5" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <h4 className="text-sm font-bold text-[#14171F] dark:text-[#F2F4F8] group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors line-clamp-2 leading-snug">
                              {mat.title}
                            </h4>
                            {mat.description && (
                              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] line-clamp-1 mt-1">
                                {mat.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="relative z-10 mt-4 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className="open-doc flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-gradient-to-r from-sky-500 to-cyan-500 py-2 px-4 rounded-full cursor-pointer shadow-sm"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Open PDF</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleDownloadMaterial(e, mat)}
                          className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#14171F] dark:text-[#F2F4F8] liquid-acrylic-tile py-2 px-3.5 rounded-full cursor-pointer"
                          title="Download"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span className="hidden sm:inline">Save</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`flex items-center justify-center h-8 w-8 rounded-full border transition cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-rose-500/12 border-rose-500/25 text-rose-600 dark:text-rose-400'
                            }`}
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}

            {/* Pagination Load More Button */}
            {activeMaterials.length > visibleCount && (
              <div className="flex justify-center pt-4">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 24)}
                  className="inline-flex items-center gap-2 rounded-full liquid-acrylic-bar px-6 py-2.5 text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] hover:text-sky-600 dark:hover:text-sky-400 transition cursor-pointer"
                >
                  <span>
                    Show More ({activeMaterials.length - visibleCount} remaining)
                  </span>
                </button>
              </div>
            )}
          </motion.div>
        )}
      </div>

      {!isExclusiveSubject && (
        <DeviceAccessKeyModal
          isOpen={isDeviceKeyModalOpen}
          onClose={() => {
            setIsDeviceKeyModalOpen(false);
            setPendingMaterial(null);
          }}
          onSuccess={handleDeviceKeySuccess}
          targetTitle={pendingMaterial?.title}
        />
      )}

      {isExclusiveSubject && (
        <ExclusiveVideoUploadModal
          isOpen={isExclusiveUploadModalOpen}
          onClose={() => setIsExclusiveUploadModalOpen(false)}
          currentSubFolderId={selectedSubFolderId}
          categoryFolderId={exclusiveCategory}
        />
      )}
    </div>
  );
};

function CARD_SPRING_DELAY(idx: number) {
  return { ...FLUID_SPRING, delay: Math.min(idx * 0.01, 0.06) };
}
