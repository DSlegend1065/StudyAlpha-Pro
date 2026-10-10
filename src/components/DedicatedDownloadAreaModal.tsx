import React, { useState, useEffect } from 'react';
import {
  Play,
  Download,
  X,
  CheckCircle2,
  AlertCircle,
  Zap,
  FolderDown,
  ShieldCheck,
  Cpu,
  Sparkles,
  Loader2
} from 'lucide-react';
import { StudyMaterial } from '../types';
import { ActiveDownload, VideoQuality, useLectureDownload } from '../context/LectureDownloadContext';
import { SmartLectureThumbnail } from './SmartLectureThumbnail';

interface DedicatedDownloadAreaModalProps {
  activeDownload: ActiveDownload | null;
  material: StudyMaterial | null;
  isOpen: boolean;
  onClose: () => void;
  onPlayVideo: (material: StudyMaterial, quality: VideoQuality) => void;
}

export const DedicatedDownloadAreaModal: React.FC<DedicatedDownloadAreaModalProps> = ({
  activeDownload,
  material,
  isOpen,
  onClose,
  onPlayVideo
}) => {
  const { startDownload, cancelDownload } = useLectureDownload();

  // Screen Stages:
  // 1 = 'extracting_loader' (Spinning yellow ring: "Extracting Video Data...")
  // 2 = 'extracted_card' (Card with thumbnail, "FETCH COMPLETE VIDEO" button)
  // 3 = 'analyzing_qualities' (Button loading state: "ANALYZING QUALITIES...")
  // 4 = 'quality_modal' ("Select Video Quality" modal popup)
  // 5 = 'downloading' (Active chunk downloading with percentage readout up to 100%)
  const [downloadStage, setDownloadStage] = useState<
    'extracting_loader' | 'extracted_card' | 'analyzing_qualities' | 'quality_modal' | 'downloading'
  >('extracting_loader');

  const [selectedQuality, setSelectedQuality] = useState<VideoQuality>('720p HD');

  const targetMaterial = activeDownload?.material || material;

  // Reset stage on open
  useEffect(() => {
    if (!isOpen || !targetMaterial) {
      setDownloadStage('extracting_loader');
      return;
    }

    if (activeDownload && activeDownload.status === 'downloading') {
      setDownloadStage('downloading');
      return;
    }

    // Step 1: Initial extraction animation (1.2s loader)
    setDownloadStage('extracting_loader');
    const timer = setTimeout(() => {
      setDownloadStage('extracted_card');
    }, 1400);

    return () => clearTimeout(timer);
  }, [isOpen, targetMaterial?.id, activeDownload?.status]);

  if (!isOpen || !targetMaterial) return null;

  const isCompleted = activeDownload?.status === 'completed';
  const isError = activeDownload?.status === 'error';
  const progress = activeDownload?.progress || 0;
  const currentChunk = activeDownload?.currentChunk || (progress > 0 ? Math.floor((progress / 100) * 479) : 1);
  const totalChunks = activeDownload?.totalChunks || 479;

  const handleFetchClick = () => {
    setDownloadStage('analyzing_qualities');
    setTimeout(() => {
      setDownloadStage('quality_modal');
    }, 1000);
  };

  const handleStartDownloadWithQuality = (quality: VideoQuality) => {
    setSelectedQuality(quality);
    setDownloadStage('downloading');
    startDownload(targetMaterial, quality);
  };

  const handlePlayNow = () => {
    if (targetMaterial) {
      onPlayVideo(targetMaterial, selectedQuality);
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[960] flex items-center justify-center p-3 sm:p-5 bg-black/90 backdrop-blur-2xl animate-fadeIn select-none font-sans"
      onClick={onClose}
    >
      {/* Outer Card Container */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-xl rounded-[28px] border border-amber-400/40 bg-[#090e17]/98 text-white p-5 sm:p-7 shadow-[0_25px_80px_rgba(0,0,0,0.95),0_0_50px_rgba(250,204,21,0.2)] ring-1 ring-amber-400/30 overflow-hidden animate-scaleUp"
      >
        {/* Specular Refraction Top Line */}
        <div className="pointer-events-none absolute -top-px left-8 right-8 h-[2px] bg-gradient-to-r from-transparent via-amber-400 to-transparent shadow-[0_0_15px_#facc15]" />

        {/* Ambient background glow */}
        <div className="absolute -top-32 -right-32 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -left-32 w-64 h-64 bg-yellow-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* ============================================================== */}
        {/* STAGE 1: EXTRACTING VIDEO DATA LOADER (SPINNING YELLOW RING)   */}
        {/* ============================================================== */}
        {downloadStage === 'extracting_loader' && (
          <div className="py-12 flex flex-col items-center justify-center text-center space-y-4">
            <div className="relative flex items-center justify-center">
              <div className="w-16 h-16 rounded-full border-4 border-amber-400/20 border-t-amber-400 animate-spin shadow-[0_0_25px_rgba(250,204,21,0.6)]" />
              <Zap className="w-6 h-6 text-amber-400 absolute animate-pulse" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-black text-white tracking-wide">
                Extracting Video Data...
              </h2>
              <p className="text-xs text-slate-400 font-medium">
                Please wait while we secure connection to the server.
              </p>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* STAGE 2: EXTRACTED CARD VIEW WITH "FETCH COMPLETE VIDEO"       */}
        {/* ============================================================== */}
        {(downloadStage === 'extracted_card' || downloadStage === 'analyzing_qualities') && (
          <div className="space-y-5">
            {/* Header branding */}
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs font-black uppercase text-amber-400 tracking-wider">
                  STUDY ALPHA PRO
                </span>
              </div>
              <button
                onClick={onClose}
                className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Main Video Extraction Card */}
            <div className="flex flex-col sm:flex-row gap-4 items-center bg-black/60 rounded-2xl p-3.5 border border-white/10">
              {/* Thumbnail preview */}
              <div className="relative w-full sm:w-44 aspect-video rounded-xl overflow-hidden bg-slate-950 border border-white/10 shrink-0">
                <SmartLectureThumbnail
                  url={targetMaterial.driveUrl || targetMaterial.pdfUrl}
                  thumbnailUrl={targetMaterial.thumbnailUrl}
                  title={targetMaterial.title}
                  chapter={targetMaterial.chapter}
                />
              </div>

              {/* Lecture Metadata */}
              <div className="flex-1 space-y-2 text-left min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md bg-amber-400/20 text-amber-300 border border-amber-400/40 font-mono text-[10px] font-black">
                    VIDEO ID: {targetMaterial.id.slice(-5) || '30502'}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 font-mono text-[10px]">
                    Class 10th
                  </span>
                </div>

                <h3 className="text-sm font-black text-white leading-snug line-clamp-2">
                  {targetMaterial.title}
                </h3>

                <p className="text-[11px] text-slate-400 leading-tight">
                  File will be downloaded in secure .mp4 format (Playable in MX Player)
                </p>

                {/* Badges */}
                <div className="flex items-center gap-2 pt-1">
                  <span className="inline-flex items-center gap-1 text-[9.5px] font-black px-2 py-0.5 rounded bg-amber-400/10 text-amber-300 border border-amber-400/30">
                    <Zap className="w-3 h-3 text-amber-400" />
                    RAM Intensive
                  </span>
                  <span className="inline-flex items-center gap-1 text-[9.5px] font-black px-2 py-0.5 rounded bg-emerald-400/10 text-emerald-300 border border-emerald-400/30">
                    <ShieldCheck className="w-3 h-3 text-emerald-400" />
                    Keep Tab Open
                  </span>
                </div>
              </div>
            </div>

            {/* Fetch Button */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleFetchClick}
                disabled={downloadStage === 'analyzing_qualities'}
                className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 font-black text-sm shadow-[0_0_25px_rgba(250,204,21,0.5)] active:scale-98 transition cursor-pointer"
              >
                {downloadStage === 'analyzing_qualities' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                    <span>ANALYZING QUALITIES...</span>
                  </>
                ) : (
                  <>
                    <Zap className="w-4 h-4 fill-slate-950" />
                    <span>FETCH COMPLETE VIDEO</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2 text-xs font-bold text-slate-400 hover:text-white transition cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* STAGE 3: SELECT VIDEO QUALITY MODAL POPUP                      */}
        {/* ============================================================== */}
        {downloadStage === 'quality_modal' && (
          <div className="space-y-4 py-2 animate-fadeIn">
            <div className="text-center space-y-1">
              <h3 className="text-base font-black text-white">Select Video Quality</h3>
              <p className="text-xs text-slate-400">Choose preferred resolution to download</p>
            </div>

            <div className="space-y-2.5 max-w-sm mx-auto">
              {[
                { label: '1080p Full HD' as VideoQuality, resolution: '1080p Full HD', isBest: true },
                { label: '720p HD' as VideoQuality, resolution: '720p HD', isBest: false },
                { label: '480p SD' as VideoQuality, resolution: '480p SD', isBest: false },
                { label: 'Auto' as VideoQuality, resolution: '240p Data Saver', isBest: false }
              ].map((opt) => (
                <button
                  key={opt.resolution}
                  onClick={() => handleStartDownloadWithQuality(opt.label)}
                  className={`w-full flex items-center justify-between p-3.5 rounded-2xl border transition active:scale-98 cursor-pointer ${
                    opt.isBest
                      ? 'border-amber-400 bg-amber-400/15 text-white shadow-[0_0_15px_rgba(250,204,21,0.3)]'
                      : 'border-slate-800 bg-black/60 hover:border-slate-700 text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-amber-400/20 text-amber-400">
                      <FolderDown className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-xs">{opt.resolution}</span>
                  </div>
                  <Download className="w-4 h-4 text-amber-400" />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setDownloadStage('extracted_card')}
              className="w-full py-2 text-xs font-bold text-slate-400 hover:text-white transition cursor-pointer mt-2"
            >
              Cancel
            </button>
          </div>
        )}

        {/* ============================================================== */}
        {/* STAGE 4: ACTIVE CHUNK DOWNLOADING ENGINE CARD                  */}
        {/* ============================================================== */}
        {downloadStage === 'downloading' && (
          <div className="space-y-5">
            {/* Header branding */}
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-2 w-2 rounded-full bg-amber-400 animate-ping" />
                <span className="text-xs font-black uppercase text-amber-400 tracking-wider">
                  STUDY ALPHA PRO
                </span>
              </div>
              <button
                onClick={onClose}
                className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Lecture Details */}
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 font-mono text-[10px] font-black border border-amber-400/30">
                  VIDEO ID: {targetMaterial.id.slice(-5) || '30502'}
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[10px] font-bold">
                  {selectedQuality}
                </span>
              </div>
              <h2 className="text-base font-black text-white leading-snug">
                {targetMaterial.title}
              </h2>
            </div>

            {/* Status Indicator */}
            <div className="flex items-center justify-between bg-black/60 p-3 rounded-xl border border-white/10">
              <div className="flex items-center gap-2 text-amber-300 text-xs font-bold">
                <Cpu className="w-4 h-4 text-amber-400 animate-spin" />
                <span>
                  {progress === 0 ? 'Analyzing Manifest...' : 'Downloading Video Parts...'}
                </span>
              </div>
              <span className="font-mono text-amber-400 text-lg font-black">
                {progress}%
              </span>
            </div>

            {/* Percentage Bar */}
            <div className="space-y-2">
              <div className="relative h-4 w-full rounded-full bg-slate-950 border border-amber-400/30 overflow-hidden p-0.5 shadow-inner">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-300 shadow-[0_0_20px_#facc15] transition-all duration-300 relative overflow-hidden"
                  style={{ width: `${Math.max(progress, 3)}%` }}
                >
                  <div className="absolute inset-0 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.5),transparent)] animate-shimmer" />
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span>
                  Chunk {currentChunk} of {totalChunks}
                </span>
                <span className="text-rose-400 font-bold uppercase tracking-wider">
                  DO NOT CLOSE TAB
                </span>
              </div>
            </div>

            {/* Completed state */}
            {isCompleted && (
              <div className="p-4 rounded-2xl bg-emerald-950/40 border border-emerald-500/40 text-center space-y-2 animate-fadeIn">
                <div className="flex items-center justify-center gap-2 text-emerald-400 font-black text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>DOWNLOAD COMPLETED!</span>
                </div>
                <p className="text-xs text-slate-300">
                  File successfully extracted &amp; saved to device.
                </p>
                <button
                  onClick={handlePlayNow}
                  className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition cursor-pointer"
                >
                  Play Lecture
                </button>
              </div>
            )}

            {/* Error state */}
            {isError && (
              <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-center text-xs text-rose-300 font-bold">
                <AlertCircle className="w-4 h-4 mx-auto mb-1 text-rose-400" />
                <span>Stream paused. Retrying connection...</span>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2 text-xs font-bold text-slate-400 hover:text-white transition cursor-pointer"
            >
              {isCompleted ? 'Close' : 'Minimize Window'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
