import React, { useState, useEffect } from 'react';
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
  onJoinLiveClass?: (meetUrl: string) => void;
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

    // If permission is default on initial website entry, show modal automatically after a brief delay
    if (initialStatus === 'default') {
      const timer = setTimeout(() => {
        setShowModal(true);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    // Listen for custom trigger event to open notification prompt from Header or LiveClassroomHub
    const handleCustomOpen = () => {
      checkAndShowPermission();
    };

    window.addEventListener('open-notification-prompt', handleCustomOpen);

    // Subscribe to incoming live class alerts across devices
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
      {/* 1. Real-time In-App Live Class Alert Banner (When a teacher goes live across devices) */}
      {activeLiveAlert && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[2147483645] w-[95%] max-w-lg animate-bounce-subtle">
          <div className="relative p-4 rounded-2xl bg-slate-950/95 backdrop-blur-2xl border border-red-500/60 shadow-[0_0_40px_rgba(239,68,68,0.5)] overflow-hidden">
            {/* Animated glowing top border */}
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-red-500 via-amber-400 to-red-500 animate-pulse" />

            <div className="flex items-start gap-3">
              {activeLiveAlert.customImageUrl ? (
                <img
                  src={activeLiveAlert.customImageUrl}
                  alt={activeLiveAlert.subjectName}
                  className="w-12 h-12 rounded-xl object-cover border border-red-400/40 shrink-0 shadow-md"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/thunder-logo.svg';
                  }}
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-red-500/20 border border-red-500/40 flex items-center justify-center shrink-0 text-red-400">
                  <Radio className="w-6 h-6 animate-pulse" />
                </div>
              )}

              <div className="flex-1 min-w-0 pr-6">
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-red-500 text-white animate-pulse">
                    <span className="w-1.5 h-1.5 rounded-full bg-white" /> Live Now
                  </span>
                  <span className="text-xs font-bold text-amber-400 truncate">
                    {activeLiveAlert.subjectName}
                  </span>
                </div>
                <h4 className="text-sm font-black text-white leading-tight line-clamp-1">
                  {activeLiveAlert.title}
                </h4>
                <p className="text-xs text-slate-300 mt-1 line-clamp-2">
                  {activeLiveAlert.body}
                </p>

                <div className="mt-3 flex items-center gap-2">
                  {activeLiveAlert.meetUrl && (
                    <a
                      href={activeLiveAlert.meetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        if (onJoinLiveClass && activeLiveAlert.meetUrl) {
                          onJoinLiveClass(activeLiveAlert.meetUrl);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-black text-xs shadow-[0_0_20px_rgba(6,182,212,0.6)] transition-all cursor-pointer"
                    >
                      <Video className="w-3.5 h-3.5" />
                      Join Live Lecture Now
                      <ExternalLink className="w-3 h-3 ml-0.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveLiveAlert(null)}
                    className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>

              {/* Close Button */}
              <button
                type="button"
                onClick={() => setActiveLiveAlert(null)}
                className="absolute top-3 right-3 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Prominent Initial Website Entry Notification Access Modal */}
      {showModal && permission === 'default' && (
        <div className="fixed inset-0 z-[2147483646] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xl animate-fadeIn">
          <div className="relative w-full max-w-md p-6 rounded-3xl bg-slate-900 border-2 border-cyan-400/60 shadow-[0_0_50px_rgba(6,182,212,0.4)] text-white overflow-hidden animate-os-morph">
            {/* Top Glowing Beam */}
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-cyan-400 via-yellow-400 to-cyan-400 animate-pulse" />

            {/* Header Icon */}
            <div className="flex items-center justify-between mb-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-cyan-400 to-blue-600 p-0.5 shadow-[0_0_25px_rgba(6,182,212,0.5)] flex items-center justify-center text-slate-950">
                <BellRing className="w-7 h-7 animate-bounce-subtle" />
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Dismiss"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content */}
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-cyan-500/20 text-cyan-300 border border-cyan-400/40">
                <Sparkles className="w-3.5 h-3.5 text-yellow-400" />
                <span>Live Class Notifications</span>
              </div>

              <h3 className="text-xl font-black text-white leading-tight">
                Get Real-Time Live Class Alerts Across All Devices
              </h3>

              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Allow device notification access so you never miss a Class 10th live lecture, doubt session, or marathon scheduled by your teachers.
              </p>

              <div className="p-3 rounded-2xl bg-slate-950/80 border border-white/10 space-y-2 text-xs text-slate-300">
                <div className="flex items-center gap-2 text-emerald-400 font-bold">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Instant real-time alerts when teachers go live</span>
                </div>
                <div className="flex items-center gap-2 text-cyan-300 font-bold">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Direct Google Meet lecture join links</span>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="mt-6 flex flex-col sm:flex-row items-center gap-2.5">
              <button
                type="button"
                onClick={handleEnableNotifications}
                className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-black text-sm shadow-[0_0_25px_rgba(6,182,212,0.6)] transition-all active:scale-98 cursor-pointer flex items-center justify-center gap-2"
              >
                <Bell className="w-4 h-4" />
                Allow Notifications Access
              </button>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="w-full sm:w-auto py-2.5 px-4 rounded-2xl bg-white/10 hover:bg-white/20 text-slate-300 text-xs font-bold transition-colors cursor-pointer text-center"
              >
                Later
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Notification Blocked / Denied Guidance Modal */}
      {showDeniedModal && (
        <div className="fixed inset-0 z-[2147483646] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xl animate-fadeIn">
          <div className="relative w-full max-w-md p-6 rounded-3xl bg-slate-900 border-2 border-rose-500/60 shadow-[0_0_50px_rgba(244,63,94,0.4)] text-white overflow-hidden">
            <div className="flex items-start justify-between mb-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <button
                type="button"
                onClick={() => setShowDeniedModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h3 className="text-lg font-black text-white">Notifications Blocked in Browser</h3>
            <p className="text-xs text-slate-300 mt-2 leading-relaxed">
              Browser notification access is currently blocked for this app. To enable real-time live class alerts:
            </p>

            <ol className="mt-3 space-y-2 text-xs text-slate-300 list-decimal list-inside p-3 rounded-2xl bg-slate-950/90 border border-white/10 font-medium">
              <li>Click the <strong>Lock / Tune icon</strong> in your browser address bar (top left).</li>
              <li>Toggle <strong>Notifications</strong> to <strong>Allow</strong>.</li>
              <li>Refresh the page to activate real-time class alerts!</li>
            </ol>

            <button
              type="button"
              onClick={() => setShowDeniedModal(false)}
              className="mt-5 w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition-colors cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
