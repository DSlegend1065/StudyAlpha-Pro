import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eraser,
  FileJson,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  PlayCircle,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud
} from 'lucide-react';
import { CustomFolderRecord, MaterialType, StudyMaterial, Subject } from '../types';
import { useStudy } from '../context/StudyContext';
import {
  AdminBulkJsonImportModal,
  BulkImportBatchGroup
} from './AdminBulkJsonImportModal';
import {
  extractGoogleDriveId,
  extractYouTubeId,
  getGoogleDriveThumbnail,
  getYouTubeThumbnail,
  isDirectImageFileUrl,
  isDirectVideoFileUrl,
  isWebLinkResource,
  resolveMediaUrl,
  sanitizeInputUrl
} from '../utils/driveUtils';
import {
  compressImageFileToDataUrl,
  formatFileBytes,
  uploadFileToCloudFirestore
} from '../utils/cloudFileStorage';
import {
  detectVideoDuration,
  formatVideoDuration,
  probeFileVideoDuration
} from '../utils/videoDurationService';
import { isBlockedDummyUrl } from '../utils/materialFilter';
import {
  findDuplicateClusters,
  findDuplicateMatch
} from '../utils/materialDedupe';
import {
  getLanguageCourseTrackMeta,
  getLanguageCourseTracksForSubject,
  isSeparateLanguageCourseFolder,
  isSeparateScienceBranch,
  resolveConsolidatedScienceSubjectId
} from '../utils/scienceConsolidation';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

const AARAMBH_SUBJECT_IDS = new Set([
  'next_chapter_talks',
  'marathon',
  'hindi',
  'english',
  'it_ai_doubt_test',
  'nt_test',
  'ai',
  'it',
  'science',
  'math',
  'sst',
  'sanskrit'
]);

const SPECIAL_FOLDER_IDS = new Set([
  'mps_works',
  'next_toppers',
  'pw',
  'science_and_fun'
]);

export function buildAdminBatchGroups(
  subjects: Subject[],
  customFolders: CustomFolderRecord[]
): BulkImportBatchGroup[] {
  const customParentMap = new Map<string, string>();
  for (const cf of customFolders) {
    if (cf.parentId) {
      customParentMap.set(cf.id.toLowerCase(), cf.parentId.toLowerCase());
    }
  }

  const buckets: Record<
    'aarambh' | 'abhay_26' | 'udaan_10' | 'project_45' | 'special',
    BulkImportBatchGroup['items']
  > = {
    aarambh: [],
    abhay_26: [],
    udaan_10: [],
    project_45: [],
    special: []
  };

  for (const sub of subjects) {
    const idLower = sub.id.toLowerCase();
    if (isSeparateScienceBranch(sub.id) || isSeparateLanguageCourseFolder(sub.id)) {
      continue;
    }

    const parentId = customParentMap.get(idLower);

    if (AARAMBH_SUBJECT_IDS.has(idLower) || parentId === 'aarambh') {
      buckets.aarambh.push({
        id: sub.id,
        cleanTitle: sub.title,
        batchKey: 'aarambh',
        batchLabel: 'Aarambh Batch 2.0'
      });
    } else if (idLower.startsWith('abhay_') || parentId === 'abhay_26') {
      buckets.abhay_26.push({
        id: sub.id,
        cleanTitle: sub.title,
        batchKey: 'abhay_26',
        batchLabel: 'Abhay Batch 2027'
      });
    } else if (idLower.startsWith('udaan_') || parentId === 'udaan_10') {
      buckets.udaan_10.push({
        id: sub.id,
        cleanTitle: sub.title,
        batchKey: 'udaan_10',
        batchLabel: 'Udaan Batch 2027'
      });
    } else if (idLower.startsWith('p45_') || parentId === 'project_45') {
      buckets.project_45.push({
        id: sub.id,
        cleanTitle: sub.title,
        batchKey: 'project_45',
        batchLabel: 'Project 45 Batch'
      });
    } else {
      buckets.special.push({
        id: sub.id,
        cleanTitle: sub.title,
        batchKey: SPECIAL_FOLDER_IDS.has(idLower) ? idLower : 'special',
        batchLabel: SPECIAL_FOLDER_IDS.has(idLower) ? sub.title : 'Special & Custom'
      });
    }
  }

  const groups: BulkImportBatchGroup[] = [
    {
      key: 'aarambh',
      label: 'Aarambh Batch 2.0 (Next Toppers)',
      dotColor: 'bg-emerald-500',
      accentActive: 'bg-emerald-500',
      items: buckets.aarambh
    },
    {
      key: 'abhay_26',
      label: 'Abhay Batch 2027 (Next Toppers)',
      dotColor: 'bg-sky-500',
      accentActive: 'bg-sky-500',
      items: buckets.abhay_26
    },
    {
      key: 'udaan_10',
      label: 'Udaan Batch 2027 (PW)',
      dotColor: 'bg-indigo-500',
      accentActive: 'bg-indigo-500',
      items: buckets.udaan_10
    },
    {
      key: 'project_45',
      label: 'Project 45 Batch (PW)',
      dotColor: 'bg-rose-500',
      accentActive: 'bg-rose-500',
      items: buckets.project_45
    },
    {
      key: 'special',
      label: 'MPS Works, S&F & Other Folders',
      dotColor: 'bg-amber-500',
      accentActive: 'bg-amber-500',
      items: buckets.special
    }
  ];

  return groups.filter((g) => g.items.length > 0);
}

