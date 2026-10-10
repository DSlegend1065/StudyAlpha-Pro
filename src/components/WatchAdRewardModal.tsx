import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Clock,
  CheckCircle,
  Copy,
  Check,
  X,
  Play,
  Pause,
  Gift,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  Zap,
  Lock,
  Hourglass,
  Tv,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  ExternalLink,
  DollarSign,
  Tag,
  Eye,
  Award,
  Video,
  Layers
} from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { generate25HourAdRewardKey } from '../utils/secretKeyVault';
import { getDeviceFingerprint } from '../utils/security';
import { triggerHaptic, playSound } from '../utils/soundAndHaptics';
import { parseVideoSource } from '../utils/driveUtils';

interface WatchAdRewardModalProps {
  isOpen: boolean;
  onClose: () => void;
}

// 4 minutes = 240 seconds
const TOTAL_AD_DURATION_SECONDS = 240;

interface PopUpAdItem {
  id: string;
  title: string;
  description: string;
  badge: string;
  imageUrl?: string;
  buttonText: string;
  linkUrl: string;
}

const DEFAULT_POPUP_ADS: PopUpAdItem[] = [
  {
    id: 'ad-1',
    title: 'Class 10th Board Exam Formula Sheet Pass',
    description: 'Download 100% free chapter-wise Physics & Chemistry formula PDF cheat sheets.',
    badge: 'SPECIAL SPONSOR AD',
    imageUrl: '/aarambh-batch.jpeg',
    buttonText: 'GET FREE PDF',
    linkUrl: 'https://t.me/Studyalphapro'
  },
  {
    id: 'ad-2',
    title: 'Study Alpha Pro VIP Student Pass',
    description: 'Unlock 365-day full access to all Class 10th video lectures & sample test papers.',
    badge: 'EXCLUSIVE OFFER',
    imageUrl: '/a_polished_high_contrast_futuristic_neon_gaming.png',
    buttonText: 'JOIN VIP PASS',
    linkUrl: 'https://wa.me/918018222106'
  },
  {
    id: 'ad-3',
    title: 'Official Telegram Study Community',
    description: 'Join 15,000+ Class 10th students for daily quiz practice and instant updates.',
    badge: 'FEATURED AD PARTNER',
    buttonText: 'JOIN TELEGRAM',
    linkUrl: 'https://t.me/Studyalphapro'
  }
];

