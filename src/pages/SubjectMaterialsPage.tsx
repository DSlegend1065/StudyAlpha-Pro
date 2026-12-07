import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { StudyMaterial } from '../types';
import { SubfolderFormatDp } from '../components/FolderIcon';
import { CustomSubjectFolderEmoji, CustomGoogleEmoji } from '../components/CustomGoogleEmoji';
import { LectureThumbnail } from '../components/LectureThumbnail';
import { LecturePreviewRow } from '../components/LecturePreviewRow';
import { ElasticScrollRow } from '../components/ElasticScrollRow';
import { isDirectVideoFileUrl, extractYouTubeId } from '../utils/driveUtils';
import { isCloudFileUrl, prefetchCloudFile } from '../utils/cloudFileStorage';
import {
  prefetchPdfStream,
  triggerDirectMaterialDownload
} from '../utils/directDownloadService';
import { prefetchDriveVideoResolve } from '../services/googleWorkspaceService';
import { schedulePredictiveVideoPreload } from '../services/predictiveVideoPreloader';
import { prewarmFolderVideoMidframes } from '../utils/videoMidframeExtractor';
import { prewarmVideoDurations, useVideoDuration } from '../utils/videoDurationService';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Search,
  FileText,
  Play,
  Trash2,
  Layers,
  ChevronRight,
  Download,
  X,
  Image as ImageIcon,
  UploadCloud,
  Clock
} from 'lucide-react';
import { useModalScrollLock } from '../utils/useModalScrollLock';
import { DeviceAccessKeyModal } from '../components/DeviceAccessKeyModal';
import { ExclusiveVideoUploadModal } from '../components/ExclusiveVideoUploadModal';
import {
  ExclusiveSecretCodeModal,
  EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED,
  isExclusiveContentUnlocked
} from '../components/ExclusiveSecretCodeModal';
import { ExclusiveMaintenanceModal } from '../components/ExclusiveMaintenanceModal';
import { isDeviceVerified } from '../utils/deviceKeyVerification';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { ProgressiveFolderImage } from '../components/ProgressiveFolderImage';
import { MpsDpVideo } from '../components/MpsDpVideo';
import {
  EXCLUSIVE_VAULT_DPS,
  MODERN_BATCH_SUBFOLDER_DPS,
  MPS_GLASS_SOURCES
} from '../assets/mpsGlassAssets';
import { useMotionBlur } from '../context/MotionBlurContext';

const AARAMBH_BATCH_SUBJECT_IDS = new Set([
  'math',
  'physics',
  'chemistry',
  'biology',
  'english',
  'hindi',
  'hindi_b',
  'sanskrit',
  'sst',
  'it',
  'marathon'
]);

const DEFAULT_SUBFOLDER_ASSET_URLS = new Set([
  '/lecture-dp.jpg',
  '/notes-dp.jpg',
  '/qna-dp.svg'
]);

const SUBFOLDER_DEFAULT_DPS: Record<string, string> = {
  lecture: '/lecture-dp.jpg',
  corn: EXCLUSIVE_VAULT_DPS.corn,
  leaks: EXCLUSIVE_VAULT_DPS.leaks,
  photos: '/liquid-glass-photos-dp.jpg',
  test: '/test-dp.jpg',
  module: '/module-dp.jpg',
  notes: '/notes-dp.jpg',
  qna: '/qna-dp.svg',
  acp: '/acp-dp.jpg',
  dpp: '/dpp-dp.jpg'
};

const MPS_GLASS_DPS: Record<string, string> = {
  notes: MPS_GLASS_SOURCES.notes.fallback,
  lecture: MPS_GLASS_SOURCES.lecture.fallback,
  photos: '/liquid-glass-photos-dp.jpg',
  qna: MPS_GLASS_SOURCES.qna.fallback,
  sample_papers: MPS_GLASS_SOURCES.sample_papers.fallback
};

const FAST_EASE = [0.16, 1, 0.3, 1] as const;

const VideoPictureDurationLabel: React.FC<{
  url?: string;
  size?: string;
  fallbackText: string;
  priority?: boolean;
}> = ({ url, size, fallbackText, priority }) => {
  const { formattedDuration } = useVideoDuration(url, size, {
    priority,
    enabled: Boolean(url)
  });
  const fallbackLabel =
    size && !/google drive/i.test(size) ? size : fallbackText;
  return (
    <span className={formattedDuration ? 'inline tabular-nums' : 'hidden sm:inline'}>
      {formattedDuration || fallbackLabel}
    </span>
  );
};

interface SubjectMaterialsPageProps {
  onBack: () => void;
  onResetToBatches?: () => void;
  activeBatchId?: string | null;
  activeBatchTitle?: string | null;
  onOpenMistakeModal?: () => void;
  onOpenAdmin?: () => void;
}

