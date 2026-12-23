import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  FolderOpen,
  Layers,
  Link2,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Wand2,
  Zap
} from 'lucide-react';
import type { MaterialType, StudyMaterial } from '../types';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  extractYouTubeId,
  getYouTubeThumbnail,
  isDirectDocumentFileUrl,
  isDirectImageFileUrl,
  isDirectVideoFileUrl,
  isWebLinkResource,
  resolveMediaUrl
} from '../utils/driveUtils';
import { isBlockedDummyUrl } from '../utils/materialFilter';
import { fetchApiWithFallback } from '../utils/liveVoiceClient';
import {
  detectExplicitLanguageCourseTrack,
  getLanguageCourseTrackMeta,
  getLanguageCourseTracksForSubject
} from '../utils/scienceConsolidation';

export interface AiNotepadTargetOption {
  id: string;
  batchKey: string;
  batchLabel: string;
  cleanTitle: string;
  allowedSubFolders?: string[];
}

export interface AiNotepadSubFolderOption {
  id: string;
  title: string;
}

interface ParsedApiRow {
  rowNumber: number;
  title: string;
  url: string;
  noteUrl?: string;
  batchKey: string;
  batchLabel: string;
  subjectId: string;
  subjectLabel: string;
  categoryFolderId?: string;
  subFolderId: string;
  subFolderLabel: string;
  topic: string;
  mediaKind: MaterialType;
  confidence: number;
  aiReason: string;
}

interface ParseApiResponse {
  ok: boolean;
  model?: string;
  detectedSummary?: string;
  rows?: ParsedApiRow[];
  skippedLinesCount?: number;
  error?: string;
  message?: string;
}

type QueueRowStatus = 'queued' | 'uploading' | 'uploaded' | 'failed';

interface NotepadQueueRow extends ParsedApiRow {
  uid: string;
  status: QueueRowStatus;
  errorMessage?: string;
  durationMs?: number;
  pairedNoteUploaded?: boolean;
}

