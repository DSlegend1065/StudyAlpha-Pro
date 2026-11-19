import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Radio,
  Video,
  Clock,
  Calendar,
  ExternalLink,
  User,
  Users,
  Bell,
  CheckCircle2,
  X,
  MessageSquare,
  Send,
  Maximize2,
  Minimize2,
  PictureInPicture,
  Gauge,
  Wifi,
  GraduationCap,
  Lock,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { LiveClass } from '../types';
import {
  subscribeToLiveClasses,
  subscribeToLiveViewersCount,
  requestLiveNotificationPermission,
  getNotificationPermissionStatus
} from '../utils/liveClassroomService';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { useStudy } from '../context/StudyContext';

const FLUID_SPRING = { type: 'spring' as const, stiffness: 360, damping: 28, mass: 0.85 };

/**
 * Isolated 1-second clock component so ticking never re-renders the Live Classroom video or lists.
 */
const LiveClock: React.FC = React.memo(() => {
  const [timeStr, setTimeStr] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setTimeStr(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="px-3.5 py-2 rounded-full liquid-acrylic-tile flex items-center gap-2 min-h-[40px]">
      <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
      <span className="text-xs font-mono font-bold text-[#14171F] dark:text-[#F2F4F8] tabular-nums whitespace-nowrap">
        {timeStr}
      </span>
    </div>
  );
});

LiveClock.displayName = 'LiveClock';

