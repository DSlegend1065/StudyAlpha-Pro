import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Radio,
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
import { useModalScrollLock } from '../utils/useModalScrollLock';
import { sanitizeInputUrl } from '../utils/driveUtils';

const FLUID_SPRING = { type: 'spring' as const, stiffness: 360, damping: 28, mass: 0.85 };

/**
 * Isolated 1-second clock component so ticking never re-renders the Live Classroom video or lists.
 */
const LiveClock: React.FC<{ isSudharshanUi?: boolean }> = React.memo(({ isSudharshanUi = false }) => {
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
    <div
      className={
        isSudharshanUi
          ? 'px-3.5 py-2 rounded-full bg-[#141720] border border-amber-500/25 flex items-center gap-2 min-h-[40px]'
          : 'px-3.5 py-2 rounded-full liquid-glass-pill flex items-center gap-2 min-h-[40px]'
      }
    >
      <Clock className={`w-4 h-4 shrink-0 ${isSudharshanUi ? 'text-amber-400' : 'text-sky-600 dark:text-sky-400'}`} />
      <span
        className={`text-xs font-mono font-bold tabular-nums whitespace-nowrap ${
          isSudharshanUi ? 'text-white' : 'text-[#14171F] dark:text-white'
        }`}
      >
        {timeStr}
      </span>
    </div>
  );
});

LiveClock.displayName = 'LiveClock';

