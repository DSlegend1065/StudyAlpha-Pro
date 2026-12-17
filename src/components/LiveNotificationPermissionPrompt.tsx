import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  Bell,
  BellRing,
  X,
  ExternalLink,
  Radio,
  AlertTriangle,
  Download,
  Smartphone
} from 'lucide-react';
import {
  getNotificationPermissionStatus,
  requestLiveNotificationPermission,
  subscribeToLiveClasses
} from '../utils/liveClassroomService';
import { LiveNotificationPayload } from '../types';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { useStudy } from '../context/StudyContext';
import { useModalScrollLock } from '../utils/useModalScrollLock';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface LiveNotificationPermissionPromptProps {
  onJoinLiveClass?: (url: string) => void;
}

export const LiveNotificationPermissionPrompt: React.FC<LiveNotificationPermissionPromptProps> = ({
  onJoinLiveClass
}) => {
  const { uiMode } = useStudy();
  const isOldUi = uiMode === 'old';

  const [permission, setPermission] = useState<NotificationPermission>(() =>
    getNotificationPermissionStatus()
  );
  const [showEntryPrompt, setShowEntryPrompt] = useState<boolean>(false);
  const [showDeniedModal, setShowDeniedModal] = useState<boolean>(false);
  const [showInstallGuide, setShowInstallGuide] = useState<boolean>(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandaloneInstalled, setIsStandaloneInstalled] = useState<boolean>(false);
  const [activeLiveAlert, setActiveLiveAlert] = useState<LiveNotificationPayload | null>(null);

  // Sync install state & notification status without blocking initial entry or triggering non-gesture browser warnings
  useEffect(() => {
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as any)?.standalone === true;
    setIsStandaloneInstalled(Boolean(isStandalone));

    const currentStatus = getNotificationPermissionStatus();
    setPermission(currentStatus);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsStandaloneInstalled(true);
      setDeferredInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    const handleCustomOpen = () => {
      const currentStatus = getNotificationPermissionStatus();
      setPermission(currentStatus);
      setShowEntryPrompt(true);
      if (currentStatus === 'default') {
        requestLiveNotificationPermission().then((res) => setPermission(res)).catch(() => {});
      } else if (currentStatus === 'denied') {
        setShowDeniedModal(true);
      }
    };

    window.addEventListener('open-notification-prompt', handleCustomOpen);

    const unsubscribe = subscribeToLiveClasses(
      () => {},
      (payload) => {
        setActiveLiveAlert(payload);
        playSound('success', true);
        triggerHaptic('heavy', true);
      }
    );

    return () => {
      window.removeEventListener('open-notification-prompt', handleCustomOpen);
      unsubscribe();
    };
  }, []);

  const shouldShowEntryBanner =
    showEntryPrompt && (!isStandaloneInstalled || permission !== 'granted');

  useModalScrollLock(Boolean(shouldShowEntryBanner || showInstallGuide || showDeniedModal));

  useEffect(() => {
    if (!showDeniedModal && !showInstallGuide && !shouldShowEntryBanner) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showDeniedModal) {
        setShowDeniedModal(false);
      } else if (showInstallGuide) {
        setShowInstallGuide(false);
      } else if (shouldShowEntryBanner) {
        setShowEntryPrompt(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showDeniedModal, showInstallGuide, shouldShowEntryBanner]);

  const handleEnableNotifications = async () => {
    playSound('click', true);
    triggerHaptic('medium', true);

    const res = await requestLiveNotificationPermission();
    setPermission(res);

    if (res === 'granted') {
      playSound('success', true);
    } else if (res === 'denied') {
      setShowDeniedModal(true);
    }
  };

  const handleInstallApp = async () => {
    playSound('click', true);
    triggerHaptic('medium', true);

    if (deferredInstallPrompt) {
      try {
        await deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === 'accepted') {
          setIsStandaloneInstalled(true);
          setDeferredInstallPrompt(null);
          playSound('success', true);
        }
      } catch {
        setShowInstallGuide(true);
      }
      return;
    }

    setShowInstallGuide(true);
  };

  if (!activeLiveAlert && !shouldShowEntryBanner && !showInstallGuide && !showDeniedModal) {
    return null;
  }

  const content = (
    <>
      {/* 1. Real-time In-App Live Class Alert Banner */}
      {activeLiveAlert && (
        <div
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 0.85rem)' }}
          className="fixed left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-[2147483645] sm:w-full max-w-md"
        >
          <motion.div
            initial={{ opacity: 0, y: -14, scale: 0.96, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.72 }}
            className={`relative p-4 overflow-hidden backdrop-blur-2xl ${
              isOldUi
                ? 'rounded-2xl bg-[#101413]/95 border border-emerald-500/45 text-zinc-100 shadow-[0_22px_56px_rgba(0,0,0,0.88)]'
                : 'rounded-[22px] bg-white/95 dark:bg-[#0F172A]/95 border border-rose-500/35 ring-1 ring-slate-900/[0.05] text-[#14171F] dark:text-[#F2F4F8] shadow-[0_20px_52px_-12px_rgba(15,23,42,0.28)]'
            }`}
          >
            <div className="flex items-start gap-3.5">
              {activeLiveAlert.customImageUrl ? (
                <img
                  src={activeLiveAlert.customImageUrl}
                  alt={activeLiveAlert.subjectName}
                  className={`w-12 h-12 rounded-2xl object-cover shrink-0 ${
                    isOldUi ? 'border border-zinc-800' : 'border border-black/10 dark:border-white/15'
                  }`}
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/thunder-logo.svg';
                  }}
                />
              ) : (
                <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center shrink-0 text-rose-500">
                  <Radio className="w-6 h-6" />
                </div>
              )}

              <div className="flex-1 min-w-0 pr-7">
                <div className="flex items-center gap-2 mb-1">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-rose-500 text-white">
                    Live Now
                  </span>
                  <span
                    className={`text-xs font-bold truncate ${
                      isOldUi ? 'text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {activeLiveAlert.subjectName}
                  </span>
                </div>
                <h4 className="text-sm font-extrabold leading-snug line-clamp-1">
                  {activeLiveAlert.title}
                </h4>
                <p
                  className={`text-xs mt-1 leading-relaxed line-clamp-2 ${
                    isOldUi ? 'text-zinc-300' : 'text-[#5A6275] dark:text-[#9AA3B8]'
                  }`}
                >
                  {activeLiveAlert.body}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {(activeLiveAlert.classroomUrl || activeLiveAlert.meetUrl) && (
                    <a
                      href={activeLiveAlert.classroomUrl || activeLiveAlert.meetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        const targetUrl = activeLiveAlert.classroomUrl || activeLiveAlert.meetUrl;
                        if (onJoinLiveClass && targetUrl) {
                          onJoinLiveClass(targetUrl);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 font-bold text-xs shadow-sm cursor-pointer transition-colors ${
                        isOldUi
                          ? 'no-liquid rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black'
                          : 'rounded-xl bg-[#1A73E8] hover:bg-[#1557B0] text-white'
                      }`}
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>Join Google Classroom</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveLiveAlert(null)}
                    className={
                      isOldUi
                        ? 'no-liquid px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-semibold cursor-pointer transition-colors'
                        : 'px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-[#475569] dark:text-[#CBD5E1] text-xs font-semibold cursor-pointer'
                    }
                  >
                    Dismiss
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveLiveAlert(null)}
                aria-label="Dismiss"
                className={`no-liquid absolute top-3 right-3 w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                  isOldUi
                    ? 'text-zinc-400 hover:text-white hover:bg-white/10'
                    : 'text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white hover:bg-slate-900/[0.06]'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* 2. App Install + Chrome Notification Permission Prompt */}
      {shouldShowEntryBanner && (
        <div
          data-modal-root="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowEntryPrompt(false);
          }}
          className="fixed inset-0 z-[2147483646] flex items-center justify-center p-4 overflow-hidden overscroll-none"
        >
          <div
            aria-hidden="true"
            className={
              isOldUi
                ? 'fixed inset-0 pointer-events-none bg-black/80 backdrop-blur-md animate-backdropFade'
                : 'liquid-glass-backdrop animate-backdropFade'
            }
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.78 }}
            data-modal-card="true"
            className={`relative z-10 my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain scrollbar-none p-5 sm:p-6 ${
              isOldUi
                ? 'rounded-[22px] bg-[#111111] border border-emerald-500/35 shadow-[0_24px_64px_rgba(0,0,0,0.88)] text-zinc-100 font-sans'
                : 'rounded-[28px] liquid-glass-modal text-[#14171F] dark:text-[#F2F4F8]'
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <img
                  src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                  alt="Study Alpha pro"
                  className={`w-12 h-12 rounded-2xl object-cover shadow-sm ${
                    isOldUi ? 'border border-zinc-800' : 'border border-black/10 dark:border-white/15'
                  }`}
                />
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold leading-tight">
                    Study Alpha pro
                  </h3>
                  <p
                    className={`text-xs font-medium ${
                      isOldUi ? 'text-emerald-400' : 'text-[#5A6275] dark:text-[#9AA3B8]'
                    }`}
                  >
                    Google Chrome App &amp; Live Alerts
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEntryPrompt(false)}
                className={
                  isOldUi
                    ? 'no-liquid w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors'
                    : 'liquid-btn w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white flex items-center justify-center cursor-pointer'
                }
                title="Close"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <p
                className={`text-xs sm:text-sm leading-relaxed ${
                  isOldUi ? 'text-zinc-400' : 'text-[#5A6275] dark:text-[#9AA3B8]'
                }`}
              >
                Install the <strong className={isOldUi ? 'text-white' : ''}>Study Alpha pro</strong> app on your device and allow Chrome notifications so you never miss live classes or newly uploaded notes.
              </p>

              <div
                className={`p-3.5 space-y-2 text-xs ${
                  isOldUi
                    ? 'rounded-xl bg-[#09090B] border border-zinc-800'
                    : 'rounded-[18px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`flex items-center gap-2 font-semibold ${
                      isOldUi ? 'text-zinc-100' : 'text-[#14171F] dark:text-[#F2F4F8]'
                    }`}
                  >
                    <BellRing
                      className={`w-4 h-4 shrink-0 ${isOldUi ? 'text-emerald-400' : 'text-[#1A73E8]'}`}
                    />
                    <span>Chrome Live Class Notifications</span>
                  </div>
                  <span
                    className={`text-[11px] font-bold ${
                      permission === 'granted'
                        ? isOldUi
                          ? 'text-emerald-400'
                          : 'text-emerald-600'
                        : isOldUi
                        ? 'text-amber-400'
                        : 'text-amber-600'
                    }`}
                  >
                    {permission === 'granted' ? 'Allowed' : 'Required'}
                  </span>
                </div>

                <div
                  className={`flex items-center justify-between gap-2 pt-1.5 border-t ${
                    isOldUi ? 'border-zinc-800' : 'border-black/[0.06] dark:border-white/[0.08]'
                  }`}
                >
                  <div
                    className={`flex items-center gap-2 font-semibold ${
                      isOldUi ? 'text-zinc-100' : 'text-[#14171F] dark:text-[#F2F4F8]'
                    }`}
                  >
                    <Smartphone
                      className={`w-4 h-4 shrink-0 ${isOldUi ? 'text-emerald-400' : 'text-emerald-600'}`}
                    />
                    <span>Install App to Home Screen</span>
                  </div>
                  <span
                    className={`text-[11px] font-bold ${
                      isStandaloneInstalled
                        ? isOldUi
                          ? 'text-emerald-400'
                          : 'text-emerald-600'
                        : isOldUi
                        ? 'text-zinc-300'
                        : 'text-[#1A73E8]'
                    }`}
                  >
                    {isStandaloneInstalled ? 'Installed' : 'Ready'}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2.5">
              {permission !== 'granted' && (
                <button
                  type="button"
                  onClick={handleEnableNotifications}
                  className={
                    isOldUi
                      ? 'no-liquid w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs shadow-sm cursor-pointer flex items-center justify-center gap-2 transition-colors'
                      : 'liquid-btn w-full py-3 px-4 rounded-full bg-[#1A73E8] hover:bg-[#1557B0] text-white font-bold text-xs sm:text-sm shadow-sm cursor-pointer flex items-center justify-center gap-2'
                  }
                >
                  <Bell className="w-4 h-4" />
                  <span>Allow Chrome Notifications</span>
                </button>
              )}

              {!isStandaloneInstalled && (
                <button
                  type="button"
                  onClick={handleInstallApp}
                  className={
                    isOldUi
                      ? 'no-liquid w-full py-2.5 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-emerald-500/35 text-emerald-300 font-bold text-xs cursor-pointer flex items-center justify-center gap-2 transition-colors'
                      : 'liquid-btn w-full py-3 px-4 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm shadow-sm cursor-pointer flex items-center justify-center gap-2'
                  }
                >
                  <Download className="w-4 h-4" />
                  <span>Install Study Alpha pro App</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowEntryPrompt(false)}
                className={
                  isOldUi
                    ? 'no-liquid w-full py-2.5 px-5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-semibold cursor-pointer text-center transition-colors'
                    : 'liquid-btn w-full py-2.5 px-5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-[#475569] dark:text-[#CBD5E1] text-xs font-semibold cursor-pointer text-center'
                }
              >
                Continue to App
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* 3. Install App Quick Instructions Modal (Fallback when browser requires manual menu tap) */}
      {showInstallGuide && (
        <div
          data-modal-root="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowInstallGuide(false);
          }}
          className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 overflow-hidden overscroll-none"
        >
          <div
            aria-hidden="true"
            className={
              isOldUi
                ? 'fixed inset-0 pointer-events-none bg-black/80 backdrop-blur-md animate-backdropFade'
                : 'liquid-glass-backdrop animate-backdropFade'
            }
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            data-modal-card="true"
            className={`relative z-10 my-auto w-full max-w-sm max-h-[92dvh] overflow-y-auto overscroll-contain scrollbar-none p-5 sm:p-6 ${
              isOldUi
                ? 'rounded-[22px] bg-[#111111] border border-emerald-500/35 shadow-[0_24px_64px_rgba(0,0,0,0.88)] text-zinc-100 font-sans'
                : 'rounded-[26px] liquid-glass-modal text-[#14171F] dark:text-[#F2F4F8]'
            }`}
          >
            <div className="flex items-start justify-between mb-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center ${
                  isOldUi
                    ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-400'
                    : 'bg-[#1A73E8]/12 text-[#1A73E8]'
                }`}
              >
                <Download className="w-5 h-5" />
              </div>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                aria-label="Close"
                className={
                  isOldUi
                    ? 'no-liquid w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors'
                    : 'liquid-btn w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-[#5A6275] dark:text-[#9AA3B8] flex items-center justify-center cursor-pointer'
                }
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h3 className="text-base font-extrabold">Install Study Alpha pro</h3>
            <p
              className={`text-xs mt-1.5 leading-relaxed ${
                isOldUi ? 'text-zinc-400' : 'text-[#5A6275] dark:text-[#9AA3B8]'
              }`}
            >
              To install the app directly onto your phone or PC from Chrome:
            </p>

            <ol
              className={`mt-3 space-y-2 text-xs list-decimal list-inside p-3.5 font-medium ${
                isOldUi
                  ? 'rounded-xl bg-[#09090B] border border-zinc-800 text-zinc-200'
                  : 'rounded-[18px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[#14171F] dark:text-[#F2F4F8]'
              }`}
            >
              <li>Tap the <strong>3-dot menu (⋮)</strong> or <strong>Share</strong> icon in Chrome.</li>
              <li>Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
              <li>Tap <strong>Install</strong> to launch in full-screen app mode.</li>
            </ol>

            <button
              type="button"
              onClick={() => setShowInstallGuide(false)}
              className={
                isOldUi
                  ? 'no-liquid mt-4 w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs cursor-pointer transition-colors'
                  : 'liquid-btn mt-4 w-full py-2.5 rounded-full bg-[#1A73E8] hover:bg-[#1557B0] text-white font-bold text-xs cursor-pointer'
              }
            >
              Got It
            </button>
          </motion.div>
        </div>
      )}

      {/* 4. Notification Blocked / Denied Guidance Modal */}
      {showDeniedModal && (
        <div
          data-modal-root="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowDeniedModal(false);
          }}
          className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 overflow-hidden overscroll-none"
        >
          <div
            aria-hidden="true"
            className={
              isOldUi
                ? 'fixed inset-0 pointer-events-none bg-black/80 backdrop-blur-md animate-backdropFade'
                : 'liquid-glass-backdrop animate-backdropFade'
            }
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            data-modal-card="true"
            className={`relative z-10 my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain scrollbar-none p-5 sm:p-6 ${
              isOldUi
                ? 'rounded-[22px] bg-[#111111] border border-rose-500/40 shadow-[0_24px_64px_rgba(0,0,0,0.88)] text-zinc-100 font-sans'
                : 'rounded-[28px] liquid-glass-modal text-[#14171F] dark:text-[#F2F4F8]'
            }`}
          >
            <div className="flex items-start justify-between mb-3">
              <div className="w-11 h-11 rounded-[16px] bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-500">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <button
                type="button"
                onClick={() => setShowDeniedModal(false)}
                aria-label="Close"
                className={
                  isOldUi
                    ? 'no-liquid w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors'
                    : 'liquid-btn w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white flex items-center justify-center cursor-pointer'
                }
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h3 className="text-lg font-extrabold">Notifications Blocked in Chrome</h3>
            <p
              className={`text-xs mt-2 leading-relaxed ${
                isOldUi ? 'text-zinc-400' : 'text-[#5A6275] dark:text-[#9AA3B8]'
              }`}
            >
              Chrome notification access is currently blocked for this site. To enable live class alerts:
            </p>

            <ol
              className={`mt-3 space-y-2 text-xs list-decimal list-inside p-3.5 font-medium ${
                isOldUi
                  ? 'rounded-xl bg-[#09090B] border border-zinc-800 text-zinc-200'
                  : 'rounded-[18px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[#14171F] dark:text-[#F2F4F8]'
              }`}
            >
              <li>Click the <strong>Tune / Lock icon</strong> in your Chrome address bar.</li>
              <li>Toggle <strong>Notifications</strong> to <strong>Allow</strong>.</li>
              <li>Reload the page to activate real-time alerts.</li>
            </ol>

            <button
              type="button"
              onClick={() => setShowDeniedModal(false)}
              className={
                isOldUi
                  ? 'no-liquid mt-5 w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs cursor-pointer transition-colors'
                  : 'liquid-btn mt-5 w-full py-2.5 rounded-full bg-[#1A73E8] hover:bg-[#1557B0] text-white font-bold text-xs cursor-pointer'
              }
            >
              Got It
            </button>
          </motion.div>
        </div>
      )}
    </>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};