interface AdminAiNotepadUploaderProps {
  targets: AiNotepadTargetOption[];
  subFolders: AiNotepadSubFolderOption[];
  defaultSubjectId: string;
  defaultSubFolderId: string;
  onUploadSingleMaterial: (mat: Omit<StudyMaterial, 'id' | 'createdAt'>) => Promise<void>;
  showToast: (message: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
}

const NOTEPAD_DRAFT_STORAGE_KEY = 'study_alpha_ai_notepad_draft_v1';

const FORMAT_GUIDE_TEMPLATE = `# Format Example — Paste only YOUR real links below before scanning:
# Batch: Aarambh | Subject: Hindi | Format: Lecture
1. Surdas ke Pad - Lecture 01 | PASTE_YOUR_VIDEO_URL_HERE | Note: PASTE_YOUR_PDF_URL_HERE

# Batch: Udaan | Subject: Science | Format: Notes
2. Chapter 1 Revision Notes | PASTE_YOUR_PDF_URL_HERE`;

function inferMaterialType(
  subFolderId: string,
  url: string,
  aiHint?: ParsedApiRow['mediaKind']
): MaterialType {
  const sub = (subFolderId || '').toLowerCase();
  const lowerUrl = (url || '').toLowerCase();
  if (sub === 'photos' || aiHint === 'photo' || isDirectImageFileUrl(lowerUrl)) {
    return 'photo';
  }
  if (
    sub === 'lecture' ||
    aiHint === 'video' ||
    isDirectVideoFileUrl(lowerUrl) ||
    /(youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|dai\.ly|loom\.com|\.m3u8|\.mp4|\.webm|\.mkv)/i.test(lowerUrl)
  ) {
    return 'video';
  }
  if (sub === 'online_mcq' || aiHint === 'link') {
    if (isDirectDocumentFileUrl(lowerUrl)) {
      return 'pdf';
    }
    return 'link';
  }
  if (['dpp', 'test', 'qna', 'sample_papers'].includes(sub) || aiHint === 'questions') {
    if (isWebLinkResource(lowerUrl)) {
      return 'link';
    }
    return 'questions';
  }
  if (aiHint === 'pdf' || isDirectDocumentFileUrl(lowerUrl)) {
    return sub === 'notes' || sub === 'module' || sub === 'acp' ? 'notes' : 'pdf';
  }
  if (isWebLinkResource(lowerUrl)) {
    return 'link';
  }
  return 'notes';
}

function buildFinalTitle(title: string, topic: string): string {
  const cleanTitle = title.trim();
  const cleanTopic = topic.trim();
  if (!cleanTopic) return cleanTitle;
  if (cleanTitle.toLowerCase().includes(cleanTopic.toLowerCase())) {
    return cleanTitle;
  }
  return `${cleanTopic} - ${cleanTitle}`;
}

export const AdminAiNotepadUploader: React.FC<AdminAiNotepadUploaderProps> = ({
  targets,
  subFolders,
  defaultSubjectId,
  defaultSubFolderId,
  onUploadSingleMaterial,
  showToast,
  soundEnabled,
  hapticsEnabled
}) => {
  const [notepadText, setNotepadText] = useState<string>(() => {
    try {
      return localStorage.getItem(NOTEPAD_DRAFT_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [loadedFileName, setLoadedFileName] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [autoUploadOnAnalyze, setAutoUploadOnAnalyze] = useState(false);
  const [autoAnalyzeOnFileUpload, setAutoAnalyzeOnFileUpload] = useState(false);
  const [includePairedNotes, setIncludePairedNotes] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisSummary, setAnalysisSummary] = useState<string | null>(null);
  const [analysisModel, setAnalysisModel] = useState<string | null>(null);
  const [skippedLinesCount, setSkippedLinesCount] = useState(0);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [queue, setQueue] = useState<NotepadQueueRow[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [activeUploadingUid, setActiveUploadingUid] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const queueRef = useRef<NotepadQueueRow[]>([]);
  const isRunningRef = useRef(false);
  const pausedRef = useRef(false);
  const stoppedRef = useRef(false);
  const activeRowElementRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    try {
      localStorage.setItem(NOTEPAD_DRAFT_STORAGE_KEY, notepadText);
    } catch {
      // Ignore storage quota errors
    }
  }, [notepadText]);

  useEffect(() => {
    if (activeUploadingUid && activeRowElementRef.current) {
      activeRowElementRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest'
      });
    }
  }, [activeUploadingUid]);

  // Cleanup refs on unmount so background loops halt safely
  useEffect(() => {
    return () => {
      stoppedRef.current = true;
      pausedRef.current = false;
      isRunningRef.current = false;
    };
  }, []);

  const targetById = useMemo(() => {
    const map = new Map<string, AiNotepadTargetOption>();
    for (const t of targets) {
      map.set(t.id, t);
    }
    return map;
  }, [targets]);

  const subFolderById = useMemo(() => {
    const map = new Map<string, AiNotepadSubFolderOption>();
    for (const sf of subFolders) {
      map.set(sf.id, sf);
    }
    return map;
  }, [subFolders]);

  const groupedTargets = useMemo(() => {
    const map = new Map<string, { batchLabel: string; items: AiNotepadTargetOption[] }>();
    for (const t of targets) {
      const key = t.batchLabel || 'Other Folders';
      if (!map.has(key)) {
        map.set(key, { batchLabel: key, items: [] });
      }
      map.get(key)!.items.push(t);
    }
    return Array.from(map.values());
  }, [targets]);

  const notepadMetrics = useMemo(() => {
    const lines = notepadText ? notepadText.split(/\r?\n/) : [];
    const nonEmptyLines = lines.filter((line) => line.trim().length > 0).length;
    const urlMatches = notepadText.match(/https?:\/\/[^\s"'<>|]+/gi) || [];
    return {
      totalLines: lines.length,
      nonEmptyLines,
      urlCount: urlMatches.length,
      charCount: notepadText.length
    };
  }, [notepadText]);

  const queueStats = useMemo(() => {
    let queued = 0;
    let uploading = 0;
    let uploaded = 0;
    let failed = 0;
    for (const row of queue) {
      if (row.status === 'queued') queued += 1;
      else if (row.status === 'uploading') uploading += 1;
      else if (row.status === 'uploaded') uploaded += 1;
      else if (row.status === 'failed') failed += 1;
    }
    const total = queue.length;
    const completed = uploaded + failed;
    const progressPercent = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, queued, uploading, uploaded, failed, completed, progressPercent };
  }, [queue]);

  const activeUploadingRow = useMemo(
    () => queue.find((r) => r.uid === activeUploadingUid) || null,
    [queue, activeUploadingUid]
  );

  const updateRowInQueue = (uid: string, updater: (row: NotepadQueueRow) => NotepadQueueRow) => {
    setQueue((prev) => {
      const next = prev.map((row) => (row.uid === uid ? updater(row) : row));
      queueRef.current = next;
      return next;
    });
  };

  const runRealtimeUploadLoop = async (initialRows?: NotepadQueueRow[]) => {
    if (isRunningRef.current) return;

    const workingSnapshot = initialRows ?? queueRef.current;
    const hasPending = workingSnapshot.some((r) => r.status === 'queued');
    if (!hasPending) {
      showToast('No queued rows left to upload.', 'info');
      return;
    }

    isRunningRef.current = true;
    pausedRef.current = false;
    stoppedRef.current = false;
    setIsUploading(true);
    setIsPaused(false);
    setErrorBanner(null);

    let sessionUploaded = 0;
    let sessionFailed = 0;
    let sessionPairedNotes = 0;

    try {
      while (!stoppedRef.current && !pausedRef.current) {
        const nextRow = queueRef.current.find((r) => r.status === 'queued');
        if (!nextRow) break;

        setActiveUploadingUid(nextRow.uid);
        updateRowInQueue(nextRow.uid, (row) => ({
          ...row,
          status: 'uploading',
          errorMessage: undefined
        }));

        const startedAt = performance.now();
        try {
          const finalTitle = nextRow.title.trim();
          const materialType = inferMaterialType(
            nextRow.subFolderId,
            nextRow.url,
            nextRow.mediaKind
          );
          const resolvedPrimary = resolveMediaUrl(nextRow.url);
          const ytId = extractYouTubeId(nextRow.url);
          const isYouTube = Boolean(resolvedPrimary.type === 'youtube' || ytId);
          const autoThumb = (ytId ? getYouTubeThumbnail(ytId) : undefined) || undefined;

          await onUploadSingleMaterial({
            subjectId: nextRow.subjectId,
            categoryFolderId: nextRow.categoryFolderId || undefined,
            subFolderId: nextRow.subFolderId,
            title: finalTitle,
            driveUrl: nextRow.url,
            pdfUrl:
              materialType === 'video'
                ? nextRow.noteUrl || undefined
                : materialType === 'link'
                ? undefined
                : nextRow.url,
            thumbnailUrl: autoThumb,
            type: materialType,
            chapter: nextRow.topic || '',
            description: nextRow.topic ? `Topic: ${nextRow.topic}` : undefined,
            size:
              materialType === 'video'
                ? isYouTube
                  ? 'YouTube Video'
                  : resolvedPrimary.type === 'hls'
                  ? 'HLS Stream'
                  : resolvedPrimary.providerLabel || 'HD Video'
                : materialType === 'photo'
                ? 'Photo'
                : materialType === 'link'
                ? resolvedPrimary.providerLabel || 'MCQ Link'
                : resolvedPrimary.providerLabel || 'PDF'
          });

          let pairedUploaded = false;
          if (
            includePairedNotes &&
            nextRow.noteUrl &&
            nextRow.subFolderId !== 'notes'
          ) {
            const target = targetById.get(nextRow.subjectId);
            const allowsNotes =
              !target?.allowedSubFolders ||
              target.allowedSubFolders.length === 0 ||
              target.allowedSubFolders.includes('notes');
            if (allowsNotes) {
              const resolvedNote = resolveMediaUrl(nextRow.noteUrl);
              await onUploadSingleMaterial({
                subjectId: nextRow.subjectId,
                categoryFolderId: nextRow.categoryFolderId || undefined,
                subFolderId: 'notes',
                title: `${finalTitle} — Notes`,
                driveUrl: nextRow.noteUrl,
                pdfUrl: nextRow.noteUrl,
                type: 'notes',
                chapter: nextRow.topic || '',
                description: nextRow.topic ? `Topic: ${nextRow.topic}` : undefined,
                size: resolvedNote.providerLabel || 'PDF'
              });
              pairedUploaded = true;
              sessionPairedNotes += 1;
            }
          }

          const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
          updateRowInQueue(nextRow.uid, (row) => ({
            ...row,
            status: 'uploaded',
            durationMs,
            pairedNoteUploaded: pairedUploaded,
            errorMessage: undefined
          }));
          sessionUploaded += 1;
          triggerHaptic('light', hapticsEnabled);
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Failed to save this row to live database.';
          updateRowInQueue(nextRow.uid, (row) => ({
            ...row,
            status: 'failed',
            errorMessage: message
          }));
          sessionFailed += 1;
        }

        // Smooth visual cadence so each row streams live cleanly one by one
        if (!stoppedRef.current && !pausedRef.current) {
          await new Promise((resolve) => setTimeout(resolve, 110));
        }
      }
    } finally {
      isRunningRef.current = false;
      setIsUploading(false);
      setActiveUploadingUid(null);

      if (pausedRef.current) {
        setIsPaused(true);
        showToast(
          `Paused after ${sessionUploaded} live upload${sessionUploaded === 1 ? '' : 's'}. Click Resume anytime.`,
          'info'
        );
      } else if (stoppedRef.current) {
        setIsPaused(false);
        showToast(
          `Stopped live queue (${sessionUploaded} uploaded so far).`,
          'info'
        );
      } else if (sessionUploaded > 0 || sessionFailed > 0) {
        if (sessionFailed === 0) {
          playSound('success', soundEnabled);
          triggerHaptic('medium', hapticsEnabled);
          const notesSuffix =
            sessionPairedNotes > 0
              ? ` + ${sessionPairedNotes} paired note${sessionPairedNotes === 1 ? '' : 's'}`
              : '';
          showToast(
            `Uploaded ${sessionUploaded} row${sessionUploaded === 1 ? '' : 's'}${notesSuffix} live to all devices!`,
            'success'
          );
        } else {
          showToast(
            `Finished: ${sessionUploaded} uploaded live, ${sessionFailed} failed (you can retry failed rows).`,
            'error'
          );
        }
      }
    }
  };

  const handleAnalyzeNotepad = async (
    rawTextOverride?: string,
    shouldAutoUpload?: boolean
  ) => {
    const sourceText = (rawTextOverride ?? notepadText).trim();
    if (!sourceText) {
      setErrorBanner('Write or paste notes in the notepad, or upload a .txt file first.');
      return;
    }
    if (isUploading || isRunningRef.current) {
      showToast('Please pause or stop the active upload queue before running a new AI scan.', 'info');
      return;
    }

    setIsAnalyzing(true);
    setErrorBanner(null);
    setAnalysisSummary(null);
    playSound('pop', soundEnabled);

    let parseTimer: number | null = null;
    try {
      const controller = new AbortController();
      parseTimer = window.setTimeout(() => controller.abort(), 26000);
      const response = await fetchApiWithFallback('/api/ai/parse-notepad', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          text: sourceText,
          targets: targets.map((t) => ({
            id: t.id,
            batchKey: t.batchKey,
            batchLabel: t.batchLabel,
            cleanTitle: t.cleanTitle
          })),
          subFolders: subFolders.map((sf) => ({
            id: sf.id,
            title: sf.title
          })),
          defaultSubjectId,
          defaultSubFolderId
        })
      }, { perOriginTimeoutMs: 12000 });
      window.clearTimeout(parseTimer);
      parseTimer = null;

      const payload = (await response.json().catch(() => ({}))) as ParseApiResponse;
      if (!response.ok || !payload.ok) {
        throw new Error(
          payload.message || `AI notepad analysis failed (HTTP ${response.status}).`
        );
      }

      const rawRows = Array.isArray(payload.rows) ? payload.rows : [];
      const parsedRows = rawRows.filter((row) => {
        if (!row?.url || isBlockedDummyUrl(row.url)) return false;
        if (row.noteUrl && isBlockedDummyUrl(row.noteUrl)) return false;
        // Verify URL string or YouTube/Drive ID actually originated from the admin's input text
        const lowerSource = sourceText.toLowerCase();
        const rawUrlLow = row.url.toLowerCase();
        const ytId = extractYouTubeId(row.url)?.toLowerCase();
        return lowerSource.includes(rawUrlLow) || (ytId ? lowerSource.includes(ytId) : false) || lowerSource.includes(rawUrlLow.replace(/^https?:\/\/(www\.)?/, ''));
      });
      setAnalysisModel(payload.model || 'gemini-3.1-flash-lite');
      setAnalysisSummary(
        payload.detectedSummary ||
          `Prepared ${parsedRows.length} verified upload row${parsedRows.length === 1 ? '' : 's'}.`
      );
      setSkippedLinesCount((payload.skippedLinesCount || 0) + Math.max(0, rawRows.length - parsedRows.length));

      if (parsedRows.length === 0) {
        setQueue([]);
        queueRef.current = [];
        setErrorBanner(
          'No valid real http:// or https:// URLs from your notepad matched. Paste your own real links (never sample placeholders) and analyze again.'
        );
        return;
      }

      const batchStamp = Date.now();
      const hydratedQueue: NotepadQueueRow[] = parsedRows.map((row, idx) => {
        const tracks = getLanguageCourseTracksForSubject(row.subjectId);
        let categoryFolderId = row.categoryFolderId;
        if (tracks.length > 0) {
          const detected = detectExplicitLanguageCourseTrack(
            `${row.subjectLabel || ''} ${row.title || ''} ${row.topic || ''} ${row.aiReason || ''}`
          );
          if (detected && tracks.some((t) => t.id === detected)) {
            categoryFolderId = detected;
          } else if (!categoryFolderId || !tracks.some((t) => t.id === categoryFolderId)) {
            categoryFolderId = tracks[0].id;
          }
        } else {
          categoryFolderId = undefined;
        }
        return {
          ...row,
          categoryFolderId,
          uid: `notepad-row-${batchStamp}-${idx}`,
          status: 'queued'
        };
      });

      setQueue(hydratedQueue);
      queueRef.current = hydratedQueue;
      setIsPaused(false);

      const willAutoUpload =
        typeof shouldAutoUpload === 'boolean' ? shouldAutoUpload : autoUploadOnAnalyze;

      if (willAutoUpload) {
        showToast(
          `AI parsed ${hydratedQueue.length} row${hydratedQueue.length === 1 ? '' : 's'} — starting real-time upload!`,
          'info'
        );
        void runRealtimeUploadLoop(hydratedQueue);
      } else {
        playSound('success', soundEnabled);
        showToast(
          `AI prepared ${hydratedQueue.length} row${hydratedQueue.length === 1 ? '' : 's'}. Review targets or click Start Live Upload.`,
          'success'
        );
      }
    } catch (err) {
      if (parseTimer !== null) window.clearTimeout(parseTimer);
      const msg =
        (err as Error)?.name === 'AbortError'
          ? 'AI notepad scan timed out. Try scanning a smaller chunk or tap Analyze again.'
          : err instanceof Error
          ? err.message
          : 'AI notepad analysis failed.';
      setErrorBanner(msg);
      showToast(msg, 'error');
    } finally {
      if (parseTimer !== null) window.clearTimeout(parseTimer);
      setIsAnalyzing(false);
    }
  };

  const processTxtFile = async (file: File) => {
    if (!file) return;
    if (file.size > 450_000) {
      setErrorBanner('This .txt file is larger than 450 KB. Please split it into smaller upload sheets.');
      return;
    }

    try {
      const content = await file.text();
      setNotepadText(content);
      setLoadedFileName(file.name);
      setErrorBanner(null);
      playSound('pop', soundEnabled);
      triggerHaptic('light', hapticsEnabled);

      if (autoAnalyzeOnFileUpload && content.trim().length > 0) {
        await handleAnalyzeNotepad(content, autoUploadOnAnalyze);
      } else {
        showToast(`Loaded "${file.name}" into Smart AI Notepad.`, 'success');
      }
    } catch {
      setErrorBanner('Could not read the selected .txt file.');
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processTxtFile(file);
    }
    e.target.value = '';
  };

  const handleDropFile = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processTxtFile(file);
    }
  };

  const handleDownloadTxt = () => {
    const content = notepadText.trim() || FORMAT_GUIDE_TEMPLATE;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = loadedFileName?.endsWith('.txt')
      ? loadedFileName
      : `studypulse-ai-notepad-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    playSound('pop', soundEnabled);
    showToast('Saved notepad as .txt file.', 'success');
  };

  const handlePauseUpload = () => {
    if (!isRunningRef.current) return;
    pausedRef.current = true;
    playSound('pop', soundEnabled);
  };

  const handleStopUpload = () => {
    if (!isRunningRef.current) return;
    stoppedRef.current = true;
    pausedRef.current = false;
    playSound('pop', soundEnabled);
  };

  const handleRetryFailedRows = () => {
    if (isRunningRef.current) return;
    const nextRows = queueRef.current.map((row) =>
      row.status === 'failed'
        ? { ...row, status: 'queued' as const, errorMessage: undefined }
        : row
    );
    setQueue(nextRows);
    queueRef.current = nextRows;
    void runRealtimeUploadLoop(nextRows);
  };

  const handleRetrySingleRow = (uid: string) => {
    if (isRunningRef.current) return;
    const nextRows = queueRef.current.map((row) =>
      row.uid === uid
        ? { ...row, status: 'queued' as const, errorMessage: undefined }
        : row
    );
    setQueue(nextRows);
    queueRef.current = nextRows;
    void runRealtimeUploadLoop(nextRows);
  };

  const handleChangeRowSubject = (uid: string, newSubjectId: string) => {
    const target = targetById.get(newSubjectId);
    if (!target) return;
    updateRowInQueue(uid, (row) => {
      const allowed = target.allowedSubFolders;
      const nextSubFolderId =
        allowed && allowed.length > 0 && !allowed.includes(row.subFolderId)
          ? allowed[0]
          : row.subFolderId;
      const nextSubFolder = subFolderById.get(nextSubFolderId);
      const tracks = getLanguageCourseTracksForSubject(target.id);
      const nextCategoryFolderId =
        tracks.length > 0
          ? row.categoryFolderId && tracks.some((t) => t.id === row.categoryFolderId)
            ? row.categoryFolderId
            : tracks[0].id
          : undefined;
      return {
        ...row,
        subjectId: target.id,
        subjectLabel: target.cleanTitle,
        categoryFolderId: nextCategoryFolderId,
        batchKey: target.batchKey,
        batchLabel: target.batchLabel,
        subFolderId: nextSubFolderId,
        subFolderLabel: nextSubFolder?.title || row.subFolderLabel
      };
    });
  };

  const handleChangeRowCourseTrack = (uid: string, newTrackId: string) => {
    updateRowInQueue(uid, (row) => ({
      ...row,
      categoryFolderId: newTrackId || undefined
    }));
  };

  const handleChangeRowSubFolder = (uid: string, newSubFolderId: string) => {
    const sf = subFolderById.get(newSubFolderId);
    updateRowInQueue(uid, (row) => ({
      ...row,
      subFolderId: newSubFolderId,
      subFolderLabel: sf?.title || newSubFolderId,
      mediaKind: inferMaterialType(newSubFolderId, row.url)
    }));
  };

  const handleChangeRowTitle = (uid: string, newTitle: string) => {
    updateRowInQueue(uid, (row) => ({ ...row, title: newTitle }));
  };

  const handleRemoveQueueRow = (uid: string) => {
    setQueue((prev) => {
      const next = prev.filter((r) => r.uid !== uid);
      queueRef.current = next;
      return next;
    });
  };

  return (
    <div className="space-y-6 select-text">
      {/* 1. SMART AI NOTEPAD (.TXT) STUDIO CARD */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={handleDropFile}
        className={`rounded-[26px] liquid-acrylic-card p-5 sm:p-7 space-y-5 transition ${
          isDraggingFile
            ? 'ring-2 ring-sky-500 bg-sky-500/[0.06] dark:bg-sky-500/[0.10]'
            : ''
        }`}
      >
        {/* Top Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-black/[0.06] dark:border-white/[0.08] pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-sky-500 via-indigo-500 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/25">
                <Wand2 className="w-4.5 h-4.5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-[#14171F] dark:text-[#F2F4F8] flex items-center gap-2">
                  <span>Smart AI Notepad Auto-Uploader (.txt)</span>
                </h2>
                <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium">
                  Write notes or upload any <span className="font-bold text-sky-600 dark:text-sky-400">.txt</span> sheet with Batch, Subject (e.g. Hindi), Format &amp; URLs — AI detects every row and uploads them live one by one.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.text,.md,text/plain"
              onChange={handleFileInputChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isAnalyzing || isUploading}
              className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-sky-500/15 border border-sky-500/45 text-xs font-extrabold text-sky-700 dark:text-sky-300 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload .txt File</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setNotepadText(FORMAT_GUIDE_TEMPLATE);
                setLoadedFileName('upload-template.txt');
                setErrorBanner(null);
                playSound('pop', soundEnabled);
                showToast('Inserted clean format template — paste your real URLs before uploading.', 'info');
              }}
              disabled={isAnalyzing || isUploading}
              className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-acrylic-tile text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] cursor-pointer disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5 text-amber-500" />
              <span>Format Guide</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadTxt}
              className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-acrylic-tile text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-500" />
              <span>Save .txt</span>
            </button>
          </div>
        </div>

        {/* Live Catalog Awareness Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.07] text-[11px] font-semibold text-[#475569] dark:text-zinc-300">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            <span>
              AI synced with <strong className="text-[#14171F] dark:text-white">{targets.length}</strong> live subjects &amp; custom folders across <strong className="text-[#14171F] dark:text-white">{groupedTargets.length}</strong> batches (automatically adapts to future batches &amp; folders).
            </span>
          </div>
          {loadedFileName && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold">
              <FileText className="w-3 h-3" />
              {loadedFileName}
            </span>
          )}
        </div>

        {/* Monospace .TXT Notepad Editor */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label
              htmlFor="ai-notepad-textarea"
              className="font-extrabold text-[#14171F] dark:text-[#F2F4F8] flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-indigo-500" />
              <span>Notepad Workspace (.txt format — drop a file here or type directly)</span>
            </label>
            <div className="flex items-center gap-3 text-[11px] font-bold text-[#5A6275] dark:text-[#9AA3B8]">
              <span>{notepadMetrics.nonEmptyLines} lines</span>
              <span
                className={
                  notepadMetrics.urlCount > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-[#5A6275] dark:text-[#9AA3B8]'
                }
              >
                {notepadMetrics.urlCount} URL{notepadMetrics.urlCount === 1 ? '' : 's'} detected
              </span>
              {notepadText.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setNotepadText('');
                    setLoadedFileName(null);
                    setErrorBanner(null);
                  }}
                  disabled={isAnalyzing || isUploading}
                  className="no-liquid text-rose-600 dark:text-rose-400 hover:underline cursor-pointer disabled:opacity-40"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <textarea
            id="ai-notepad-textarea"
            value={notepadText}
            onChange={(e) => setNotepadText(e.target.value)}
            rows={10}
            spellCheck={false}
            placeholder={`Write or drop any .txt upload sheet here...\n\nExample:\nBatch: Aarambh | Subject: Hindi | Format: Lecture\n1. Surdas ke Pad - Lecture 01 | https://youtu.be/...\n2. Ram Lakshman Parshuram Samvad - Lecture 02 | https://youtu.be/... | Note: https://drive.google.com/...\n\nBatch: Udaan | Subject: Science | Format: Notes\n3. Chemical Reactions Complete Notes | https://drive.google.com/...`}
            className="w-full rounded-2xl liquid-acrylic-input p-4 font-mono text-xs sm:text-[13px] leading-relaxed text-[#14171F] dark:text-[#F2F4F8] placeholder-[#64748B] dark:placeholder-[#7A8499] focus:ring-2 focus:ring-sky-500/40 focus:outline-none resize-y min-h-[210px]"
          />
        </div>

        {/* Automation Switches */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="flex items-center gap-2.5 p-3 rounded-2xl liquid-acrylic-tile cursor-pointer">
            <input
              type="checkbox"
              checked={autoUploadOnAnalyze}
              onChange={(e) => setAutoUploadOnAnalyze(e.target.checked)}
              className="w-4 h-4 accent-sky-500 rounded cursor-pointer shrink-0"
            />
            <span className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] leading-snug">
              Auto-upload row by row right after AI scan
            </span>
          </label>

          <label className="flex items-center gap-2.5 p-3 rounded-2xl liquid-acrylic-tile cursor-pointer">
            <input
              type="checkbox"
              checked={autoAnalyzeOnFileUpload}
              onChange={(e) => setAutoAnalyzeOnFileUpload(e.target.checked)}
              className="w-4 h-4 accent-indigo-500 rounded cursor-pointer shrink-0"
            />
            <span className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] leading-snug">
              Auto-run AI when a .txt file is dropped/uploaded
            </span>
          </label>

          <label className="flex items-center gap-2.5 p-3 rounded-2xl liquid-acrylic-tile cursor-pointer">
            <input
              type="checkbox"
              checked={includePairedNotes}
              onChange={(e) => setIncludePairedNotes(e.target.checked)}
              className="w-4 h-4 accent-emerald-500 rounded cursor-pointer shrink-0"
            />
            <span className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] leading-snug">
              Also upload paired Note URLs to Notes folder
            </span>
          </label>
        </div>

        {/* Error Alert */}
        {errorBanner && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-rose-500/12 border border-rose-500/35 text-xs font-semibold text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorBanner}</span>
          </div>
        )}

        {/* Primary Action Row (Review First by Default) */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => void handleAnalyzeNotepad(undefined, false)}
            disabled={isAnalyzing || isUploading || notepadText.trim().length === 0}
            className="liquid-btn inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-gradient-to-r from-sky-500 via-indigo-500 to-violet-600 text-white text-xs sm:text-sm font-extrabold shadow-lg shadow-indigo-500/25 cursor-pointer disabled:opacity-50 min-h-[44px]"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Analyzing Notepad...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Analyze &amp; Review Rows</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleAnalyzeNotepad(undefined, true)}
            disabled={isAnalyzing || isUploading || notepadText.trim().length === 0}
            className="liquid-btn inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full liquid-acrylic-tile text-xs sm:text-sm font-extrabold text-[#14171F] dark:text-[#F2F4F8] cursor-pointer disabled:opacity-50 min-h-[44px]"
          >
            <Zap className="w-4 h-4 text-amber-500" />
            <span>Analyze &amp; Upload Directly</span>
          </button>
        </div>
      </div>

      {/* 2. REAL-TIME ROW-BY-ROW LIVE UPLOAD QUEUE */}
      {(queue.length > 0 || analysisSummary) && (
        <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-7 space-y-5">
          {/* Live Status & Controls Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.08] pb-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8] flex items-center gap-2">
                  {isUploading ? (
                    <Loader2 className="w-4.5 h-4.5 text-sky-500 animate-spin" />
                  ) : queueStats.total > 0 && queueStats.uploaded === queueStats.total ? (
                    <CheckCircle2 className="w-4.5 h-4.5 text-emerald-500" />
                  ) : (
                    <FolderOpen className="w-4.5 h-4.5 text-indigo-500" />
                  )}
                  <span>Real-Time Row-by-Row Upload Queue</span>
                </h3>
                {analysisModel && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[10px] font-extrabold">
                    AI Engine
                  </span>
                )}
              </div>
              {analysisSummary && (
                <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium">
                  {analysisSummary}
                  {skippedLinesCount > 0
                    ? ` (${skippedLinesCount} header/note line${skippedLinesCount === 1 ? '' : 's'} skipped)`
                    : ''}
                </p>
              )}
            </div>

            {/* Playback Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {!isUploading && queueStats.queued > 0 && (
                <button
                  type="button"
                  onClick={() => void runRealtimeUploadLoop()}
                  className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-500 text-white text-xs font-extrabold shadow-sm cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{isPaused ? 'Resume Live Upload' : `Start Upload (${queueStats.queued})`}</span>
                </button>
              )}

              {isUploading && (
                <>
                  <button
                    type="button"
                    onClick={handlePauseUpload}
                    className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-amber-500/20 border border-amber-500/45 text-amber-700 dark:text-amber-300 text-xs font-extrabold cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleStopUpload}
                    className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-rose-500/18 border border-rose-500/45 text-rose-700 dark:text-rose-300 text-xs font-extrabold cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Stop</span>
                  </button>
                </>
              )}

              {!isUploading && queueStats.failed > 0 && (
                <button
                  type="button"
                  onClick={handleRetryFailedRows}
                  className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs font-extrabold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry Failed ({queueStats.failed})</span>
                </button>
              )}

              {!isUploading && queue.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setQueue([]);
                    queueRef.current = [];
                    setAnalysisSummary(null);
                    setIsPaused(false);
                  }}
                  className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-acrylic-tile text-xs font-bold text-[#5A6275] dark:text-[#9AA3B8] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Queue</span>
                </button>
              )}
            </div>
          </div>

          {/* Live Progress Bar & Active Row Banner */}
          {queue.length > 0 && (
            <div className="space-y-2.5 p-4 rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
                <div className="flex items-center gap-2 text-[#14171F] dark:text-[#F2F4F8] min-w-0">
                  {activeUploadingRow ? (
                    <>
                      <span className="inline-block w-2 h-2 rounded-full bg-sky-500 animate-ping shrink-0" />
                      <span className="truncate">
                        Uploading Row #{activeUploadingRow.rowNumber}: {activeUploadingRow.title} →{' '}
                        <span className="text-sky-600 dark:text-sky-400">
                          {activeUploadingRow.batchLabel} › {activeUploadingRow.subjectLabel} ›{' '}
                          {activeUploadingRow.subFolderLabel}
                        </span>
                      </span>
                    </>
                  ) : queueStats.uploaded === queueStats.total ? (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      All {queueStats.total} rows synced live to every connected device!
                    </span>
                  ) : isPaused ? (
                    <span className="text-amber-600 dark:text-amber-400">
                      Upload paused — {queueStats.queued} row{queueStats.queued === 1 ? '' : 's'} waiting
                    </span>
                  ) : (
                    <span>
                      Ready to stream {queueStats.queued} row{queueStats.queued === 1 ? '' : 's'} live one by one
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5 text-[11px] shrink-0">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Live: {queueStats.uploaded}
                  </span>
                  <span className="text-sky-600 dark:text-sky-400">
                    Queued: {queueStats.queued}
                  </span>
                  {queueStats.failed > 0 && (
                    <span className="text-rose-600 dark:text-rose-400">
                      Failed: {queueStats.failed}
                    </span>
                  )}
                  <span className="text-[#14171F] dark:text-white">{queueStats.progressPercent}%</span>
                </div>
              </div>

              <div className="h-2.5 w-full rounded-full bg-black/[0.08] dark:bg-white/[0.1] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    queueStats.failed > 0 && !isUploading
                      ? 'bg-gradient-to-r from-emerald-500 via-amber-500 to-rose-500'
                      : 'bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-500'
                  }`}
                  style={{ width: `${queueStats.progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Row-by-Row Interactive Cards */}
          <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
            {queue.map((row) => {
              const isEditable = row.status === 'queued' || row.status === 'failed';
              const target = targetById.get(row.subjectId);
              const allowedSubFolderIds = target?.allowedSubFolders;
              const rowSubFolderOptions =
                allowedSubFolderIds && allowedSubFolderIds.length > 0
                  ? subFolders.filter((sf) => sf.id === 'online_mcq' || allowedSubFolderIds.includes(sf.id))
                  : subFolders;

              return (
                <div
                  key={row.uid}
                  ref={row.uid === activeUploadingUid ? activeRowElementRef : undefined}
                  className={`rounded-2xl p-4 border transition ${
                    row.status === 'uploading'
                      ? 'border-sky-500 bg-sky-500/[0.09] shadow-md shadow-sky-500/10'
                      : row.status === 'uploaded'
                      ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
                      : row.status === 'failed'
                      ? 'border-rose-500/45 bg-rose-500/[0.07]'
                      : 'liquid-acrylic-tile'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                    {/* Left: Row Number & Live Status */}
                    <div className="flex items-center justify-between lg:justify-start gap-2.5 shrink-0">
                      <span className="w-7 h-7 rounded-xl bg-black/[0.07] dark:bg-white/[0.09] text-xs font-extrabold text-[#14171F] dark:text-[#F2F4F8] flex items-center justify-center">
                        {row.rowNumber}
                      </span>

                      {row.status === 'queued' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-500/15 text-[#475569] dark:text-zinc-300 text-[11px] font-extrabold">
                          Queued
                        </span>
                      )}
                      {row.status === 'uploading' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500 text-white text-[11px] font-extrabold shadow-sm">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Uploading...
                        </span>
                      )}
                      {row.status === 'uploaded' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/18 text-emerald-700 dark:text-emerald-300 text-[11px] font-extrabold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Live {row.durationMs ? `(${row.durationMs}ms)` : ''}
                        </span>
                      )}
                      {row.status === 'failed' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-700 dark:text-rose-300 text-[11px] font-extrabold">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Failed
                        </span>
                      )}
                    </div>

                    {/* Center: Title + URL + AI Match Info */}
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {isEditable ? (
                          <input
                            type="text"
                            value={row.title}
                            onChange={(e) => handleChangeRowTitle(row.uid, e.target.value)}
                            aria-label={`Row ${row.rowNumber} title`}
                            className="flex-1 min-w-[180px] rounded-xl liquid-acrylic-input px-3 py-1.5 text-xs font-extrabold text-[#14171F] dark:text-[#F2F4F8] focus:ring-2 focus:ring-sky-500/35 focus:outline-none"
                          />
                        ) : (
                          <p className="text-xs sm:text-sm font-extrabold text-[#14171F] dark:text-[#F2F4F8] truncate">
                            {buildFinalTitle(row.title, row.topic)}
                          </p>
                        )}
                        {row.topic && (
                          <span className="px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-700 dark:text-violet-300 text-[10px] font-bold">
                            {row.topic}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5A6275] dark:text-[#9AA3B8]">
                        <a
                          href={row.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:text-sky-600 dark:hover:text-sky-400 truncate max-w-[300px] sm:max-w-[420px]"
                          title={row.url}
                        >
                          <Link2 className="w-3 h-3 shrink-0" />
                          <span className="truncate font-mono">{row.url}</span>
                        </a>

                        {row.noteUrl && (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                            <FileText className="w-3 h-3" />
                            {row.pairedNoteUploaded
                              ? 'Paired Note Uploaded ✓'
                              : includePairedNotes
                              ? '+ Paired Note PDF'
                              : 'Note URL skipped'}
                          </span>
                        )}
                      </div>

                      {row.errorMessage && (
                        <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                          {row.errorMessage}
                        </p>
                      )}
                    </div>

                    {/* Right: Editable Target Batch/Subject + Format Dropdowns */}
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                      {isEditable ? (
                        <>
                          <select
                            value={row.subjectId}
                            onChange={(e) => handleChangeRowSubject(row.uid, e.target.value)}
                            aria-label={`Row ${row.rowNumber} batch and subject`}
                            className="rounded-xl liquid-acrylic-input px-2.5 py-1.5 text-[11px] font-bold text-[#14171F] dark:text-[#F2F4F8] max-w-[200px] focus:ring-2 focus:ring-sky-500/35 focus:outline-none"
                          >
                            {groupedTargets.map((group) => (
                              <optgroup
                                key={group.batchLabel}
                                label={group.batchLabel}
                                className="bg-white dark:bg-[#0F172A] text-[#14171F] dark:text-[#F8FAFC]"
                              >
                                {group.items.map((item) => (
                                  <option
                                    key={item.id}
                                    value={item.id}
                                    className="bg-white dark:bg-[#0F172A] text-[#14171F] dark:text-[#F8FAFC]"
                                  >
                                    {group.batchLabel} › {item.cleanTitle}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                          </select>

                          {getLanguageCourseTracksForSubject(row.subjectId).length > 0 && (
                            <select
                              value={
                                row.categoryFolderId ||
                                getLanguageCourseTracksForSubject(row.subjectId)[0]?.id ||
                                ''
                              }
                              onChange={(e) => handleChangeRowCourseTrack(row.uid, e.target.value)}
                              aria-label={`Row ${row.rowNumber} course division`}
                              className="rounded-xl liquid-acrylic-input px-2.5 py-1.5 text-[11px] font-bold text-orange-700 dark:text-orange-300 max-w-[120px] focus:ring-2 focus:ring-sky-500/35 focus:outline-none"
                            >
                              {getLanguageCourseTracksForSubject(row.subjectId).map((track) => (
                                <option
                                  key={track.id}
                                  value={track.id}
                                  className="bg-white dark:bg-[#0F172A] text-[#14171F] dark:text-[#F8FAFC]"
                                >
                                  {track.title}
                                </option>
                              ))}
                            </select>
                          )}

                          <select
                            value={row.subFolderId}
                            onChange={(e) => handleChangeRowSubFolder(row.uid, e.target.value)}
                            aria-label={`Row ${row.rowNumber} format folder`}
                            className="rounded-xl liquid-acrylic-input px-2.5 py-1.5 text-[11px] font-bold text-[#14171F] dark:text-[#F2F4F8] max-w-[130px] focus:ring-2 focus:ring-sky-500/35 focus:outline-none"
                          >
                            {rowSubFolderOptions.map((sf) => (
                              <option
                                key={sf.id}
                                value={sf.id}
                                className="bg-white dark:bg-[#0F172A] text-[#14171F] dark:text-[#F8FAFC]"
                              >
                                {sf.title}
                              </option>
                            ))}
                          </select>
                        </>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] text-[11px] font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                          <span>{row.batchLabel}</span>
                          <span className="opacity-40">›</span>
                          <span>{row.subjectLabel}</span>
                          {row.categoryFolderId && (
                            <>
                              <span className="opacity-40">›</span>
                              <span>{getLanguageCourseTrackMeta(row.categoryFolderId)?.title || row.categoryFolderId}</span>
                            </>
                          )}
                          <span className="opacity-40">›</span>
                          <span className="text-sky-600 dark:text-sky-400">{row.subFolderLabel}</span>
                        </div>
                      )}

                      {row.status === 'failed' && !isUploading && (
                        <button
                          type="button"
                          onClick={() => handleRetrySingleRow(row.uid)}
                          className="no-liquid p-1.5 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                          title="Retry this row"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {isEditable && !isUploading && (
                        <button
                          type="button"
                          onClick={() => handleRemoveQueueRow(row.uid)}
                          className="no-liquid p-1.5 rounded-xl text-[#5A6275] hover:text-rose-600 dark:text-[#9AA3B8] dark:hover:text-rose-400 cursor-pointer"
                          title="Remove row from queue"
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
        </div>
      )}
    </div>
  );
};