interface AdminUploadLecturesPanelProps {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  showToast: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
}

export const AdminUploadLecturesPanel: React.FC<AdminUploadLecturesPanelProps> = ({
  soundEnabled,
  hapticsEnabled,
  showToast
}) => {
  const {
    subjects,
    subFolders,
    customFolders,
    studyMaterials,
    createStudyMaterial,
    bulkCreateStudyMaterials,
    deleteStudyMaterial,
    cleanDuplicateMaterials,
    purgeTrashAndDummyMaterials
  } = useStudy();

  const batchGroups = useMemo(
    () => buildAdminBatchGroups(subjects, customFolders),
    [subjects, customFolders]
  );

  const [selectedBatchKey, setSelectedBatchKey] = useState<string>('aarambh');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('science');
  const [selectedCourseTrackId, setSelectedCourseTrackId] = useState<string>('');
  const [selectedSubFolderId, setSelectedSubFolderId] = useState<string>('lecture');

  const [uploadMode, setUploadMode] = useState<'link' | 'file'>('link');
  const [title, setTitle] = useState('');
  const [resourceUrl, setResourceUrl] = useState('');
  const [pairedNoteUrl, setPairedNoteUrl] = useState('');
  const [chapterTopic, setChapterTopic] = useState('');
  const [customDurationOrSize, setCustomDurationOrSize] = useState('');
  const [thumbnailPreview, setThumbnailPreview] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgressPct, setUploadProgressPct] = useState(0);
  const [uploadStatusText, setUploadStatusText] = useState('');
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);

  const [isCleaningDuplicates, setIsCleaningDuplicates] = useState(false);
  const [isPurgingInvalid, setIsPurgingInvalid] = useState(false);

  const [listSearchQuery, setListSearchQuery] = useState('');
  const [listSubjectFilter, setListSubjectFilter] = useState<string>('all');
  const [listSubFolderFilter, setListSubFolderFilter] = useState<string>('all');
  const [showAllRows, setShowAllRows] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const durationProbeRef = useRef<string>('');

  const activeBatchGroup = useMemo(
    () => batchGroups.find((g) => g.key === selectedBatchKey) || batchGroups[0] || null,
    [batchGroups, selectedBatchKey]
  );

  const activeSubjectsInBatch = activeBatchGroup?.items || [];

  const activeSubjectItem = useMemo(
    () =>
      activeSubjectsInBatch.find((s) => s.id === selectedSubjectId) ||
      activeSubjectsInBatch[0] ||
      null,
    [activeSubjectsInBatch, selectedSubjectId]
  );

  const resolvedTargetSubjectId = activeSubjectItem?.id || subjects[0]?.id || 'science';

  const activeSubjectObj = useMemo(
    () => subjects.find((s) => s.id === resolvedTargetSubjectId) || null,
    [subjects, resolvedTargetSubjectId]
  );

  const courseTracks = useMemo(
    () => getLanguageCourseTracksForSubject(resolvedTargetSubjectId),
    [resolvedTargetSubjectId]
  );

  const effectiveCourseTrackId = useMemo(() => {
    if (courseTracks.length === 0) return '';
    return courseTracks.some((t) => t.id === selectedCourseTrackId)
      ? selectedCourseTrackId
      : courseTracks[0].id;
  }, [courseTracks, selectedCourseTrackId]);

  const availableSubFolders = useMemo(() => {
    const allowed = activeSubjectObj?.allowedSubFolders;
    if (allowed && allowed.length > 0) {
      const allowedSet = new Set(allowed.map((id) => id.toLowerCase()));
      allowedSet.add('online_mcq');
      const filtered = subFolders.filter((sf) => allowedSet.has(sf.id.toLowerCase()));
      if (filtered.length > 0) return filtered;
    }
    return subFolders;
  }, [activeSubjectObj, subFolders]);

  const effectiveSubFolderId = useMemo(() => {
    if (availableSubFolders.some((sf) => sf.id === selectedSubFolderId)) {
      return selectedSubFolderId;
    }
    if (availableSubFolders.some((sf) => sf.id === 'lecture')) {
      return 'lecture';
    }
    return availableSubFolders[0]?.id || 'lecture';
  }, [availableSubFolders, selectedSubFolderId]);

  const duplicateReport = useMemo(
    () => findDuplicateClusters(studyMaterials),
    [studyMaterials]
  );

  const liveDuplicateWarning = useMemo(() => {
    const cleanTitle = title.trim();
    const cleanUrl = resourceUrl.trim();
    if (!cleanTitle && !cleanUrl) return null;

    const res = findDuplicateMatch(
      {
        title: cleanTitle || '(untitled)',
        subjectId: resolveConsolidatedScienceSubjectId(resolvedTargetSubjectId),
        categoryFolderId: effectiveCourseTrackId || undefined,
        subFolderId: effectiveSubFolderId,
        driveUrl: uploadMode === 'link' ? cleanUrl : undefined
      },
      studyMaterials
    );
    return res.isDuplicate ? res : null;
  }, [
    title,
    resourceUrl,
    uploadMode,
    resolvedTargetSubjectId,
    effectiveCourseTrackId,
    effectiveSubFolderId,
    studyMaterials
  ]);

  const handleBatchChange = (nextBatchKey: string) => {
    setSelectedBatchKey(nextBatchKey);
    const group = batchGroups.find((g) => g.key === nextBatchKey);
    if (group && group.items.length > 0) {
      if (!group.items.some((s) => s.id === selectedSubjectId)) {
        setSelectedSubjectId(group.items[0].id);
      }
    }
  };

  const handleUrlChange = (nextUrl: string) => {
    setResourceUrl(nextUrl);
    const trimmed = nextUrl.trim();
    if (!trimmed) {
      setThumbnailPreview('');
      return;
    }

    const ytId = extractYouTubeId(trimmed);
    const ytThumb = ytId ? getYouTubeThumbnail(ytId, 'hq') : '';
    const driveId = extractGoogleDriveId(trimmed);
    const driveThumb = driveId ? getGoogleDriveThumbnail(trimmed, 'w800') : '';

    if (ytThumb) {
      setThumbnailPreview(ytThumb);
    } else if (driveThumb) {
      setThumbnailPreview(driveThumb);
    } else if (/\.(jpg|jpeg|png|webp|gif|avif)(?:$|[?#])/i.test(trimmed)) {
      setThumbnailPreview(trimmed);
    } else {
      setThumbnailPreview('');
    }

    if (
      effectiveSubFolderId === 'lecture' &&
      /^https?:\/\//i.test(trimmed) &&
      trimmed !== durationProbeRef.current
    ) {
      durationProbeRef.current = trimmed;
      void detectVideoDuration(trimmed, { priority: true }).then((sec) => {
        if (sec !== null && sec > 0.5 && durationProbeRef.current === trimmed) {
          setCustomDurationOrSize((prev) => (prev.trim() ? prev : formatVideoDuration(sec)));
        }
      });
    }
  };

  const handleDeviceFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isImage = file.type.startsWith('image/');
    const isVideo =
      file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv|m4v)$/i.test(file.name);
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

    if (!isPdf && !isImage && !isVideo) {
      showToast('Select a valid Video (.mp4, .webm), PDF (.pdf), or Photo (.jpg, .png).', 'error');
      return;
    }

    setSelectedFile(file);
    setCustomDurationOrSize(formatFileBytes(file.size));

    if (!title.trim()) {
      const cleanName = file.name
        .replace(/\.[^/.]+$/, '')
        .replace(/[-_]/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
      setTitle(cleanName);
    }

    if (isImage) {
      setSelectedSubFolderId('photos');
      try {
        const compressedThumb = await compressImageFileToDataUrl(file, 480, 0.75);
        setThumbnailPreview(compressedThumb);
      } catch {
        setThumbnailPreview('');
      }
    } else if (isVideo) {
      setSelectedSubFolderId('lecture');
      void probeFileVideoDuration(file).then((sec) => {
        if (sec !== null && sec > 0.5) {
          setCustomDurationOrSize(formatVideoDuration(sec));
        }
      });
    }
  };

  const inferTypeForSubfolder = (subId: string, url: string): MaterialType => {
    const cleanUrl = sanitizeInputUrl(url) || url;
    if (subId === 'photos' || isDirectImageFileUrl(cleanUrl)) {
      return 'photo';
    }
    if (
      extractYouTubeId(cleanUrl) ||
      isDirectVideoFileUrl(cleanUrl) ||
      /(youtube\.com|youtu\.be|vimeo\.com|\.m3u8|\.mp4|\.webm|\.mkv)/i.test(cleanUrl)
    ) {
      return 'video';
    }
    if (isWebLinkResource(cleanUrl)) {
      return 'link';
    }
    if (subId === 'online_mcq') {
      return /\.pdf(?:$|[?#&%])/i.test(cleanUrl) ? 'pdf' : 'link';
    }
    if (subId === 'lecture') {
      return 'video';
    }
    if (['dpp', 'test', 'qna', 'sample_papers'].includes(subId)) {
      return 'questions';
    }
    if (['notes', 'module', 'acp'].includes(subId)) {
      return 'notes';
    }
    return 'pdf';
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showToast('Please enter a lecture or material title.', 'error');
      return;
    }

    const sanitizedResourceUrl = uploadMode === 'link' ? sanitizeInputUrl(resourceUrl) : '';
    if (uploadMode === 'link') {
      if (!sanitizedResourceUrl) {
        showToast('Please paste a valid Link, Quiz URL, Video, Drive, or PDF URL.', 'error');
        return;
      }
      if (isBlockedDummyUrl(sanitizedResourceUrl)) {
        showToast('Placeholder or dummy URLs cannot be uploaded.', 'error');
        return;
      }
    } else if (!selectedFile) {
      showToast('Please choose a Video, PDF, or Photo file from your device.', 'error');
      return;
    }

    const cleanPairedNote = pairedNoteUrl.trim();
    if (cleanPairedNote && isBlockedDummyUrl(cleanPairedNote)) {
      showToast('Attached Note PDF URL is invalid or a placeholder link.', 'error');
      return;
    }

    if (liveDuplicateWarning) {
      showToast(
        `Duplicate blocked: "${liveDuplicateWarning.matchedItem?.title || cleanTitle}" already exists.`,
        'error'
      );
      return;
    }

    setIsSubmitting(true);
    setUploadProgressPct(10);
    setUploadStatusText('Validating with server...');
    playSound('click', soundEnabled);

    try {
      let finalUrl = sanitizedResourceUrl || resourceUrl.trim();
      let finalSubFolder = effectiveSubFolderId;
      let finalType: MaterialType = inferTypeForSubfolder(finalSubFolder, finalUrl);
      let finalSize = customDurationOrSize.trim();

      if (uploadMode === 'file' && selectedFile) {
        const uploaded = await uploadFileToCloudFirestore(selectedFile, (pct, msg) => {
          setUploadProgressPct(pct);
          setUploadStatusText(msg);
        });
        finalUrl = uploaded.cloudUrl;
        if (!finalSize) finalSize = uploaded.sizeFormatted;
        finalType = uploaded.fileType;
        if (uploaded.fileType === 'photo') {
          finalSubFolder = 'photos';
        } else if (uploaded.fileType === 'video') {
          finalSubFolder = 'lecture';
        }
      }

      const resolved = resolveMediaUrl(finalUrl);
      const isYouTube = Boolean(resolved.type === 'youtube' || extractYouTubeId(finalUrl));
      const sizeString =
        finalSize ||
        (finalType === 'video'
          ? isYouTube
            ? 'YouTube Video'
            : resolved.type === 'hls'
            ? 'HLS Stream'
            : 'HD Video'
          : finalType === 'photo'
          ? 'Photo'
          : finalType === 'link'
          ? resolved.providerLabel || 'MCQ Link'
          : 'PDF');

      setUploadStatusText('Saving & syncing live...');
      setUploadProgressPct(85);

      await createStudyMaterial({
        title: cleanTitle,
        subjectId: resolvedTargetSubjectId,
        categoryFolderId: effectiveCourseTrackId || undefined,
        subFolderId: finalSubFolder,
        driveUrl: finalUrl,
        pdfUrl:
          finalSubFolder === 'lecture'
            ? cleanPairedNote || undefined
            : finalType !== 'video' && finalType !== 'photo'
            ? finalUrl
            : undefined,
        thumbnailUrl: thumbnailPreview || undefined,
        type: finalType,
        chapter: chapterTopic.trim(),
        description: chapterTopic.trim() ? `Topic: ${chapterTopic.trim()}` : undefined,
        size: sizeString
      });

      setUploadProgressPct(100);
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);

      setTitle('');
      setResourceUrl('');
      setPairedNoteUrl('');
      setChapterTopic('');
      setCustomDurationOrSize('');
      setThumbnailPreview('');
      setSelectedFile(null);
      durationProbeRef.current = '';
    } catch (err: any) {
      const msg = err?.message || 'Upload failed. Please verify link and try again.';
      showToast(msg, 'error');
    } finally {
      setIsSubmitting(false);
      setUploadProgressPct(0);
      setUploadStatusText('');
    }
  };

  const handleCleanDuplicates = async () => {
    if (isCleaningDuplicates) return;
    setIsCleaningDuplicates(true);
    playSound('click', soundEnabled);
    try {
      const res = await cleanDuplicateMaterials();
      if (res.ok && res.removedCount > 0) {
        triggerHaptic('success', hapticsEnabled);
      }
    } finally {
      setIsCleaningDuplicates(false);
    }
  };

  const handlePurgeInvalid = async () => {
    if (isPurgingInvalid) return;
    setIsPurgingInvalid(true);
    playSound('click', soundEnabled);
    try {
      await purgeTrashAndDummyMaterials();
    } finally {
      setIsPurgingInvalid(false);
    }
  };

  const handleConfirmDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    playSound('click', soundEnabled);
    try {
      await deleteStudyMaterial(id);
      setPendingDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const subjectLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of subjects) {
      map.set(s.id, s.title);
    }
    return map;
  }, [subjects]);

  const subFolderLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const sf of subFolders) {
      map.set(sf.id, sf.title);
    }
    return map;
  }, [subFolders]);

  const filteredMaterials = useMemo(() => {
    const q = listSearchQuery.trim().toLowerCase();
    return studyMaterials.filter((mat) => {
      if (listSubjectFilter !== 'all' && mat.subjectId !== listSubjectFilter) {
        return false;
      }
      if (listSubFolderFilter !== 'all' && (mat.subFolderId || 'lecture') !== listSubFolderFilter) {
        return false;
      }
      if (!q) return true;
      const subName = (subjectLookup.get(mat.subjectId) || mat.subjectId).toLowerCase();
      return (
        mat.title.toLowerCase().includes(q) ||
        (mat.chapter || '').toLowerCase().includes(q) ||
        subName.includes(q) ||
        (mat.driveUrl || '').toLowerCase().includes(q)
      );
    });
  }, [studyMaterials, listSearchQuery, listSubjectFilter, listSubFolderFilter, subjectLookup]);

  const visibleMaterials = showAllRows ? filteredMaterials : filteredMaterials.slice(0, 60);

  return (
    <div className="space-y-6 select-text">
      {/* Top Toolbar: Duplicate Guard Status + Bulk Import + Cleanup */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-white/[0.08]">
        <div>
          <h2 className="text-xl font-bold text-[#0f172a] dark:text-slate-50 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/12 dark:bg-sky-500/18 border border-sky-500/30 dark:border-sky-400/35 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <UploadCloud className="w-5 h-5" />
            </div>
            <span>Upload Lectures &amp; Study Library</span>
          </h2>
          <p className="text-sm text-[#475569] dark:text-slate-300 mt-1">
            Upload lectures, notes, DPPs &amp; tests with server-side duplicate validation across all batches.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Server Duplicate Guard Active</span>
          </div>

          <button
            type="button"
            onClick={() => {
              playSound('click', soundEnabled);
              setIsBulkModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-bold shadow-md shadow-indigo-500/20 transition cursor-pointer"
          >
            <FileJson className="w-4 h-4" />
            <span>Bulk JSON Import</span>
          </button>

          <button
            type="button"
            disabled={isCleaningDuplicates}
            onClick={handleCleanDuplicates}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
              duplicateReport.duplicatesToDelete.length > 0
                ? 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-800 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 dark:border-amber-400/35 dark:text-amber-200'
                : 'bg-white/80 hover:bg-white border-slate-200 text-slate-700 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] dark:border-white/[0.12] dark:text-slate-200'
            }`}
          >
            {isCleaningDuplicates ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Eraser className="w-3.5 h-3.5" />
            )}
            <span>
              Clean Duplicates ({duplicateReport.duplicatesToDelete.length})
            </span>
          </button>

          <button
            type="button"
            disabled={isPurgingInvalid}
            onClick={handlePurgeInvalid}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/80 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-slate-700 hover:text-rose-700 dark:bg-white/[0.06] dark:hover:bg-rose-500/15 dark:border-white/[0.12] dark:hover:border-rose-500/35 dark:text-slate-200 dark:hover:text-rose-300 text-xs font-bold transition cursor-pointer disabled:opacity-50"
          >
            {isPurgingInvalid ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
            <span>Purge Invalid</span>
          </button>
        </div>
      </div>

      {/* Upload Form Card */}
      <form
        onSubmit={handleUploadSubmit}
        className="rounded-2xl bg-white/75 dark:bg-slate-900/65 border border-slate-200/90 dark:border-white/[0.1] p-5 sm:p-6 space-y-5 shadow-sm"
      >
        {/* Destination Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#334155] dark:text-slate-200 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>Batch / Section</span>
            </label>
            <select
              value={activeBatchGroup?.key || selectedBatchKey}
              onChange={(e) => handleBatchChange(e.target.value)}
              disabled={isSubmitting}
              className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-xs font-bold text-[#0f172a] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
            >
              {batchGroups.map((group) => (
                <option key={group.key} value={group.key}>
                  {group.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#334155] dark:text-slate-200">Subject / Folder</label>
            <select
              value={resolvedTargetSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              disabled={isSubmitting}
              className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-xs font-bold text-[#0f172a] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
            >
              {activeSubjectsInBatch.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.cleanTitle}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#334155] dark:text-slate-200">Target Subfolder</label>
            <select
              value={effectiveSubFolderId}
              onChange={(e) => setSelectedSubFolderId(e.target.value)}
              disabled={isSubmitting}
              className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-xs font-bold text-[#0f172a] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
            >
              {availableSubFolders.map((sf) => (
                <option key={sf.id} value={sf.id}>
                  {sf.title}
                </option>
              ))}
            </select>
          </div>

          {courseTracks.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#334155] dark:text-slate-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Course Division</span>
              </label>
              <select
                value={effectiveCourseTrackId}
                onChange={(e) => setSelectedCourseTrackId(e.target.value)}
                disabled={isSubmitting}
                className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-xs font-bold text-[#0f172a] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
              >
                {courseTracks.map((track) => (
                  <option key={track.id} value={track.id}>
                    {track.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Upload Source Switcher */}
        <div className="flex rounded-xl bg-slate-100 dark:bg-slate-950/75 p-1 border border-slate-200 dark:border-white/[0.1] max-w-md">
          <button
            type="button"
            onClick={() => setUploadMode('link')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
              uploadMode === 'link'
                ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-sm border border-slate-200/80 dark:border-sky-400/30'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Video / Drive / PDF Link</span>
          </button>
          <button
            type="button"
            onClick={() => setUploadMode('file')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
              uploadMode === 'file'
                ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-sm border border-slate-200/80 dark:border-sky-400/30'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Upload Device File</span>
          </button>
        </div>

        {/* Core Form Inputs */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 space-y-1.5">
            <label className="text-xs font-bold text-[#334155] dark:text-slate-200">
              Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isSubmitting}
              placeholder="e.g. Lecture 01: Chemical Reactions & Equations"
              className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm font-medium text-[#0f172a] dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
            />
          </div>

          <div className="lg:col-span-4 space-y-1.5">
            <label className="text-xs font-bold text-[#334155] dark:text-slate-200">
              Chapter / Topic (Optional)
            </label>
            <input
              type="text"
              value={chapterTopic}
              onChange={(e) => setChapterTopic(e.target.value)}
              disabled={isSubmitting}
              placeholder="e.g. Chapter 1"
              className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm font-medium text-[#0f172a] dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
            />
          </div>

          <div className="lg:col-span-2 space-y-1.5">
            <label className="text-xs font-bold text-[#334155] dark:text-slate-200">
              Duration / Size
            </label>
            <input
              type="text"
              value={customDurationOrSize}
              onChange={(e) => setCustomDurationOrSize(e.target.value)}
              disabled={isSubmitting}
              placeholder="Auto"
              className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm font-medium text-[#0f172a] dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
            />
          </div>
        </div>

        {uploadMode === 'link' ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#334155] dark:text-slate-200">
                Resource URL (Quiz, Form, Web Link, YouTube, Drive, MP4, or PDF){' '}
                <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={resourceUrl}
                onChange={(e) => handleUrlChange(e.target.value)}
                disabled={isSubmitting}
                placeholder="Any link: forms.gle/..., quizizz.com/..., youtu.be/..., drive.google.com/..., etc."
                className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-xs sm:text-sm font-mono text-[#0f172a] dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
              />
            </div>

            {effectiveSubFolderId === 'lecture' && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#334155] dark:text-slate-200">
                  Attached Lecture Notes PDF URL (Optional)
                </label>
                <input
                  type="text"
                  value={pairedNoteUrl}
                  onChange={(e) => setPairedNoteUrl(e.target.value)}
                  disabled={isSubmitting}
                  placeholder="Optional PDF or resource link attached cleanly inside this lecture"
                  className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-xs sm:text-sm font-mono text-[#0f172a] dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                />
              </div>
            )}
          </div>
        ) : (
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*,application/pdf,image/*,.mp4,.webm,.mov,.pdf,.jpg,.jpeg,.png"
              onChange={handleDeviceFileSelect}
              className="hidden"
            />
            <div
              onClick={() => !isSubmitting && fileInputRef.current?.click()}
              className="border-2 border-dashed border-sky-300 dark:border-sky-500/40 hover:border-sky-500 dark:hover:border-sky-400 bg-sky-50/50 dark:bg-sky-500/[0.08] hover:bg-sky-50 dark:hover:bg-sky-500/[0.14] rounded-2xl p-5 text-center cursor-pointer transition"
            >
              <UploadCloud className="w-8 h-8 text-sky-600 dark:text-sky-400 mx-auto mb-2" />
              <div className="text-sm font-bold text-[#0f172a] dark:text-slate-100">
                {selectedFile
                  ? `${selectedFile.name} (${formatFileBytes(selectedFile.size)})`
                  : 'Click to choose Video, PDF, or Photo from device'}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Supports MP4, WebM, PDF, JPG, PNG with live cloud sync
              </p>
            </div>
          </div>
        )}

        {/* Auto Thumbnail Preview */}
        {thumbnailPreview && (
          <div className="flex items-center gap-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-white/[0.1]">
            <img
              src={thumbnailPreview}
              alt="Detected cover preview"
              className="w-28 h-16 rounded-lg object-cover border border-slate-200 dark:border-white/[0.12] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#0f172a] dark:text-slate-100 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Thumbnail preview auto-detected</span>
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {activeSubjectItem?.cleanTitle}
                {effectiveCourseTrackId
                  ? ` › ${getLanguageCourseTrackMeta(effectiveCourseTrackId)?.title || effectiveCourseTrackId}`
                  : ''}
                {' › '}
                {subFolderLookup.get(effectiveSubFolderId) || effectiveSubFolderId}
              </p>
            </div>
          </div>
        )}

        {/* Real-time Duplicate Warning */}
        {liveDuplicateWarning && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/12 border border-amber-300 dark:border-amber-400/35 text-amber-900 dark:text-amber-200 text-xs font-semibold">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Duplicate Blocked: </span>
              <span>
                &ldquo;{liveDuplicateWarning.matchedItem?.title || 'Matching item'}&rdquo; already exists in this folder
                {liveDuplicateWarning.reason ? ` (${liveDuplicateWarning.reason})` : ''}. Change the URL or title to avoid duplicate entries.
              </span>
            </div>
          </div>
        )}

        {/* Upload Progress */}
        {isSubmitting && uploadStatusText && (
          <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-500/12 border border-sky-200 dark:border-sky-400/30 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-sky-900 dark:text-sky-200">
              <span>{uploadStatusText}</span>
              <span>{uploadProgressPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-sky-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-500 to-emerald-500 transition-all duration-200"
                style={{ width: `${Math.max(8, uploadProgressPct)}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Destination:{' '}
            <strong className="text-[#0f172a] dark:text-slate-100">
              {activeBatchGroup?.label} › {activeSubjectItem?.cleanTitle}
              {effectiveCourseTrackId
                ? ` › ${getLanguageCourseTrackMeta(effectiveCourseTrackId)?.title || effectiveCourseTrackId}`
                : ''}
              {' › '}
              {subFolderLookup.get(effectiveSubFolderId) || effectiveSubFolderId}
            </strong>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || Boolean(liveDuplicateWarning)}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-sky-500 to-sky-600 hover:from-sky-400 hover:to-sky-500 text-white text-sm font-bold shadow-lg shadow-sky-500/25 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <UploadCloud className="w-4 h-4" />
            )}
            <span>{isSubmitting ? 'Uploading...' : 'Upload & Sync Live'}</span>
          </button>
        </div>
      </form>

      {/* Live Uploaded Materials Manager */}
      <div className="rounded-2xl bg-white/75 dark:bg-slate-900/65 border border-slate-200/90 dark:border-white/[0.1] p-5 sm:p-6 space-y-4 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0f172a] dark:text-slate-50">
              Live Uploaded Content ({filteredMaterials.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Search, inspect, or remove lectures &amp; notes across your catalog.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-3" />
              <input
                type="text"
                value={listSearchQuery}
                onChange={(e) => setListSearchQuery(e.target.value)}
                placeholder="Search title or link..."
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] text-xs font-medium text-[#0f172a] dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </div>

            <select
              value={listSubjectFilter}
              onChange={(e) => setListSubjectFilter(e.target.value)}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3 py-2 text-xs font-bold text-[#0f172a] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            >
              <option value="all">All Subjects</option>
              {subjects
                .filter((s) => !isSeparateScienceBranch(s.id) && !isSeparateLanguageCourseFolder(s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.code})
                  </option>
                ))}
            </select>

            <select
              value={listSubFolderFilter}
              onChange={(e) => setListSubFolderFilter(e.target.value)}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3 py-2 text-xs font-bold text-[#0f172a] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            >
              <option value="all">All Folders</option>
              {subFolders.map((sf) => (
                <option key={sf.id} value={sf.id}>
                  {sf.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {visibleMaterials.length === 0 ? (
          <div className="text-center py-10 text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-white/[0.12] rounded-xl">
            No matching materials found in this filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-200/80 dark:divide-white/[0.08] max-h-[460px] overflow-y-auto pr-1">
            {visibleMaterials.map((mat) => {
              const sfId = mat.subFolderId || 'lecture';
              const isVideo = mat.type === 'video' || sfId === 'lecture';
              const isPhoto = mat.type === 'photo' || sfId === 'photos';
              const subName = subjectLookup.get(mat.subjectId) || mat.subjectId;
              const folderName = subFolderLookup.get(sfId) || sfId;

              return (
                <div
                  key={mat.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                        isVideo
                          ? 'bg-sky-50 border-sky-200 text-sky-600 dark:bg-sky-500/15 dark:border-sky-400/30 dark:text-sky-400'
                          : isPhoto
                          ? 'bg-pink-50 border-pink-200 text-pink-600 dark:bg-pink-500/15 dark:border-pink-400/30 dark:text-pink-400'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-600 dark:bg-emerald-500/15 dark:border-emerald-400/30 dark:text-emerald-400'
                      }`}
                    >
                      {isVideo ? (
                        <PlayCircle className="w-4 h-4" />
                      ) : isPhoto ? (
                        <ImageIcon className="w-4 h-4" />
                      ) : (
                        <FileText className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0f172a] dark:text-slate-100 truncate">{mat.title}</p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{subName}</span>
                        <span>›</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 font-semibold text-[11px]">
                          {folderName}
                        </span>
                        {mat.categoryFolderId && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold text-[11px]">
                            {getLanguageCourseTrackMeta(mat.categoryFolderId)?.title || mat.categoryFolderId}
                          </span>
                        )}
                        {mat.chapter && (
                          <span className="truncate max-w-[200px]">• {mat.chapter}</span>
                        )}
                        {mat.pdfUrl && sfId === 'lecture' && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold text-[11px]">
                            <Film className="w-3 h-3" />+ Attached Notes
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {pendingDeleteId === mat.id ? (
                      <>
                        <button
                          type="button"
                          disabled={deletingId === mat.id}
                          onClick={() => handleConfirmDelete(mat.id)}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {deletingId === mat.id ? 'Removing...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === mat.id}
                          onClick={() => setPendingDeleteId(null)}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(mat.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white hover:bg-rose-50 dark:bg-white/[0.06] dark:hover:bg-rose-500/15 border border-slate-200 hover:border-rose-200 dark:border-white/[0.12] dark:hover:border-rose-400/35 text-slate-600 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-300 text-xs font-semibold transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {filteredMaterials.length > 60 && !showAllRows && (
          <div className="text-center pt-2">
            <button
              type="button"
              onClick={() => setShowAllRows(true)}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer transition"
            >
              Show All {filteredMaterials.length} Items
            </button>
          </div>
        )}
      </div>

      <AdminBulkJsonImportModal
        isOpen={isBulkModalOpen}
        onClose={() => setIsBulkModalOpen(false)}
        batchGroups={batchGroups}
        initialBatchKey={activeBatchGroup?.key || 'aarambh'}
        initialSubjectId={resolvedTargetSubjectId}
        onImportMaterials={async (items, destLabel) => {
          const res = await bulkCreateStudyMaterials(items);
          if (res.success) {
            const skippedMsg =
              res.skippedDuplicates && res.skippedDuplicates > 0
                ? ` (${res.skippedDuplicates} duplicate${res.skippedDuplicates === 1 ? '' : 's'} skipped)`
                : '';
            showToast(
              `Imported ${res.count} items into ${destLabel}${skippedMsg}.`,
              'success'
            );
          }
          return res;
        }}
      />
    </div>
  );
};
