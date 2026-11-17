import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  BellRing,
  X,
  ExternalLink,
  Radio,
  Sparkles,
  Video,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck
} from 'lucide-react';
import {
  getNotificationPermissionStatus,
  requestLiveNotificationPermission,
  subscribeToLiveClasses
} from '../utils/liveClassroomService';
import { LiveNotificationPayload } from '../types';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface LiveNotificationPermissionPromptProps {
  onJoinLiveClass?: (url: string) => void;
}

export const LiveNotificationPermissionPrompt: React.FC<LiveNotificationPermissionPromptProps> = ({
  onJoinLiveClass
}) => {
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [showModal, setShowModal] = useState<boolean>(false);
  const [showDeniedModal, setShowDeniedModal] = useState<boolean>(false);
  const [activeLiveAlert, setActiveLiveAlert] = useState<LiveNotificationPayload | null>(null);

  const checkAndShowPermission = () => {
    const currentStatus = getNotificationPermissionStatus();
    setPermission(currentStatus);

    if (currentStatus === 'default') {
      setShowModal(true);
    } else if (currentStatus === 'denied') {
      setShowDeniedModal(true);
    } else {
      setShowModal(false);
      setShowDeniedModal(false);
    }
  };

  useEffect(() => {
    const initialStatus = getNotificationPermissionStatus();
    setPermission(initialStatus);

    if (initialStatus === 'default') {
      const timer = setTimeout(() => {
        setShowModal(true);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    const handleCustomOpen = () => {
      checkAndShowPermission();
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
    setShowModal(false);

    if (res === 'granted') {
      playSound('success', true);
    } else if (res === 'denied') {
      setShowDeniedModal(true);
    }
  };

  return (
    <>
      {/* 1. Real-time In-App Live Class Alert Banner */}
      {activeLiveAlert && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[2147483645] w-[95%] max-w-lg">
          <motion.div
            initial={{ opacity: 0, y: -18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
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
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white font-semibold text-xs shadow-sm cursor-pointer"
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

      {/* 2. Prominent Initial Website Entry Notification Access Modal */}
      {showModal && permission === 'default' && (
        <div className="fixed inset-0 z-[2147483646] flex items-center justify-center p-4 bg-black/50 backdrop-blur-md animate-fadeIn">
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28, mass: 0.85 }}
            className="relative w-full max-w-md p-6 rounded-[28px] liquid-acrylic-card shadow-2xl text-[#14171F] dark:text-[#F2F4F8] overflow-hidden"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 rounded-[18px] bg-gradient-to-br from-sky-500 to-cyan-500 shadow-md shadow-sky-500/20 flex items-center justify-center text-white">
                <BellRing className="w-6 h-6" />
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="liquid-btn w-9 h-9 rounded-full liquid-acrylic-tile text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white flex items-center justify-center cursor-pointer"
                title="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-sky-500/12 text-sky-700 dark:text-sky-300 border border-sky-500/25">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>Live Class Notifications</span>
              </div>

              <h3 className="text-xl font-extrabold leading-tight">
                Real-Time Class Alerts Across Devices
              </h3>

              <p className="text-xs sm:text-sm text-[#5A6275] dark:text-[#9AA3B8] leading-relaxed">
                Allow notification access so you never miss a Class 10th live lecture, doubt session, or marathon scheduled by teachers.
              </p>

              <div className="p-3.5 rounded-[18px] liquid-acrylic-tile space-y-2 text-xs">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-semibold">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Instant alerts when teachers go live</span>
                </div>
                <div className="flex items-center gap-2 text-sky-700 dark:text-sky-300 font-semibold">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Direct Google Classroom lecture links</span>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col sm:flex-row items-center gap-2.5">
              <button
                type="button"
                onClick={handleEnableNotifications}
                className="liquid-btn w-full py-3 px-4 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white font-bold text-sm shadow-lg shadow-sky-500/20 cursor-pointer flex items-center justify-center gap-2"
              >
                <Bell className="w-4 h-4" />
                <span>Allow Notifications</span>
              </button>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="liquid-btn w-full sm:w-auto py-3 px-5 rounded-full liquid-acrylic-tile text-[#5A6275] dark:text-[#9AA3B8] text-xs font-semibold cursor-pointer text-center"
              >
                Later
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* 3. Notification Blocked / Denied Guidance Modal */}
      {showDeniedModal && (
        <div className="fixed inset-0 z-[2147483646] flex items-center justify-center p-4 bg-black/50 backdrop-blur-md animate-fadeIn">
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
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

            <h3 className="text-lg font-extrabold">Notifications Blocked in Browser</h3>
            <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-2 leading-relaxed">
              Browser notification access is currently blocked for this app. To enable live class alerts:
            </p>

            <ol className="mt-3 space-y-2 text-xs text-[#14171F] dark:text-[#F2F4F8] list-decimal list-inside p-3.5 rounded-[18px] liquid-acrylic-tile font-medium">
              <li>Click the <strong>Lock / Tune icon</strong> in your browser address bar.</li>
              <li>Toggle <strong>Notifications</strong> to <strong>Allow</strong>.</li>
              <li>Refresh the page to activate real-time alerts.</li>
            </ol>

            <button
              type="button"
              onClick={() => setShowDeniedModal(false)}
              className="liquid-btn mt-5 w-full py-2.5 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white font-bold text-xs cursor-pointer"
            >
              Got It
            </button>
          </motion.div>
        </div>
      )}
    </>
  );
};
