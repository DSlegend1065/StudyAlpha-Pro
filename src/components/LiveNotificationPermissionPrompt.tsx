import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  BellRing,
  X,
  ExternalLink,
  Radio,
  Video,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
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
  const [permission, setPermission] = useState<NotificationPermission>(() =>
    getNotificationPermissionStatus()
  );
  const [showEntryPrompt, setShowEntryPrompt] = useState<boolean>(true);
  const [showDeniedModal, setShowDeniedModal] = useState<boolean>(false);
  const [showInstallGuide, setShowInstallGuide] = useState<boolean>(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandaloneInstalled, setIsStandaloneInstalled] = useState<boolean>(false);
  const [activeLiveAlert, setActiveLiveAlert] = useState<LiveNotificationPayload | null>(null);

  // 1. Force Chrome native notification permission prompt on mount AND on first user interaction
  useEffect(() => {
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as any)?.standalone === true;
    setIsStandaloneInstalled(Boolean(isStandalone));

    const currentStatus = getNotificationPermissionStatus();
    setPermission(currentStatus);

    // Attempt immediate native browser permission request on entry
    if (currentStatus === 'default') {
      requestLiveNotificationPermission()
        .then((res) => {
          setPermission(res);
        })
        .catch(() => {});
    }

    // Force Chrome native permission dialog on the very first user gesture if still 'default'
    const forceNativeChromePermissionOnGesture = () => {
      const statusNow = getNotificationPermissionStatus();
      if (statusNow === 'default') {
        requestLiveNotificationPermission()
          .then((res) => {
            setPermission(res);
          })
          .catch(() => {});
      }
    };

    window.addEventListener('click', forceNativeChromePermissionOnGesture, { once: true });
    window.addEventListener('touchstart', forceNativeChromePermissionOnGesture, { once: true });
    window.addEventListener('keydown', forceNativeChromePermissionOnGesture, { once: true });

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
      setShowEntryPrompt(true);
    };

    const handleAppInstalled = () => {
      setIsStandaloneInstalled(true);
      setDeferredInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('click', forceNativeChromePermissionOnGesture);
      window.removeEventListener('touchstart', forceNativeChromePermissionOnGesture);
      window.removeEventListener('keydown', forceNativeChromePermissionOnGesture);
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

  const shouldShowEntryBanner =
    showEntryPrompt && (!isStandaloneInstalled || permission !== 'granted');

  return (
    <>
      {/* 1. Real-time In-App Live Class Alert Banner */}
      {activeLiveAlert && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[2147483645] w-[95%] max-w-lg">
          <motion.div
            initial={{ opacity: 0, y: -14, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.2 }}
            className="relative p-4 rounded-[24px] liquid-acrylic-card border-rose-500/40 shadow-2xl overflow-hidden text-[#14171F] dark:text-[#F2F4F8]"
          >
            <div className="flex items-start gap-3">
              {activeLiveAlert.customImageUrl ? (
                <img
                  src={activeLiveAlert.customImageUrl}
                  alt={activeLiveAlert.subjectName}
                  className="w-12 h-12 rounded-[14px] object-cover border border-black/10 dark:border-white/15 shrink-0"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/thunder-logo.svg';
                  }}
                />
              ) : (
                <div className="w-12 h-12 rounded-[14px] bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0 text-rose-500">
                  <Radio className="w-6 h-6" />
                </div>
              )}

              <div className="flex-1 min-w-0 pr-6">
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-500 text-white">
                    Live Now
                  </span>
                  <span className="text-xs font-bold text-amber-600 dark:text-amber-400 truncate">
                    {activeLiveAlert.subjectName}
                  </span>
                </div>
                <h4 className="text-sm font-bold leading-tight line-clamp-1">
                  {activeLiveAlert.title}
                </h4>
                <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1 line-clamp-2">
                  {activeLiveAlert.body}
                </p>

                <div className="mt-3 flex items-center gap-2">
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
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#1A73E8] text-white font-semibold text-xs shadow-sm cursor-pointer"
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Join Google Classroom</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveLiveAlert(null)}
                    className="px-3.5 py-1.5 rounded-full liquid-acrylic-tile text-[#5A6275] dark:text-[#9AA3B8] text-xs font-semibold cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveLiveAlert(null)}
                aria-label="Dismiss"
                className="no-liquid absolute top-3 right-3 text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white p-1.5 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* 2. Every-Entry App Install + Chrome Notification Permission Prompt */}
      {shouldShowEntryBanner && (
        <div className="fixed inset-0 z-[2147483646] flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10, filter: 'blur(8px)' }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
            className="relative w-full max-w-md p-6 rounded-[28px] liquid-acrylic-card shadow-2xl text-[#14171F] dark:text-[#F2F4F8] overflow-hidden"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <img
                  src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                  alt="Study Alpha pro"
                  className="w-12 h-12 rounded-2xl object-cover border border-black/10 dark:border-white/15 shadow-sm"
                />
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold leading-tight">
                    Study Alpha pro
                  </h3>
                  <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium">
                    Google Chrome App &amp; Live Alerts
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEntryPrompt(false)}
                className="liquid-btn w-9 h-9 rounded-full liquid-acrylic-tile text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white flex items-center justify-center cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-xs sm:text-sm text-[#5A6275] dark:text-[#9AA3B8] leading-relaxed">
                Install the <strong>Study Alpha pro</strong> app on your device and allow Chrome notifications so you never miss live classes or newly uploaded notes.
              </p>

              <div className="p-3.5 rounded-[18px] liquid-acrylic-tile space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#14171F] dark:text-[#F2F4F8] font-semibold">
                    <BellRing className="w-4 h-4 text-[#1A73E8] shrink-0" />
                    <span>Chrome Live Class Notifications</span>
                  </div>
                  <span
                    className={`text-[11px] font-bold ${
                      permission === 'granted' ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                  >
                    {permission === 'granted' ? 'Allowed' : 'Required'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <div className="flex items-center gap-2 text-[#14171F] dark:text-[#F2F4F8] font-semibold">
                    <Smartphone className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Install App to Home Screen</span>
                  </div>
                  <span
                    className={`text-[11px] font-bold ${
                      isStandaloneInstalled ? 'text-emerald-600' : 'text-[#1A73E8]'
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
                  className="liquid-btn w-full py-3 px-4 rounded-full bg-[#1A73E8] hover:bg-[#1557B0] text-white font-bold text-xs sm:text-sm shadow-sm cursor-pointer flex items-center justify-center gap-2"
                >
                  <Bell className="w-4 h-4" />
                  <span>Allow Chrome Notifications</span>
                </button>
              )}

              {!isStandaloneInstalled && (
                <button
                  type="button"
                  onClick={handleInstallApp}
                  className="liquid-btn w-full py-3 px-4 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm shadow-sm cursor-pointer flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Install Study Alpha pro App</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowEntryPrompt(false)}
                className="liquid-btn w-full py-2.5 px-5 rounded-full liquid-acrylic-tile text-[#5A6275] dark:text-[#9AA3B8] text-xs font-semibold cursor-pointer text-center"
              >
                Continue to App
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* 3. Install App Quick Instructions Modal (Fallback when browser requires manual menu tap) */}
      {showInstallGuide && (
        <div className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, filter: 'blur(6px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            transition={{ duration: 0.2 }}
            className="relative w-full max-w-sm p-6 rounded-[26px] liquid-acrylic-card shadow-2xl text-[#14171F] dark:text-[#F2F4F8]"
          >
            <div className="flex items-start justify-between mb-3">
              <div className="w-11 h-11 rounded-2xl bg-[#1A73E8]/12 flex items-center justify-center text-[#1A73E8]">
                <Download className="w-5 h-5" />
              </div>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="liquid-btn w-9 h-9 rounded-full liquid-acrylic-tile text-[#5A6275] dark:text-[#9AA3B8] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h3 className="text-base font-extrabold">Install Study Alpha pro</h3>
            <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1.5 leading-relaxed">
              To install the app directly onto your phone or PC from Chrome:
            </p>

            <ol className="mt-3 space-y-2 text-xs text-[#14171F] dark:text-[#F2F4F8] list-decimal list-inside p-3.5 rounded-[18px] liquid-acrylic-tile font-medium">
              <li>Tap the <strong>3-dot menu (⋮)</strong> or <strong>Share</strong> icon in Chrome.</li>
              <li>Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
              <li>Tap <strong>Install</strong> to launch in full-screen app mode.</li>
            </ol>

            <button
              type="button"
              onClick={() => setShowInstallGuide(false)}
              className="liquid-btn mt-4 w-full py-2.5 rounded-full bg-[#1A73E8] text-white font-bold text-xs cursor-pointer"
            >
              Got It
            </button>
          </motion.div>
        </div>
      )}

      {/* 4. Notification Blocked / Denied Guidance Modal */}
      {showDeniedModal && (
        <div className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, filter: 'blur(6px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            transition={{ duration: 0.2 }}
            className="relative w-full max-w-md p-6 rounded-[28px] liquid-acrylic-card shadow-2xl text-[#14171F] dark:text-[#F2F4F8] overflow-hidden"
          >
            <div className="flex items-start justify-between mb-3">
              <div className="w-11 h-11 rounded-[16px] bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-500">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <button
                type="button"
                onClick={() => setShowDeniedModal(false)}
                className="liquid-btn w-9 h-9 rounded-full liquid-acrylic-tile text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h3 className="text-lg font-extrabold">Notifications Blocked in Chrome</h3>
            <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-2 leading-relaxed">
              Chrome notification access is currently blocked for this site. To enable live class alerts:
            </p>

            <ol className="mt-3 space-y-2 text-xs text-[#14171F] dark:text-[#F2F4F8] list-decimal list-inside p-3.5 rounded-[18px] liquid-acrylic-tile font-medium">
              <li>Click the <strong>Tune / Lock icon</strong> in your Chrome address bar.</li>
              <li>Toggle <strong>Notifications</strong> to <strong>Allow</strong>.</li>
              <li>Reload the page to activate real-time alerts.</li>
            </ol>

            <button
              type="button"
              onClick={() => setShowDeniedModal(false)}
              className="liquid-btn mt-5 w-full py-2.5 rounded-full bg-[#1A73E8] text-white font-bold text-xs cursor-pointer"
            >
              Got It
            </button>
          </motion.div>
        </div>
      )}
    </>
  );
};
