import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  X,
  FileJson,
  Upload,
  Check,
  AlertCircle,
  PlayCircle,
  FileText,
  Sparkles,
  Layers,
  BookOpen,
  ChevronRight,
  Trash2
} from 'lucide-react';
import { StudyMaterial } from '../types';
import { useModalScrollLock } from '../utils/useModalScrollLock';
import {
  extractDriveFileId,
  extractYouTubeId,
  getYouTubeThumbnail,
  resolveMediaUrl,
  sanitizeInputUrl
} from '../utils/driveUtils';
import { isBlockedDummyUrl } from '../utils/materialFilter';
import {
  getLanguageCourseTrackMeta,
  getLanguageCourseTracksForSubject
} from '../utils/scienceConsolidation';

export interface BulkImportBatchGroup {
  key: string;
  label: string;
  dotColor: string;
  accentActive: string;
  items: Array<{
    id: string;
    cleanTitle: string;
    batchKey: string;
    batchLabel: string;
  }>;
}

interface ParsedLectureRow {
  index: number;
  title: string;
  videoUrl: string;
  noteUrl: string;
  topic: string;
  thumbnailUrl: string;
}

interface AdminBulkJsonImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  batchGroups: BulkImportBatchGroup[];
  initialBatchKey: string;
  initialSubjectId: string;
  onImportMaterials: (
    items: Array<Omit<StudyMaterial, 'id' | 'createdAt'>>,
    destinationLabel: string
  ) => Promise<{ success: boolean; count: number; syncedCloud: boolean }>;
}

const TEMPLATE_BULK_JSON = `[
  {
    "title": "Lecture 1: Chapter Title",
    "videoUrl": "PASTE_REAL_VIDEO_URL_HERE",
    "noteUrl": "PASTE_REAL_PDF_URL_HERE",
    "topic": "Chapter 1"
  }
]`;

function stripJsonCodeFences(raw: string): string {
  const trimmed = (raw || '').trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch?.[1] ? fenceMatch[1].trim() : trimmed;
}

function autoThumbFromUrl(url: string): string {
  if (!url) return '';
  if (/\.(jpg|jpeg|png|webp|gif|avif)(?:$|[?#])/i.test(url)) return url;
  const ytThumb = getYouTubeThumbnail(url, 'hq');
  if (ytThumb) return ytThumb;
  const driveId = extractDriveFileId(url);
  if (driveId) return `https://drive.google.com/thumbnail?id=${driveId}&sz=w800`;
  return '';
}

function parseLectureJsonInput(raw: string): {
  rows: ParsedLectureRow[];
  errors: string[];
} {
  const cleaned = stripJsonCodeFences(raw);
  if (!cleaned) {
    return { rows: [], errors: [] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err: any) {
    return {
      rows: [],
      errors: [`Invalid JSON syntax: ${err?.message || 'Please check commas, quotes, and brackets.'}`]
    };
  }

  const rawArray = Array.isArray(parsed)
    ? parsed
    : parsed &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as { lectures?: unknown }).lectures)
    ? (parsed as { lectures: unknown[] }).lectures
    : parsed &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as { items?: unknown }).items)
    ? (parsed as { items: unknown[] }).items
    : null;

  if (!rawArray) {
    return {
      rows: [],
      errors: ['Expected a JSON array of lecture objects (e.g., [ { "title": "...", "videoUrl": "...", "noteUrl": "...", "topic": "..." } ]).']
    };
  }

  if (rawArray.length === 0) {
    return {
      rows: [],
      errors: ['The JSON array is empty. Add at least one lecture item.']
    };
  }

  if (rawArray.length > 500) {
    return {
      rows: [],
      errors: ['Please import up to 500 lectures per batch for optimal cloud sync performance.']
    };
  }

  const rows: ParsedLectureRow[] = [];
  const errors: string[] = [];

  rawArray.forEach((entry, idx) => {
    const itemNum = idx + 1;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`Item #${itemNum}: must be a JSON object.`);
      return;
    }

    const rec = entry as Record<string, unknown>;
    const rawTitle = typeof rec.title === 'string' ? rec.title.trim() : '';
    const rawVideo = typeof rec.videoUrl === 'string' ? rec.videoUrl.trim() : '';
    const rawNote = typeof rec.noteUrl === 'string' ? rec.noteUrl.trim() : '';
    const rawTopic = typeof rec.topic === 'string' ? rec.topic.trim() : '';
    const rawThumb = typeof rec.thumbnailUrl === 'string' ? rec.thumbnailUrl.trim() : '';

    if (!rawTitle) {
      errors.push(`Item #${itemNum}: missing required "title".`);
      return;
    }

    const safeVideoUrl = rawVideo ? sanitizeInputUrl(rawVideo) : '';
    const safeNoteUrl = rawNote ? sanitizeInputUrl(rawNote) : '';
    const safeThumbUrl = rawThumb ? sanitizeInputUrl(rawThumb) : '';

    if (rawVideo && (!safeVideoUrl || isBlockedDummyUrl(rawVideo))) {
      errors.push(`Item #${itemNum} ("${rawTitle}"): invalid, placeholder, or dummy "videoUrl". Replace with a real link.`);
      return;
    }
    if (rawNote && (!safeNoteUrl || isBlockedDummyUrl(rawNote))) {
      errors.push(`Item #${itemNum} ("${rawTitle}"): invalid, placeholder, or dummy "noteUrl". Replace with a real link.`);
      return;
    }
    if (!safeVideoUrl && !safeNoteUrl) {
      errors.push(`Item #${itemNum} ("${rawTitle}"): provide at least "videoUrl" or "noteUrl".`);
      return;
    }

    rows.push({
      index: itemNum,
      title: rawTitle.slice(0, 180),
      videoUrl: safeVideoUrl,
      noteUrl: safeNoteUrl,
      topic: rawTopic.slice(0, 140),
      thumbnailUrl: safeThumbUrl
    });
  });

  return { rows, errors };
}