export const WatchAdRewardModal: React.FC<WatchAdRewardModalProps> = ({ isOpen, onClose }) => {
  const {
    profile,
    isAdmin,
    redeemActivationKey,
    hapticsEnabled,
    soundEnabled,
    canGenerateKey,
    keyLockInfo,
    keyLockRemainingMs,
    remainingMs,
    lockKeyGeneration
  } = useAuth();

  const [isPlaying, setIsPlaying] = useState(true);
  const [secondsLeft, setSecondsLeft] = useState(TOTAL_AD_DURATION_SECONDS);
  const [isCompleted, setIsCompleted] = useState(false);
  const [generatedKey, setGeneratedKey] = useState<string>('');
  const [isActivating, setIsActivating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [tabWarning, setTabWarning] = useState(false);

  // Video Ad & Pop-Up Ad Config State
  const [videoAdUrl, setVideoAdUrl] = useState<string>(() => {
    return localStorage.getItem('study_alpha_ad_video_url') || '';
  });
  const [adTitle, setAdTitle] = useState<string>('Sponsored Video Ad & Reward Partner');

  // Interactive Pop-Up Ad Overlay State inside the player section
  const [activePopUpAd, setActivePopUpAd] = useState<PopUpAdItem | null>(null);
  const [popupIndex, setPopupIndex] = useState(0);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const popupTimerRef = useRef<NodeJS.Timeout | null>(null);
  const videoPlayerRef = useRef<HTMLDivElement>(null);

  // Check if key generation is locked
  const effectiveLockMs = Math.max(keyLockRemainingMs, !isAdmin && remainingMs < Infinity ? remainingMs : 0);
  const isGenerationLocked = !isAdmin && (!canGenerateKey || effectiveLockMs > 0);

  // Fetch configured Ad Settings in real-time from Firestore
  useEffect(() => {
    if (!isOpen) return;

    // Read local cache first
    const localVideoUrl = localStorage.getItem('study_alpha_ad_video_url');
    const localTitle = localStorage.getItem('study_alpha_ad_title');
    if (localVideoUrl) setVideoAdUrl(localVideoUrl);
    if (localTitle) setAdTitle(localTitle);

    // Subscribe to real-time ad updates from Admin
    const unsub = onSnapshot(
      doc(db, 'config', 'ads'),
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          if (data?.videoAdUrl !== undefined) {
            setVideoAdUrl(data.videoAdUrl || '');
          }
          if (data?.adTitle) {
            setAdTitle(data.adTitle);
          }
        }
      },
      (err) => {
        console.warn('Real-time ad config sync note:', err);
      }
    );

    return () => unsub();
  }, [isOpen]);

  // Reset state when opening modal
  useEffect(() => {
    if (isOpen) {
      setSecondsLeft(TOTAL_AD_DURATION_SECONDS);
      setIsPlaying(true);
      setIsCompleted(false);
      setGeneratedKey('');
      setIsActivating(false);
      setCopied(false);
      setTabWarning(false);
      setActivePopUpAd(null);
      setPopupIndex(0);
    }
  }, [isOpen]);

  // Tab focus detection (pauses timer if student leaves tab)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && !isCompleted && isOpen && !isGenerationLocked) {
        setIsPlaying(false);
        setTabWarning(true);
      } else if (!document.hidden && !isCompleted && isOpen && !isGenerationLocked) {
        setTabWarning(false);
        setIsPlaying(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isCompleted, isOpen, isGenerationLocked]);

  // Pop-Up Ads Trigger Interval (Pops up inside ad section every 40 seconds)
  useEffect(() => {
    if (!isOpen || isCompleted || isGenerationLocked || !isPlaying) return;

    popupTimerRef.current = setInterval(() => {
      const nextAd = DEFAULT_POPUP_ADS[popupIndex % DEFAULT_POPUP_ADS.length];
      setActivePopUpAd(nextAd);
      setPopupIndex((prev) => prev + 1);
      triggerHaptic('light', hapticsEnabled);
    }, 40000);

    return () => {
      if (popupTimerRef.current) clearInterval(popupTimerRef.current);
    };
  }, [isOpen, isCompleted, isGenerationLocked, isPlaying, popupIndex, hapticsEnabled]);

  // Main 4-Minute Countdown Timer (240s)
  useEffect(() => {
    if (!isOpen || !isPlaying || isCompleted || isGenerationLocked) return;

    timerRef.current = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current!);
          handleAdCompleted();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isOpen, isPlaying, isCompleted, isGenerationLocked]);

  const handleAdCompleted = async () => {
    setIsCompleted(true);
    setActivePopUpAd(null);
    triggerHaptic('success', hapticsEnabled);
    playSound('key', soundEnabled);
    const deviceId = getDeviceFingerprint();
    const newKey = generate25HourAdRewardKey(deviceId);
    setGeneratedKey(newKey);

    // Lock future key re-creations for 25 hours until expiry
    await lockKeyGeneration(newKey, 25);
  };

  const handleClaimNow = async () => {
    if (!generatedKey) return;
    setIsActivating(true);
    triggerHaptic('medium', hapticsEnabled);

    const res = await redeemActivationKey(generatedKey);
    setIsActivating(false);

    if (res.success) {
      triggerHaptic('success', hapticsEnabled);
      setTimeout(() => {
        onClose();
      }, 1000);
    }
  };

  const handleCopyKey = (textToCopy: string) => {
    if (!textToCopy) return;
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    triggerHaptic('light', hapticsEnabled);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!isOpen) return null;

  // Formatting calculations
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const formattedTime = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const progressPercent = Math.min(100, Math.round(((TOTAL_AD_DURATION_SECONDS - secondsLeft) / TOTAL_AD_DURATION_SECONDS) * 100));

  const lockHours = Math.floor(effectiveLockMs / (3600 * 1000));
  const lockMins = Math.floor((effectiveLockMs % (3600 * 1000)) / 60000);
  const lockSecs = Math.floor((effectiveLockMs % 60000) / 1000);
  const activeKeyDisplay = profile?.licenseKey || keyLockInfo?.key || 'ACTIVE-KEY';

  // Parsed Video Ad Source
  const parsedSource = videoAdUrl ? parseVideoSource(videoAdUrl) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-xl p-2 sm:p-4 select-none animate-fadeIn">
      <div
        ref={videoPlayerRef}
        className={`relative w-full max-w-2xl rounded-3xl border border-white/20 bg-slate-950 p-4 sm:p-6 shadow-2xl text-white transition-all ${
          isFullscreen ? 'fixed inset-0 max-w-none rounded-none h-full z-50' : ''
        }`}
      >
        {/* Top Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3.5 mb-3.5">
          <div className="flex items-center gap-2.5">
            <div className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
              isGenerationLocked
                ? 'bg-rose-500/20 border-rose-400/40 text-rose-400'
                : 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/30'
            }`}>
              {isGenerationLocked ? <Lock className="w-5 h-5" /> : <Tv className="w-5 h-5 animate-pulse" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1.5 rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[9px] font-black text-amber-300 uppercase tracking-wider">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-ping" />
                  🎬 VIDEO &amp; POP-UP ADS STREAM
                </span>
                <span className="text-[10px] font-mono text-emerald-400 font-bold hidden sm:inline">
                  4-Min Reward Area
                </span>
              </div>
              <h3 className="text-xs sm:text-sm font-black text-white mt-0.5">
                {isGenerationLocked ? 'Key Generation Locked' : 'Watch 4-Min Sponsored Video & Pop-Up Ads for Free Key'}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsFullscreen(!isFullscreen)}
              className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-white/10 transition"
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-white/10 transition"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ============================================================== */}
        {/* CASE 1: KEY GENERATION LOCKED VIEW                            */}
        {/* ============================================================== */}
        {isGenerationLocked ? (
          <div className="space-y-4 animate-fadeIn py-2">
            <div className="rounded-2xl border border-rose-500/30 bg-rose-950/40 p-4 text-center space-y-2">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/20 border border-rose-400/40 text-rose-400">
                <Hourglass className="w-6 h-6 animate-pulse" />
              </div>
              <h4 className="text-sm font-black text-white">
                Active Key Running &bull; Generation Locked
              </h4>
              <p className="text-xs text-slate-300 max-w-sm mx-auto leading-relaxed">
                You already have an active access pass on this device. You cannot generate or re-create another key until your current access expires.
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#000000] p-4 space-y-2.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block text-center">
                YOUR CURRENT ACTIVE KEY
              </span>
              <div className="text-lg sm:text-xl font-black font-mono tracking-widest text-amber-300 text-center py-2 bg-white/5 rounded-xl border border-white/5 select-all">
                {activeKeyDisplay}
              </div>
              <div className="text-center pt-1">
                <span className="text-[11px] font-bold text-slate-400 block mb-1">
                  Time Remaining on Current Key:
                </span>
                <div className="flex items-center justify-center gap-2 font-mono text-base font-black text-cyan-300">
                  <span className="bg-slate-900 border border-white/10 px-2 py-1 rounded-lg">{String(lockHours).padStart(2, '0')}h</span>
                  <span>:</span>
                  <span className="bg-slate-900 border border-white/10 px-2 py-1 rounded-lg">{String(lockMins).padStart(2, '0')}m</span>
                  <span>:</span>
                  <span className="bg-slate-900 border border-white/10 px-2 py-1 rounded-lg animate-pulse">{String(lockSecs).padStart(2, '0')}s</span>
                </div>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-full rounded-2xl bg-blue-600 hover:bg-blue-500 py-3 text-xs font-black uppercase tracking-wider text-white shadow-lg transition active:scale-95 cursor-pointer"
            >
              Continue to Study Alpha Pro
            </button>
          </div>
        ) : (
          /* ============================================================== */
          /* CASE 2: VIDEO ADS & POP-UP ADS SECTION                         */
          /* ============================================================== */
          <>
            {tabWarning && (
              <div className="mb-3 rounded-2xl bg-amber-500/20 border border-amber-500/40 p-2.5 text-xs text-amber-300 flex items-center gap-2 animate-bounce">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
                <span>Ad stream paused! Please keep this window active to complete the 4-minute ad watch and receive your key.</span>
              </div>
            )}

            {!isCompleted ? (
              <div className="space-y-3.5">
                {/* Countdown & Stream Progress Strip */}
                <div className="flex items-center justify-between text-xs font-black">
                  <span className="flex items-center gap-1.5 text-amber-400">
                    <Clock className="w-3.5 h-3.5 animate-spin" />
                    <span>Ad Progress: {formattedTime} / 04:00</span>
                  </span>
                  <span className="flex items-center gap-1 text-slate-400 font-mono text-[11px]">
                    <Tag className="w-3.5 h-3.5 text-amber-400" />
                    <span>Sponsored Video Ad</span>
                    <span className="text-cyan-400 ml-1">({progressPercent}%)</span>
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden border border-white/10">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 via-orange-400 to-emerald-400 transition-all duration-1000 ease-linear rounded-full"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>

                {/* ============================================================== */}
                {/* VIDEO & POP-UP AD SECTION PLAYER                               */}
                {/* ============================================================== */}
                <div className="relative overflow-hidden rounded-2xl bg-slate-900 border border-white/15 shadow-2xl min-h-[260px] sm:min-h-[310px] flex flex-col justify-between">
                  {/* Custom / Configured Video Ad Source */}
                  {parsedSource && parsedSource.streamUrl ? (
                    <div className="relative w-full h-[260px] sm:h-[310px] bg-black">
                      {parsedSource.type === 'direct_video' ? (
                        <video
                          src={parsedSource.streamUrl}
                          autoPlay
                          playsInline
                          controls
                          muted={isMuted}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <iframe
                          src={parsedSource.streamUrl}
                          className="w-full h-full border-0"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          title="Sponsored Video Ad Stream"
                        />
                      )}
                    </div>
                  ) : (
                    /* Built-in High-Impact Commercial Video Ad Stream */
                    <div className="relative p-5 flex-1 flex flex-col justify-between bg-gradient-to-br from-slate-950 via-slate-900 to-amber-950/40">
                      {/* Top Ad Badges */}
                      <div className="flex items-center justify-between gap-2 z-10">
                        <div className="flex items-center gap-2">
                          <span className="flex items-center gap-1.5 rounded-full bg-amber-500 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest text-slate-950 shadow">
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-950 animate-ping" />
                            SPONSORED AD PLAYING
                          </span>
                          <span className="rounded-md bg-black/70 backdrop-blur-xs px-2 py-0.5 text-[10px] font-bold text-amber-200 border border-amber-500/30">
                            Partner Reward Stream
                          </span>
                        </div>

                        <div className="flex items-center gap-1 bg-black/60 px-2 py-0.5 rounded-full border border-white/10 text-[10px] text-emerald-400 font-mono font-bold">
                          <span>● 1080p HD</span>
                        </div>
                      </div>

                      {/* Video Ad Center Visual Box */}
                      <div className="my-4 space-y-3 z-10 text-center max-w-md mx-auto">
                        <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 border border-amber-400/30 px-3 py-1 text-[11px] font-mono text-amber-300 font-bold">
                          <DollarSign className="w-3.5 h-3.5 text-amber-400" />
                          <span>4-Minute Sponsor Key Reward</span>
                        </div>
                        <h4 className="text-base sm:text-lg font-black text-white leading-snug">
                          {adTitle}
                        </h4>
                        <p className="text-xs text-slate-300 leading-relaxed font-medium bg-black/50 p-3 rounded-2xl border border-white/10 backdrop-blur-xs">
                          Keep this 4-minute video &amp; pop-up ad stream open. Once the progress reaches 100%, your 25-Hour Key Code will automatically unlock!
                        </p>
                      </div>

                      {/* Dynamic Sound & Controls Bar */}
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 z-10">
                        <div className="flex items-center gap-2 text-[11px] font-bold text-slate-400">
                          <Tv className="w-4 h-4 text-amber-400 animate-pulse" />
                          <span>Video Ad Stream Active</span>
                        </div>

                        <button
                          onClick={() => setIsMuted(!isMuted)}
                          className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-black/60 border border-white/10 text-xs font-bold text-slate-200 hover:text-white"
                        >
                          {isMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
                          <span>{isMuted ? 'Unmute' : 'Muted'}</span>
                        </button>
                      </div>

                      {/* Dynamic Background Pattern */}
                      <div className="absolute inset-0 bg-[radial-gradient(#f59e0b_1px,transparent_1px)] [background-size:20px_20px] opacity-10 pointer-events-none" />
                    </div>
                  )}

                  {/* ============================================================== */}
                  {/* INTERACTIVE POP-UP AD OVERLAY INSIDE THIS SECTION ONLY          */}
                  {/* ============================================================== */}
                  {activePopUpAd && (
                    <div className="absolute inset-x-3 bottom-3 z-30 animate-fadeIn">
                      <div className="relative rounded-2xl border-2 border-amber-400/80 bg-slate-950/95 p-3.5 shadow-2xl backdrop-blur-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-white">
                        
                        {/* Close Pop-Up Ad Button */}
                        <button
                          onClick={() => setActivePopUpAd(null)}
                          className="absolute -top-2 -right-2 rounded-full bg-slate-900 border border-amber-400/50 p-1 text-slate-300 hover:text-white shadow-lg"
                          title="Dismiss Ad"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>

                        <div className="flex items-start gap-3">
                          {activePopUpAd.imageUrl && (
                            <img
                              src={activePopUpAd.imageUrl}
                              alt="Pop-Up Ad"
                              loading="eager"
                              decoding="async"
                              className="h-12 w-12 rounded-xl object-cover border border-amber-400/50 shrink-0"
                            />
                          )}
                          <div className="space-y-0.5">
                            <span className="inline-block rounded bg-amber-500/20 text-amber-300 border border-amber-400/30 px-1.5 py-0.2 text-[9px] font-black uppercase">
                              {activePopUpAd.badge}
                            </span>
                            <h5 className="text-xs font-black text-white leading-tight">
                              {activePopUpAd.title}
                            </h5>
                            <p className="text-[11px] text-slate-300 leading-snug">
                              {activePopUpAd.description}
                            </p>
                          </div>
                        </div>

                        <a
                          href={activePopUpAd.linkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full sm:w-auto text-center shrink-0 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 uppercase tracking-wider transition active:scale-95 shadow-md flex items-center justify-center gap-1.5"
                        >
                          <span>{activePopUpAd.buttonText}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>

                      </div>
                    </div>
                  )}

                </div>

                {/* Pop-Up Ads Banner Ticker Strip */}
                <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-900/90 border border-white/10 px-3 py-2 text-xs">
                  <div className="flex items-center gap-1 text-[10px] font-bold text-amber-400 shrink-0">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Pop-Up Ad Sponsor:</span>
                  </div>
                  <div className="min-w-0 truncate text-[11px] text-slate-300 font-medium">
                    <span>Watch full 4-minute ad stream to receive 25-Hour Key Code</span>
                  </div>
                  <button
                    onClick={() => {
                      const nextAd = DEFAULT_POPUP_ADS[popupIndex % DEFAULT_POPUP_ADS.length];
                      setActivePopUpAd(nextAd);
                      setPopupIndex((prev) => prev + 1);
                    }}
                    className="text-[10px] font-black text-amber-300 hover:underline shrink-0 ml-auto"
                  >
                    View Pop-Up Ad ↗
                  </button>
                </div>

              </div>
            ) : (
              /* ============================================================== */
              /* CASE 3: AD COMPLETED - CLAIM 25-HOUR KEY                       */
              /* ============================================================== */
              <div className="space-y-4 animate-fadeIn py-2 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-400/40 shadow-xl">
                  <CheckCircle className="w-8 h-8" />
                </div>

                <div className="space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 rounded-full">
                    🎉 4-MINUTE AD STREAM COMPLETED!
                  </span>
                  <h3 className="text-lg font-black text-white pt-2">
                    Your 25-Hour Access Key is Ready
                  </h3>
                  <p className="text-xs text-slate-300">
                    Click <strong>Activate 25-Hour Pass Now</strong> to immediately start full access.
                  </p>
                </div>

                {/* Unlocked Key Box */}
                <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 block">
                    YOUR UNLOCKED KEY CODE
                  </span>
                  <div className="flex items-center justify-center gap-2">
                    <span className="text-xl sm:text-2xl font-black font-mono tracking-widest text-amber-300 bg-black/60 px-4 py-2 rounded-xl border border-white/10 select-all">
                      {generatedKey}
                    </span>
                    <button
                      onClick={() => handleCopyKey(generatedKey)}
                      className="p-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black transition active:scale-95 shadow cursor-pointer"
                      title="Copy Key Code"
                    >
                      {copied ? <Check className="w-5 h-5 text-emerald-950" /> : <Copy className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                <button
                  onClick={handleClaimNow}
                  disabled={isActivating}
                  className="w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 py-3.5 text-xs sm:text-sm font-black uppercase tracking-wider text-slate-950 shadow-xl transition active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Zap className="w-4 h-4 fill-current" />
                  <span>{isActivating ? 'Activating Key Pass...' : 'Activate 25-Hour Pass Now'}</span>
                </button>
              </div>
            )}
          </>
        )}

      </div>
    </div>
  );
};