export const LiveClassroomHub: React.FC = () => {
  const { soundEnabled, hapticsEnabled, showToast, uiMode } = useStudy();
  const isSudharshanUi = uiMode === 'sudharshan';

  const [liveClasses, setLiveClasses] = useState<LiveClass[]>([]);
  const [liveViewersCount, setLiveViewersCount] = useState<number>(1);
  const [activePlayerClass, setActivePlayerClass] = useState<LiveClass | null>(null);
  useModalScrollLock(Boolean(activePlayerClass));
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(() =>
    getNotificationPermissionStatus()
  );
  const [showDoubtsDrawer, setShowDoubtsDrawer] = useState<boolean>(false);

  const [liveQuestions, setLiveQuestions] = useState<
    Array<{ id: string; author: string; text: string; time: string }>
  >([]);
  const [newQuestionText, setNewQuestionText] = useState('');
  const [studentName, setStudentName] = useState('');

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

  const handleOpenClassDetails = (session: LiveClass) => {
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

  return (
    <div className="space-y-6 pb-20 md:pb-10 max-w-6xl mx-auto select-none">
      {/* 1. Clean Top Header Bar */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={FLUID_SPRING}
        className={
          isSudharshanUi
            ? 'rounded-[24px] bg-[#0E1015] border border-amber-500/30 p-5 sm:p-6 shadow-[0_16px_40px_-14px_rgba(0,0,0,0.8)]'
            : 'rounded-[24px] liquid-acrylic-card p-5 sm:p-6'
        }
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-bold mb-2 ${
                isSudharshanUi
                  ? 'bg-amber-500/12 border border-amber-500/30 text-amber-400'
                  : 'bg-sky-500/12 border border-sky-500/25 text-sky-600'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Classroom Broadcast</span>
            </div>
            <h1 className="font-display-serif text-2xl sm:text-3xl font-bold text-[#14171F] dark:text-white tracking-tight">
              Live{' '}
              <span
                className={
                  isSudharshanUi
                    ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-500 bg-clip-text text-transparent'
                    : 'bg-gradient-to-r from-sky-500 to-blue-600 bg-clip-text text-transparent'
                }
              >
                Classes
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-[#5A6275] dark:text-zinc-400 font-medium mt-1">
              Join active classroom sessions or check upcoming class times
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
            {/* Active Viewers */}
            <div
              className={
                isSudharshanUi
                  ? 'px-3.5 py-2 rounded-full bg-[#141720] border border-amber-500/25 text-xs font-bold flex items-center gap-2 min-h-[40px]'
                  : 'px-3.5 py-2 rounded-full liquid-glass-pill text-xs font-bold flex items-center gap-2 min-h-[40px]'
              }
              title="Students currently watching"
            >
              <Users
                className={`w-4 h-4 shrink-0 ${
                  isSudharshanUi ? 'text-amber-400' : 'text-sky-600'
                }`}
              />
              <span className="font-mono text-[#14171F] dark:text-white tabular-nums">
                {liveViewersCount}
              </span>
              <span className="text-[#5A6275] dark:text-zinc-400 font-medium">watching</span>
            </div>

            {/* Alerts Toggle */}
            <button
              type="button"
              onClick={handleRequestNotifications}
              className={`liquid-btn px-4 py-2 rounded-full border text-xs font-extrabold flex items-center gap-1.5 cursor-pointer min-h-[40px] whitespace-nowrap shrink-0 ${
                notificationPermission === 'granted'
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                  : isSudharshanUi
                  ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 border-transparent text-[#09090B] shadow-[0_6px_16px_-4px_rgba(245,158,11,0.38)]'
                  : 'bg-gradient-to-r from-sky-500 to-blue-600 border-transparent text-white shadow-[0_6px_16px_-4px_rgba(26,115,232,0.34)]'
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

            <LiveClock isSudharshanUi={isSudharshanUi} />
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
                  : isSudharshanUi
                  ? 'text-amber-400'
                  : 'text-sky-600'
              }`}
            />
            <h2
              id="live-now-heading"
              className="text-base sm:text-lg font-bold text-[#14171F] dark:text-white"
            >
              Happening Now
            </h2>
          </div>
          <span className="text-xs text-[#5A6275] dark:text-zinc-400 font-medium tabular-nums">
            {activeLiveSessions.length > 0
              ? `${activeLiveSessions.length} active`
              : 'Waiting for teacher'}
          </span>
        </div>

        {activeLiveSessions.length > 0 ? (
          <div className="space-y-5">
            {activeLiveSessions.map((session) => {
              const liveUrl =
                sanitizeInputUrl(session.classroomUrl || session.meetUrl || '') ||
                'https://classroom.google.com';

              return (
                <motion.div
                  key={session.id}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={FLUID_SPRING}
                  className={
                    isSudharshanUi
                      ? 'rounded-[24px] bg-[#0E1015] border border-amber-500/30 overflow-hidden'
                      : 'rounded-[24px] liquid-acrylic-card overflow-hidden'
                  }
                >
                  <div
                    className={`h-1 w-full ${
                      isSudharshanUi
                        ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500'
                        : 'bg-gradient-to-r from-sky-500 to-blue-600'
                    }`}
                  />

                  <div className="p-5 sm:p-7 space-y-5">
                    {/* Metadata */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A6275] dark:text-zinc-400 font-medium">
                        <span
                          className={`font-bold ${
                            isSudharshanUi ? 'text-amber-400' : 'text-sky-600'
                          }`}
                        >
                          {session.subjectName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Teacher: {session.teacherName}</span>
                      </div>

                      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 border border-rose-500/30 px-3 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400">
                        <Radio className="w-3.5 h-3.5" />
                        <span>Live Now</span>
                      </span>
                    </div>

                    <div>
                      <h3 className="text-xl sm:text-2xl font-extrabold text-[#14171F] dark:text-white leading-snug">
                        {session.title}
                      </h3>
                      {session.description && (
                        <p className="text-xs sm:text-sm text-[#5A6275] dark:text-zinc-400 font-medium mt-1.5 leading-relaxed max-w-3xl">
                          {session.description}
                        </p>
                      )}
                    </div>

                    {/* Google Classroom Session Card */}
                    <div className="relative rounded-[20px] overflow-hidden border border-black/10 dark:border-white/10 bg-black">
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
                              <p
                                className={`text-xs font-bold flex items-center gap-1.5 ${
                                  isSudharshanUi ? 'text-amber-300' : 'text-sky-300'
                                }`}
                              >
                                <GraduationCap className="w-4 h-4 shrink-0" />
                                <span>Google Classroom Session</span>
                              </p>
                              <h4 className="text-lg sm:text-xl font-black text-white mt-0.5">
                                {session.title}
                              </h4>
                              <p className="text-xs text-zinc-300 font-medium mt-1 flex items-center gap-1.5">
                                <Lock
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isSudharshanUi ? 'text-amber-400' : 'text-sky-400'
                                  }`}
                                />
                                <span>Students join below. Teacher entry is inside Admin Panel.</span>
                              </p>
                            </div>

                            <a
                              href={liveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={
                                isSudharshanUi
                                  ? 'liquid-btn px-6 py-3.5 rounded-full bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-[#09090B] font-extrabold text-sm shadow-lg shadow-amber-500/25 cursor-pointer flex items-center justify-center gap-2 shrink-0 min-h-[48px] whitespace-nowrap'
                                  : 'liquid-btn px-6 py-3.5 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 text-white font-extrabold text-sm shadow-lg shadow-sky-500/25 cursor-pointer flex items-center justify-center gap-2 shrink-0 min-h-[48px] whitespace-nowrap'
                              }
                            >
                              <GraduationCap className="w-5 h-5 shrink-0" />
                              <span>Join Live Class</span>
                              <ExternalLink className="w-4 h-4 shrink-0" />
                            </a>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Toggleable Student Doubts Panel */}
                    <div
                      className={`pt-2 border-t ${
                        isSudharshanUi ? 'border-white/[0.08]' : 'border-black/[0.08] dark:border-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setShowDoubtsDrawer((prev) => !prev)}
                        className={
                          isSudharshanUi
                            ? 'liquid-btn w-full flex items-center justify-between px-5 py-3 rounded-full bg-[#141720] border border-amber-500/25 text-xs font-semibold text-white cursor-pointer min-h-[44px]'
                            : 'liquid-btn w-full flex items-center justify-between px-5 py-3 rounded-full liquid-glass-pill text-xs font-semibold text-[#14171F] dark:text-white cursor-pointer min-h-[44px]'
                        }
                      >
                        <span className="flex items-center gap-2">
                          <MessageSquare
                            className={`w-4 h-4 shrink-0 ${
                              isSudharshanUi ? 'text-amber-400' : 'text-sky-600 dark:text-sky-400'
                            }`}
                          />
                          <span>Ask a Class Doubt</span>
                          {liveQuestions.length > 0 && (
                            <span className="text-[#5A6275] dark:text-zinc-400 font-mono tabular-nums">
                              ({liveQuestions.length})
                            </span>
                          )}
                        </span>
                        {showDoubtsDrawer ? (
                          <ChevronUp className="w-4 h-4 text-[#5A6275] dark:text-zinc-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#5A6275] dark:text-zinc-400" />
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
                                    className={
                                      isSudharshanUi
                                        ? 'p-3 rounded-[16px] bg-[#141720] border border-amber-500/20 flex items-start justify-between gap-2'
                                        : 'p-3 rounded-[16px] bg-white/80 dark:bg-white/[0.06] border border-black/10 dark:border-white/10 flex items-start justify-between gap-2'
                                    }
                                  >
                                    <div>
                                      <span
                                        className={`font-bold ${
                                          isSudharshanUi ? 'text-amber-400' : 'text-sky-600 dark:text-sky-400'
                                        }`}
                                      >
                                        {q.author}:{' '}
                                      </span>
                                      <span className="text-[#14171F] dark:text-zinc-100 font-medium">
                                        {q.text}
                                      </span>
                                    </div>
                                    <span className="text-[11px] text-[#5A6275] dark:text-zinc-400 font-mono tabular-nums shrink-0">
                                      {q.time}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-[#5A6275] dark:text-zinc-400 font-medium px-1">
                                No questions sent yet. Type your doubt below.
                              </p>
                            )}

                            <form onSubmit={handlePostLiveQuestion} className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                placeholder="Your name (optional)"
                                value={studentName}
                                onChange={(e) => setStudentName(e.target.value)}
                                className={
                                  isSudharshanUi
                                    ? 'sm:w-44 px-4 py-2.5 rounded-full bg-[#141720] border border-amber-500/25 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-500/35 min-h-[44px]'
                                    : 'sm:w-44 px-4 py-2.5 rounded-full bg-white/90 dark:bg-white/[0.08] border border-black/10 dark:border-white/15 text-xs text-[#14171F] dark:text-white placeholder-[#5A6275] dark:placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px]'
                                }
                              />
                              <input
                                type="text"
                                required
                                placeholder="Type your question..."
                                value={newQuestionText}
                                onChange={(e) => setNewQuestionText(e.target.value)}
                                className={
                                  isSudharshanUi
                                    ? 'flex-1 px-4 py-2.5 rounded-full bg-[#141720] border border-amber-500/25 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-500/35 min-h-[44px]'
                                    : 'flex-1 px-4 py-2.5 rounded-full bg-white/90 dark:bg-white/[0.08] border border-black/10 dark:border-white/15 text-xs text-[#14171F] dark:text-white placeholder-[#5A6275] dark:placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px]'
                                }
                              />
                              <button
                                type="submit"
                                className={
                                  isSudharshanUi
                                    ? 'liquid-btn px-5 py-2.5 rounded-full bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-[#09090B] font-extrabold text-xs cursor-pointer flex items-center justify-center gap-1.5 shrink-0 min-h-[44px] whitespace-nowrap'
                                    : 'liquid-btn px-5 py-2.5 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 text-white font-extrabold text-xs cursor-pointer flex items-center justify-center gap-1.5 shrink-0 min-h-[44px] whitespace-nowrap'
                                }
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
          <div
            className={
              isSudharshanUi
                ? 'rounded-[24px] bg-[#0E1015] border border-amber-500/25 p-8 sm:p-12 text-center flex flex-col items-center justify-center space-y-3'
                : 'rounded-[24px] liquid-acrylic-card p-8 sm:p-12 text-center flex flex-col items-center justify-center space-y-3'
            }
          >
            <div
              className={
                isSudharshanUi
                  ? 'w-16 h-16 rounded-[20px] bg-[#141720] border border-amber-500/30 flex items-center justify-center text-amber-400'
                  : 'w-16 h-16 rounded-[20px] bg-sky-500/12 border border-sky-500/25 flex items-center justify-center text-sky-600'
              }
            >
              <Radio className="w-8 h-8" />
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-[#14171F] dark:text-white">
              No live class right now
            </h3>
            <p className="text-xs sm:text-sm text-[#5A6275] dark:text-zinc-400 font-medium max-w-md leading-relaxed">
              When a teacher starts a live session, it will appear right here automatically.
            </p>
            {notificationPermission !== 'granted' && (
              <button
                type="button"
                onClick={handleRequestNotifications}
                className={
                  isSudharshanUi
                    ? 'liquid-btn mt-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-[#09090B] text-xs font-extrabold flex items-center gap-2 cursor-pointer min-h-[44px] shadow-[0_6px_16px_-4px_rgba(245,158,11,0.38)]'
                    : 'liquid-btn mt-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer min-h-[44px] shadow-[0_6px_16px_-4px_rgba(26,115,232,0.35)]'
                }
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
            <Calendar
              className={`w-4 h-4 ${isSudharshanUi ? 'text-amber-400' : 'text-sky-600'}`}
            />
            <h2
              id="upcoming-classes-heading"
              className="text-base sm:text-lg font-bold text-[#14171F] dark:text-white"
            >
              Upcoming Classes
            </h2>
          </div>
          <span className="text-xs text-[#5A6275] dark:text-zinc-400 font-medium tabular-nums">
            {upcomingSessions.length} scheduled
          </span>
        </div>

        {upcomingSessions.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {upcomingSessions.map((session, idx) => (
              <motion.div
                key={session.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2, delay: Math.min(idx * 0.03, 0.2), ease: [0.16, 1, 0.3, 1] }}
                onClick={() => handleOpenClassDetails(session)}
                className={
                  isSudharshanUi
                    ? 'coloros-folder-card rounded-[22px] bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75 p-4 flex flex-col justify-between gap-4 cursor-pointer overflow-visible'
                    : 'coloros-folder-card rounded-[22px] liquid-acrylic-card p-4 flex flex-col justify-between gap-4 cursor-pointer overflow-visible'
                }
              >
                <div className="space-y-3 relative z-10">
                  <div className="relative aspect-video w-full rounded-[14px] overflow-hidden bg-slate-200 dark:bg-[#141720] border border-black/10 dark:border-white/10">
                    <img
                      src={session.customImageUrl || '/aarambh-2-batch-hd.jpg'}
                      alt={session.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = '/aarambh-2-batch-hd.jpg';
                      }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-xs font-bold text-white">
                      <span
                        className={`truncate ${
                          isSudharshanUi ? 'text-amber-300' : 'text-sky-300'
                        }`}
                      >
                        {session.subjectName}
                      </span>
                      <span className="font-mono tabular-nums text-zinc-200 shrink-0">
                        {session.scheduledTime || 'Soon'}
                      </span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-[#14171F] dark:text-white line-clamp-1">
                      {session.title}
                    </h3>
                    <p className="text-xs text-[#5A6275] dark:text-zinc-400 font-medium mt-1 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{session.teacherName}</span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenClassDetails(session);
                  }}
                  className={
                    isSudharshanUi
                      ? 'liquid-btn relative z-10 w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-[#09090B] text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer min-h-[42px] shadow-[0_6px_16px_-4px_rgba(245,158,11,0.35)]'
                      : 'liquid-btn relative z-10 w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer min-h-[42px] shadow-[0_6px_16px_-4px_rgba(26,115,232,0.32)]'
                  }
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>Open Class Details</span>
                </button>
              </motion.div>
            ))}
          </div>
        ) : (
          <div
            className={
              isSudharshanUi
                ? 'rounded-[22px] bg-[#0E1015] border border-amber-500/25 p-6 text-center'
                : 'rounded-[22px] liquid-acrylic-card p-6 text-center'
            }
          >
            <p className="text-xs sm:text-sm text-[#5A6275] dark:text-zinc-400 font-medium">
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
            data-modal-root="true"
            data-glass-dialog="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setActivePlayerClass(null);
            }}
            className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 overflow-hidden overscroll-none"
          >
            <div aria-hidden="true" className="liquid-glass-backdrop animate-backdropFade" />
            <div
              data-modal-card="true"
              className="relative z-10 my-auto w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain scrollbar-none rounded-[26px] liquid-glass-modal p-5 sm:p-6 space-y-5 text-[#14171F] dark:text-white"
            >
              <button
                type="button"
                onClick={() => setActivePlayerClass(null)}
                aria-label="Close"
                className={
                  isSudharshanUi
                    ? 'liquid-btn absolute top-4 right-4 w-10 h-10 rounded-full bg-[#141720] border border-amber-500/25 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer'
                    : 'liquid-btn absolute top-4 right-4 w-10 h-10 rounded-full liquid-glass-pill text-[#5A6275] hover:text-[#14171F] dark:text-slate-300 dark:hover:text-white flex items-center justify-center cursor-pointer'
                }
              >
                <X className="w-5 h-5" />
              </button>

              <div className="pr-10">
                <p
                  className={`text-xs font-bold ${
                    isSudharshanUi ? 'text-amber-400' : 'text-sky-600 dark:text-sky-400'
                  }`}
                >
                  {activePlayerClass.subjectName}
                </p>
                <h3 className="text-lg sm:text-xl font-extrabold text-[#14171F] dark:text-white mt-0.5">
                  {activePlayerClass.title}
                </h3>
              </div>

              {activePlayerClass.customImageUrl && (
                <div className="w-full aspect-video rounded-[16px] overflow-hidden border border-black/10 dark:border-white/10">
                  <img
                    src={activePlayerClass.customImageUrl}
                    alt={activePlayerClass.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div
                className={
                  isSudharshanUi
                    ? 'rounded-[18px] bg-[#141720] border border-amber-500/20 p-4 space-y-2 text-xs'
                    : 'rounded-[18px] bg-white/80 dark:bg-white/[0.06] border border-black/10 dark:border-white/10 p-4 space-y-2 text-xs'
                }
              >
                <div className="flex items-center justify-between">
                  <span className="text-[#5A6275] dark:text-zinc-400 font-medium">Teacher</span>
                  <span className="font-bold text-[#14171F] dark:text-white">
                    {activePlayerClass.teacherName}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#5A6275] dark:text-zinc-400 font-medium">Time</span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      isSudharshanUi ? 'text-amber-400' : 'text-sky-600'
                    }`}
                  >
                    {activePlayerClass.scheduledTime || 'Live Now'}
                  </span>
                </div>
              </div>

              {(() => {
                const modalJoinUrl =
                  sanitizeInputUrl(
                    activePlayerClass.classroomUrl || activePlayerClass.meetUrl || ''
                  ) || 'https://classroom.google.com';
                return (
                  <div className="space-y-2.5">
                    <a
                      href={modalJoinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={
                        isSudharshanUi
                          ? 'liquid-btn w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-[#09090B] font-extrabold text-sm shadow-lg shadow-amber-500/25 cursor-pointer flex items-center justify-center gap-2 min-h-[48px]'
                          : 'liquid-btn w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 text-white font-extrabold text-sm shadow-lg shadow-sky-500/25 cursor-pointer flex items-center justify-center gap-2 min-h-[48px]'
                      }
                    >
                      <GraduationCap className="w-5 h-5 shrink-0" />
                      <span>Join Class (Student View)</span>
                      <ExternalLink className="w-4 h-4 shrink-0" />
                    </a>
                    <p className="text-[11px] text-center text-[#5A6275] dark:text-zinc-400 font-medium">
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
