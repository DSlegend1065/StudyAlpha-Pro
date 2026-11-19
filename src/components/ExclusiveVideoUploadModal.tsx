import React, { useState, useRef, useEffect } from 'react';
import {
  UploadCloud,
  Video,
  Sparkles,
  X,
  CheckCircle2,
  Sliders,
  Camera,
  Film,
  FileCheck,
  Server
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  getYouTubeThumbnail,
  getGoogleDriveThumbnail,
  extractGoogleDriveId,
  extractGoogleDriveResourceKey,
  normalizeMeshOrProxyUrl
} from '../utils/driveUtils';
import {
  uploadFileToCloudFirestore,
  compressImageFileToDataUrl,
  formatFileBytes
} from '../utils/cloudFileStorage';
import { shardLocalFileToMultiCloudMesh, shardVideoToMultiCloudMesh } from '../utils/driveMeshClient';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface ExclusiveVideoUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentSubFolderId?: string | null;
  categoryFolderId?: 'corn' | 'leaks' | null;
  targetSubjectId?: string;
  targetSubjectTitle?: string;
  availableSubFolders?: Array<{ id: string; title: string }>;
}

export const ExclusiveVideoUploadModal: React.FC<ExclusiveVideoUploadModalProps> = ({
  isOpen,
  onClose,
  currentSubFolderId,
  categoryFolderId: initialCategoryFolderId,
  targetSubjectId,
  targetSubjectTitle,
  availableSubFolders
}) => {
  const { createStudyMaterial, showToast, soundEnabled, hapticsEnabled } = useStudy();
  const effectiveSubjectId = targetSubjectId || 'exclusive_content';
  const isExclusive = effectiveSubjectId.startsWith('exclusive_');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [videoObjectUrl, setVideoObjectUrl] = useState<string>('');
  const [videoUrlInput, setVideoUrlInput] = useState<string>('');
  const [backupStreamUrl, setBackupStreamUrl] = useState<string>('');
  const [uploadMode, setUploadMode] = useState<'file' | 'link'>('link');

  const [title, setTitle] = useState<string>('');
  const [chapter, setChapter] = useState<string>(isExclusive ? 'Exclusive Masterclass' : 'Full Lecture');
  const [targetCategoryFolderId, setTargetCategoryFolderId] = useState<'corn' | 'leaks'>(
    initialCategoryFolderId || 'corn'
  );
  const [subFolderId, setSubFolderId] = useState<string>(
    currentSubFolderId || 'lecture'
  );
  const [customSize, setCustomSize] = useState<string>('');
  const [slicedMeshId, setSlicedMeshId] = useState<string>('');
  const [slicedMeshStreamUrl, setSlicedMeshStreamUrl] = useState<string>('');
  const [isShardingLink, setIsShardingLink] = useState<boolean>(false);

  // Auto-Recognized Thumbnail State
  const [recognizedThumbnail, setRecognizedThumbnail] = useState<string>('');
  const [thumbnailCandidates, setThumbnailCandidates] = useState<string[]>([]);
  const [isRecognizing, setIsRecognizing] = useState<boolean>(false);
  const [recognitionStatus, setRecognitionStatus] = useState<string>('');
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [uploadProgressPct, setUploadProgressPct] = useState<number>(0);
  const [uploadStatusText, setUploadStatusText] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);

  // Sync subfolder, category, and reset stale draft state on open
  useEffect(() => {
    if (isOpen) {
      setSelectedFile(null);
      setVideoObjectUrl((prev) => {
        if (prev) {
          try {
            URL.revokeObjectURL(prev);
          } catch {}
        }
        return '';
      });
      setVideoUrlInput('');
      setBackupStreamUrl('');
      setTitle('');
      setCustomSize('');
      setSlicedMeshId('');
      setSlicedMeshStreamUrl('');
      setRecognizedThumbnail('');
      setThumbnailCandidates([]);
      setRecognitionStatus('');
      setIsRecognizing(false);
      setVideoDuration(0);
      setCurrentTimeSec(1);
      setUploadProgressPct(0);
      setUploadStatusText('');
      setSubFolderId(
        isExclusive
          ? currentSubFolderId === 'photos'
            ? 'photos'
            : 'lecture'
          : currentSubFolderId || 'lecture'
      );
      setChapter(isExclusive ? 'Exclusive Masterclass' : 'Full Lecture');
      if (initialCategoryFolderId) {
        setTargetCategoryFolderId(initialCategoryFolderId);
      }
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !isSubmitting && !isShardingLink) {
          onClose();
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [isOpen, currentSubFolderId, initialCategoryFolderId, isExclusive, isSubmitting, isShardingLink, onClose]);

  useEffect(() => {
    return () => {
      if (videoObjectUrl) {
        try {
          URL.revokeObjectURL(videoObjectUrl);
        } catch {}
      }
    };
  }, [videoObjectUrl]);

  if (!isOpen) return null;

  // Format seconds to mm:ss or hh:mm:ss
  const formatTime = (secs: number) => {
    const s = Math.floor(secs);
    const m = Math.floor(s / 60);
    const sec = s % 60;
    if (m >= 60) {
      const h = Math.floor(m / 60);
      const remM = m % 60;
      return `${h}h ${remM}m ${sec}s`;
    }
    return `${m}m ${sec < 10 ? '0' : ''}${sec}s`;
  };

  // Compact frame capture helper (< 20 KB JPEG so Firestore studyMaterials document syncs in < 100ms)
  const captureFrameFromVideo = (videoEl: HTMLVideoElement): string => {
    const canvas = document.createElement('canvas');
    const width = videoEl.videoWidth || 640;
    const height = videoEl.videoHeight || 360;

    const maxDim = 480;
    let targetW = width;
    let targetH = height;
    if (targetW > maxDim || targetH > maxDim) {
      if (targetW > targetH) {
        targetH = Math.round((height * maxDim) / width);
        targetW = maxDim;
      } else {
        targetW = Math.round((width * maxDim) / height);
        targetH = maxDim;
      }
    }

    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(videoEl, 0, 0, targetW, targetH);
      return canvas.toDataURL('image/jpeg', 0.72);
    }
    return '';
  };

  // Permanently lock default video DP to the EXACT 50% middle frame (never start, never end)
  const extractThumbnailCandidates = async (videoEl: HTMLVideoElement, duration: number) => {
    setIsRecognizing(true);
    setRecognitionStatus('Capturing exact 50% middle-frame thumbnail...');

    const safeDur = Number.isFinite(duration) && duration > 0 ? duration : 10;
    const exactMid = Number((safeDur * 0.5).toFixed(2));
    const minMid = safeDur * 0.25;
    const maxMid = safeDur * 0.75;

    const rawTimestamps = [
      exactMid,
      safeDur * 0.4,
      safeDur * 0.6,
      safeDur * 0.35
    ];

    const timestamps = rawTimestamps
      .map((t) => Math.max(minMid, Math.min(maxMid, Number(t.toFixed(2)))))
      .filter((t, idx, arr) => t >= 0 && arr.indexOf(t) === idx);

    const frames: string[] = [];

    for (const time of timestamps) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          videoEl.removeEventListener('seeked', onSeeked);
          resolve();
        };
        const timeoutId = window.setTimeout(finish, 3200);
        const onSeeked = () => {
          window.clearTimeout(timeoutId);
          const frameData = captureFrameFromVideo(videoEl);
          if (frameData) frames.push(frameData);
          finish();
        };
        videoEl.addEventListener('seeked', onSeeked);
        videoEl.currentTime = time;
      });
    }

    setThumbnailCandidates(frames);
    if (frames.length > 0) {
      setRecognizedThumbnail(frames[0]);
      setRecognitionStatus('Exact 50% middle-frame thumbnail captured cleanly!');
    }
    setIsRecognizing(false);
  };

  // Handle local video or photo file selection
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isImage = file.type.startsWith('image/');
    const isVideo =
      file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv|m4v)$/i.test(file.name);

    if (!isVideo && !isImage) {
      showToast('Please select a valid video (.mp4, .webm) or photo (.jpg, .png) file', 'error');
      return;
    }

    if (videoObjectUrl) {
      URL.revokeObjectURL(videoObjectUrl);
    }

    setSelectedFile(file);
    setCustomSize(formatFileBytes(file.size));

    if (!title.trim()) {
      const cleanName = file.name
        .replace(/\.[^/.]+$/, '')
        .replace(/[-_]/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
      setTitle(cleanName);
    }

    if (isImage) {
      setSubFolderId('photos');
      setIsRecognizing(true);
      setRecognitionStatus('Optimizing photo preview...');
      try {
        const thumbDataUrl = await compressImageFileToDataUrl(file, 480, 0.75);
        setRecognizedThumbnail(thumbDataUrl);
        setThumbnailCandidates([thumbDataUrl]);
        setRecognitionStatus('Photo ready for live cloud sync!');
      } catch {
        setRecognitionStatus('Photo selected.');
      } finally {
        setIsRecognizing(false);
      }
      return;
    }

    const objUrl = URL.createObjectURL(file);
    setVideoObjectUrl(objUrl);
    setIsRecognizing(true);
    setRecognitionStatus('Analyzing video stream & dimensions...');

    const tempVideo = document.createElement('video');
    tempVideo.preload = 'metadata';
    tempVideo.muted = true;
    tempVideo.playsInline = true;
    tempVideo.src = objUrl;

    tempVideo.onloadedmetadata = async () => {
      const dur = Number.isFinite(tempVideo.duration) && tempVideo.duration > 0 ? tempVideo.duration : 10;
      setVideoDuration(dur);
      setCurrentTimeSec(Number((dur * 0.5).toFixed(1)));
      await extractThumbnailCandidates(tempVideo, dur);
    };

    tempVideo.onerror = () => {
      setIsRecognizing(false);
      setRecognitionStatus('Could not read video metadata.');
    };
  };

  // Handle Video URL change (YouTube, Drive, MP4)
  const handleUrlInputChange = (url: string) => {
    setVideoUrlInput(url);
    const trimmed = url.trim();

    // 1. YouTube Auto-Detection
    const ytThumb = getYouTubeThumbnail(trimmed);
    if (ytThumb) {
      setRecognizedThumbnail(ytThumb);
      setThumbnailCandidates([ytThumb]);
      setRecognitionStatus('YouTube video thumbnail automatically extracted!');
      playSound('pop', soundEnabled);
      return;
    }

    // 2. Google Drive Video Auto-Detection (extracts exact 50% middle frame via backend proxy with Drive thumb fallback)
    const driveId = extractGoogleDriveId(trimmed);
    const driveThumb = getGoogleDriveThumbnail(trimmed, 'w800');
    if (driveId) {
      if (driveThumb) {
        const driveCandidates = [
          driveThumb,
          getGoogleDriveThumbnail(trimmed, 'w640') || driveThumb
        ];
        setRecognizedThumbnail(driveThumb);
        setThumbnailCandidates(Array.from(new Set(driveCandidates)));
      }
      setIsRecognizing(true);
      setRecognitionStatus('Extracting exact 50% middle frame from Google Drive video...');
      const rk = extractGoogleDriveResourceKey(trimmed);
      const rkParam = rk ? `&rk=${encodeURIComponent(rk)}` : '';
      const tempVideo = document.createElement('video');
      tempVideo.crossOrigin = 'anonymous';
      tempVideo.muted = true;
      tempVideo.playsInline = true;
      tempVideo.preload = 'metadata';
      tempVideo.src = `/api/media/gdrive-stream/${encodeURIComponent(driveId)}?kind=video&mode=transcode&q=360p${rkParam}`;
      const safetyTimer = window.setTimeout(() => {
        setIsRecognizing(false);
        setRecognitionStatus('Google Drive video preview ready!');
      }, 12000);
      tempVideo.onloadedmetadata = async () => {
        window.clearTimeout(safetyTimer);
        const dur = Number.isFinite(tempVideo.duration) && tempVideo.duration > 0 ? tempVideo.duration : 10;
        setVideoDuration(dur);
        await extractThumbnailCandidates(tempVideo, dur);
        playSound('pop', soundEnabled);
      };
      tempVideo.onerror = () => {
        window.clearTimeout(safetyTimer);
        setIsRecognizing(false);
        setRecognitionStatus('Google Drive video preview DP ready!');
      };
      return;
    }

    // 3. Direct MP4/WebM/HLS/Multi-Cloud Stream Auto-Detection
    if (
      /\.(mp4|webm|m3u8)/i.test(trimmed) ||
      /^mesh:\/\//i.test(trimmed) ||
      trimmed.includes('/api/media/mesh-stream/') ||
      trimmed.includes('/api/media/cloud-stream/')
    ) {
      setIsRecognizing(true);
      setRecognitionStatus('Loading stream for exact 50% middle-frame DP...');
      const tempVideo = document.createElement('video');
      tempVideo.crossOrigin = 'anonymous';
      tempVideo.muted = true;
      tempVideo.src = normalizeMeshOrProxyUrl(trimmed);
      tempVideo.onloadedmetadata = async () => {
        const dur = tempVideo.duration || 10;
        setVideoDuration(dur);
        await extractThumbnailCandidates(tempVideo, dur);
      };
      tempVideo.onerror = () => {
        setIsRecognizing(false);
        setRecognitionStatus('Enter manual details or custom thumbnail.');
      };
    }
  };

  const handleSliceLinkToMesh = async () => {
    const trimmed = videoUrlInput.trim();
    if (!trimmed) {
      showToast('Paste a Google Drive or MP4 URL first', 'error');
      return;
    }
    setIsShardingLink(true);
    setUploadProgressPct(5);
    setUploadStatusText('Initializing Dual-Gemini Multi-Cloud Piece Slicer...');
    try {
      const res = await shardVideoToMultiCloudMesh({
        url: trimmed,
        title: title.trim() || undefined,
        allowInteractiveAuth: true,
        onProgress: (pct, msg) => {
          setUploadProgressPct(pct);
          setUploadStatusText(msg);
        }
      });
      setSlicedMeshId(res.meshId);
      setSlicedMeshStreamUrl(res.streamUrl);
      setBackupStreamUrl(res.streamUrl);
      showToast(
        `Sliced into ${res.totalPieces} pieces across ${res.platformsUsed.length} cloud hosts!`,
        'success'
      );
      playSound('success', soundEnabled);
    } catch (err: any) {
      showToast(err?.message || 'Could not slice link into multi-cloud pieces.', 'error');
    } finally {
      setIsShardingLink(false);
    }
  };

  // Interactive scrubber seek
  const handleSliderSeek = (timeSec: number) => {
    setCurrentTimeSec(timeSec);
    if (previewVideoRef.current) {
      previewVideoRef.current.currentTime = timeSec;
    }
  };

  // Manual snapshot capture at current scrubbed time
  const handleCaptureCurrentFrame = () => {
    if (!previewVideoRef.current) return;
    const snap = captureFrameFromVideo(previewVideoRef.current);
    if (snap) {
      setRecognizedThumbnail(snap);
      if (!thumbnailCandidates.includes(snap)) {
        setThumbnailCandidates((prev) => [snap, ...prev.slice(0, 3)]);
      }
      showToast('Captured frame as thumbnail!', 'success');
      playSound('pop', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    }
  };

  // Form submission: upload file to Cloud Firestore (if device file) and broadcast live to all devices
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      showToast('Please enter a title for the exclusive item', 'error');
      return;
    }

    if (uploadMode === 'file' && !selectedFile) {
      showToast('Please select a video or photo file from your device', 'error');
      return;
    }

    if (uploadMode === 'link' && !videoUrlInput.trim()) {
      showToast('Please enter a valid video or photo URL', 'error');
      return;
    }

    setIsSubmitting(true);
    setUploadProgressPct(5);
    setUploadStatusText('Preparing live cloud broadcast...');
    playSound('click', soundEnabled);

    try {
      let finalDriveUrl = videoUrlInput.trim();
      let finalSubFolder = subFolderId;
      let finalSize = customSize.trim();
      let finalMeshId = slicedMeshId || undefined;
      let finalMeshStreamUrl = slicedMeshStreamUrl || undefined;
      let finalStreamingSite = slicedMeshId ? 'multi_cloud' : undefined;

      if (uploadMode === 'file' && selectedFile) {
        const isVideoSelected =
          selectedFile.type.startsWith('video/') ||
          /\.(mp4|webm|mov|mkv|m4v)$/i.test(selectedFile.name);
        if (isVideoSelected && selectedFile.size > 24 * 1024 * 1024) {
          const sharded = await shardLocalFileToMultiCloudMesh({
            file: selectedFile,
            title: title.trim() || selectedFile.name,
            onProgress: (pct, msg) => {
              setUploadProgressPct(pct);
              setUploadStatusText(msg);
            }
          });
          finalDriveUrl = sharded.streamUrl;
          finalMeshId = sharded.meshId;
          finalMeshStreamUrl = sharded.streamUrl;
          finalStreamingSite = 'multi_cloud';
          if (!finalSize) finalSize = formatFileBytes(selectedFile.size);
        } else {
          const uploaded = await uploadFileToCloudFirestore(selectedFile, (pct, msg) => {
            setUploadProgressPct(pct);
            setUploadStatusText(msg);
          });
          finalDriveUrl = uploaded.cloudUrl;
          if (!finalSize) finalSize = uploaded.sizeFormatted;
          if (uploaded.fileType === 'photo') {
            finalSubFolder = 'photos';
          }
        }
      }

      const calculatedDuration = videoDuration > 0 ? formatTime(videoDuration) : 'Full HD';
      const sizeString = finalSize || `${calculatedDuration} Stream`;

      setUploadStatusText('Syncing live to all devices...');
      await createStudyMaterial({
        title: title.trim(),
        subjectId: effectiveSubjectId,
        subFolderId: finalSubFolder,
        categoryFolderId: isExclusive ? targetCategoryFolderId : undefined,
        driveUrl: finalDriveUrl,
        backupStreamUrl: backupStreamUrl.trim() || undefined,
        meshId: finalMeshId,
        meshStreamUrl: finalMeshStreamUrl,
        streamingSite: finalStreamingSite,
        thumbnailUrl: recognizedThumbnail || undefined,
        type: finalSubFolder === 'photos' ? 'photo' : 'video',
        chapter: chapter.trim() || (isExclusive ? 'Exclusive Series' : 'Full Lecture'),
        size: sizeString,
        description: isExclusive
          ? `Exclusive content in ${targetCategoryFolderId === 'leaks' ? 'Leaks' : 'Porn'}.`
          : `${targetSubjectTitle || effectiveSubjectId} video lecture.`
      });

      showToast(`Uploaded "${title}" live to all devices!`, 'success');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      onClose();
    } catch (err: any) {
      console.error('Error saving upload:', err);
      showToast(err?.message || 'Failed to upload. Please retry.', 'error');
    } finally {
      setIsSubmitting(false);
      setUploadProgressPct(0);
      setUploadStatusText('');
    }
  };

  return (
    <div
      data-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting && !isShardingLink) onClose();
      }}
      className="fixed inset-0 z-[2147483647] flex items-center justify-center p-3 sm:p-5 select-none overflow-y-auto animate-backdropFade"
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        backgroundColor: isExclusive ? 'rgba(18, 5, 27, 0.92)' : 'rgba(6, 13, 28, 0.92)',
        backdropFilter: 'blur(24px)',
        WebkitBackdropFilter: 'blur(24px)',
        zIndex: 2147483647
      }}
    >
      <div
        className={`relative w-full max-w-2xl rounded-3xl text-slate-100 overflow-hidden flex flex-col my-auto max-h-[92vh] border ${
          isExclusive
            ? 'border-pink-500/40 bg-[#160522]/98 shadow-[0_25px_70px_rgba(0,0,0,0.85),0_0_40px_rgba(244,63,94,0.35)]'
            : 'border-sky-500/40 bg-[#081226]/98 shadow-[0_25px_70px_rgba(0,0,0,0.85),0_0_40px_rgba(14,165,233,0.3)]'
        }`}
      >
        {/* Ambient Top Glow */}
        <div
          className={`absolute -top-24 -left-24 w-64 h-64 rounded-full blur-3xl pointer-events-none ${
            isExclusive ? 'bg-pink-500/20' : 'bg-sky-500/20'
          }`}
        />
        <div
          className={`absolute -bottom-24 -right-24 w-64 h-64 rounded-full blur-3xl pointer-events-none ${
            isExclusive ? 'bg-rose-500/15' : 'bg-cyan-500/15'
          }`}
        />

        {/* Modal Header */}
        <div
          className={`relative z-10 px-6 py-5 border-b flex items-center justify-between ${
            isExclusive
              ? 'border-pink-500/25 bg-[#1f0730]/70'
              : 'border-sky-500/25 bg-[#0c1a36]/80'
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-2xl border flex items-center justify-center ${
                isExclusive
                  ? 'bg-pink-500/20 border-pink-400/40 text-pink-400 shadow-[0_0_15px_rgba(244,63,94,0.4)]'
                  : 'bg-sky-500/20 border-sky-400/40 text-sky-400 shadow-[0_0_15px_rgba(56,189,248,0.4)]'
              }`}
            >
              <Sparkles className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider ${
                  isExclusive
                    ? 'bg-pink-950/70 border-pink-500/40 text-pink-300'
                    : 'bg-sky-950/70 border-sky-500/40 text-sky-300'
                }`}
              >
                <span>
                  {isExclusive
                    ? 'Live Cloud Sync • All Devices'
                    : `${targetSubjectTitle || 'Aarambh Batch'} • Multi-Cloud HTTP 206`}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-black text-white tracking-tight flex items-center gap-1.5 mt-0.5">
                <span>
                  {isExclusive
                    ? 'Upload Video & Auto-Recognize Thumbnail'
                    : 'Upload Lecture & 50% Mid-Frame DP'}
                </span>
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center text-slate-400 hover:text-white transition cursor-pointer"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5 overflow-y-auto relative z-10">
          {/* Source Toggle: Device File vs. Cloud Link */}
          <div
            className={`flex rounded-xl bg-slate-950/70 p-1 border ${
              isExclusive ? 'border-pink-500/30' : 'border-sky-500/30'
            }`}
          >
            <button
              type="button"
              onClick={() => setUploadMode('file')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                uploadMode === 'file'
                  ? isExclusive
                    ? 'bg-gradient-to-r from-pink-600 to-rose-600 text-white shadow-md'
                    : 'bg-gradient-to-r from-sky-600 to-cyan-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Film className="w-4 h-4" />
              <span>Upload File from Device</span>
            </button>
            <button
              type="button"
              onClick={() => setUploadMode('link')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                uploadMode === 'link'
                  ? isExclusive
                    ? 'bg-gradient-to-r from-pink-600 to-rose-600 text-white shadow-md'
                    : 'bg-gradient-to-r from-sky-600 to-cyan-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Video className="w-4 h-4" />
              <span>Video Link (CDN / HLS / Archive / YouTube / Drive)</span>
            </button>
          </div>

          {/* Video / Photo Selection Area */}
          {uploadMode === 'file' ? (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*,image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <div
                onClick={() => !isSubmitting && fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-5 sm:p-6 text-center cursor-pointer bg-slate-950/50 transition group ${
                  isExclusive
                    ? 'border-pink-500/40 hover:border-pink-400 hover:bg-pink-950/20'
                    : 'border-sky-500/40 hover:border-sky-400 hover:bg-sky-950/20'
                }`}
              >
                <div
                  className={`mx-auto w-12 h-12 rounded-2xl border flex items-center justify-center group-hover:scale-105 transition-transform mb-3 ${
                    isExclusive
                      ? 'bg-pink-500/15 border-pink-500/30 text-pink-400'
                      : 'bg-sky-500/15 border-sky-500/30 text-sky-400'
                  }`}
                >
                  <UploadCloud className="w-6 h-6" />
                </div>
                <div className="text-sm font-bold text-white">
                  {selectedFile ? selectedFile.name : 'Click to select Video or Photo from Device'}
                </div>
                <p className={`text-xs mt-1 ${isExclusive ? 'text-pink-200/60' : 'text-sky-200/65'}`}>
                  MP4, WebM, MOV, JPG, PNG • Uploads to Multi-Cloud Mesh / Cloud &amp; streams with HTTP 206 seeking!
                </p>
                {selectedFile && (
                  <div className="mt-2 inline-flex items-center gap-2 text-xs font-mono text-emerald-400 bg-emerald-950/40 border border-emerald-500/30 px-3 py-1 rounded-full">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Ready: {formatFileBytes(selectedFile.size)}</span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-300 uppercase tracking-wider">
                  Video URL (Bunny/R2 MP4, HLS .m3u8, Archive, Dropbox, Streamable, YouTube, Vimeo, Drive)
                </label>
                <input
                  type="url"
                  required
                  value={videoUrlInput}
                  onChange={(e) => handleUrlInputChange(e.target.value)}
                  placeholder="https://cdn.../video.mp4 or .m3u8 or archive.org / dropbox / drive link"
                  className={`w-full rounded-xl border bg-slate-950/80 px-4 py-3 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none font-mono ${
                    isExclusive
                      ? 'border-pink-500/35 focus:border-pink-400'
                      : 'border-sky-500/35 focus:border-sky-400'
                  }`}
                />
                <p className={`text-[11px] ${isExclusive ? 'text-pink-200/60' : 'text-sky-200/65'}`}>
                  CDN MP4, HLS (.m3u8), Internet Archive, Dropbox, Streamable, YouTube &amp; Drive links supported!
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-emerald-300 uppercase tracking-wider">
                  Backup Mirror Stream URL (Optional)
                </label>
                <input
                  type="url"
                  value={backupStreamUrl}
                  onChange={(e) => setBackupStreamUrl(e.target.value)}
                  placeholder="Optional backup CDN / Archive / Dropbox / YouTube failover URL"
                  className="w-full rounded-xl border border-emerald-500/30 bg-slate-950/80 px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none font-mono"
                />
              </div>

              {(videoUrlInput.toLowerCase().includes('drive.google.com') ||
                /\.mp4(\?|$)/i.test(videoUrlInput)) && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isShardingLink || isSubmitting}
                    onClick={() => void handleSliceLinkToMesh()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Server className="w-3.5 h-3.5" />
                    <span>
                      {isShardingLink
                        ? `Slicing (${uploadProgressPct}%)...`
                        : slicedMeshId
                        ? 'Re-Slice Multi-Cloud Pieces'
                        : 'Slice Link into Multi-Cloud Pieces'}
                    </span>
                  </button>
                  {slicedMeshId && (
                    <span className="text-[11px] font-mono text-emerald-400 font-bold">
                      ✓ Multi-Cloud Ready ({slicedMeshId.slice(0, 12)}…)
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Auto-Recognized Thumbnail Preview & Frame Selector */}
          {(recognizedThumbnail || isRecognizing) && (
            <div
              className={`rounded-2xl border p-4 space-y-4 ${
                isExclusive
                  ? 'border-pink-500/40 bg-gradient-to-br from-[#1f082e] to-[#14041f]'
                  : 'border-sky-500/40 bg-gradient-to-br from-[#0b1b36] to-[#061124]'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className={`w-4 h-4 ${isExclusive ? 'text-pink-400' : 'text-sky-400'}`} />
                  <span
                    className={`text-xs font-black uppercase tracking-wider ${
                      isExclusive ? 'text-pink-300' : 'text-sky-300'
                    }`}
                  >
                    Auto-Recognized Preview DP
                  </span>
                </div>
                {recognitionStatus && (
                  <span
                    className={`text-[11px] font-medium font-mono ${
                      isExclusive ? 'text-pink-200/80' : 'text-sky-200/80'
                    }`}
                  >
                    {recognitionStatus}
                  </span>
                )}
              </div>

              {/* Main Recognized Thumbnail Showcase */}
              <div
                className={`relative aspect-video w-full rounded-xl overflow-hidden bg-slate-950 border shadow-inner group ${
                  isExclusive ? 'border-pink-500/40' : 'border-sky-500/40'
                }`}
              >
                {recognizedThumbnail ? (
                  <img
                    src={recognizedThumbnail}
                    alt="Recognized Thumbnail"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div
                    className={`w-full h-full flex flex-col items-center justify-center gap-2 ${
                      isExclusive ? 'text-pink-300' : 'text-sky-300'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-full border-2 border-t-transparent animate-spin ${
                        isExclusive ? 'border-pink-500' : 'border-sky-500'
                      }`}
                    />
                    <span className="text-xs font-bold">Recognizing thumbnail from video...</span>
                  </div>
                )}
                <div
                  className={`absolute top-2 left-2 px-2.5 py-1 rounded-lg border text-[10px] font-mono font-black backdrop-blur-md ${
                    isExclusive
                      ? 'bg-pink-950/80 border-pink-500/50 text-pink-300'
                      : 'bg-sky-950/80 border-sky-500/50 text-sky-300'
                  }`}
                >
                  Active DP
                </div>
              </div>

              {/* Multiple Candidate Frames Generated from Video */}
              {thumbnailCandidates.length > 1 && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-slate-300">
                    Candidate frames recognized across video timeline (tap to choose):
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {thumbnailCandidates.map((frame, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setRecognizedThumbnail(frame);
                          playSound('pop', soundEnabled);
                        }}
                        className={`relative aspect-video rounded-lg overflow-hidden border-2 transition cursor-pointer ${
                          recognizedThumbnail === frame
                            ? isExclusive
                              ? 'border-pink-400 scale-[1.03] shadow-[0_0_12px_rgba(244,63,94,0.5)]'
                              : 'border-sky-400 scale-[1.03] shadow-[0_0_12px_rgba(56,189,248,0.5)]'
                            : isExclusive
                            ? 'border-white/10 opacity-70 hover:opacity-100 hover:border-pink-500/40'
                            : 'border-white/10 opacity-70 hover:opacity-100 hover:border-sky-500/40'
                        }`}
                      >
                        <img src={frame} alt={`Candidate ${idx + 1}`} className="w-full h-full object-cover" />
                        <span className="absolute bottom-1 right-1 text-[9px] font-mono font-bold px-1 rounded bg-black/70 text-white">
                          #{idx + 1}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Interactive Video Frame Scrubber for Precise Frame Selection */}
              {videoObjectUrl && videoDuration > 0 && (
                <div
                  className={`space-y-2 pt-2 border-t ${
                    isExclusive ? 'border-pink-500/20' : 'border-sky-500/20'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-300 flex items-center gap-1.5">
                      <Sliders className={`w-3.5 h-3.5 ${isExclusive ? 'text-pink-400' : 'text-sky-400'}`} />
                      <span>Scrub Video to Exact Frame:</span>
                    </span>
                    <span className={`font-mono font-bold ${isExclusive ? 'text-pink-300' : 'text-sky-300'}`}>
                      {formatTime(currentTimeSec)} / {formatTime(videoDuration)}
                    </span>
                  </div>

                  <input
                    type="range"
                    min="0"
                    max={videoDuration}
                    step="0.5"
                    value={currentTimeSec}
                    onChange={(e) => handleSliderSeek(parseFloat(e.target.value))}
                    className={`w-full cursor-pointer ${isExclusive ? 'accent-pink-500' : 'accent-sky-500'}`}
                  />

                  <video
                    ref={previewVideoRef}
                    src={videoObjectUrl}
                    className="hidden"
                    muted
                    playsInline
                  />

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleCaptureCurrentFrame}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white text-xs font-bold transition cursor-pointer ${
                        isExclusive ? 'bg-pink-600 hover:bg-pink-500' : 'bg-sky-600 hover:bg-sky-500'
                      }`}
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Capture Current Frame</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Form Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300 uppercase tracking-wide">
                {isExclusive ? 'Video / Item Title' : 'Lecture / Video Title'}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={isExclusive ? 'e.g. Exclusive Video 01' : 'e.g. Lecture 01 - Chemical Equations'}
                className={`w-full rounded-xl border bg-slate-950/80 px-4 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none ${
                  isExclusive
                    ? 'border-pink-500/35 focus:border-pink-400'
                    : 'border-sky-500/35 focus:border-sky-400'
                }`}
              />
            </div>

            {isExclusive && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 uppercase tracking-wide">
                  Main Category Folder
                </label>
                <select
                  value={targetCategoryFolderId}
                  onChange={(e) => setTargetCategoryFolderId(e.target.value as 'corn' | 'leaks')}
                  className="w-full rounded-xl border border-pink-500/35 bg-slate-950/80 px-4 py-2.5 text-xs sm:text-sm text-white focus:border-pink-400 focus:outline-none"
                >
                  <option value="corn">Porn</option>
                  <option value="leaks">Leaks</option>
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300 uppercase tracking-wide">
                Target Subfolder
              </label>
              <select
                value={subFolderId}
                onChange={(e) => setSubFolderId(e.target.value)}
                className={`w-full rounded-xl border bg-slate-950/80 px-4 py-2.5 text-xs sm:text-sm text-white focus:outline-none ${
                  isExclusive
                    ? 'border-pink-500/35 focus:border-pink-400'
                    : 'border-sky-500/35 focus:border-sky-400'
                }`}
              >
                {isExclusive ? (
                  <>
                    <option value="lecture">Videos</option>
                    <option value="photos">Photos</option>
                  </>
                ) : availableSubFolders && availableSubFolders.length > 0 ? (
                  availableSubFolders.map((sf) => (
                    <option key={sf.id} value={sf.id}>
                      {sf.title}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="lecture">Lecture</option>
                    <option value="notes">Notes</option>
                    <option value="dpp">DPP</option>
                    <option value="test">Test</option>
                  </>
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300 uppercase tracking-wide">
                Chapter / Topic
              </label>
              <input
                type="text"
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder={isExclusive ? 'e.g. Exclusive Blueprint' : 'e.g. Chapter 1'}
                className={`w-full rounded-xl border bg-slate-950/80 px-4 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none ${
                  isExclusive
                    ? 'border-pink-500/35 focus:border-pink-400'
                    : 'border-sky-500/35 focus:border-sky-400'
                }`}
              />
            </div>
          </div>

          {(isSubmitting || isShardingLink) && uploadStatusText && (
            <div
              className={`rounded-xl border p-3 space-y-2 ${
                isExclusive
                  ? 'bg-pink-950/70 border-pink-500/40'
                  : 'bg-sky-950/70 border-sky-500/40'
              }`}
            >
              <div
                className={`flex items-center justify-between text-xs font-mono ${
                  isExclusive ? 'text-pink-200' : 'text-sky-200'
                }`}
              >
                <span>{uploadStatusText}</span>
                <span>{uploadProgressPct}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
                <div
                  className={`h-full transition-all duration-200 ${
                    isExclusive
                      ? 'bg-gradient-to-r from-pink-500 to-rose-400'
                      : 'bg-gradient-to-r from-sky-500 to-cyan-400'
                  }`}
                  style={{ width: `${Math.max(5, uploadProgressPct)}%` }}
                />
              </div>
            </div>
          )}

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting || isShardingLink || (uploadMode === 'file' ? !selectedFile : !videoUrlInput)}
              className={`w-full py-3.5 rounded-xl text-white font-black text-sm uppercase tracking-wider shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50 ${
                isExclusive
                  ? 'bg-gradient-to-r from-pink-600 via-rose-600 to-purple-600 hover:from-pink-500 hover:to-purple-500 shadow-pink-600/30'
                  : 'bg-gradient-to-r from-sky-500 via-cyan-500 to-emerald-500 hover:from-sky-400 hover:to-emerald-400 shadow-sky-600/30'
              }`}
            >
              <span>
                {isSubmitting
                  ? uploadStatusText || 'Broadcasting Live to All Devices...'
                  : 'Upload & Broadcast Live to All Devices'}
              </span>
              <FileCheck className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