export const SubjectMaterialsPage: React.FC<SubjectMaterialsPageProps> = ({
  onBack,
  onResetToBatches,
  activeBatchId,
  activeBatchTitle
}) => {
  const {
    subjects,
    subFolders,
    studyMaterials,
    materialsBySubject,
    selectedSubjectId,
    selectedSubFolderId,
    setSelectedSubFolderId,
    setActivePreviewMaterial,
    deleteStudyMaterial,
    isAdmin,
    saProKeyCodeRequired,
    soundEnabled,
    hapticsEnabled,
    showToast,
    openFolderWithLoading,
    isCatalogSyncing,
    uiMode
  } = useStudy();
  const { isLowEndDevice } = useMotionBlur();
  const isOldUi = false;

  const [localSearch, setLocalSearch] = useState('');
  const [selectedChapter, setSelectedChapter] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState<number>(24);
  const [isDeviceKeyModalOpen, setIsDeviceKeyModalOpen] = useState<boolean>(false);
  const [pendingMaterial, setPendingMaterial] = useState<StudyMaterial | null>(null);
  const [exclusiveCategory, setExclusiveCategory] = useState<'corn' | 'leaks' | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false);
  const [comingSoonMaterial, setComingSoonMaterial] = useState<StudyMaterial | null>(null);

  useModalScrollLock(Boolean(comingSoonMaterial));

  useEffect(() => {
    if (!comingSoonMaterial) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setComingSoonMaterial(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [comingSoonMaterial]);

  const [isExclusiveLocked, setIsExclusiveLocked] = useState<boolean>(() => {
    if (isAdmin) return false;
    return selectedSubjectId?.startsWith('exclusive_') ? !isExclusiveContentUnlocked() : false;
  });

  useEffect(() => {
    if (isAdmin) {
      setIsExclusiveLocked(false);
    } else if (selectedSubjectId?.startsWith('exclusive_')) {
      setIsExclusiveLocked(!isExclusiveContentUnlocked());
    }
    setVisibleCount(24);
  }, [selectedSubFolderId, selectedSubjectId, isAdmin]);

  useEffect(() => {
    setVisibleCount(24);
  }, [selectedChapter, localSearch, exclusiveCategory]);

  // If an admin turns OFF the live SA-PRO keycode requirement while the SA-PRO prompt is open, unlock immediately
  useEffect(() => {
    if (!saProKeyCodeRequired && isDeviceKeyModalOpen) {
      setIsDeviceKeyModalOpen(false);
      if (pendingMaterial) {
        setActivePreviewMaterial(pendingMaterial);
        setPendingMaterial(null);
      }
    }
  }, [saProKeyCodeRequired, isDeviceKeyModalOpen, pendingMaterial, setActivePreviewMaterial]);

  const normalizeSubjectId = (rawId: string | undefined | null): string => {
    const clean = (rawId || '')
      .trim()
      .toLowerCase()
      .replace(/^(aarambh|ar27|snf)[_-]/, '');
    if (clean === 'maths' || clean === 'mathematics') return 'math';
    if (clean === 'social' || clean === 'social_science' || clean === 'social_studies') return 'sst';
    if (clean === 'mps') return 'mps_works';
    return clean;
  };

  const subject = useMemo(() => {
    const exactMatch = subjects.find((s) => s.id === selectedSubjectId);
    if (exactMatch) return exactMatch;

    const targetNorm = normalizeSubjectId(selectedSubjectId);
    if (targetNorm === 'science') {
      return {
        id: 'science',
        title: 'Science',
        code: 'SCI-101',
        description: 'Physics, Chemistry & Biology Complete Lectures, Notes, DPPs & Tests.',
        gradient: 'from-emerald-600 via-teal-600 to-cyan-600',
        accentHex: '#10b981',
        badgeBg: 'bg-emerald-500/15 border-emerald-500/30',
        badgeText: 'text-emerald-400',
        iconName: 'Atom',
        dpGradient: 'from-emerald-600 via-teal-700 to-cyan-800',
        symbol: 'SCI',
        avatarUrl: '/IMG_20261013_231032.jpg',
        allowedSubFolders: ['lecture', 'notes', 'dpp', 'test', 'acp']
      };
    }
    return (
      subjects.find((s) => normalizeSubjectId(s.id) === targetNorm) ||
      subjects[0]
    );
  }, [subjects, selectedSubjectId]);

  const safeSubjectId = subject?.id || '';
  const isExclusiveSubject = safeSubjectId.startsWith('exclusive_');
  const isMpsSubject = safeSubjectId === 'mps_works' || safeSubjectId === 'mps';
  const isAarambhBatchSubject =
    activeBatchId === 'aarambh' ||
    (!activeBatchId && AARAMBH_BATCH_SUBJECT_IDS.has(safeSubjectId.toLowerCase()));

  const resolveSubFolderDpImage = (sf: { id: string; avatarUrl?: string }) => {
    if (isMpsSubject) {
      return MPS_GLASS_DPS[sf.id];
    }
    if (isExclusiveSubject && sf.id === 'lecture') {
      return '/liquid-glass-videos-dp.jpg';
    }
    // Use redesigned studio DPs for Lecture, Notes, and Q&A on every batch EXCEPT Aarambh batch
    if (!isAarambhBatchSubject && MODERN_BATCH_SUBFOLDER_DPS[sf.id]) {
      const hasCustomOverride =
        Boolean(sf.avatarUrl) && !DEFAULT_SUBFOLDER_ASSET_URLS.has(sf.avatarUrl!);
      return hasCustomOverride ? sf.avatarUrl : MODERN_BATCH_SUBFOLDER_DPS[sf.id];
    }
    return sf.avatarUrl || SUBFOLDER_DEFAULT_DPS[sf.id];
  };

  const currentSubFolders = useMemo(() => {
    return subFolders.filter((sf) => {
      if (!subject) return true;
      const baseSid = normalizeSubjectId(safeSubjectId);
      if (isExclusiveSubject) {
        return sf.id === 'lecture' || sf.id === 'photos';
      }
      if (subject.allowedSubFolders && subject.allowedSubFolders.length > 0) {
        return subject.allowedSubFolders.includes(sf.id);
      }
      if (['math', 'maths'].includes(baseSid) && sf.id === 'acp') return false;
      if (['physics', 'chemistry', 'biology', 'science'].includes(baseSid) && sf.id === 'module') return false;
      if (['english', 'hindi', 'hindi_b', 'sanskrit', 'sst', 'social'].includes(baseSid) && ['acp', 'module'].includes(sf.id)) return false;
      return true;
    });
  }, [subFolders, subject, safeSubjectId, isExclusiveSubject]);

  const subjectMaterials = useMemo(() => {
    const exactKey = (safeSubjectId || '').trim().toLowerCase();
    const targetNorm = normalizeSubjectId(safeSubjectId);

    // 1. Direct materials uploaded specifically to this batch course ID (e.g., udaan_physics, abhay_math, snf_chemistry)
    const directBatchMatches = studyMaterials.filter(
      (m) => (m.subjectId || '').trim().toLowerCase() === exactKey
    );

    if (targetNorm === 'science') {
      const sciencePool = studyMaterials.filter((m) => {
        const mNorm = normalizeSubjectId(m.subjectId);
        return mNorm === 'science' || mNorm === 'physics' || mNorm === 'chemistry' || mNorm === 'biology';
      });
      return sciencePool;
    }

    // 2. Canonical proxied Class 10th materials for this subject so every batch course streams lectures & PDFs seamlessly
    const canonicalMatches =
      materialsBySubject[targetNorm] ||
      studyMaterials.filter((m) => normalizeSubjectId(m.subjectId) === targetNorm);

    if (directBatchMatches.length === 0) {
      return canonicalMatches;
    }

    const seen = new Set<string>();
    const combined: StudyMaterial[] = [];
    for (const m of [...directBatchMatches, ...canonicalMatches]) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        combined.push(m);
      }
    }
    return combined;
  }, [materialsBySubject, studyMaterials, safeSubjectId]);

  const chapters = useMemo(() => {
    const set = new Set<string>();
    subjectMaterials.forEach((m) => {
      const ch = (m.chapter || '').trim();
      const lower = ch.toLowerCase();
      if (ch && lower !== 'general' && lower !== 'study notes') {
        set.add(ch);
      }
    });
    return Array.from(set);
  }, [subjectMaterials]);

  const activeMaterials = useMemo(() => {
    if (!selectedSubFolderId) return [];

    return subjectMaterials
      .filter((m) => {
        if (isExclusiveSubject && exclusiveCategory) {
          const itemCat = m.categoryFolderId || (m.subFolderId === 'leaks' ? 'leaks' : 'corn');
          if (itemCat !== exclusiveCategory) return false;
        }

        const sub = (m.subFolderId || 'notes').trim().toLowerCase();
        const isItemPhoto = sub === 'photos' || m.type === 'photo';

        const matchesSub =
          selectedSubFolderId === 'acp'
            ? !isItemPhoto && (sub === 'acp' || /\bacp\b/i.test(m.title))
            : selectedSubFolderId === 'module'
            ? !isItemPhoto && (sub === 'module' || /\bmodule\b/i.test(m.title))
            : selectedSubFolderId === 'dpp'
            ? !isItemPhoto && (sub === 'dpp' || /\bdpp\b/i.test(m.title))
            : selectedSubFolderId === 'test'
            ? !isItemPhoto && (sub === 'test' || /\b(mock test|unit test|test paper|test)\b/i.test(m.title))
            : selectedSubFolderId === 'lecture'
            ? !isItemPhoto && (sub === 'lecture' || sub === 'corn' || sub === 'leaks' || normalizeSubjectId(m.subjectId) === 'marathon')
            : selectedSubFolderId === 'photos'
            ? isItemPhoto
            : !isItemPhoto && sub === selectedSubFolderId;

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

  // Pre-warm video durations (all subjects) and video midframes (Exclusive Content only)
  // as soon as a subject opens so durations appear immediately inside lecture/video preview boxes.
  useEffect(() => {
    if (isExclusiveLocked || subjectMaterials.length === 0) return;
    if (selectedSubFolderId && selectedSubFolderId !== 'lecture') return;

    const timer = window.setTimeout(() => {
      const videoCandidates = subjectMaterials
        .filter((m) => {
          const sub = (m.subFolderId || '').trim().toLowerCase();
          if (sub === 'photos' || m.type === 'photo') return false;
          if (isExclusiveSubject && exclusiveCategory) {
            const itemCat = m.categoryFolderId || (sub === 'leaks' ? 'leaks' : 'corn');
            if (itemCat !== exclusiveCategory) return false;
          }
          return (
            sub === 'lecture' ||
            sub === 'corn' ||
            sub === 'leaks' ||
            m.type === 'video' ||
            normalizeSubjectId(m.subjectId) === 'marathon'
          );
        })
        .sort((a, b) => {
          const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
          const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
          if (orderA !== orderB) return orderA - orderB;
          return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        })
        .map((m) => (m.driveUrl || m.pdfUrl || '').trim())
        .filter(Boolean);

      if (videoCandidates.length > 0) {
        prewarmVideoDurations(videoCandidates, 12);
        if (isExclusiveSubject) {
          prewarmFolderVideoMidframes(videoCandidates, true, 6);
        }
      }
    }, 100);

    return () => window.clearTimeout(timer);
  }, [isExclusiveLocked, subjectMaterials, selectedSubFolderId, isExclusiveSubject, exclusiveCategory]);

  // Course-progress predictive pre-loading: pre-buffers the next 30 seconds of the highest-probability videos
  // (including Exclusive Content corn/leaks categories and cloudfile:// videos as soon as the vault opens)
  useEffect(() => {
    if (isExclusiveLocked || studyMaterials.length === 0) return;
    const isLectureView =
      !selectedSubFolderId ||
      selectedSubFolderId === 'lecture' ||
      isExclusiveSubject;
    if (!isLectureView) return;

    const timer = window.setTimeout(() => {
      schedulePredictiveVideoPreload(
        {
          allMaterials: studyMaterials,
          selectedSubjectId: safeSubjectId || selectedSubjectId,
          selectedSubFolderId: selectedSubFolderId || 'lecture',
          selectedCategoryFolderId: isExclusiveSubject ? exclusiveCategory : null,
          selectedChapter,
          maxCandidates: 2
        },
        isExclusiveSubject ? 260 : 220
      );
    }, isExclusiveSubject ? 350 : 280);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    selectedSubFolderId,
    selectedSubjectId,
    safeSubjectId,
    selectedChapter,
    isExclusiveSubject,
    exclusiveCategory,
    isExclusiveLocked,
    studyMaterials
  ]);

  // Gently warm lightweight Drive resolve metadata for top Exclusive Content videos
  // without competing with user taps or saturating mobile/Firestore connections
  useEffect(() => {
    if (!isExclusiveSubject || isExclusiveLocked || visibleMaterials.length === 0) return;

    const timer = window.setTimeout(() => {
      const topUrls = visibleMaterials
        .filter((m) => !isYouTubeMaterial(m))
        .map((m) => (m.driveUrl || m.pdfUrl || '').trim())
        .filter(Boolean)
        .slice(0, 2);
      for (const url of topUrls) {
        if (isCloudFileUrl(url)) {
          prefetchCloudFile(url);
        } else {
          prefetchDriveVideoResolve(url);
        }
      }
    }, 1400);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isExclusiveSubject, isExclusiveLocked, exclusiveCategory, visibleMaterials]);

  const warmVideoMaterialUrl = (rawUrl: string, _isExclusiveVideo: boolean = false) => {
    if (!rawUrl) return;
    if (isCloudFileUrl(rawUrl)) {
      prefetchCloudFile(rawUrl);
    } else {
      prefetchDriveVideoResolve(rawUrl);
    }
  };

  const handleSelectSubFolder = (sfId: string) => {
    if (sfId === selectedSubFolderId) return;
    openFolderWithLoading(() => {
      setSelectedSubFolderId(sfId);
      setSelectedChapter('all');
      setLocalSearch('');
    });
  };

  const isExclusiveMaterial = (mat: StudyMaterial) => {
    const subLower = (mat.subFolderId || '').trim().toLowerCase();
    return (
      isExclusiveSubject ||
      (mat.subjectId || '').startsWith('exclusive_') ||
      Boolean(mat.categoryFolderId) ||
      subLower === 'corn' ||
      subLower === 'leaks'
    );
  };

  const prepareMaterialForPreview = (mat: StudyMaterial): StudyMaterial => {
    const cleanSub = (mat.subFolderId || '').trim().toLowerCase();
    return {
      ...mat,
      subFolderId: cleanSub || mat.subFolderId
    };
  };

  const isYouTubeMaterial = (mat: StudyMaterial): boolean => {
    const rawUrl = mat.driveUrl || mat.pdfUrl || '';
    if (!rawUrl) return false;
    return Boolean(extractYouTubeId(rawUrl));
  };

  const handleOpenMaterial = (mat: StudyMaterial) => {
    const normalizedMat = prepareMaterialForPreview(mat);
    const openUrl = (normalizedMat.driveUrl || normalizedMat.pdfUrl || '').trim();
    const openSub = (normalizedMat.subFolderId || '').trim().toLowerCase();
    if (
      openUrl &&
      !isYouTubeMaterial(normalizedMat) &&
      (normalizedMat.type === 'video' || openSub === 'lecture' || openSub === 'corn' || openSub === 'leaks')
    ) {
      warmVideoMaterialUrl(openUrl, isExclusiveMaterial(normalizedMat));
    }
    if (
      !isAdmin &&
      !isOldUi &&
      saProKeyCodeRequired &&
      !isExclusiveMaterial(normalizedMat) &&
      !isYouTubeMaterial(normalizedMat) &&
      !isDeviceVerified()
    ) {
      setPendingMaterial(normalizedMat);
      setIsDeviceKeyModalOpen(true);
      return;
    }

    setActivePreviewMaterial(normalizedMat);
    if (!isOldUi) {
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
    }
  };

  const handleOpenNoteComingSoon = (mat: StudyMaterial) => {
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setComingSoonMaterial(mat);
  };

  const handleDownloadMaterial = (e: React.MouseEvent, mat: StudyMaterial) => {
    e.stopPropagation();

    if (!isOldUi) {
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    }

    void triggerDirectMaterialDownload(mat).then((result) => {
      if (result.ok) {
        showToast(result.message || `Downloading "${result.filename}"...`, 'success');
      } else {
        showToast(result.message || `Could not download "${mat.title}".`, 'error');
      }
    });
  };

  const handleDeviceKeySuccess = () => {
    setIsDeviceKeyModalOpen(false);
    if (isExclusiveContentUnlocked()) {
      setIsExclusiveLocked(false);
    }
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

  if (isExclusiveSubject && EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED) {
    return (
      <ExclusiveMaintenanceModal
        isOpen={true}
        onClose={onBack}
      />
    );
  }

  if (isExclusiveSubject && isExclusiveLocked) {
    return (
      <ExclusiveSecretCodeModal
        isOpen={true}
        onClose={onBack}
        onSuccess={() => setIsExclusiveLocked(false)}
      />
    );
  }

  if (!subject) {
    return null;
  }

  const isSudharshanMode = uiMode === 'sudharshan';
  const comingSoonPopup = comingSoonMaterial
    ? (() => {
        const popupNode = (
          <div
            data-modal-root="true"
            data-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setComingSoonMaterial(null);
            }}
            className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 select-none overflow-hidden overscroll-none"
          >
            <div aria-hidden="true" className="liquid-glass-backdrop animate-backdropFade" />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.16, ease: FAST_EASE }}
              data-modal-card="true"
              className={`relative z-10 my-auto w-full max-w-sm rounded-[24px] p-6 space-y-4 text-center ${
                isOldUi
                  ? 'bg-[#111111] border border-emerald-500/40 text-zinc-100 shadow-[0_24px_64px_rgba(0,0,0,0.94)]'
                  : isSudharshanMode
                  ? 'bg-[#0E1015] border border-amber-500/35 text-white shadow-[0_24px_64px_rgba(0,0,0,0.92)]'
                  : 'liquid-glass-modal text-[#14171F]'
              }`}
            >
              <button
                type="button"
                onClick={() => setComingSoonMaterial(null)}
                aria-label="Close"
                className={`no-liquid absolute top-3.5 right-3.5 w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                  isOldUi
                    ? 'bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white'
                    : isSudharshanMode
                    ? 'bg-[#161922] hover:bg-[#1E2230] border border-white/10 text-zinc-400 hover:text-white'
                    : 'bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#5A6275] hover:text-[#14171F]'
                }`}
              >
                <X className="w-4 h-4" />
              </button>

              <div
                className={`w-12 h-12 mx-auto rounded-2xl flex items-center justify-center border ${
                  isOldUi
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                    : isSudharshanMode
                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-400'
                    : 'bg-sky-50 border-sky-200 text-[#1A73E8]'
                }`}
              >
                <Clock className="w-5 h-5" />
              </div>

              <div className="space-y-1.5">
                <h3
                  className={`text-xl font-extrabold tracking-tight ${
                    isOldUi || isSudharshanMode ? 'text-white' : 'text-[#14171F]'
                  }`}
                >
                  Coming Soon
                </h3>
                <p
                  className={`text-xs leading-relaxed ${
                    isOldUi || isSudharshanMode ? 'text-zinc-400' : 'text-[#5A6275]'
                  }`}
                >
                  In-app note viewer is coming soon. You can tap Download to get{' '}
                  <span className="font-semibold">{comingSoonMaterial.title}</span> directly on your device.
                </p>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={(e) => {
                    const targetMat = comingSoonMaterial;
                    setComingSoonMaterial(null);
                    handleDownloadMaterial(e, targetMat);
                  }}
                  className={`no-liquid flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                    isOldUi
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-black uppercase tracking-wide'
                      : isSudharshanMode
                      ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-[#09090B] font-extrabold'
                      : 'bg-gradient-to-r from-sky-500 to-blue-600 text-white'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => setComingSoonMaterial(null)}
                  className={`no-liquid py-2.5 px-4 rounded-xl text-xs font-bold cursor-pointer border transition-colors ${
                    isOldUi
                      ? 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300'
                      : isSudharshanMode
                      ? 'bg-[#161922] hover:bg-[#1E2230] border-white/10 text-zinc-300'
                      : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-[#475569]'
                  }`}
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(popupNode, document.body) : popupNode;
      })()
    : null;

  if (isOldUi) {
    return (
      <div
        key={selectedSubjectId}
        className="space-y-5 pb-12 max-w-7xl mx-auto select-none font-sans text-zinc-100"
      >
        {/* StudyPanda Cascading Directory Breadcrumb & Actions Bar */}
        <div className="rounded-2xl bg-[#111111] border border-zinc-800/80 px-3.5 py-2.5 sm:px-4 flex flex-wrap items-center justify-between gap-2.5 text-xs shadow-inner">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                playSound('click', soundEnabled);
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
              className="no-liquid inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 px-3 py-1.5 text-xs font-black uppercase tracking-wide text-black shrink-0 cursor-pointer transition-all shadow-[0_4px_12px_rgba(16,185,129,0.2)]"
            >
              <ArrowLeft className="w-3.5 h-3.5 stroke-[3]" />
              <span>Back</span>
            </button>

            <span className="h-4 w-px bg-zinc-800 shrink-0" />

            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <button
                type="button"
                onClick={onResetToBatches || onBack}
                className="no-liquid text-zinc-400 hover:text-white font-semibold cursor-pointer shrink-0 transition-colors"
              >
                Batches
              </button>
              {activeBatchTitle && activeBatchTitle !== subject.title && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                  <button
                    type="button"
                    onClick={onBack}
                    className="no-liquid text-zinc-400 hover:text-white font-semibold cursor-pointer shrink-0 transition-colors truncate"
                  >
                    {activeBatchTitle}
                  </button>
                </>
              )}
              <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
              <button
                type="button"
                onClick={() => {
                  setSelectedSubFolderId(null);
                  if (isExclusiveSubject) setExclusiveCategory(null);
                }}
                className={`no-liquid truncate cursor-pointer transition-colors ${
                  selectedSubFolderId || exclusiveCategory
                    ? 'text-zinc-400 hover:text-white font-semibold'
                    : 'text-white font-bold'
                }`}
              >
                {subject.title}
              </button>
              {isExclusiveSubject && exclusiveCategory && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                  <button
                    type="button"
                    onClick={() => setSelectedSubFolderId(null)}
                    className={`no-liquid truncate cursor-pointer transition-colors ${
                      selectedSubFolderId ? 'text-zinc-400 hover:text-white font-semibold' : 'text-white font-bold'
                    }`}
                  >
                    {exclusiveCategory === 'corn' ? 'Porn' : 'Leaks'}
                  </button>
                </>
              )}
              {selectedSubFolderId && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                  <span className="font-bold text-emerald-400 truncate">
                    {selectedSubFolderId === 'lecture' && isExclusiveSubject
                      ? 'Videos'
                      : selectedSubFolderId === 'photos'
                      ? 'Photos'
                      : subFolders.find((s) => s.id === selectedSubFolderId)?.title || selectedSubFolderId}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setIsUploadModalOpen(true)}
                className="no-liquid inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 px-3 py-1.5 text-xs font-black uppercase tracking-wide text-black cursor-pointer transition-all shadow-[0_4px_12px_rgba(16,185,129,0.22)]"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>Add Material</span>
              </button>
            )}
            {selectedSubFolderId ? (
              <button
                type="button"
                onClick={() => setSelectedSubFolderId(null)}
                className="no-liquid rounded-xl bg-zinc-900 border border-zinc-800 hover:border-emerald-500/45 px-3 py-1.5 text-xs font-bold text-zinc-300 hover:text-emerald-400 cursor-pointer transition-colors"
              >
                All Folders
              </button>
            ) : isExclusiveSubject && exclusiveCategory ? (
              <button
                type="button"
                onClick={() => setExclusiveCategory(null)}
                className="no-liquid rounded-xl bg-zinc-900 border border-zinc-800 hover:border-emerald-500/45 px-3 py-1.5 text-xs font-bold text-zinc-300 hover:text-emerald-400 cursor-pointer transition-colors"
              >
                All Categories
              </button>
            ) : (
              <span className="text-[11px] font-black uppercase tracking-widest text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.45)]">
                Free
              </span>
            )}
          </div>
        </div>

        {/* Exclusive Category Selection / Subfolder Grid / Materials List with instant smooth entrance */}
        {isExclusiveSubject && !exclusiveCategory ? (
          <motion.div
            key="old-exclusive-cats"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14, ease: FAST_EASE }}
            className="space-y-4"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm sm:text-base font-black uppercase tracking-tight text-white">
                  Exclusive Vault Folders
                </h2>
              </div>
              <span className="text-xs font-semibold text-zinc-500">Tap a folder to explore</span>
            </div>

            <div className="sapro-folder-grid-pair">
              {[
                { id: 'corn' as const, title: 'Porn', subtitle: 'Exclusive Videos & Photos Archive', dp: EXCLUSIVE_VAULT_DPS.corn },
                { id: 'leaks' as const, title: 'Leaks', subtitle: 'Top Secret Exam Paper Leaks & Notes', dp: EXCLUSIVE_VAULT_DPS.leaks }
              ].map((cat, idx) => (
                <motion.div
                  key={cat.id}
                  initial={{ opacity: 0, scale: isLowEndDevice ? 0.86 : 0.74, y: isLowEndDevice ? 14 : 26 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={
                    isLowEndDevice
                      ? { duration: 0.25, ease: FAST_EASE, delay: 0.03 + idx * 0.05 }
                      : { type: 'spring', stiffness: 430, damping: 17, mass: 0.7, delay: 0.04 + idx * 0.06 }
                  }
                  onClick={() => {
                    playSound('pop', soundEnabled);
                    setExclusiveCategory(cat.id);
                  }}
                  className="group sapro-portrait-folder old-ui-card-sheen relative bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] p-2.5 sm:p-3.5 cursor-pointer"
                >
                  <div className="sapro-portrait-folder-media relative z-10 bg-[#13161E] border border-zinc-800/75 flex items-center justify-center">
                    <SubfolderFormatDp
                      id={cat.id}
                      title={cat.title}
                      blurredImageUrl={cat.dp}
                      darkSurface={true}
                    />
                  </div>
                  <div className="relative z-10 min-w-0 w-full pt-3 pb-0.5 px-0.5 flex flex-col gap-2">
                    <div className="min-w-0">
                      <h4 className="text-xs sm:text-sm md:text-[15px] font-bold text-white group-hover:text-emerald-400 transition-colors duration-100 truncate tracking-tight">
                        {cat.title}
                      </h4>
                      <p className="hidden sm:block text-[11px] text-zinc-500 truncate mt-0.5">
                        {cat.subtitle}
                      </p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-zinc-800/70">
                      <span className="text-[10px] sm:text-xs font-black text-emerald-400 uppercase tracking-widest drop-shadow-[0_0_8px_rgba(52,211,153,0.5)]">
                        Unlocked
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 group-hover:bg-emerald-400 text-black text-[10px] sm:text-xs font-bold uppercase tracking-wide transition-colors duration-100 shadow-[0_4px_10px_rgba(16,185,129,0.2)]">
                        <span>Open</span>
                        <ArrowRight className="w-3 h-3 stroke-[3]" />
                      </span>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.div>
        ) : !selectedSubFolderId ? (
          /* Subfolder Directory — Rectangle-Shaped Cards with Curved Edges (.sapro-folder-grid) */
          <motion.div
            key={`old-subfolders-${safeSubjectId}-${exclusiveCategory || 'main'}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14, ease: FAST_EASE }}
            className="space-y-4"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm sm:text-base font-black uppercase tracking-tight text-white">
                  {isExclusiveSubject && exclusiveCategory
                    ? `${exclusiveCategory === 'corn' ? 'Porn' : 'Leaks'} Folders`
                    : `${subject.title} Folders`}
                </h2>
              </div>
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                {currentSubFolders.length} Folders
              </span>
            </div>

            <div className="sapro-folder-grid">
              {currentSubFolders.map((sf, idx) => {
                const displayTitle = isExclusiveSubject && sf.id === 'lecture' ? 'Videos' : sf.title;
                const standardDpImage = resolveSubFolderDpImage(sf);
                const cappedIdx = Math.min(idx, 7);

                return (
                  <motion.div
                    key={sf.id}
                    initial={{ opacity: 0, scale: isLowEndDevice ? 0.86 : 0.74, y: isLowEndDevice ? 14 : 26 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={
                      isLowEndDevice
                        ? { duration: 0.25, ease: FAST_EASE, delay: 0.03 + cappedIdx * 0.045 }
                        : { type: 'spring', stiffness: 430, damping: 17, mass: 0.7, delay: 0.04 + cappedIdx * 0.06 }
                    }
                    onClick={() => handleSelectSubFolder(sf.id)}
                    className="group sapro-portrait-folder old-ui-card-sheen relative bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] p-2.5 sm:p-3.5 cursor-pointer"
                  >
                    <div className="sapro-portrait-folder-media relative z-10 bg-[#13161E] border border-zinc-800/75 flex items-center justify-center">
                      <SubfolderFormatDp
                        id={sf.id}
                        title={displayTitle}
                        blurredImageUrl={standardDpImage || subject.avatarUrl}
                        darkSurface={true}
                      />
                    </div>

                    <div className="relative z-10 min-w-0 w-full pt-3 pb-0.5 px-0.5 flex flex-col gap-2">
                      <div className="min-w-0">
                        <h4 className="text-xs sm:text-sm md:text-[15px] font-bold text-white group-hover:text-emerald-400 transition-colors duration-100 truncate tracking-tight">
                          {displayTitle}
                        </h4>
                        <p className="hidden sm:block text-[11px] text-zinc-500 truncate mt-0.5">
                          {subject.title} · {sf.code}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-zinc-800/70">
                        <span className="text-[10px] sm:text-xs font-black text-emerald-400 uppercase tracking-widest drop-shadow-[0_0_8px_rgba(52,211,153,0.5)]">
                          Free
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 group-hover:bg-emerald-400 text-black text-[10px] sm:text-xs font-bold uppercase tracking-wide transition-colors duration-100 shadow-[0_4px_10px_rgba(16,185,129,0.2)]">
                          <span>Open</span>
                          <ArrowRight className="w-3 h-3 stroke-[3]" />
                        </span>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        ) : (
          /* Materials List inside Selected Subfolder — StudyPanda Cards & Controls */
          <motion.div
            key={`old-materials-${safeSubjectId}-${selectedSubFolderId}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.1, ease: FAST_EASE }}
            className="space-y-5"
          >
            {!isExclusiveSubject && (
              <div className="space-y-3">
                {/* StudyPanda Animated Subfolder Quick Switcher */}
                <ElasticScrollRow className="pb-1">
                  <div className="flex isolate relative items-center gap-2">
                    {currentSubFolders.map((sf) => {
                      const isActive = sf.id === selectedSubFolderId;
                      return (
                        <button
                          key={sf.id}
                          type="button"
                          onClick={() => handleSelectSubFolder(sf.id)}
                          className={`no-liquid relative z-10 px-3.5 py-2 rounded-[12px] text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            isActive
                              ? 'text-white'
                              : 'text-zinc-400 hover:text-zinc-200 bg-[#111111]/70 border border-zinc-800/70'
                          }`}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="old-ui-subfolder-tab"
                              transition={{ type: 'spring', stiffness: 580, damping: 36, mass: 0.5 }}
                              className="absolute inset-0 rounded-[12px] bg-zinc-900 border border-emerald-500/45 shadow-[0_0_20px_rgba(0,0,0,0.65)] -z-10"
                            />
                          )}
                          <span>{sf.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </ElasticScrollRow>

                {/* StudyPanda Search Container */}
                <div className="space-y-2.5">
                  <div className="group flex items-center gap-2 bg-[#111111] border border-zinc-800/80 focus-within:border-emerald-500/50 p-1.5 rounded-2xl shadow-inner transition-colors">
                    <div className="relative flex-1">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 group-focus-within:text-emerald-500 transition-colors" />
                      <input
                        type="text"
                        data-bare="true"
                        value={localSearch}
                        onChange={(e) => setLocalSearch(e.target.value)}
                        placeholder={`Search ${selectedSubFolderId} files...`}
                        className="w-full bg-transparent border-0 text-zinc-200 text-xs sm:text-sm rounded-xl pl-10 pr-4 py-2 placeholder:text-zinc-600 font-medium focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* StudyPanda Animated Chapter Filter Tabs */}
                {chapters.length > 0 && (
                  <ElasticScrollRow className="pb-1">
                    <div className="flex isolate relative items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedChapter('all')}
                        className={`no-liquid relative z-10 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          selectedChapter === 'all'
                            ? 'text-black'
                            : 'bg-[#111111] border border-zinc-800/80 text-zinc-400 hover:border-emerald-500/40 hover:text-white'
                        }`}
                      >
                        {selectedChapter === 'all' && (
                          <motion.span
                            layoutId="old-ui-chapter-tab"
                            transition={{ type: 'spring', stiffness: 580, damping: 36, mass: 0.5 }}
                            className="absolute inset-0 rounded-xl bg-emerald-500 shadow-[0_4px_12px_rgba(16,185,129,0.28)] -z-10"
                          />
                        )}
                        <span>All Chapters</span>
                      </button>
                      {chapters.map((ch) => (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => setSelectedChapter(ch)}
                          className={`no-liquid relative z-10 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            selectedChapter === ch
                              ? 'text-black'
                              : 'bg-[#111111] border border-zinc-800/80 text-zinc-400 hover:border-emerald-500/40 hover:text-white'
                          }`}
                        >
                          {selectedChapter === ch && (
                            <motion.span
                              layoutId="old-ui-chapter-tab"
                              transition={{ type: 'spring', stiffness: 580, damping: 36, mass: 0.5 }}
                              className="absolute inset-0 rounded-xl bg-emerald-500 shadow-[0_4px_12px_rgba(16,185,129,0.28)] -z-10"
                            />
                          )}
                          <span>{ch}</span>
                        </button>
                      ))}
                    </div>
                  </ElasticScrollRow>
                )}
              </div>
            )}

            {activeMaterials.length === 0 ? (
              <div className="rounded-[20px] bg-[#111111] border border-zinc-800/80 p-10 text-center space-y-2">
                <Layers className="w-8 h-8 mx-auto text-emerald-500/60" />
                <h3 className="text-sm font-bold text-white">
                  {isLectureFolder ? (isExclusiveSubject ? 'No Videos Found' : 'No Lectures Found') : 'No Files Found'}
                </h3>
                <p className="text-xs text-zinc-400">
                  {localSearch ? 'No items matched your search query.' : 'No materials have been added to this folder yet.'}
                </p>
              </div>
            ) : isLectureFolder && !isExclusiveSubject ? (
              <div className="flex flex-col gap-2.5 sm:gap-3">
                {visibleMaterials.map((mat, idx) => {
                  const lectureRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const warmLecture = () => {
                    if (lectureRawUrl && !isYouTubeMaterial(mat)) {
                      warmVideoMaterialUrl(lectureRawUrl, false);
                    }
                  };
                  return (
                    <LecturePreviewRow
                      key={mat.id}
                      material={mat}
                      subjectTitle={subject.title}
                      index={idx}
                      variant="old"
                      isAdmin={isAdmin}
                      confirmDeleteId={confirmDeleteId}
                      isLowEndDevice={isLowEndDevice}
                      onOpen={handleOpenMaterial}
                      onDelete={handleDelete}
                      onWarm={warmLecture}
                    />
                  );
                })}
              </div>
            ) : isLectureFolder ? (
              <div className="sapro-video-grid">
                {visibleMaterials.map((mat, idx) => {
                  const lectureRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const isMatExclusive = isExclusiveMaterial(mat);
                  const warmLecture = () => {
                    if (lectureRawUrl && !isYouTubeMaterial(mat)) {
                      warmVideoMaterialUrl(lectureRawUrl, isMatExclusive);
                    }
                  };
                  return (
                  <motion.div
                    key={mat.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.2, delay: Math.min(idx * 0.025, 0.18), ease: [0.16, 1, 0.3, 1] }}
                    onClick={() => handleOpenMaterial(mat)}
                    onMouseEnter={warmLecture}
                    onFocus={warmLecture}
                    onTouchStart={warmLecture}
                    className="group old-ui-card-sheen h-full min-w-0 flex flex-col rounded-[16px] sm:rounded-[22px] bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] overflow-hidden cursor-pointer"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-black flex items-center justify-center border-b border-zinc-800/70">
                      <LectureThumbnail
                        url={mat.driveUrl || mat.pdfUrl}
                        thumbnailUrl={mat.thumbnailUrl}
                        title={mat.title}
                        chapter={
                          mat.chapter &&
                          !['general', 'study notes'].includes(mat.chapter.trim().toLowerCase())
                            ? mat.chapter
                            : subject.title
                        }
                        isExclusive={isMatExclusive}
                        priority={idx < 8}
                      />
                      <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center pointer-events-none z-10">
                        <div className="w-10 h-10 sm:w-12 sm:h-12 bg-emerald-500 rounded-full flex items-center justify-center text-black shadow-[0_0_24px_rgba(16,185,129,0.55)]">
                          <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-black text-black ml-0.5" />
                        </div>
                      </div>
                      <div className="absolute bottom-1.5 right-1.5 sm:bottom-2.5 sm:right-2.5 z-20 inline-flex items-center gap-1 text-[9px] sm:text-[11px] font-mono font-bold bg-black/80 border border-emerald-500/35 text-emerald-400 px-1.5 sm:px-2.5 py-0.5 rounded-lg">
                        <Play className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-emerald-400 fill-emerald-400" />
                        <VideoPictureDurationLabel
                          url={mat.driveUrl || mat.pdfUrl}
                          size={mat.size}
                          fallbackText="HD Video"
                          priority={idx < 8}
                        />
                      </div>
                    </div>

                    <div className="p-2.5 sm:p-4 flex flex-col justify-between flex-1 gap-2 sm:gap-3">
                      <div className="min-w-0">
                        <h3 className="text-[11.5px] sm:text-sm md:text-[15px] font-bold text-white group-hover:text-emerald-400 transition-colors line-clamp-2 leading-snug">
                          {mat.title}
                        </h3>
                        <p className="hidden sm:block text-xs text-zinc-400 mt-1 truncate">
                          {subject.title} ·{' '}
                          {mat.chapter &&
                          !['general', 'study notes'].includes(mat.chapter.trim().toLowerCase())
                            ? mat.chapter
                            : 'Full Lecture'}
                        </p>
                      </div>

                      <div className="pt-2 sm:pt-3 border-t border-zinc-800/70 flex items-center justify-between gap-1.5 sm:gap-2">
                        <div className="hidden sm:flex flex-col shrink-0">
                          <span className="text-[9px] font-black text-zinc-500 uppercase tracking-widest leading-none mb-0.5">
                            Access
                          </span>
                          <span className="text-sm font-black text-emerald-400 uppercase tracking-widest leading-none drop-shadow-[0_0_10px_rgba(52,211,153,0.6)]">
                            Free
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 flex-1 sm:flex-initial justify-end">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenMaterial(mat);
                            }}
                            className="no-liquid flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg sm:rounded-xl bg-emerald-500 group-hover:bg-emerald-400 text-black py-1.5 sm:py-2 px-2.5 sm:px-4 text-[10px] sm:text-xs font-bold uppercase tracking-wide cursor-pointer transition-colors shadow-[0_4px_12px_rgba(16,185,129,0.22)]"
                          >
                            <Play className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-black text-black shrink-0" />
                            <span className="sm:hidden">Play</span>
                            <span className="hidden sm:inline truncate">{isExclusiveSubject ? 'Watch' : 'Study'}</span>
                            <ArrowRight className="hidden sm:inline w-3.5 h-3.5 stroke-[3] shrink-0" />
                          </button>

                          {isAdmin && (
                            <button
                              type="button"
                              onClick={(e) => handleDelete(e, mat.id)}
                              className={`no-liquid flex items-center justify-center h-7 w-7 sm:h-9 sm:w-9 rounded-lg sm:rounded-xl border transition-colors cursor-pointer shrink-0 ${
                                confirmDeleteId === mat.id
                                  ? 'bg-rose-600 text-white border-rose-500'
                                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-emerald-500/50 hover:text-emerald-400'
                              }`}
                              title="Delete"
                            >
                              <Trash2 className="w-3 h-3 sm:w-4 sm:h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                  );
                })}
              </div>
            ) : isPhotosFolder ? (
              <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {visibleMaterials.map((mat, idx) => (
                  <motion.div
                    key={mat.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.14, ease: FAST_EASE }}
                    onClick={() => handleOpenMaterial(mat)}
                    className="group old-ui-card-sheen flex flex-col rounded-[18px] sm:rounded-[22px] bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] overflow-hidden cursor-pointer"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-black border-b border-zinc-800/70">
                      <ProgressiveFolderImage
                        src={mat.thumbnailUrl || mat.driveUrl || mat.pdfUrl || MPS_GLASS_SOURCES.notes.fallback}
                        fallbackSrc="/liquid-glass-photos-dp.jpg"
                        alt={mat.title}
                        priority={idx < 4 ? 'high' : 'auto'}
                        className="w-full h-full object-cover transition-transform duration-200 ease-out group-hover:scale-105"
                      />
                    </div>
                    <div className="p-3.5 flex flex-col justify-between flex-1 space-y-3">
                      <div>
                        <h3 className="text-sm font-bold text-white group-hover:text-emerald-400 transition-colors line-clamp-2">
                          {mat.title}
                        </h3>
                        <p className="text-xs text-zinc-400 mt-1 truncate">
                          {subject.title} · {mat.chapter || 'HD Study Diagram'}
                        </p>
                      </div>

                      <div className="pt-2.5 border-t border-zinc-800/70 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className="no-liquid flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 group-hover:bg-emerald-400 text-black py-2 px-3 text-xs font-bold uppercase tracking-wide cursor-pointer transition-colors shadow-[0_4px_12px_rgba(16,185,129,0.2)]"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`no-liquid flex items-center justify-center h-8 w-8 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-500'
                                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-emerald-500/50 hover:text-emerald-400'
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
            ) : (
              /* PDF Documents / Notes / DPP / Q&A / Sample Papers — StudyPanda Cards */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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

                  const chapterLabel =
                    mat.chapter &&
                    !['general', 'study notes'].includes(mat.chapter.trim().toLowerCase())
                      ? mat.chapter
                      : subject.title;

                  const matRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const isVideoOrMp4Doc =
                    mat.type === 'video' ||
                    isDirectVideoFileUrl(matRawUrl) ||
                    /\.(mp4|webm|mov|mkv|ts)(\?|#|$)/i.test(matRawUrl);
                  const showPdfEmojiDp = !isVideoOrMp4Doc && mat.type !== 'photo';

                  return (
                    <motion.div
                      key={mat.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.14, ease: FAST_EASE }}
                      onClick={() => (showPdfEmojiDp ? handleOpenNoteComingSoon(mat) : handleOpenMaterial(mat))}
                      onMouseEnter={() => {
                        if (showPdfEmojiDp) {
                          prefetchPdfStream(matRawUrl);
                        } else if (isVideoOrMp4Doc && matRawUrl) {
                          prefetchDriveVideoResolve(matRawUrl);
                        }
                      }}
                      onFocus={() => {
                        if (showPdfEmojiDp) {
                          prefetchPdfStream(matRawUrl);
                        } else if (isVideoOrMp4Doc && matRawUrl) {
                          prefetchDriveVideoResolve(matRawUrl);
                        }
                      }}
                      onTouchStart={() => {
                        if (isVideoOrMp4Doc && matRawUrl) {
                          prefetchDriveVideoResolve(matRawUrl);
                        }
                      }}
                      className="group old-ui-card-sheen flex flex-col justify-between rounded-[18px] sm:rounded-[22px] bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] p-4 cursor-pointer"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-black uppercase tracking-wider text-zinc-400">
                          <span className="text-emerald-400/90">{subTag} · {subject.title}</span>
                          <span className="font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-md">
                            {mat.size && !/google drive/i.test(mat.size) ? mat.size : 'PDF'}
                          </span>
                        </div>

                        <div className="flex items-start gap-3.5">
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800">
                            {showPdfEmojiDp ? (
                              <CustomGoogleEmoji id="pdf" size="lg" />
                            ) : mat.thumbnailUrl ? (
                              <ProgressiveFolderImage
                                src={mat.thumbnailUrl}
                                alt={mat.title}
                                priority="auto"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Play className="w-5 h-5 text-emerald-400" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <h4 className="text-sm font-bold text-white group-hover:text-emerald-400 transition-colors line-clamp-2 leading-snug">
                              {mat.title}
                            </h4>
                            <p className="text-xs text-zinc-400 truncate">
                              Chapter: {chapterLabel}
                            </p>
                            {mat.description && (
                              <p className="text-xs text-zinc-500 line-clamp-2">
                                {mat.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 pt-3.5 border-t border-zinc-800/70 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (showPdfEmojiDp) {
                              handleOpenNoteComingSoon(mat);
                            } else {
                              handleOpenMaterial(mat);
                            }
                          }}
                          className="no-liquid flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wide text-black bg-emerald-500 group-hover:bg-emerald-400 py-2 px-3.5 rounded-xl cursor-pointer transition-colors shadow-[0_4px_12px_rgba(16,185,129,0.2)]"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{showPdfEmojiDp ? 'Open Note' : 'Study'}</span>
                          <ArrowRight className="w-3.5 h-3.5 stroke-[3]" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleDownloadMaterial(e, mat)}
                          className="no-liquid inline-flex items-center justify-center gap-1.5 text-xs font-bold py-2 px-3 rounded-xl bg-zinc-900 hover:bg-emerald-500/15 border border-zinc-800 hover:border-emerald-500/45 text-zinc-300 hover:text-emerald-400 cursor-pointer transition-colors"
                          title="Download"
                        >
                          <Download className="w-3.5 h-3.5 shrink-0" />
                          <span>Download</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`no-liquid flex items-center justify-center h-8 w-8 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-500'
                                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-emerald-500/50 hover:text-emerald-400'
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

            {activeMaterials.length > visibleCount && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 24)}
                  className="no-liquid rounded-full bg-zinc-900 border border-emerald-500/35 hover:bg-emerald-500 hover:text-black text-emerald-400 px-6 py-2.5 text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors duration-150 shadow-[0_0_15px_rgba(16,185,129,0.16)]"
                >
                  Show More ({activeMaterials.length - visibleCount} remaining)
                </button>
              </div>
            )}
          </motion.div>
        )}

        {isAdmin && (
          <ExclusiveVideoUploadModal
            isOpen={isUploadModalOpen}
            onClose={() => setIsUploadModalOpen(false)}
            targetSubjectId={safeSubjectId}
            targetSubjectTitle={subject.title}
            currentSubFolderId={selectedSubFolderId || 'lecture'}
            categoryFolderId={exclusiveCategory}
            availableSubFolders={currentSubFolders.map((sf) => ({ id: sf.id, title: sf.title }))}
          />
        )}

        {comingSoonPopup}
      </div>
    );
  }

  const isSudharshanUi = false;

  return (
    <div
      key={selectedSubjectId}
      className="space-y-5 pb-12 max-w-7xl mx-auto select-none px-1 sm:px-0 relative"
    >
      {/* Directory Navigation Bar */}
      <div
        className={`rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-3 text-xs ${
          isSudharshanUi
            ? 'bg-[#0E1015] border border-amber-500/25 shadow-[0_10px_28px_-10px_rgba(0,0,0,0.8)]'
            : 'liquid-acrylic-bar'
        }`}
      >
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
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 cursor-pointer border transition-colors ${
              isSudharshanUi
                ? 'bg-[#141720] border-amber-500/35 text-amber-300 hover:bg-amber-500 hover:text-[#09090B]'
                : 'bg-white border-slate-200/90 text-[#14171F] hover:border-sky-400 hover:text-[#1A73E8] shadow-2xs'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          <span
            className={`h-4 w-px shrink-0 ${
              isSudharshanUi ? 'bg-white/10' : 'bg-slate-200'
            }`}
          />

          <button
            onClick={onResetToBatches || onBack}
            className={`nav-segment-btn font-medium shrink-0 cursor-pointer transition-colors ${
              isSudharshanUi
                ? 'text-zinc-400 hover:text-amber-300'
                : 'text-[#5A6275] hover:text-[#1A73E8]'
            }`}
          >
            Batches
          </button>

          {activeBatchTitle && activeBatchTitle !== subject.title && (
            <>
              <ChevronRight
                className={`w-3.5 h-3.5 shrink-0 ${
                  isSudharshanUi ? 'text-zinc-600' : 'text-slate-400'
                }`}
              />
              <button
                onClick={onBack}
                className={`nav-segment-btn font-medium shrink-0 cursor-pointer transition-colors truncate ${
                  isSudharshanUi
                    ? 'text-zinc-400 hover:text-amber-300'
                    : 'text-[#5A6275] hover:text-[#1A73E8]'
                }`}
              >
                {activeBatchTitle}
              </button>
            </>
          )}

          <ChevronRight
            className={`w-3.5 h-3.5 shrink-0 ${
              isSudharshanUi ? 'text-zinc-600' : 'text-slate-400'
            }`}
          />

          <div className="flex items-center gap-2 shrink-0">
            {(subject.id === 'mps_works' || subject.avatarUrl) && (
              <div
                className={`relative w-6 h-6 rounded-lg overflow-hidden border shrink-0 ${
                  isSudharshanUi ? 'border-amber-500/35' : 'border-slate-200/90'
                }`}
              >
                {subject.id === 'mps_works' || subject.avatarUrl?.endsWith('.mp4') ? (
                  <MpsDpVideo
                    alt={subject.title}
                    className="w-full h-full object-cover"
                  />
                ) : !isAarambhBatchSubject && !isExclusiveSubject ? (
                  <div
                    className={`w-full h-full flex items-center justify-center ${
                      isSudharshanUi ? 'bg-zinc-900' : 'bg-slate-100'
                    }`}
                  >
                    <CustomSubjectFolderEmoji
                      subjectId={subject.id}
                      title={subject.title}
                      size="sm"
                      className="!w-5 !h-5"
                    />
                  </div>
                ) : (
                  <ProgressiveFolderImage
                    src={subject.avatarUrl || '/mps-poster.jpg'}
                    alt={subject.title}
                    priority="high"
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
            )}

            <button
              onClick={() => {
                setSelectedSubFolderId(null);
                if (isExclusiveSubject) setExclusiveCategory(null);
              }}
              className={`nav-segment-btn font-bold truncate shrink-0 cursor-pointer transition-colors ${
                isSudharshanUi
                  ? 'text-white hover:text-amber-300'
                  : 'text-[#14171F] hover:text-[#1A73E8]'
              }`}
            >
              {subject.title}
            </button>
          </div>

          {isExclusiveSubject && exclusiveCategory && (
            <>
              <ChevronRight
                className={`w-3.5 h-3.5 shrink-0 ${
                  isSudharshanUi ? 'text-zinc-600' : 'text-slate-400'
                }`}
              />
              <button
                onClick={() => setSelectedSubFolderId(null)}
                className={`nav-segment-btn font-semibold shrink-0 cursor-pointer ${
                  isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'
                }`}
              >
                {exclusiveCategory === 'corn' ? 'Porn' : 'Leaks'}
              </button>
            </>
          )}

          {selectedSubFolderId && (
            <>
              <ChevronRight
                className={`w-3.5 h-3.5 shrink-0 ${
                  isSudharshanUi ? 'text-zinc-600' : 'text-slate-400'
                }`}
              />
              <span
                className={`font-semibold shrink-0 ${
                  isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'
                }`}
              >
                {selectedSubFolderId === 'lecture' && isExclusiveSubject
                  ? 'Videos'
                  : selectedSubFolderId === 'photos'
                  ? 'Photos'
                  : subFolders.find((s) => s.id === selectedSubFolderId)?.title || selectedSubFolderId}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                playSound('pop', soundEnabled);
                triggerHaptic('light', hapticsEnabled);
                setIsUploadModalOpen(true);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs cursor-pointer shadow-sm transition ${
                isSudharshanUi
                  ? 'font-extrabold text-[#09090B] bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 hover:brightness-105'
                  : 'font-bold text-white bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105'
              }`}
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Add Material</span>
            </button>
          )}

          {selectedSubFolderId ? (
            <button
              onClick={() => setSelectedSubFolderId(null)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold cursor-pointer transition ${
                isSudharshanUi
                  ? 'bg-[#141720] border border-amber-500/30 hover:border-amber-400/60 text-amber-300'
                  : 'bg-white border border-slate-200/90 hover:border-sky-400 text-[#1A73E8]'
              }`}
            >
              All Folders
            </button>
          ) : isExclusiveSubject && exclusiveCategory ? (
            <button
              onClick={() => setExclusiveCategory(null)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold cursor-pointer transition ${
                isSudharshanUi
                  ? 'bg-[#141720] border border-amber-500/30 hover:border-amber-400/60 text-amber-300'
                  : 'bg-white border border-slate-200/90 hover:border-sky-400 text-[#1A73E8]'
              }`}
            >
              All Categories
            </button>
          ) : (
            <span
              className={`text-[11px] font-medium ${
                isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'
              }`}
            >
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
            transition={{ duration: 0.14, ease: FAST_EASE }}
            className="space-y-4"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className={`w-4 h-4 ${isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'}`} />
                <h2 className={`text-sm sm:text-base font-bold ${isSudharshanUi ? 'text-white' : 'text-[#14171F]'}`}>
                  Exclusive Vault Folders
                </h2>
              </div>
              <span className={`text-xs ${isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'}`}>
                Tap a folder to explore
              </span>
            </div>

            <div className="sapro-folder-grid-pair">
              {[
                { id: 'corn' as const, title: 'Porn', subtitle: 'Videos & Photos Archive', dp: EXCLUSIVE_VAULT_DPS.corn },
                { id: 'leaks' as const, title: 'Leaks', subtitle: 'Exam Paper Leaks & Notes', dp: EXCLUSIVE_VAULT_DPS.leaks }
              ].map((cat, idx) => (
                <motion.div
                  key={cat.id}
                  data-cursor-target="card"
                  initial={{ opacity: 0, scale: isLowEndDevice ? 0.86 : 0.74, y: isLowEndDevice ? 14 : 26 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={
                    isLowEndDevice
                      ? { duration: 0.25, ease: FAST_EASE, delay: 0.03 + idx * 0.05 }
                      : { type: 'spring', stiffness: 430, damping: 17, mass: 0.7, delay: 0.04 + idx * 0.06 }
                  }
                  onClick={() => {
                    playSound('pop', soundEnabled);
                    triggerHaptic('light', hapticsEnabled);
                    setExclusiveCategory(cat.id);
                  }}
                  className={`group sapro-portrait-folder coloros-folder-card relative p-2.5 sm:p-3.5 cursor-pointer overflow-visible ${
                    isSudharshanUi
                      ? 'bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75'
                      : 'liquid-acrylic-card'
                  }`}
                >
                  <div
                    className={`sapro-portrait-folder-media relative z-10 flex items-center justify-center ${
                      isSudharshanUi
                        ? 'bg-[#13161E] border border-white/10'
                        : 'bg-[#EFF4FA] border border-black/[0.06] dark:border-white/[0.08]'
                    }`}
                  >
                    <SubfolderFormatDp
                      id={cat.id}
                      title={cat.title}
                      blurredImageUrl={cat.dp}
                      darkSurface={isSudharshanUi}
                    />
                  </div>
                  <div className="relative z-10 min-w-0 w-full pt-3 pb-0.5 px-0.5">
                    <h4
                      className={`text-xs sm:text-sm md:text-[15px] font-bold transition-colors duration-100 truncate tracking-tight ${
                        isSudharshanUi
                          ? 'text-white group-hover:text-amber-300'
                          : 'text-[#14171F] dark:text-[#F2F4F8] group-hover:text-sky-600 dark:group-hover:text-sky-400'
                      }`}
                    >
                      {cat.title}
                    </h4>
                    <div
                      className={`flex items-center justify-between text-[11px] font-medium mt-1 ${
                        isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275] dark:text-[#9AA3B8]'
                      }`}
                    >
                      <span>Open Folder</span>
                      <ArrowRight
                        className={`w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform duration-100 ${
                          isSudharshanUi ? 'text-amber-400' : 'text-sky-600 dark:text-sky-400'
                        }`}
                      />
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.div>
        ) : !selectedSubFolderId ? (
          /* SUBFOLDER DIRECTORY — Simple Faded Blurred Image + File Format Emoji DPs */
          <motion.div
            key={`subfolder-grid-${safeSubjectId}-${exclusiveCategory || 'main'}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14, ease: FAST_EASE }}
            className="space-y-4"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className={`w-4 h-4 ${isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'}`} />
                <h2
                  className={`text-sm sm:text-base font-bold tracking-tight ${
                    isSudharshanUi ? 'text-white' : 'text-[#14171F]'
                  }`}
                >
                  {isExclusiveSubject && exclusiveCategory
                    ? `${exclusiveCategory === 'corn' ? 'Porn' : 'Leaks'} Folders`
                    : `${subject.title} Folders`}
                </h2>
              </div>
              <span className={`text-xs ${isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'}`}>
                {currentSubFolders.length} Folders · Tap to open
              </span>
            </div>

            <div className="sapro-folder-grid">
              {currentSubFolders.map((sf, idx) => {
                const displayTitle = isExclusiveSubject && sf.id === 'lecture' ? 'Videos' : sf.title;
                const standardDpImage = resolveSubFolderDpImage(sf);
                const cappedIdx = Math.min(idx, 7);

                return (
                  <motion.div
                    key={sf.id}
                    initial={{ opacity: 0, scale: isLowEndDevice ? 0.86 : 0.74, y: isLowEndDevice ? 14 : 26 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={
                      isLowEndDevice
                        ? { duration: 0.25, ease: FAST_EASE, delay: 0.03 + cappedIdx * 0.045 }
                        : { type: 'spring', stiffness: 430, damping: 17, mass: 0.7, delay: 0.04 + cappedIdx * 0.06 }
                    }
                    data-cursor-target="card"
                    onClick={() => handleSelectSubFolder(sf.id)}
                    className={`group sapro-portrait-folder coloros-folder-card relative p-2.5 sm:p-3.5 cursor-pointer overflow-visible ${
                      isSudharshanUi
                        ? 'bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75'
                        : 'liquid-acrylic-card'
                    }`}
                  >
                    <div
                      className={`sapro-portrait-folder-media relative z-10 flex items-center justify-center ${
                        isSudharshanUi
                          ? 'bg-[#13161E] border border-white/10'
                          : 'bg-[#EFF4FA] border border-black/[0.06] dark:border-white/[0.08]'
                      }`}
                    >
                      <SubfolderFormatDp
                        id={sf.id}
                        title={displayTitle}
                        blurredImageUrl={standardDpImage || subject.avatarUrl}
                        darkSurface={isSudharshanUi}
                      />
                    </div>

                    <div className="relative z-10 min-w-0 w-full pt-3 pb-0.5 px-0.5">
                      <h4
                        className={`text-xs sm:text-sm md:text-[15px] font-bold transition-colors duration-100 truncate tracking-tight ${
                          isSudharshanUi
                            ? 'text-white group-hover:text-amber-300'
                            : 'text-[#14171F] dark:text-[#F2F4F8] group-hover:text-sky-600 dark:group-hover:text-sky-400'
                        }`}
                      >
                        {displayTitle}
                      </h4>
                      <div
                        className={`flex items-center justify-between text-[11px] font-medium mt-1 ${
                          isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275] dark:text-[#9AA3B8]'
                        }`}
                      >
                        <span>Open Folder</span>
                        <ArrowRight
                          className={`w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform duration-100 ${
                            isSudharshanUi ? 'text-amber-400' : 'text-sky-600 dark:text-sky-400'
                          }`}
                        />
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
            key={`std-materials-${safeSubjectId}-${selectedSubFolderId}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.1, ease: FAST_EASE }}
            className="space-y-5"
          >
            {/* Subfolder Quick Switcher & Chapter Filters */}
            {!isExclusiveSubject && (
              <>
                <ElasticScrollRow className="pb-1">
                  <div
                    className={`inline-flex isolate relative items-center gap-1.5 p-1 rounded-full ${
                      isSudharshanUi
                        ? 'bg-[#0E1015] border border-amber-500/20'
                        : 'liquid-acrylic-bar'
                    }`}
                  >
                    {currentSubFolders.map((sf) => {
                      const isActive = sf.id === selectedSubFolderId;
                      return (
                        <button
                          key={sf.id}
                          onClick={() => handleSelectSubFolder(sf.id)}
                          className={`nav-segment-btn relative z-10 px-4 py-1.5 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            isActive
                              ? isSudharshanUi
                                ? 'text-[#09090B] font-extrabold'
                                : 'text-white font-bold'
                              : isSudharshanUi
                              ? 'text-zinc-400 hover:text-amber-200 font-semibold'
                              : 'text-[#5A6275] hover:text-[#14171F] font-semibold'
                          }`}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="subfolder-droplet-pill"
                              transition={{ type: 'spring', stiffness: 450, damping: 28, mass: 0.85 }}
                              className={`absolute inset-0 rounded-full -z-10 ${
                                isSudharshanUi
                                  ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 shadow-[0_6px_16px_rgba(245,158,11,0.3)]'
                                  : 'bg-gradient-to-r from-sky-500 to-blue-600 shadow-[0_6px_16px_rgba(26,115,232,0.3)]'
                              }`}
                            />
                          )}
                          {sf.title}
                        </button>
                      );
                    })}
                  </div>
                </ElasticScrollRow>

                {/* Search & Chapter Filter Controls */}
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-md">
                      <Search
                        className={`absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 ${
                          isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'
                        }`}
                      />
                      <input
                        type="text"
                        value={localSearch}
                        onChange={(e) => setLocalSearch(e.target.value)}
                        placeholder={`Search ${selectedSubFolderId} materials...`}
                        className={`w-full rounded-xl pl-11 pr-9 py-2.5 text-sm font-medium focus:outline-none transition ${
                          isSudharshanUi
                            ? 'bg-[#0E1015] border border-amber-500/25 focus:border-amber-400 text-white placeholder-zinc-500 focus:ring-2 focus:ring-amber-500/25'
                            : 'liquid-acrylic-input text-[#14171F] placeholder-slate-400 focus:border-sky-400 focus:ring-2 focus:ring-sky-500/20'
                        }`}
                      />
                      {localSearch && (
                        <button
                          onClick={() => setLocalSearch('')}
                          className={`no-liquid absolute right-3.5 top-1/2 -translate-y-1/2 cursor-pointer ${
                            isSudharshanUi ? 'text-zinc-400 hover:text-white' : 'text-slate-400 hover:text-[#14171F]'
                          }`}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {chapters.length > 0 && (
                    <ElasticScrollRow className="py-0.5">
                      <div
                        className={`inline-flex isolate relative items-center gap-1.5 p-1 rounded-full ${
                          isSudharshanUi
                            ? 'bg-[#0E1015] border border-amber-500/20'
                            : 'liquid-acrylic-bar'
                        }`}
                      >
                        <button
                          onClick={() => setSelectedChapter('all')}
                          className={`nav-segment-btn relative z-10 px-3.5 py-1 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                            selectedChapter === 'all'
                              ? isSudharshanUi
                                ? 'text-[#09090B] font-extrabold'
                                : 'text-white font-bold'
                              : isSudharshanUi
                              ? 'text-zinc-400 hover:text-amber-200 font-semibold'
                              : 'text-[#5A6275] hover:text-[#14171F] font-semibold'
                          }`}
                        >
                          {selectedChapter === 'all' && (
                            <motion.span
                              layoutId="chapter-droplet-pill"
                              transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                              className={`absolute inset-0 rounded-full -z-10 ${
                                isSudharshanUi
                                  ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500'
                                  : 'bg-gradient-to-r from-sky-500 to-blue-600'
                              }`}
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
                                  ? isSudharshanUi
                                    ? 'text-[#09090B] font-extrabold'
                                    : 'text-white font-bold'
                                  : isSudharshanUi
                                  ? 'text-zinc-400 hover:text-amber-200 font-semibold'
                                  : 'text-[#5A6275] hover:text-[#14171F] font-semibold'
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="chapter-droplet-pill"
                                  transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                                  className={`absolute inset-0 rounded-full -z-10 ${
                                    isSudharshanUi
                                      ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500'
                                      : 'bg-gradient-to-r from-sky-500 to-blue-600'
                                  }`}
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
              </>
            )}

            {/* Materials Grid */}
            {isCatalogSyncing && activeMaterials.length === 0 ? (
              isLectureFolder && !isExclusiveSubject ? (
                <div className="flex flex-col gap-2.5 sm:gap-3">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center gap-3 sm:gap-4 rounded-[18px] sm:rounded-[20px] p-2.5 sm:p-3.5 animate-pulse ${
                        isSudharshanUi
                          ? 'bg-[#0E1015] border border-amber-500/20'
                          : 'liquid-acrylic-card'
                      }`}
                    >
                      <div
                        className={`w-[112px] h-[66px] sm:w-[144px] sm:h-[82px] shrink-0 rounded-xl ${
                          isSudharshanUi ? 'bg-[#141720]' : 'bg-slate-200/80'
                        }`}
                      />
                      <div className="flex-1 space-y-2.5">
                        <div
                          className={`h-4 w-3/4 rounded-full ${
                            isSudharshanUi ? 'bg-zinc-800' : 'bg-slate-200'
                          }`}
                        />
                        <div
                          className={`h-3 w-1/2 rounded-full ${
                            isSudharshanUi ? 'bg-zinc-800/70' : 'bg-slate-200/70'
                          }`}
                        />
                      </div>
                      <div
                        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full shrink-0 ${
                          isSudharshanUi ? 'bg-zinc-800' : 'bg-slate-200'
                        }`}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="sapro-video-grid">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className={`rounded-[20px] overflow-hidden p-4 space-y-3 animate-pulse ${
                        isSudharshanUi
                          ? 'bg-[#0E1015] border border-amber-500/20'
                          : 'liquid-acrylic-card'
                      }`}
                    >
                      <div
                        className={`aspect-video w-full rounded-[14px] ${
                          isSudharshanUi ? 'bg-[#141720]' : 'bg-slate-200/80'
                        }`}
                      />
                      <div
                        className={`h-4 w-3/4 rounded-full ${
                          isSudharshanUi ? 'bg-zinc-800' : 'bg-slate-200'
                        }`}
                      />
                      <div
                        className={`h-3 w-1/2 rounded-full ${
                          isSudharshanUi ? 'bg-zinc-800/70' : 'bg-slate-200/70'
                        }`}
                      />
                      <div
                        className={`h-8 w-full rounded-xl mt-2 ${
                          isSudharshanUi ? 'bg-zinc-800/60' : 'bg-slate-200/60'
                        }`}
                      />
                    </div>
                  ))}
                </div>
              )
            ) : activeMaterials.length === 0 ? (
              <div
                className={`rounded-[22px] p-12 text-center space-y-2.5 ${
                  isSudharshanUi
                    ? 'bg-[#0E1015] border border-amber-500/25'
                    : 'liquid-acrylic-card'
                }`}
              >
                <Layers className={`w-9 h-9 mx-auto ${isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'}`} />
                <h3 className={`text-base font-bold ${isSudharshanUi ? 'text-white' : 'text-[#14171F]'}`}>
                  {isLectureFolder ? (isExclusiveSubject ? 'No Videos Found' : 'No Lectures Found') : 'No Files Found'}
                </h3>
                <p className={`text-xs ${isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'}`}>
                  {localSearch
                    ? 'No items matched your search query.'
                    : 'No materials have been added to this folder yet.'}
                </p>
              </div>
            ) : isLectureFolder && !isExclusiveSubject ? (
              <div className="flex flex-col gap-2.5 sm:gap-3">
                {visibleMaterials.map((mat, idx) => {
                  const lectureRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const warmLecture = () => {
                    if (lectureRawUrl && !isYouTubeMaterial(mat)) {
                      warmVideoMaterialUrl(lectureRawUrl, false);
                    }
                  };
                  return (
                    <LecturePreviewRow
                      key={mat.id}
                      material={mat}
                      subjectTitle={subject.title}
                      index={idx}
                      variant={isSudharshanUi ? 'sudharshan' : 'varom'}
                      isAdmin={isAdmin}
                      confirmDeleteId={confirmDeleteId}
                      isLowEndDevice={isLowEndDevice}
                      onOpen={handleOpenMaterial}
                      onDelete={handleDelete}
                      onWarm={warmLecture}
                    />
                  );
                })}
              </div>
            ) : isLectureFolder ? (
              <div className="sapro-video-grid">
                {visibleMaterials.map((mat, idx) => {
                  const lectureRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const isMatExclusive = isExclusiveMaterial(mat);
                  const warmLecture = () => {
                    if (lectureRawUrl && !isYouTubeMaterial(mat)) {
                      warmVideoMaterialUrl(lectureRawUrl, isMatExclusive);
                    }
                  };
                  return (
                    <motion.div
                      key={mat.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={CARD_SPRING_DELAY(idx)}
                      data-cursor-target="card"
                      onClick={() => handleOpenMaterial(mat)}
                      onMouseEnter={warmLecture}
                      onFocus={warmLecture}
                      onTouchStart={warmLecture}
                      className={`group relative h-full min-w-0 flex flex-col rounded-2xl sm:rounded-[20px] overflow-hidden cursor-pointer coloros-folder-card coloros17-note-card ${
                        isSudharshanUi
                          ? 'bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75'
                          : 'liquid-acrylic-card hover:border-sky-400/70'
                      }`}
                    >
                      <div
                        className={`relative z-10 aspect-video w-full rounded-t-2xl sm:rounded-t-[20px] overflow-hidden flex items-center justify-center ${
                          isSudharshanUi ? 'bg-[#141720]' : 'bg-slate-900'
                        }`}
                      >
                        <LectureThumbnail
                          url={mat.driveUrl || mat.pdfUrl}
                          thumbnailUrl={mat.thumbnailUrl}
                          title={mat.title}
                          chapter={
                            mat.chapter &&
                            !['general', 'study notes'].includes(mat.chapter.trim().toLowerCase())
                              ? mat.chapter
                              : subject.title
                          }
                          isExclusive={isMatExclusive}
                          priority={idx < 8}
                        />

                        <div
                          className={`absolute bottom-1.5 right-1.5 sm:bottom-2.5 sm:right-2.5 z-20 inline-flex items-center gap-1 text-[9px] sm:text-[11px] font-mono font-extrabold bg-black/85 px-1.5 sm:px-2.5 py-0.5 rounded-full ${
                            isSudharshanUi
                              ? 'border border-amber-500/35 text-amber-300'
                              : 'border border-white/15 text-white'
                          }`}
                        >
                          <Play
                            className={`w-2.5 h-2.5 sm:w-3 sm:h-3 ${
                              isSudharshanUi ? 'text-amber-400 fill-amber-400' : 'text-sky-400 fill-sky-400'
                            }`}
                          />
                          <VideoPictureDurationLabel
                            url={mat.driveUrl || mat.pdfUrl}
                            size={mat.size}
                            fallbackText="HD VIDEO"
                            priority={idx < 8}
                          />
                        </div>
                      </div>

                      <div className="relative z-10 p-3 sm:p-4 flex flex-col justify-between flex-1 gap-2 sm:gap-3">
                        <div className="min-w-0">
                          <h3
                            className={`text-[12px] sm:text-sm md:text-[15px] font-bold transition-colors line-clamp-2 leading-snug ${
                              isSudharshanUi
                                ? 'text-white group-hover:text-amber-300'
                                : 'text-[#14171F] group-hover:text-[#1A73E8]'
                            }`}
                          >
                            {mat.title}
                          </h3>
                          <p
                            className={`hidden sm:block text-xs font-medium mt-1 truncate ${
                              isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'
                            }`}
                          >
                            {subject.title} ·{' '}
                            {mat.chapter &&
                            !['general', 'study notes'].includes(mat.chapter.trim().toLowerCase())
                              ? mat.chapter
                              : 'Full Lecture'}
                          </p>
                        </div>

                        <div
                          className={`pt-2 border-t flex items-center gap-1.5 sm:gap-2 ${
                            isSudharshanUi ? 'border-white/[0.08]' : 'border-slate-200/80'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenMaterial(mat);
                            }}
                            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-2 sm:py-2.5 px-3 sm:px-4 text-[11px] sm:text-xs cursor-pointer ${
                              isSudharshanUi
                                ? 'text-[#09090B] font-extrabold bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 shadow-[0_6px_16px_-4px_rgba(245,158,11,0.35)]'
                                : 'text-white font-bold bg-gradient-to-r from-sky-500 to-blue-600 shadow-[0_6px_16px_-4px_rgba(26,115,232,0.32)]'
                            }`}
                          >
                            <Play className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current shrink-0" />
                            <span className="sm:hidden">Play</span>
                            <span className="hidden sm:inline truncate">{isExclusiveSubject ? 'Play Video' : 'Play Lecture'}</span>
                          </button>

                          {isAdmin && (
                            <button
                              type="button"
                              onClick={(e) => handleDelete(e, mat.id)}
                              className={`flex items-center justify-center h-8 w-8 sm:h-9 sm:w-9 rounded-xl border transition cursor-pointer shrink-0 ${
                                confirmDeleteId === mat.id
                                  ? 'bg-rose-600 text-white border-rose-600'
                                  : isSudharshanUi
                                  ? 'bg-rose-500/12 border-rose-500/25 text-rose-400'
                                  : 'bg-rose-50 border-rose-200 text-rose-600'
                              }`}
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            ) : isPhotosFolder ? (
              <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
                {visibleMaterials.map((mat, idx) => (
                  <motion.div
                    key={mat.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={CARD_SPRING_DELAY(idx)}
                    data-cursor-target="card"
                    onClick={() => handleOpenMaterial(mat)}
                    className={`group relative flex flex-col rounded-[20px] overflow-visible cursor-pointer coloros-folder-card coloros17-note-card ${
                      isSudharshanUi
                        ? 'bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75'
                        : 'liquid-acrylic-card hover:border-sky-400/70'
                    }`}
                  >
                    <div
                      className={`relative z-10 aspect-[4/3] w-full rounded-t-[19px] overflow-hidden ${
                        isSudharshanUi ? 'bg-[#141720]' : 'bg-slate-100'
                      }`}
                    >
                      <ProgressiveFolderImage
                        src={mat.thumbnailUrl || mat.driveUrl || mat.pdfUrl || MPS_GLASS_SOURCES.notes.fallback}
                        alt={mat.title}
                        priority={idx < 4 ? 'high' : 'auto'}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200 ease-out"
                      />
                    </div>
                    <div className="relative z-10 p-4 flex flex-col justify-between flex-1 space-y-3">
                      <div>
                        <h3
                          className={`text-sm font-bold line-clamp-2 transition-colors ${
                            isSudharshanUi
                              ? 'text-white group-hover:text-amber-300'
                              : 'text-[#14171F] group-hover:text-[#1A73E8]'
                          }`}
                        >
                          {mat.title}
                        </h3>
                        <p className={`text-xs font-medium mt-1 truncate ${isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'}`}>
                          {subject.title} · {mat.chapter || 'HD Study Diagram'}
                        </p>
                      </div>

                      <div
                        className={`pt-2.5 border-t flex items-center gap-2 ${
                          isSudharshanUi ? 'border-white/[0.08]' : 'border-slate-200/80'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className={`flex-1 inline-flex items-center justify-center gap-2 rounded-xl py-2.5 px-4 text-xs cursor-pointer ${
                            isSudharshanUi
                              ? 'text-[#09090B] font-extrabold bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 shadow-[0_6px_16px_-4px_rgba(245,158,11,0.35)]'
                              : 'text-white font-bold bg-gradient-to-r from-sky-500 to-blue-600 shadow-[0_6px_16px_-4px_rgba(26,115,232,0.32)]'
                          }`}
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>View Photo</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`flex items-center justify-center h-8 w-8 rounded-xl border transition cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-600'
                                : isSudharshanUi
                                ? 'bg-rose-500/12 border-rose-500/25 text-rose-400'
                                : 'bg-rose-50 border-rose-200 text-rose-600'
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

                  const chapterLabel =
                    mat.chapter &&
                    !['general', 'study notes'].includes(mat.chapter.trim().toLowerCase())
                      ? mat.chapter
                      : subject.title;

                  const matRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const isVideoOrMp4Doc =
                    mat.type === 'video' ||
                    isYouTubeMaterial(mat) ||
                    isDirectVideoFileUrl(matRawUrl) ||
                    /\.(mp4|webm|mov|mkv|ts)(\?|#|$)/i.test(matRawUrl);
                  const showPdfEmojiDp = !isVideoOrMp4Doc && mat.type !== 'photo';

                  return (
                    <motion.div
                      key={mat.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={CARD_SPRING_DELAY(idx)}
                      data-cursor-target="card"
                      onClick={() => (showPdfEmojiDp ? handleOpenNoteComingSoon(mat) : handleOpenMaterial(mat))}
                      onMouseEnter={() => {
                        if (showPdfEmojiDp) {
                          prefetchPdfStream(matRawUrl);
                        } else if (isVideoOrMp4Doc && matRawUrl) {
                          prefetchDriveVideoResolve(matRawUrl);
                        }
                      }}
                      onFocus={() => {
                        if (showPdfEmojiDp) {
                          prefetchPdfStream(matRawUrl);
                        } else if (isVideoOrMp4Doc && matRawUrl) {
                          prefetchDriveVideoResolve(matRawUrl);
                        }
                      }}
                      onTouchStart={() => {
                        if (isVideoOrMp4Doc && matRawUrl) {
                          prefetchDriveVideoResolve(matRawUrl);
                        }
                      }}
                      className={`group relative flex flex-col justify-between rounded-[22px] p-5 cursor-pointer overflow-visible coloros-folder-card coloros17-note-card ${
                        isSudharshanUi
                          ? 'bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75'
                          : 'liquid-acrylic-card hover:border-sky-400/70'
                      }`}
                    >
                      <div className="relative z-10 space-y-3">
                        <div
                          className={`flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold ${
                            isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'
                          }`}
                        >
                          <span>{subTag} · {subject.title}</span>
                          <span
                            className={`font-mono px-2 py-0.5 rounded-md ${
                              isSudharshanUi
                                ? 'text-zinc-400 bg-[#141720] border border-white/10'
                                : 'text-[#5A6275] bg-slate-100 border border-slate-200/80'
                            }`}
                          >
                            {mat.size && !/google drive/i.test(mat.size) ? mat.size : 'PDF'}
                          </span>
                        </div>

                        <div className="flex items-start gap-3.5">
                          <div
                            data-cursor-target="tile"
                            className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl overflow-hidden transition-transform duration-300 group-hover:scale-105 ${
                              showPdfEmojiDp
                                ? 'liquid-pdf-dp-tile'
                                : isSudharshanUi
                                ? 'bg-[#141720] border border-amber-500/25 text-amber-400'
                                : 'bg-sky-50 border border-sky-200 text-[#1A73E8]'
                            }`}
                          >
                            {showPdfEmojiDp ? (
                              <CustomGoogleEmoji
                                id="pdf"
                                size="lg"
                                className="relative z-10 group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : mat.thumbnailUrl ? (
                              <ProgressiveFolderImage
                                src={mat.thumbnailUrl}
                                alt={mat.title}
                                priority="auto"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Play className="w-5 h-5" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <h4
                              className={`text-sm sm:text-base font-bold transition-colors line-clamp-2 leading-snug ${
                                isSudharshanUi
                                  ? 'text-white group-hover:text-amber-300'
                                  : 'text-[#14171F] group-hover:text-[#1A73E8]'
                              }`}
                            >
                              {mat.title}
                            </h4>
                            <p
                              className={`text-xs font-medium truncate ${
                                isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'
                              }`}
                            >
                              Chapter: {chapterLabel}
                            </p>
                            {mat.description && (
                              <p
                                className={`text-xs line-clamp-2 ${
                                  isSudharshanUi ? 'text-zinc-500' : 'text-slate-400'
                                }`}
                              >
                                {mat.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div
                        className={`relative z-10 mt-4 pt-3.5 border-t flex items-center gap-2.5 ${
                          isSudharshanUi ? 'border-white/[0.08]' : 'border-slate-200/80'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (showPdfEmojiDp) {
                              handleOpenNoteComingSoon(mat);
                            } else {
                              handleOpenMaterial(mat);
                            }
                          }}
                          className={`open-doc flex-1 inline-flex items-center justify-center gap-1.5 text-xs py-2.5 px-4 rounded-xl cursor-pointer ${
                            isSudharshanUi
                              ? 'font-extrabold text-[#09090B] bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 shadow-[0_6px_16px_-4px_rgba(245,158,11,0.35)]'
                              : 'font-bold text-white bg-gradient-to-r from-sky-500 to-blue-600 shadow-[0_6px_16px_-4px_rgba(26,115,232,0.32)]'
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Open Note</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleDownloadMaterial(e, mat)}
                          className={`inline-flex items-center justify-center gap-1.5 text-xs font-bold py-2.5 px-3.5 rounded-xl cursor-pointer border transition-colors ${
                            isSudharshanUi
                              ? 'bg-[#141720] border-amber-500/25 hover:border-amber-400/60 text-zinc-200 hover:text-amber-300'
                              : 'bg-white border-slate-200/90 hover:border-sky-400 text-[#14171F] hover:text-[#1A73E8]'
                          }`}
                          title="Download"
                        >
                          <Download
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'
                            }`}
                          />
                          <span>Download</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`flex items-center justify-center h-9 w-9 rounded-xl border transition cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-600'
                                : isSudharshanUi
                                ? 'bg-rose-500/12 border-rose-500/25 text-rose-400'
                                : 'bg-rose-50 border-rose-200 text-rose-600'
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
                  className={`inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold transition cursor-pointer ${
                    isSudharshanUi
                      ? 'bg-[#0E1015] border border-amber-500/35 hover:bg-amber-500 hover:text-[#09090B] text-amber-300'
                      : 'liquid-acrylic-bar hover:border-sky-400 text-[#1A73E8]'
                  }`}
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

      {isAdmin && (
        <ExclusiveVideoUploadModal
          isOpen={isUploadModalOpen}
          onClose={() => setIsUploadModalOpen(false)}
          targetSubjectId={safeSubjectId}
          targetSubjectTitle={subject.title}
          currentSubFolderId={selectedSubFolderId || 'lecture'}
          categoryFolderId={exclusiveCategory}
          availableSubFolders={currentSubFolders.map((sf) => ({ id: sf.id, title: sf.title }))}
        />
      )}

      {!isExclusiveSubject && !isAdmin && (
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

      {comingSoonPopup}
    </div>
  );
};

function CARD_SPRING_DELAY(_idx: number) {
  return {
    duration: 0.14,
    ease: [0.16, 1, 0.3, 1] as const
  };
}