export const AdminBulkJsonImportModal: React.FC<AdminBulkJsonImportModalProps> = ({
  isOpen,
  onClose,
  batchGroups,
  initialBatchKey,
  initialSubjectId,
  onImportMaterials
}) => {
  const [selectedBatchKey, setSelectedBatchKey] = useState(initialBatchKey);
  const [selectedSubjectId, setSelectedSubjectId] = useState(initialSubjectId);
  const [selectedCourseTrackId, setSelectedCourseTrackId] = useState('');
  const [jsonInput, setJsonInput] = useState('');
  const [alsoCreateNotesCards, setAlsoCreateNotesCards] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useModalScrollLock(isOpen);

  // Sync destination when modal opens with fresh admin selection
  React.useEffect(() => {
    if (isOpen) {
      setSelectedBatchKey(initialBatchKey);
      setSelectedSubjectId(initialSubjectId);
    }
  }, [isOpen, initialBatchKey, initialSubjectId]);

  const activeBatchGroup = useMemo(
    () => batchGroups.find((g) => g.key === selectedBatchKey) || batchGroups[0],
    [batchGroups, selectedBatchKey]
  );

  const activeSubjects = activeBatchGroup?.items || [];
  const selectedSubjectMeta = useMemo(
    () =>
      activeSubjects.find((s) => s.id === selectedSubjectId) ||
      activeSubjects[0] ||
      null,
    [activeSubjects, selectedSubjectId]
  );

  const courseTracks = useMemo(
    () =>
      selectedSubjectMeta
        ? getLanguageCourseTracksForSubject(selectedSubjectMeta.id)
        : [],
    [selectedSubjectMeta]
  );

  React.useEffect(() => {
    if (courseTracks.length === 0) {
      setSelectedCourseTrackId('');
    } else if (!courseTracks.some((t) => t.id === selectedCourseTrackId)) {
      setSelectedCourseTrackId(courseTracks[0].id);
    }
  }, [courseTracks, selectedCourseTrackId]);

  const { rows: parsedRows, errors: parseErrors } = useMemo(
    () => parseLectureJsonInput(jsonInput),
    [jsonInput]
  );

  const summary = useMemo(() => {
    let lecturesCount = 0;
    let notesCount = 0;
    for (const row of parsedRows) {
      if (row.videoUrl) {
        lecturesCount += 1;
        if (row.noteUrl && alsoCreateNotesCards) {
          notesCount += 1;
        }
      } else if (row.noteUrl) {
        notesCount += 1;
      }
    }
    return {
      lecturesCount,
      notesCount,
      totalMaterials: lecturesCount + notesCount
    };
  }, [parsedRows, alsoCreateNotesCards]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSelectBatch = (batchKey: string) => {
    setSelectedBatchKey(batchKey);
    const group = batchGroups.find((g) => g.key === batchKey);
    if (group && group.items.length > 0) {
      if (!group.items.some((s) => s.id === selectedSubjectId)) {
        setSelectedSubjectId(group.items[0].id);
      }
    }
  };

  const handleJsonFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = typeof ev.target?.result === 'string' ? ev.target.result : '';
      if (text) setJsonInput(text);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleRunBulkImport = async () => {
    if (!selectedSubjectMeta || parsedRows.length === 0 || parseErrors.length > 0 || isImporting) {
      return;
    }

    setIsImporting(true);
    try {
      const targetSubjectId = selectedSubjectMeta.id;
      const resolvedTrackId =
        courseTracks.length > 0
          ? selectedCourseTrackId || courseTracks[0].id
          : undefined;
      const materialsToCreate: Array<Omit<StudyMaterial, 'id' | 'createdAt'>> = [];

      for (const row of parsedRows) {
        if (row.videoUrl) {
          const resolved = resolveMediaUrl(row.videoUrl);
          const isYouTube = Boolean(resolved.type === 'youtube' || extractYouTubeId(row.videoUrl));
          const thumb = row.thumbnailUrl || autoThumbFromUrl(row.videoUrl) || undefined;

          materialsToCreate.push({
            title: row.title,
            subjectId: targetSubjectId,
            categoryFolderId: resolvedTrackId,
            subFolderId: 'lecture',
            driveUrl: row.videoUrl,
            pdfUrl: row.noteUrl || undefined,
            thumbnailUrl: thumb,
            type: 'video',
            chapter: row.topic || '',
            description: row.topic ? `Topic: ${row.topic}` : undefined,
            size: isYouTube
              ? 'YouTube Video'
              : resolved.type === 'hls'
              ? 'HLS Stream'
              : resolved.type === 'embed'
              ? resolved.providerLabel || 'Embedded Media'
              : 'HD Video'
          });
        }

        if (row.noteUrl && (!row.videoUrl || alsoCreateNotesCards)) {
          const resolvedNote = resolveMediaUrl(row.noteUrl);
          materialsToCreate.push({
            title: row.videoUrl ? `${row.title} — Notes` : row.title,
            subjectId: targetSubjectId,
            categoryFolderId: resolvedTrackId,
            subFolderId: 'notes',
            driveUrl: row.noteUrl,
            pdfUrl: row.noteUrl,
            type: 'notes',
            chapter: row.topic || '',
            description: row.topic ? `Topic: ${row.topic}` : undefined,
            size: resolvedNote.providerLabel || 'PDF'
          });
        }
      }

      const trackMeta = resolvedTrackId ? getLanguageCourseTrackMeta(resolvedTrackId) : null;
      const destLabel = `${selectedSubjectMeta.batchLabel} › ${selectedSubjectMeta.cleanTitle}${trackMeta ? ` › ${trackMeta.title}` : ''}`;
      const res = await onImportMaterials(materialsToCreate, destLabel);
      if (res.success) {
        setJsonInput('');
        onClose();
      }
    } finally {
      setIsImporting(false);
    }
  };

  return createPortal(
    <div
      data-modal-root="true"
      data-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isImporting) onClose();
      }}
      className="fixed inset-0 z-[2147483647] flex items-center justify-center p-3 sm:p-5 overflow-hidden overscroll-none"
    >
      <div aria-hidden="true" className="liquid-glass-backdrop animate-backdropFade" />

      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        data-modal-card="true"
        className="relative z-10 w-full max-w-3xl max-h-[92vh] flex flex-col rounded-[26px] liquid-glass-modal text-[#14171F] dark:text-[#F2F4F8] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-black/[0.07] dark:border-white/[0.08] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-violet-500/25 shrink-0">
              <FileJson className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight truncate">
                Bulk JSON Import
              </h2>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] truncate">
                Paste a JSON array of lectures (title, videoUrl, noteUrl, topic) to add all items at once.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isImporting}
            onClick={onClose}
            aria-label="Close Bulk JSON Import"
            className="no-liquid w-9 h-9 rounded-full flex items-center justify-center bg-black/[0.05] dark:bg-white/[0.07] hover:bg-black/[0.1] dark:hover:bg-white/[0.14] text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white transition cursor-pointer shrink-0 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {/* Destination Picker */}
          <div className="rounded-[20px] liquid-acrylic-tile p-4 space-y-3.5 border border-black/[0.06] dark:border-white/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold">
                <Layers className="w-4 h-4 text-sky-500" />
                <span>Target Batch &amp; Subject</span>
              </div>
              {selectedSubjectMeta && (
                <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/30 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  <span>{selectedSubjectMeta.batchLabel}</span>
                  <ChevronRight className="w-3 h-3 opacity-60" />
                  <span>{selectedSubjectMeta.cleanTitle}</span>
                  {courseTracks.length > 0 && selectedCourseTrackId && (
                    <>
                      <ChevronRight className="w-3 h-3 opacity-60" />
                      <span>{getLanguageCourseTrackMeta(selectedCourseTrackId)?.title || selectedCourseTrackId}</span>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className={`grid grid-cols-1 ${courseTracks.length > 0 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3`}>
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-[#5A6275] dark:text-[#9AA3B8] flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-sky-500" />
                  <span>Batch / Section</span>
                </label>
                <select
                  value={selectedBatchKey}
                  onChange={(e) => handleSelectBatch(e.target.value)}
                  disabled={isImporting}
                  className="w-full rounded-xl liquid-acrylic-input px-3.5 py-2.5 text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] focus:ring-2 focus:ring-violet-500/40 focus:outline-none cursor-pointer"
                >
                  {batchGroups.map((group) => (
                    <option
                      key={group.key}
                      value={group.key}
                      className="bg-white dark:bg-[#11131A] text-[#14171F] dark:text-[#F2F4F8]"
                    >
                      {group.label} ({group.items.length})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-[#5A6275] dark:text-[#9AA3B8] flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Subject</span>
                </label>
                <select
                  value={selectedSubjectMeta?.id || ''}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  disabled={isImporting}
                  className="w-full rounded-xl liquid-acrylic-input px-3.5 py-2.5 text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] focus:ring-2 focus:ring-violet-500/40 focus:outline-none cursor-pointer"
                >
                  {activeSubjects.map((sub) => (
                    <option
                      key={sub.id}
                      value={sub.id}
                      className="bg-white dark:bg-[#11131A] text-[#14171F] dark:text-[#F2F4F8]"
                    >
                      {sub.cleanTitle}
                    </option>
                  ))}
                </select>
              </div>

              {courseTracks.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-[#5A6275] dark:text-[#9AA3B8] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                    <span>Course Division</span>
                  </label>
                  <select
                    value={selectedCourseTrackId}
                    onChange={(e) => setSelectedCourseTrackId(e.target.value)}
                    disabled={isImporting}
                    className="w-full rounded-xl liquid-acrylic-input px-3.5 py-2.5 text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] focus:ring-2 focus:ring-violet-500/40 focus:outline-none cursor-pointer"
                  >
                    {courseTracks.map((track) => (
                      <option
                        key={track.id}
                        value={track.id}
                        className="bg-white dark:bg-[#11131A] text-[#14171F] dark:text-[#F2F4F8]"
                      >
                        {track.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* JSON Paste Area */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-extrabold flex items-center gap-1.5">
                <FileJson className="w-4 h-4 text-violet-500" />
                <span>Lectures JSON Array</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleJsonFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => fileInputRef.current?.click()}
                  className="no-liquid inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.1] border border-black/[0.08] dark:border-white/[0.1] text-[11px] font-bold cursor-pointer transition"
                >
                  <Upload className="w-3 h-3" />
                  <span>Load .json File</span>
                </button>
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => setJsonInput(TEMPLATE_BULK_JSON)}
                  className="no-liquid inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-500/12 hover:bg-violet-500/20 border border-violet-500/35 text-[11px] font-bold text-violet-700 dark:text-violet-300 cursor-pointer transition"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Insert Template</span>
                </button>
                {jsonInput.trim() && (
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={() => setJsonInput('')}
                    className="no-liquid inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-[11px] font-bold text-rose-600 dark:text-rose-400 cursor-pointer transition"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            </div>

            <textarea
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              disabled={isImporting}
              rows={9}
              spellCheck={false}
              placeholder={`[\n  {\n    "title": "Lecture 1: Electrostatics",\n    "videoUrl": "https://drive.google.com/file/d/.../view",\n    "noteUrl": "https://drive.google.com/file/d/.../view",\n    "topic": "Chapter 1 - Electric Charges"\n  }\n]`}
              className="w-full rounded-[18px] liquid-acrylic-input p-3.5 text-xs font-mono leading-relaxed text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275]/75 dark:placeholder-[#9AA3B8]/60 focus:ring-2 focus:ring-violet-500/40 focus:outline-none resize-y min-h-[170px]"
            />

            <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={alsoCreateNotesCards}
                onChange={(e) => setAlsoCreateNotesCards(e.target.checked)}
                disabled={isImporting}
                className="w-4 h-4 rounded accent-violet-600 cursor-pointer"
              />
              <span className="text-xs font-semibold text-[#5A6275] dark:text-[#9AA3B8]">
                Also add each <code className="font-mono text-[11px] font-bold text-[#14171F] dark:text-[#F2F4F8]">noteUrl</code> as a downloadable card in the subject&apos;s <strong className="text-[#14171F] dark:text-[#F2F4F8]">Notes</strong> folder
              </span>
            </label>
          </div>

          {/* Validation Errors */}
          {parseErrors.length > 0 && (
            <div className="rounded-[16px] bg-rose-500/10 border border-rose-500/35 p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-extrabold text-rose-600 dark:text-rose-400">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  {parseErrors.length === 1
                    ? 'Please fix this issue before importing:'
                    : `Please fix ${parseErrors.length} issues before importing:`}
                </span>
              </div>
              <ul className="space-y-1 pl-6 list-disc text-[11px] font-medium text-rose-700 dark:text-rose-300 max-h-28 overflow-y-auto">
                {parseErrors.slice(0, 8).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
                {parseErrors.length > 8 && (
                  <li>…and {parseErrors.length - 8} more issues.</li>
                )}
              </ul>
            </div>
          )}

          {/* Live Parsed Preview */}
          {parsedRows.length > 0 && parseErrors.length === 0 && (
            <div className="rounded-[18px] liquid-acrylic-tile border border-emerald-500/30 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>
                    Ready to import {summary.totalMaterials}{' '}
                    {summary.totalMaterials === 1 ? 'item' : 'items'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px] font-bold">
                  {summary.lecturesCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300">
                      <PlayCircle className="w-3 h-3" />
                      {summary.lecturesCount} {summary.lecturesCount === 1 ? 'Lecture' : 'Lectures'}
                    </span>
                  )}
                  {summary.notesCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300">
                      <FileText className="w-3 h-3" />
                      {summary.notesCount} {summary.notesCount === 1 ? 'Note' : 'Notes'}
                    </span>
                  )}
                </div>
              </div>

              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.07] max-h-48 overflow-y-auto pr-1">
                {parsedRows.map((row) => (
                  <div
                    key={row.index}
                    className="py-2 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">
                        <span className="text-[#5A6275] dark:text-[#9AA3B8] font-mono mr-1.5">
                          #{row.index}
                        </span>
                        {row.title}
                      </p>
                      {row.topic && (
                        <p className="text-[11px] text-[#5A6275] dark:text-[#9AA3B8] truncate mt-0.5">
                          Topic: {row.topic}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {row.videoUrl && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/12 text-[10px] font-extrabold text-sky-700 dark:text-sky-300">
                          <PlayCircle className="w-3 h-3" />
                          Video
                        </span>
                      )}
                      {row.noteUrl && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/12 text-[10px] font-extrabold text-amber-700 dark:text-amber-300">
                          <FileText className="w-3 h-3" />
                          Note
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 sm:px-6 py-4 border-t border-black/[0.07] dark:border-white/[0.08] shrink-0">
          <button
            type="button"
            disabled={isImporting}
            onClick={onClose}
            className="no-liquid px-4 py-2.5 rounded-full bg-black/[0.05] dark:bg-white/[0.07] hover:bg-black/[0.1] dark:hover:bg-white/[0.12] text-xs font-bold text-[#5A6275] dark:text-[#CBD5E1] cursor-pointer transition disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={
              isImporting ||
              !selectedSubjectMeta ||
              parsedRows.length === 0 ||
              parseErrors.length > 0
            }
            onClick={handleRunBulkImport}
            className="liquid-btn inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-violet-600 via-indigo-600 to-sky-500 text-white text-xs sm:text-sm font-extrabold shadow-lg shadow-violet-500/25 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed min-h-[42px]"
          >
            <Upload className="w-4 h-4" />
            <span>
              {isImporting
                ? `Importing ${summary.totalMaterials} Items...`
                : summary.totalMaterials > 0
                ? `Import All (${summary.totalMaterials}) to Batch`
                : 'Import All to Batch'}
            </span>
          </button>
        </div>
      </motion.div>
    </div>,
    document.body
  );
};
