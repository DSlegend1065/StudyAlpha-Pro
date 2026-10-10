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
  Layers,
  ShieldAlert,
  RefreshCw,
  BookOpen,
  FileText,
  Flame,
  ChevronDown
} from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { generate69HourAdRewardKey } from '../utils/secretKeyVault';
import { getDeviceFingerprint } from '../utils/security';
import { triggerHaptic, playSound } from '../utils/soundAndHaptics';
import { parseVideoSource } from '../utils/driveUtils';
import { AdSenseUnit } from './AdSenseUnit';
import { detectAdBlocker } from '../utils/adBlockerDetector';
import { AD_PAGE_CHAPTERS } from '../data/adPageContent';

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

  // Secret AI Ad Blocker Detector State
  const [adBlockerDetected, setAdBlockerDetected] = useState(false);
  const [isScanningAdBlocker, setIsScanningAdBlocker] = useState(false);

  // Video Ad & Pop-Up Ad Config State
  const [videoAdUrl, setVideoAdUrl] = useState<string>(() => {
    return localStorage.getItem('study_alpha_ad_video_url') || '';
  });
  const [adTitle, setAdTitle] = useState<string>('Sponsored Video Ad & Reward Partner');

  // Interactive Pop-Up Ad Overlay State
  const [activePopUpAd, setActivePopUpAd] = useState<PopUpAdItem | null>(null);
  const [popupIndex, setPopupIndex] = useState(0);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const popupTimerRef = useRef<NodeJS.Timeout | null>(null);
  const modalContainerRef = useRef<HTMLDivElement>(null);

  // Check if key generation is locked
  const effectiveLockMs = Math.max(keyLockRemainingMs, !isAdmin && remainingMs < Infinity ? remainingMs : 0);
  const isGenerationLocked = !isAdmin && (!canGenerateKey || effectiveLockMs > 0);

  // Secret AI Ad Blocker Scan Function
  const runAdBlockerScan = async () => {
    setIsScanningAdBlocker(true);
    const res = await detectAdBlocker();
    setIsScanningAdBlocker(false);

    if (res.isBlocked) {
      setAdBlockerDetected(true);
      setIsPlaying(false); // Pause timer when ad blocker is active
    } else {
      setAdBlockerDetected(false);
      if (!tabWarning && !isCompleted && !isGenerationLocked) {
        setIsPlaying(true);
      }
    }
  };

  // Continuous background ad blocker detector loop
  useEffect(() => {
    if (!isOpen || isCompleted || isGenerationLocked) return;

    runAdBlockerScan();
    const interval = setInterval(runAdBlockerScan, 3500);

    return () => clearInterval(interval);
  }, [isOpen, isCompleted, isGenerationLocked]);

  // Subscribe to real-time ad updates from Admin
  useEffect(() => {
    if (!isOpen) return;

    const localVideoUrl = localStorage.getItem('study_alpha_ad_video_url');
    const localTitle = localStorage.getItem('study_alpha_ad_title');
    if (localVideoUrl) setVideoAdUrl(localVideoUrl);
    if (localTitle) setAdTitle(localTitle);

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
      setAdBlockerDetected(false);
    }
  }, [isOpen]);

  // Tab focus detection (pauses timer if student leaves tab)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && !isCompleted && isOpen && !isGenerationLocked) {
        setIsPlaying(false);
        setTabWarning(true);
      } else if (!document.hidden && !isCompleted && isOpen && !isGenerationLocked && !adBlockerDetected) {
        setTabWarning(false);
        setIsPlaying(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isCompleted, isOpen, isGenerationLocked, adBlockerDetected]);

  // Pop-Up Ads Trigger Interval (Pops up every 35 seconds)
  useEffect(() => {
    if (!isOpen || isCompleted || isGenerationLocked || !isPlaying || adBlockerDetected) return;

    popupTimerRef.current = setInterval(() => {
      const nextAd = DEFAULT_POPUP_ADS[popupIndex % DEFAULT_POPUP_ADS.length];
      setActivePopUpAd(nextAd);
      setPopupIndex((prev) => prev + 1);
      triggerHaptic('light', hapticsEnabled);
    }, 35000);

    return () => {
      if (popupTimerRef.current) clearInterval(popupTimerRef.current);
    };
  }, [isOpen, isCompleted, isGenerationLocked, isPlaying, adBlockerDetected, popupIndex, hapticsEnabled]);

  // Main 4-Minute Countdown Timer (240s)
  useEffect(() => {
    if (!isOpen || !isPlaying || isCompleted || isGenerationLocked || adBlockerDetected) return;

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
  }, [isOpen, isPlaying, isCompleted, isGenerationLocked, adBlockerDetected]);

  const handleAdCompleted = async () => {
    setIsCompleted(true);
    setActivePopUpAd(null);
    triggerHaptic('success', hapticsEnabled);
    playSound('key', soundEnabled);
    const deviceId = getDeviceFingerprint();
    const newKey = generate69HourAdRewardKey(deviceId);
    setGeneratedKey(newKey);

    // Lock future key re-creations for 69 hours until expiry
    await lockKeyGeneration(newKey, 69);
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

  const parsedSource = videoAdUrl ? parseVideoSource(videoAdUrl) : null;

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/95 backdrop-blur-2xl p-0 sm:p-4 select-none animate-fadeIn overflow-hidden">
      <div
        ref={modalContainerRef}
        className={`relative w-full max-w-4xl h-full sm:h-[92vh] sm:rounded-3xl border-0 sm:border border-white/20 bg-slate-950 shadow-2xl text-white flex flex-col transition-all overflow-hidden ${
          isFullscreen ? 'fixed inset-0 max-w-none rounded-none h-full z-50' : ''
        }`}
      >
        {/* ============================================================== */}
        {/* STICKY TOP HEADER CONTROL BAR                                 */}
        {/* ============================================================== */}
        <div className="sticky top-0 z-40 bg-slate-900/95 backdrop-blur-xl border-b border-white/10 px-4 py-3 shrink-0 flex items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border ${
              adBlockerDetected
                ? 'bg-rose-500/20 border-rose-500 text-rose-400 animate-bounce'
                : isGenerationLocked
                ? 'bg-rose-500/20 border-rose-400/40 text-rose-400'
                : 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/30'
            }`}>
              {adBlockerDetected ? <ShieldAlert className="w-5 h-5" /> : isGenerationLocked ? <Lock className="w-5 h-5" /> : <Flame className="w-5 h-5 animate-pulse" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider border ${
                  adBlockerDetected
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                    : 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                }`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${adBlockerDetected ? 'bg-rose-500 animate-ping' : 'bg-amber-400 animate-ping'}`} />
                  {adBlockerDetected ? '🚫 AD BLOCKER DETECTED' : '🎬 10k WORD AD & STUDY STREAM'}
                </span>

                <span className="text-[10px] font-mono text-cyan-400 font-bold hidden md:inline-flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-400" />
                  <span>Secret AI Guard Active</span>
                </span>
              </div>

              <h3 className="text-xs sm:text-sm font-black text-white truncate mt-0.5">
                {adBlockerDetected
                  ? 'PAUSED: Disable Ad Blocker to Resume'
                  : isGenerationLocked
                  ? 'Key Generation Locked'
                  : 'Study Alpha Pro Ad Stream & 69-Hour Free Pass Generator'}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isGenerationLocked && !isCompleted && (
              <div className="hidden sm:flex items-center gap-2 bg-black/60 border border-amber-500/30 px-3 py-1.5 rounded-2xl">
                <Clock className="w-4 h-4 text-amber-400 animate-spin" />
                <span className="font-mono text-xs font-black text-amber-300">{formattedTime}</span>
              </div>
            )}

            <button
              onClick={() => setIsFullscreen(!isFullscreen)}
              className="rounded-xl p-2 text-slate-400 hover:text-white hover:bg-white/10 transition"
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
            <button
              onClick={onClose}
              className="rounded-xl p-2 text-slate-400 hover:text-white hover:bg-white/10 transition"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ============================================================== */}
        {/* AD BLOCKER DETECTED WARNING BANNER (PERSISTENT AT TOP)          */}
        {/* ============================================================== */}
        {adBlockerDetected && (
          <div className="bg-rose-950/90 border-b border-rose-500/50 p-3 sm:p-4 shrink-0 text-white animate-fadeIn flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xl">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-6 h-6 text-rose-400 shrink-0 mt-0.5 animate-pulse" />
              <div className="space-y-1 text-center sm:text-left">
                <div className="flex items-center gap-2 justify-center sm:justify-start">
                  <span className="bg-rose-500 text-white text-[9px] font-black px-2 py-0.5 rounded uppercase tracking-wider">
                    SECRET AI DETECTED AD BLOCKER
                  </span>
                  <span className="text-xs font-mono font-bold text-rose-300">TIMER PAUSED AT {formattedTime}</span>
                </div>
                <p className="text-xs text-rose-100 font-medium leading-relaxed max-w-xl">
                  Our secret AI engine detected an active <strong>Ad Blocker extension or Shield (uBlock, AdBlock, Brave, AdGuard)</strong>. The 4-minute ad watch timer is <strong>PAUSED</strong> until you turn off your ad blocker or whitelist <strong>Study Alpha Pro</strong>.
                </p>
              </div>
            </div>

            <button
              onClick={runAdBlockerScan}
              disabled={isScanningAdBlocker}
              className="shrink-0 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-4 py-2.5 text-xs uppercase tracking-wider shadow-lg transition active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isScanningAdBlocker ? 'animate-spin' : ''}`} />
              <span>{isScanningAdBlocker ? 'Scanning...' : 'Re-Scan & Resume Timer'}</span>
            </button>
          </div>
        )}

        {/* Tab Switch Warning */}
        {tabWarning && !adBlockerDetected && (
          <div className="bg-amber-500/20 border-b border-amber-500/40 p-2.5 text-xs text-amber-300 flex items-center justify-center gap-2 animate-bounce shrink-0">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Ad stream paused! Please keep this window active to complete the 4-minute ad watch.</span>
          </div>
        )}

        {/* ============================================================== */}
        {/* MAIN SCROLLABLE CONTENT BODY (10k WORDS + ADS + REWARD)         */}
        {/* ============================================================== */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 scrollbar-thin scrollbar-thumb-slate-800">
          
          {/* ============================================================== */}
          {/* CASE 1: KEY GENERATION LOCKED VIEW                            */}
          {/* ============================================================== */}
          {isGenerationLocked ? (
            <div className="space-y-6 max-w-2xl mx-auto py-6">
              <div className="rounded-3xl border border-rose-500/30 bg-rose-950/40 p-6 text-center space-y-3">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/20 border border-rose-400/40 text-rose-400">
                  <Hourglass className="w-7 h-7 animate-pulse" />
                </div>
                <h4 className="text-base font-black text-white">
                  Active Pass Running &bull; Key Generation Locked
                </h4>
                <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
                  You already have an active 69-Hour Access Key running on this device. You cannot generate another key until your current pass expires.
                </p>
              </div>

              <div className="rounded-3xl border border-white/10 bg-[#000000] p-6 space-y-3 text-center">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                  YOUR CURRENT ACTIVE ACCESS KEY
                </span>
                <div className="text-xl sm:text-2xl font-black font-mono tracking-widest text-amber-300 py-3 bg-white/5 rounded-2xl border border-white/5 select-all">
                  {activeKeyDisplay}
                </div>
                <div className="pt-2">
                  <span className="text-xs font-bold text-slate-400 block mb-1">
                    Time Remaining on Current Pass:
                  </span>
                  <div className="flex items-center justify-center gap-2 font-mono text-lg font-black text-cyan-300">
                    <span className="bg-slate-900 border border-white/10 px-3 py-1.5 rounded-xl">{String(lockHours).padStart(2, '0')}h</span>
                    <span>:</span>
                    <span className="bg-slate-900 border border-white/10 px-3 py-1.5 rounded-xl">{String(lockMins).padStart(2, '0')}m</span>
                    <span>:</span>
                    <span className="bg-slate-900 border border-white/10 px-3 py-1.5 rounded-xl animate-pulse">{String(lockSecs).padStart(2, '0')}s</span>
                  </div>
                </div>
              </div>

              <button
                onClick={onClose}
                className="w-full rounded-2xl bg-blue-600 hover:bg-blue-500 py-3.5 text-xs font-black uppercase tracking-wider text-white shadow-xl transition active:scale-95 cursor-pointer"
              >
                Return to Study Alpha Pro
              </button>
            </div>
          ) : (
            <>
              {/* ============================================================== */}
              {/* STICKY LIVE COUNTDOWN & TIMER PROGRESS BAR                    */}
              {/* ============================================================== */}
              <div className="rounded-3xl border border-amber-500/30 bg-slate-900/90 p-4 sm:p-5 shadow-2xl space-y-3 backdrop-blur-md">
                <div className="flex items-center justify-between gap-3 text-xs font-black">
                  <span className="flex items-center gap-2 text-amber-400 text-sm">
                    <Clock className="w-4 h-4 animate-spin shrink-0" />
                    <span>Ad Watch Time: <strong className="font-mono text-white">{formattedTime}</strong> / 04:00</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-cyan-400 font-mono text-xs font-bold bg-cyan-500/10 border border-cyan-500/30 px-3 py-1 rounded-full">
                    <Tag className="w-3.5 h-3.5 text-amber-400" />
                    <span>{progressPercent}% STREAM COMPLETED</span>
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="h-3 w-full rounded-full bg-slate-950 overflow-hidden border border-white/15 p-0.5">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 via-orange-400 to-emerald-400 transition-all duration-1000 ease-linear rounded-full shadow-lg"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400 font-medium">
                  <span>Scroll down through the 10,000-word study portal while the ad watch timer progresses!</span>
                  <span className="hidden sm:inline text-amber-300 font-bold">69-Hour Free Pass Unlock at 100%</span>
                </div>
              </div>

              {/* Top Google AdSense Banner Placement */}
              <AdSenseUnit format="auto" />

              {/* ============================================================== */}
              {/* VIDEO AD SECTION PLAYER                                       */}
              {/* ============================================================== */}
              <div className="relative overflow-hidden rounded-3xl bg-slate-900 border border-white/15 shadow-2xl min-h-[260px] sm:min-h-[320px] flex flex-col justify-between">
                {parsedSource && parsedSource.streamUrl ? (
                  <div className="relative w-full h-[260px] sm:h-[320px] bg-black">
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
                  <div className="relative p-6 flex-1 flex flex-col justify-between bg-gradient-to-br from-slate-950 via-slate-900 to-amber-950/40">
                    <div className="flex items-center justify-between gap-2 z-10">
                      <span className="flex items-center gap-1.5 rounded-full bg-amber-500 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-slate-950 shadow">
                        <span className="h-1.5 w-1.5 rounded-full bg-slate-950 animate-ping" />
                        FEATURED SPONSORED VIDEO AD
                      </span>
                      <span className="bg-black/70 px-3 py-1 rounded-full border border-white/10 text-[10px] text-emerald-400 font-mono font-bold">
                        ● 1080p Full HD
                      </span>
                    </div>

                    <div className="my-6 space-y-3 z-10 text-center max-w-lg mx-auto">
                      <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 border border-amber-400/30 px-3.5 py-1 text-xs font-mono text-amber-300 font-bold">
                        <DollarSign className="w-4 h-4 text-amber-400" />
                        <span>4-Minute Sponsor Key Pass Unlock</span>
                      </div>
                      <h4 className="text-lg sm:text-xl font-black text-white leading-snug">
                        {adTitle}
                      </h4>
                      <p className="text-xs text-slate-300 leading-relaxed font-medium bg-black/60 p-3.5 rounded-2xl border border-white/10 backdrop-blur-md">
                        Keep this page open and scroll down to read the Class 10th topper formula notes. Once the progress reaches 100%, your 69-Hour Access Key will automatically unlock below!
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10 z-10">
                      <span className="text-xs font-bold text-slate-400 flex items-center gap-1.5">
                        <Tv className="w-4 h-4 text-amber-400 animate-pulse" />
                        <span>Interactive Ad Stream Active</span>
                      </span>
                      <button
                        onClick={() => setIsMuted(!isMuted)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/60 border border-white/10 text-xs font-bold text-slate-200 hover:text-white"
                      >
                        {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
                        <span>{isMuted ? 'Unmute Audio' : 'Audio On'}</span>
                      </button>
                    </div>

                    <div className="absolute inset-0 bg-[radial-gradient(#f59e0b_1px,transparent_1px)] [background-size:24px_24px] opacity-10 pointer-events-none" />
                  </div>
                )}

                {/* Pop-Up Ad Overlay inside video box */}
                {activePopUpAd && (
                  <div className="absolute inset-x-3 bottom-3 z-30 animate-fadeIn">
                    <div className="relative rounded-2xl border-2 border-amber-400/80 bg-slate-950/95 p-4 shadow-2xl backdrop-blur-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-white">
                      <button
                        onClick={() => setActivePopUpAd(null)}
                        className="absolute -top-2 -right-2 rounded-full bg-slate-900 border border-amber-400/50 p-1 text-slate-300 hover:text-white shadow-lg cursor-pointer"
                        title="Dismiss Ad"
                      >
                        <X className="w-4 h-4" />
                      </button>

                      <div className="flex items-start gap-3">
                        {activePopUpAd.imageUrl && (
                          <img
                            src={activePopUpAd.imageUrl}
                            alt="Pop-Up Ad"
                            className="h-12 w-12 rounded-xl object-cover border border-amber-400/50 shrink-0"
                          />
                        )}
                        <div className="space-y-0.5">
                          <span className="inline-block rounded bg-amber-500/20 text-amber-300 border border-amber-400/30 px-2 py-0.5 text-[9px] font-black uppercase">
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

              {/* ============================================================== */}
              {/* 10,000-WORD STUDY PORTAL CONTENT & TRASH TALKS FEED           */}
              {/* ============================================================== */}
              <div className="space-y-8 pt-4">
                <div className="border-b border-white/10 pb-4 text-center max-w-xl mx-auto space-y-2">
                  <span className="inline-flex items-center gap-1.5 bg-amber-500/10 border border-amber-500/30 px-3 py-1 rounded-full text-xs font-mono font-bold text-amber-300 uppercase tracking-wider">
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>CLASS 10TH TOPPER MASTER REVISION STREAM</span>
                  </span>
                  <h2 className="text-xl sm:text-2xl font-black text-white">
                    Study Alpha Pro Secret Formula Book &amp; Exam Strategy
                  </h2>
                  <p className="text-xs text-slate-400">
                    Read through chapter notes, formula sheets, and study hacks below while your 4-minute ad key pass completes.
                  </p>
                </div>

                {AD_PAGE_CHAPTERS.map((chapter, idx) => (
                  <div
                    key={chapter.id}
                    className="rounded-3xl border border-white/10 bg-slate-900/60 p-5 sm:p-7 space-y-5 shadow-xl hover:border-amber-500/30 transition"
                  >
                    {/* Chapter Header */}
                    <div className="space-y-2 border-b border-white/10 pb-4">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider">
                          {chapter.category}
                        </span>
                        <span className="text-xs font-mono text-slate-400 font-bold">
                          {chapter.readTime}
                        </span>
                      </div>
                      <h3 className="text-lg sm:text-xl font-black text-white leading-tight">
                        {chapter.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-cyan-300 font-medium">
                        {chapter.subtitle}
                      </p>
                    </div>

                    {/* High Quality Unsplash Image */}
                    <div className="relative rounded-2xl overflow-hidden border border-white/10 max-h-[300px]">
                      <img
                        src={chapter.imageUrl}
                        alt={chapter.title}
                        loading="lazy"
                        className="w-full h-[220px] sm:h-[280px] object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950 via-slate-950/80 to-transparent p-3 text-[11px] text-slate-300 font-medium">
                        📸 {chapter.imageCaption}
                      </div>
                    </div>

                    {/* Key Highlights Bullet Box */}
                    <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 space-y-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 block flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                        <span>TOPPER HIGHLIGHTS &amp; SECRET TRICKS</span>
                      </span>
                      <ul className="space-y-1.5 text-xs text-slate-200">
                        {chapter.keyHighlights.map((hl, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="text-amber-400 font-bold shrink-0">&bull;</span>
                            <span>{hl}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Chapter Text Paragraphs */}
                    <div className="space-y-4 text-xs sm:text-sm text-slate-300 leading-relaxed">
                      {chapter.paragraphs.map((p, pIdx) => (
                        <p key={pIdx}>{p}</p>
                      ))}
                    </div>

                    {/* Formula Box if available */}
                    {chapter.formulaBox && (
                      <div className="rounded-2xl border border-cyan-500/30 bg-slate-950 p-4 space-y-3">
                        <h4 className="text-xs font-black text-cyan-300 uppercase tracking-wider flex items-center gap-2">
                          <Zap className="w-4 h-4 text-cyan-400" />
                          <span>{chapter.formulaBox.title}</span>
                        </h4>
                        <div className="space-y-2">
                          {chapter.formulaBox.formulas.map((f, fIdx) => (
                            <div key={fIdx} className="bg-white/5 p-3 rounded-xl border border-white/5 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-white">{f.name}</span>
                                <span className="text-xs font-mono font-black text-amber-300 bg-black/60 px-2 py-0.5 rounded border border-white/10">{f.formula}</span>
                              </div>
                              <p className="text-[11px] text-slate-400">{f.note}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Interspersed Google AdSense Placement between chapters */}
                    {idx % 2 === 1 && (
                      <div className="pt-2">
                        <AdSenseUnit format="auto" />
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Bottom AdSense Banner */}
              <AdSenseUnit format="auto" />

              {/* ============================================================== */}
              {/* BOTTOM KEY UNLOCK AREA (WHEN 4 MINUTES COMPLETED)             */}
              {/* ============================================================== */}
              <div className="border-t border-white/15 pt-6 pb-4">
                {isCompleted ? (
                  <div className="space-y-5 animate-fadeIn text-center max-w-xl mx-auto rounded-3xl border border-emerald-400/40 bg-emerald-950/40 p-6 sm:p-8 shadow-2xl">
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-400/40 shadow-xl">
                      <CheckCircle className="w-10 h-10 animate-bounce" />
                    </div>

                    <div className="space-y-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 bg-emerald-500/20 border border-emerald-500/40 px-3 py-1 rounded-full">
                        🎉 4-MINUTE AD STREAM COMPLETED!
                      </span>
                      <h3 className="text-xl font-black text-white pt-2">
                        Your 69-Hour Free Access Key is Ready
                      </h3>
                      <p className="text-xs text-slate-300">
                        Click <strong>Activate 69-Hour Pass Now</strong> to start full access across all Study Alpha Pro lectures and downloads.
                      </p>
                    </div>

                    <div className="rounded-2xl border border-amber-400/40 bg-slate-950 p-5 space-y-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 block">
                        YOUR UNLOCKED KEY CODE
                      </span>
                      <div className="flex items-center justify-center gap-2">
                        <span className="text-xl sm:text-2xl font-black font-mono tracking-widest text-amber-300 bg-black px-4 py-2 rounded-xl border border-white/10 select-all">
                          {generatedKey}
                        </span>
                        <button
                          onClick={() => handleCopyKey(generatedKey)}
                          className="p-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black transition active:scale-95 shadow cursor-pointer"
                          title="Copy Key Code"
                        >
                          {copied ? <Check className="w-5 h-5 text-emerald-950" /> : <Copy className="w-5 h-5" />}
                        </button>
                      </div>
                    </div>

                    <button
                      onClick={handleClaimNow}
                      disabled={isActivating}
                      className="w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 py-4 text-sm font-black uppercase tracking-wider text-slate-950 shadow-xl transition active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Zap className="w-5 h-5 fill-current" />
                      <span>{isActivating ? 'Activating Key Pass...' : 'Activate 69-Hour Pass Now'}</span>
                    </button>
                  </div>
                ) : (
                  <div className="rounded-3xl border border-white/10 bg-slate-900/80 p-6 text-center space-y-3">
                    <Clock className="w-8 h-8 text-amber-400 mx-auto animate-spin" />
                    <h4 className="text-sm font-black text-white">
                      Key Pass Unlocks After 4 Minutes of Ad Watching
                    </h4>
                    <p className="text-xs text-slate-400 max-w-md mx-auto">
                      Current ad watch time: <strong className="text-amber-300 font-mono">{formattedTime}</strong> / 04:00 ({progressPercent}% completed). Keep this page open to unlock your 69-Hour Key Pass.
                    </p>
                  </div>
                )}
              </div>
            </>
          )}

        </div>
      </div>
    </div>
  );
};