export const LiveClassroomHub: React.FC = () => {
  const { soundEnabled, hapticsEnabled, showToast } = useStudy();

  const [liveClasses, setLiveClasses] = useState<LiveClass[]>([]);
  const [liveViewersCount, setLiveViewersCount] = useState<number>(1);
  const [activePlayerClass, setActivePlayerClass] = useState<LiveClass | null>(null);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(() =>
    getNotificationPermissionStatus()
  );
  const [showDoubtsDrawer, setShowDoubtsDrawer] = useState<boolean>(false);
  const [streamQuality, setStreamQuality] = useState<'hd' | 'sd'>(() => {
    try {
      return (localStorage.getItem('study_alpha_stream_quality') as 'hd' | 'sd') || 'hd';
    } catch {
      return 'hd';
    }
  });

  const [liveQuestions, setLiveQuestions] = useState<
    Array<{ id: string; author: string; text: string; time: string }>
  >([]);
  const [newQuestionText, setNewQuestionText] = useState('');
  const [studentName, setStudentName] = useState('');

  const toggleStreamQuality = () => {
    const next = streamQuality === 'hd' ? 'sd' : 'hd';
    setStreamQuality(next);
    try {
      localStorage.setItem('study_alpha_stream_quality', next);
    } catch {}
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    showToast(
      next === 'sd' ? 'Data Saver active (360p)' : 'High Quality active (1080p HD)',
      next === 'sd' ? 'info' : 'success'
    );
  };

  const toggleFullScreen = (elementId: string) => {
    playSound('pop', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    const elem = document.getElementById(elementId);
    if (!elem) return;

    if (!document.fullscreenElement) {
      if (elem.requestFullscreen) {
        elem.requestFullscreen().catch(() => {});
      } else if ((elem as any).webkitRequestFullscreen) {
        (elem as any).webkitRequestFullscreen();
      }
      setIsFullScreen(true);
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      } else if ((document as any).webkitExitFullscreen) {
        (document as any).webkitExitFullscreen();
      }
      setIsFullScreen(false);
    }
  };

  const togglePictureInPicture = async (videoOrFrameId: string) => {
    playSound('pop', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        showToast('Picture-in-Picture closed', 'info');
      } else {
        const frame = document.getElementById(videoOrFrameId);
        const videoEl = frame?.querySelector('video');
        if (videoEl && typeof videoEl.requestPictureInPicture === 'function') {
          await videoEl.requestPictureInPicture();
          showToast('Picture-in-Picture active', 'success');
        } else {
          showToast('Picture-in-Picture ready for video stream', 'info');
        }
      }
    } catch {
      showToast('Picture-in-Picture is only available on direct video', 'info');
    }
  };

  useEffect(() => {
    const handleFSChange = () => setIsFullScreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handleFSChange);
    document.addEventListener('webkitfullscreenchange', handleFSChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFSChange);
      document.removeEventListener('webkitfullscreenchange', handleFSChange);
    };
  }, []);

  useEffect(() => {
    const unsubViewers = subscribeToLiveViewersCount((count) => {
      setLiveViewersCount(count);
    });
    return () => unsubViewers();
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToLiveClasses((classes) => {
      setLiveClasses(classes);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!activePlayerClass) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActivePlayerClass(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePlayerClass]);

  const activeLiveSessions = useMemo(
    () => liveClasses.filter((c) => c.status === 'live'),
    [liveClasses]
  );
  const upcomingSessions = useMemo(
    () => liveClasses.filter((c) => c.status === 'upcoming'),
    [liveClasses]
  );

  const handleOpenStreamPlayer = (session: LiveClass) => {
    playSound('pop', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    setActivePlayerClass(session);
  };

  const handlePostLiveQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestionText.trim()) return;

    const item = {
      id: 'q_' + Date.now(),
      author: studentName.trim() || 'Student',
      text: newQuestionText.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setLiveQuestions((prev) => [...prev, item]);
    setNewQuestionText('');
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    showToast('Question posted', 'success');
  };

  const handleRequestNotifications = async () => {
    const res = await requestLiveNotificationPermission();
    setNotificationPermission(res);
    playSound('success', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    if (res === 'granted') {
      showToast('Class alerts turned on', 'success');
    } else {
      window.dispatchEvent(new CustomEvent('open-notification-prompt'));
    }
  };

  const getEmbeddableStreamUrl = (url?: string) => {
    if (!url) return null;

    if (url.includes('youtube.com/watch') || url.includes('youtu.be/')) {
      try {
        const videoId = url.includes('youtu.be/')
          ? url.split('youtu.be/')[1]?.split('?')[0]
          : new URLSearchParams(new URL(url).search).get('v');
        if (videoId) {
          const qualityParam = streamQuality === 'sd' ? '&vq=small' : '&vq=hd1080';
          return `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=0&enablejsapi=1${qualityParam}`;
        }
      } catch {
        return null;
      }
    }

    if (url.includes('embed') || url.endsWith('.mp4') || url.endsWith('.webm')) {
      if (streamQuality === 'sd') {
        return url.includes('?') ? `${url}&quality=sd` : `${url}?quality=sd`;
      }
      return url;
    }

    return null;
  };

  return (
    <div className="space-y-6 pb-20 md:pb-10 max-w-6xl mx-auto select-none">
      {/* 1. Clean Top Header Bar */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={FLUID_SPRING}
        className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-sky-500/12 border border-sky-500/25 px-3 py-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300 mb-2">
              <Radio className="w-3.5 h-3.5" />
              <span>Classroom Broadcast</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#14171F] dark:text-[#F2F4F8] tracking-tight">
              Live Classes
            </h1>
            <p className="text-xs sm:text-sm text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-1">
              Watch ongoing lessons or check upcoming class times
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
            {/* Active Viewers */}
            <div
              className="px-3.5 py-2 rounded-full liquid-acrylic-tile text-xs font-bold flex items-center gap-2 min-h-[40px]"
              title="Students currently watching"
            >
              <Users className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span className="font-mono text-[#14171F] dark:text-[#F2F4F8] tabular-nums">
                {liveViewersCount}
              </span>
              <span className="text-[#5A6275] dark:text-[#9AA3B8] font-medium">watching</span>
            </div>

            {/* Alerts Toggle */}
            <button
              type="button"
              onClick={handleRequestNotifications}
              className={`liquid-btn px-4 py-2 rounded-full border text-xs font-semibold flex items-center gap-1.5 cursor-pointer min-h-[40px] whitespace-nowrap shrink-0 ${
                notificationPermission === 'granted'
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                  : 'bg-gradient-to-r from-sky-500 to-cyan-500 border-transparent text-white shadow-sm'
              }`}
            >
              {notificationPermission === 'granted' ? (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Alerts On</span>
                </>
              ) : (
                <>
                  <Bell className="w-4 h-4 shrink-0" />
                  <span>Turn On Alerts</span>
                </>
              )}
            </button>

            <LiveClock />
          </div>
        </div>
      </motion.div>

      {/* 2. Happening Now (Main Stage) */}
      <section aria-labelledby="live-now-heading" className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Radio
              className={`w-4 h-4 ${
                activeLiveSessions.length > 0
                  ? 'text-rose-500'
                  : 'text-[#5A6275] dark:text-[#9AA3B8]'
              }`}
            />
            <h2
              id="live-now-heading"
              className="text-base sm:text-lg font-bold text-[#14171F] dark:text-[#F2F4F8]"
            >
              Happening Now
            </h2>
          </div>
          <span className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium tabular-nums">
            {activeLiveSessions.length > 0
              ? `${activeLiveSessions.length} active`
              : 'Waiting for teacher'}
          </span>
        </div>

        {activeLiveSessions.length > 0 ? (
          <div className="space-y-5">
            {activeLiveSessions.map((session) => {
              const liveUrl =
                session.classroomUrl || session.meetUrl || 'https://classroom.google.com';
              const embedUrl = getEmbeddableStreamUrl(liveUrl);

              return (
                <motion.div
                  key={session.id}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={FLUID_SPRING}
                  className="rounded-[26px] liquid-acrylic-card overflow-hidden"
                >
                  <div className="h-1 w-full bg-gradient-to-r from-emerald-500 via-sky-500 to-amber-500" />

                  <div className="p-5 sm:p-7 space-y-5">
                    {/* Metadata */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium">
                        <span className="font-bold text-sky-600 dark:text-sky-400">
                          {session.subjectName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Teacher: {session.teacherName}</span>
                      </div>

                      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/12 border border-rose-500/25 px-3 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400">
                        <Radio className="w-3.5 h-3.5" />
                        <span>Live Now</span>
                      </span>
                    </div>

                    <div>
                      <h3 className="text-xl sm:text-2xl font-extrabold text-[#14171F] dark:text-[#F2F4F8] leading-snug">
                        {session.title}
                      </h3>
                      {session.description && (
                        <p className="text-xs sm:text-sm text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-1.5 leading-relaxed max-w-3xl">
                          {session.description}
                        </p>
                      )}
                    </div>

                    {/* Stream Player Frame */}
                    <div
                      id={`stream-frame-${session.id}`}
                      className="relative rounded-[20px] overflow-hidden border border-black/10 dark:border-white/15 bg-slate-950"
                    >
                      {/* Floating Liquid Controls */}
                      <div className="absolute top-3 right-3 z-30 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={toggleStreamQuality}
                          className={`liquid-btn px-3.5 py-1.5 rounded-full border text-xs font-semibold backdrop-blur-md cursor-pointer flex items-center gap-1.5 min-h-[36px] whitespace-nowrap ${
                            streamQuality === 'sd'
                              ? 'bg-amber-500/80 border-amber-400 text-white'
                              : 'bg-black/55 hover:bg-black/75 border-white/25 text-white'
                          }`}
                        >
                          <Gauge className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          <span>{streamQuality === 'sd' ? '360p Saver' : '1080p HD'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => togglePictureInPicture(`stream-frame-${session.id}`)}
                          className="liquid-btn px-3.5 py-1.5 rounded-full bg-black/55 hover:bg-black/75 border border-white/25 text-white font-semibold text-xs backdrop-blur-md cursor-pointer flex items-center gap-1.5 min-h-[36px] whitespace-nowrap"
                          title="Picture in Picture"
                        >
                          <PictureInPicture className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                          <span className="hidden sm:inline">PiP</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleFullScreen(`stream-frame-${session.id}`)}
                          className="liquid-btn px-3.5 py-1.5 rounded-full bg-black/55 hover:bg-black/75 border border-white/25 text-white font-semibold text-xs backdrop-blur-md cursor-pointer flex items-center gap-1.5 min-h-[36px] whitespace-nowrap"
                        >
                          {isFullScreen ? (
                            <>
                              <Minimize2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                              <span className="hidden sm:inline">Exit Full</span>
                            </>
                          ) : (
                            <>
                              <Maximize2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                              <span>Full Screen</span>
                            </>
                          )}
                        </button>
                      </div>

                      {streamQuality === 'sd' && (
                        <div className="bg-amber-950/90 border-b border-amber-500/35 px-4 py-2 text-xs font-medium text-amber-200 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <Wifi className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>Data Saver active (360p)</span>
                          </span>
                          <button
                            type="button"
                            onClick={toggleStreamQuality}
                            className="liquid-btn rounded-full px-3 py-1 text-xs font-bold underline text-amber-300 hover:text-white cursor-pointer"
                          >
                            Switch to 1080p
                          </button>
                        </div>
                      )}

                      {embedUrl ? (
                        <div className="relative w-full aspect-video max-h-[520px]">
                          <iframe
                            src={embedUrl}
                            title={session.title}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            className="w-full h-full border-0"
                          />
                        </div>
                      ) : (
                        <div className="relative w-full aspect-video max-h-[460px] overflow-hidden">
                          <img
                            src={session.customImageUrl || '/marathon-cover.jpg'}
                            alt={session.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover opacity-85"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = '/marathon-cover.jpg';
                            }}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/55 to-transparent flex flex-col justify-end p-5 sm:p-7 gap-4">
                            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                              <div>
                                <p className="text-xs font-bold text-sky-300 flex items-center gap-1.5">
                                  <GraduationCap className="w-4 h-4 shrink-0" />
                                  <span>Google Classroom Session</span>
                                </p>
                                <h4 className="text-lg sm:text-xl font-black text-white mt-0.5">
                                  {session.title}
                                </h4>
                                <p className="text-xs text-slate-300 font-medium mt-1 flex items-center gap-1.5">
                                  <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                  <span>Students join below. Teacher entry is inside Admin Panel.</span>
                                </p>
                              </div>

                              <a
                                href={liveUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="liquid-btn px-6 py-3.5 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white font-bold text-sm shadow-lg shadow-sky-500/25 cursor-pointer flex items-center justify-center gap-2 shrink-0 min-h-[48px] whitespace-nowrap"
                              >
                                <GraduationCap className="w-5 h-5 shrink-0" />
                                <span>Join Live Class</span>
                                <ExternalLink className="w-4 h-4 shrink-0" />
                              </a>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Toggleable Student Doubts Panel */}
                    <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                      <button
                        type="button"
                        onClick={() => setShowDoubtsDrawer((prev) => !prev)}
                        className="liquid-btn w-full flex items-center justify-between px-5 py-3 rounded-full liquid-acrylic-tile text-xs font-semibold text-[#14171F] dark:text-[#F2F4F8] cursor-pointer min-h-[44px]"
                      >
                        <span className="flex items-center gap-2">
                          <MessageSquare className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                          <span>Ask a Class Doubt</span>
                          {liveQuestions.length > 0 && (
                            <span className="text-[#5A6275] dark:text-[#9AA3B8] font-mono tabular-nums">
                              ({liveQuestions.length})
                            </span>
                          )}
                        </span>
                        {showDoubtsDrawer ? (
                          <ChevronUp className="w-4 h-4 text-[#5A6275] dark:text-[#9AA3B8]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#5A6275] dark:text-[#9AA3B8]" />
                        )}
                      </button>

                      <AnimatePresence>
                        {showDoubtsDrawer && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.2 }}
                            className="mt-3 space-y-3 overflow-hidden"
                          >
                            {liveQuestions.length > 0 ? (
                              <div className="max-h-40 overflow-y-auto space-y-2 pr-1 text-xs">
                                {liveQuestions.map((q) => (
                                  <div
                                    key={q.id}
                                    className="p-3 rounded-[16px] liquid-acrylic-tile flex items-start justify-between gap-2"
                                  >
                                    <div>
                                      <span className="font-bold text-sky-600 dark:text-sky-400">
                                        {q.author}:{' '}
                                      </span>
                                      <span className="text-[#14171F] dark:text-[#F2F4F8] font-medium">
                                        {q.text}
                                      </span>
                                    </div>
                                    <span className="text-[11px] text-[#5A6275] dark:text-[#9AA3B8] font-mono tabular-nums shrink-0">
                                      {q.time}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium px-1">
                                No questions sent yet. Type your doubt below.
                              </p>
                            )}

                            <form onSubmit={handlePostLiveQuestion} className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                placeholder="Your name (optional)"
                                value={studentName}
                                onChange={(e) => setStudentName(e.target.value)}
                                className="sm:w-44 px-4 py-2.5 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px]"
                              />
                              <input
                                type="text"
                                required
                                placeholder="Type your question..."
                                value={newQuestionText}
                                onChange={(e) => setNewQuestionText(e.target.value)}
                                className="flex-1 px-4 py-2.5 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px]"
                              />
                              <button
                                type="submit"
                                className="liquid-btn px-5 py-2.5 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white font-semibold text-xs cursor-pointer flex items-center justify-center gap-1.5 shrink-0 min-h-[44px] whitespace-nowrap"
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>Send</span>
                              </button>
                            </form>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-[26px] liquid-acrylic-card p-8 sm:p-12 text-center flex flex-col items-center justify-center space-y-3">
            <div className="w-16 h-16 rounded-[20px] liquid-acrylic-tile flex items-center justify-center text-sky-600 dark:text-sky-400">
              <Radio className="w-8 h-8" />
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-[#14171F] dark:text-[#F2F4F8]">
              No live class right now
            </h3>
            <p className="text-xs sm:text-sm text-[#5A6275] dark:text-[#9AA3B8] font-medium max-w-md leading-relaxed">
              When a teacher starts a live session, it will appear right here automatically.
            </p>
            {notificationPermission !== 'granted' && (
              <button
                type="button"
                onClick={handleRequestNotifications}
                className="liquid-btn mt-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer min-h-[44px]"
              >
                <Bell className="w-4 h-4" />
                <span>Notify Me When Live</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* 3. Upcoming Schedule */}
      <section aria-labelledby="upcoming-classes-heading" className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <h2
              id="upcoming-classes-heading"
              className="text-base sm:text-lg font-bold text-[#14171F] dark:text-[#F2F4F8]"
            >
              Upcoming Classes
            </h2>
          </div>
          <span className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium tabular-nums">
            {upcomingSessions.length} scheduled
          </span>
        </div>

        {upcomingSessions.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {upcomingSessions.map((session, idx) => (
              <motion.div
                key={session.id}
                initial={{ opacity: 0, y: 16, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ ...FLUID_SPRING, delay: Math.min(idx * 0.04, 0.24) }}
                whileTap={{ scale: 0.965 }}
                onClick={() => handleOpenStreamPlayer(session)}
                className="coloros-folder-card liquid-acrylic-card cv-auto rounded-[26px] p-4 flex flex-col justify-between gap-4 cursor-pointer overflow-hidden"
              >
                <div className="space-y-3 relative z-10">
                  <div className="relative aspect-video w-full rounded-[16px] overflow-hidden bg-slate-200 dark:bg-slate-900 border border-black/[0.06] dark:border-white/[0.08]">
                    <img
                      src={session.customImageUrl || '/aarambh-batch.jpeg'}
                      alt={session.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = '/aarambh-batch.jpeg';
                      }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-xs font-bold text-white">
                      <span className="text-sky-300 truncate">{session.subjectName}</span>
                      <span className="font-mono tabular-nums text-slate-200 shrink-0">
                        {session.scheduledTime || 'Soon'}
                      </span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-[#14171F] dark:text-[#F2F4F8] line-clamp-1">
                      {session.title}
                    </h3>
                    <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-1 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{session.teacherName}</span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenStreamPlayer(session);
                  }}
                  className="liquid-btn relative z-10 w-full py-2.5 px-4 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer min-h-[42px] shadow-sm"
                >
                  <Video className="w-4 h-4 shrink-0" />
                  <span>Open Class Details</span>
                </button>
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="rounded-[24px] liquid-acrylic-card p-6 text-center">
            <p className="text-xs sm:text-sm text-[#5A6275] dark:text-[#9AA3B8] font-medium">
              No upcoming classes scheduled yet.
            </p>
          </div>
        )}
      </section>

      {/* 4. Class Details Modal (Portal) */}
      {activePlayerClass &&
        createPortal(
          <div
            data-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setActivePlayerClass(null);
            }}
            className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 bg-black/65 backdrop-blur-md animate-backdropFade overflow-y-auto"
          >
            <div className="relative my-auto w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-[28px] liquid-acrylic-card p-5 sm:p-6 shadow-2xl space-y-5">
              <button
                type="button"
                onClick={() => setActivePlayerClass(null)}
                aria-label="Close"
                className="liquid-btn absolute top-4 right-4 w-10 h-10 rounded-full liquid-acrylic-tile text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="pr-10">
                <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                  {activePlayerClass.subjectName}
                </p>
                <h3 className="text-lg sm:text-xl font-extrabold text-[#14171F] dark:text-[#F2F4F8] mt-0.5">
                  {activePlayerClass.title}
                </h3>
              </div>

              {activePlayerClass.customImageUrl && (
                <div className="w-full aspect-video rounded-[16px] overflow-hidden border border-black/[0.08] dark:border-white/[0.1]">
                  <img
                    src={activePlayerClass.customImageUrl}
                    alt={activePlayerClass.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="rounded-[18px] liquid-acrylic-tile p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#5A6275] dark:text-[#9AA3B8] font-medium">Teacher</span>
                  <span className="font-bold text-[#14171F] dark:text-[#F2F4F8]">
                    {activePlayerClass.teacherName}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#5A6275] dark:text-[#9AA3B8] font-medium">Time</span>
                  <span className="font-mono font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                    {activePlayerClass.scheduledTime || 'Live Now'}
                  </span>
                </div>
              </div>

              {(() => {
                const modalJoinUrl =
                  activePlayerClass.classroomUrl ||
                  activePlayerClass.meetUrl ||
                  'https://classroom.google.com';
                return (
                  <div className="space-y-2.5">
                    <a
                      href={modalJoinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="liquid-btn w-full py-3.5 px-4 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white font-bold text-sm shadow-lg shadow-sky-500/20 cursor-pointer flex items-center justify-center gap-2 min-h-[48px]"
                    >
                      <GraduationCap className="w-5 h-5 shrink-0" />
                      <span>Join Class (Student View)</span>
                      <ExternalLink className="w-4 h-4 shrink-0" />
                    </a>
                    <p className="text-[11px] text-center text-[#5A6275] dark:text-[#9AA3B8] font-medium">
                      Teacher hosting controls are available inside Admin Panel.
                    </p>
                  </div>
                );
              })()}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
