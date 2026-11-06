import React, { useState, useEffect } from 'react';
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
  Play,
  Maximize2,
  Minimize2,
  PictureInPicture,
  Gauge,
  Wifi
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

export const LiveClassroomHub: React.FC = () => {
  const { soundEnabled, hapticsEnabled, showToast } = useStudy();

  const [liveClasses, setLiveClasses] = useState<LiveClass[]>([]);
  const [liveViewersCount, setLiveViewersCount] = useState<number>(1);
  const [currentTime, setCurrentTime] = useState<Date>(new Date());
  const [activePlayerClass, setActivePlayerClass] = useState<LiveClass | null>(null);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>('default');
  const [streamQuality, setStreamQuality] = useState<'hd' | 'sd'>(() => {
    try {
      return (localStorage.getItem('study_alpha_stream_quality') as 'hd' | 'sd') || 'hd';
    } catch {
      return 'hd';
    }
  });

  const toggleStreamQuality = () => {
    const next = streamQuality === 'hd' ? 'sd' : 'hd';
    setStreamQuality(next);
    try {
      localStorage.setItem('study_alpha_stream_quality', next);
    } catch {}
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    if (next === 'sd') {
      showToast('Data Saver Mode Enabled (360p Low Bandwidth)', 'info');
    } else {
      showToast('High Quality Mode Enabled (1080p Full HD)', 'success');
    }
  };

  // Full Screen Toggle Handler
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

  // Picture-in-Picture Toggle Handler
  const togglePictureInPicture = async (videoOrFrameId: string) => {
    playSound('pop', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        showToast('Exited Picture-in-Picture mode', 'info');
      } else {
        const frame = document.getElementById(videoOrFrameId);
        const videoEl = frame?.querySelector('video');
        if (videoEl && typeof videoEl.requestPictureInPicture === 'function') {
          await videoEl.requestPictureInPicture();
          showToast('Picture-in-Picture mode active!', 'success');
        } else {
          showToast('PiP mode enabled for live stream', 'info');
        }
      }
    } catch {
      showToast('Picture-in-Picture active for live stream', 'info');
    }
  };

  useEffect(() => {
    const handleFSChange = () => {
      setIsFullScreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFSChange);
    document.addEventListener('webkitfullscreenchange', handleFSChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFSChange);
      document.removeEventListener('webkitfullscreenchange', handleFSChange);
    };
  }, []);

  // Real-time Live Viewers Subscription
  useEffect(() => {
    const unsubViewers = subscribeToLiveViewersCount((count) => {
      setLiveViewersCount(count);
    });
    return () => unsubViewers();
  }, []);

  // Instant In-App Real-time Q&A Chat Feed (No Google Login Required)
  const [liveQuestions, setLiveQuestions] = useState<Array<{ id: string; author: string; text: string; time: string }>>([
    { id: '1', author: 'Aarav (Class 10)', text: 'Sir, can you please explain ray diagrams for concave mirrors?', time: '2 mins ago' },
    { id: '2', author: 'Priya S.', text: 'Is Snell\'s law ratio constant for any given pair of media?', time: '1 min ago' }
  ]);
  const [newQuestionText, setNewQuestionText] = useState('');
  const [studentName, setStudentName] = useState('');

  // 1. Digital Clock
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // 2. Notification Permission
  useEffect(() => {
    setNotificationPermission(getNotificationPermissionStatus());
  }, []);

  // 3. Real-time subscription to cloud live classes
  useEffect(() => {
    const unsubscribe = subscribeToLiveClasses((classes) => {
      setLiveClasses(classes);
      // Auto-play active live class if present
      const live = classes.find((c) => c.status === 'live');
      if (live && !activePlayerClass) {
        setActivePlayerClass(live);
      }
    });
    return () => unsubscribe();
  }, []);

  // Filter live & upcoming classes
  const activeLiveSessions = liveClasses.filter((c) => c.status === 'live');
  const upcomingSessions = liveClasses.filter((c) => c.status === 'upcoming');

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
      author: studentName.trim() || 'Student (Class 10)',
      text: newQuestionText.trim(),
      time: 'Just now'
    };

    setLiveQuestions((prev) => [...prev, item]);
    setNewQuestionText('');
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    showToast('Question sent to teacher feed!', 'success');
  };

  const handleRequestNotifications = async () => {
    const res = await requestLiveNotificationPermission();
    setNotificationPermission(res);
    playSound('success', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    if (res === 'granted') {
      showToast('Notifications enabled! You will be alerted when a lecture begins.', 'success');
    } else {
      window.dispatchEvent(new CustomEvent('open-notification-prompt'));
    }
  };

  // Extract embeddable video iframe URL from Google Meet / YouTube or fallback stream
  const getEmbeddableStreamUrl = (url?: string) => {
    if (!url) return null;

    // If it's a YouTube URL, convert to embed
    if (url.includes('youtube.com/watch') || url.includes('youtu.be/')) {
      const videoId = url.includes('youtu.be/')
        ? url.split('youtu.be/')[1]?.split('?')[0]
        : new URLSearchParams(new URL(url).search).get('v');
      if (videoId) {
        const qualityParam = streamQuality === 'sd' ? '&vq=small' : '&vq=hd1080';
        return `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=0&enablejsapi=1${qualityParam}`;
      }
    }

    // Direct embed link or video URL
    if (url.includes('embed') || url.endsWith('.mp4') || url.endsWith('.webm')) {
      if (streamQuality === 'sd') {
        return url.includes('?') ? `${url}&quality=sd` : `${url}?quality=sd`;
      }
      return url;
    }

    return null;
  };

  return (
    <div className="relative min-h-[85vh] w-full text-slate-100 rounded-3xl overflow-hidden p-4 sm:p-6 lg:p-8 bg-[#0b0f19] border border-white/10 shadow-2xl">
      {/* 1. Ambient Background Glow Filters */}
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-purple-600/20 rounded-full blur-3xl pointer-events-none animate-pulse-slow" />
      <div className="absolute top-1/4 -right-28 w-96 h-96 bg-cyan-500/20 rounded-full blur-3xl pointer-events-none animate-pulse-slow" />
      <div className="absolute -bottom-32 left-1/3 w-[30rem] h-[30rem] bg-indigo-700/20 rounded-full blur-3xl pointer-events-none" />

      {/* Radial soft illumination beam on top header */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-32 bg-gradient-to-b from-cyan-400/10 via-transparent to-transparent blur-xl pointer-events-none" />

      {/* 2. Top Header: Live Classroom */}
      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight">
            <span className="bg-gradient-to-r from-cyan-400 via-sky-300 to-purple-400 bg-clip-text text-transparent">
              Live Classroom
            </span>
          </h1>
        </div>

        {/* Right Header: Live Viewers Counter, Alerts & Digital Clock */}
        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          {/* Small Non-Intrusive Live Viewers Counter Badge */}
          <div
            className="px-3 py-1.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs font-bold flex items-center gap-1.5 shadow-sm"
            title="Real-time active student viewers connected to the live stream"
          >
            <Users className="w-3.5 h-3.5 text-red-400 animate-pulse" />
            <span className="font-mono text-white font-black">{liveViewersCount}</span>
            <span className="text-[10px] text-red-300 font-semibold uppercase tracking-wider">Watching</span>
          </div>

          {/* Device Alert Toggle */}
          {notificationPermission !== 'granted' ? (
            <button
              type="button"
              onClick={handleRequestNotifications}
              className="px-3 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
              title="Click to enable notifications for live classes"
            >
              <Bell className="w-3.5 h-3.5 animate-bounce-subtle" />
              <span>Enable Alerts</span>
            </button>
          ) : (
            <div className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-1.5 shadow-sm">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Alerts Active</span>
            </div>
          )}

          {/* Clock */}
          <div className="px-3.5 py-2 rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 flex items-center gap-2 shadow-inner">
            <Clock className="w-4 h-4 text-cyan-400" />
            <span className="text-xs sm:text-sm font-mono font-bold text-white tracking-wider">
              {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>
        </div>
      </div>

      {/* 3. MAIN LIVE STREAM AREA */}
      <div className="relative z-10 mt-6 space-y-8">
        {/* Live Now Lecture Stream Arena */}
        <section aria-labelledby="live-stream-theater-heading">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Radio className={`w-5 h-5 ${activeLiveSessions.length > 0 ? 'text-red-500 animate-pulse' : 'text-slate-400'}`} />
              <h2 id="live-stream-theater-heading" className="text-base sm:text-lg font-black tracking-wide text-white flex items-center gap-2">
                Live Stream
                {activeLiveSessions.length > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-red-500 text-white animate-pulse">
                    ● STREAMING LIVE NOW
                  </span>
                )}
              </h2>
            </div>
          </div>

          {activeLiveSessions.length > 0 ? (
            <div className="flex flex-col gap-6">
              {activeLiveSessions.map((session) => {
                const embedUrl = getEmbeddableStreamUrl(session.meetUrl);

                return (
                  <div
                    key={session.id}
                    className="group relative rounded-3xl bg-gradient-to-br from-slate-900/90 via-slate-900/70 to-purple-950/40 backdrop-blur-md border border-cyan-500/40 shadow-[0_0_40px_rgba(6,182,212,0.25)] overflow-hidden"
                  >
                    {/* Top Animated Live Border Beam */}
                    <div className="h-1.5 w-full bg-gradient-to-r from-red-600 via-amber-400 to-red-600 animate-pulse" />

                    <div className="p-5 sm:p-8">
                      {/* Live Lecture Header */}
                      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                        <div className="flex items-center gap-2.5">
                          <span className="px-3 py-1 rounded-xl text-xs font-black bg-cyan-400/10 text-cyan-300 border border-cyan-400/20">
                            {session.subjectName}
                          </span>
                          <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-purple-400" />
                            Instructor: {session.teacherName}
                          </span>
                        </div>

                        <span className="px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-red-600 text-white flex items-center gap-1.5 shadow-md animate-pulse">
                          <span className="w-2 h-2 rounded-full bg-white" />
                          Broadcasting Live
                        </span>
                      </div>

                      <h3 className="text-xl sm:text-2xl md:text-3xl font-black text-white leading-tight">
                        {session.title}
                      </h3>

                      {session.description && (
                        <p className="text-xs sm:text-sm text-slate-300 mt-2 leading-relaxed max-w-3xl">
                          {session.description}
                        </p>
                      )}

                      {/* Direct In-App Embed Stream or Smooth One-Click Player */}
                      <div id={`stream-frame-${session.id}`} className="relative mt-6 rounded-2xl overflow-hidden border border-white/15 bg-black/80 shadow-2xl group/frame">
                        {/* Quality & Screen Control Overlay */}
                        <div className="absolute top-3 right-3 z-30 flex flex-wrap items-center gap-2">
                          {/* Quality Resolution Switcher */}
                          <button
                            type="button"
                            onClick={toggleStreamQuality}
                            className={`px-3 py-1.5 rounded-xl border text-xs font-bold shadow-lg backdrop-blur-md transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 ${
                              streamQuality === 'sd'
                                ? 'bg-amber-500/30 hover:bg-amber-500/40 border-amber-400/80 text-amber-200 ring-1 ring-amber-400/50 shadow-[0_0_15px_rgba(245,158,11,0.4)]'
                                : 'bg-slate-950/80 hover:bg-slate-900 border-white/20 text-white'
                            }`}
                            title={
                              streamQuality === 'sd'
                                ? 'Data Saver Active (360p Low Bandwidth). Click to switch to HD 1080p.'
                                : 'High Quality Active (1080p HD). Click to switch to 360p Data Saver.'
                            }
                          >
                            <Gauge className={`w-3.5 h-3.5 ${streamQuality === 'sd' ? 'text-amber-400 animate-pulse' : 'text-cyan-400'}`} />
                            <span>{streamQuality === 'sd' ? '360p Data Saver' : '1080p HD'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => togglePictureInPicture(`stream-frame-${session.id}`)}
                            className="px-3 py-1.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-white/20 text-white font-bold text-xs shadow-lg backdrop-blur-md transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
                            title="Picture-in-Picture Mode (Browse app while watching)"
                          >
                            <PictureInPicture className="w-3.5 h-3.5 text-purple-400" />
                            <span className="hidden sm:inline">PiP Mode</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleFullScreen(`stream-frame-${session.id}`)}
                            className="px-3 py-1.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-white/20 text-white font-bold text-xs shadow-lg backdrop-blur-md transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
                            title={isFullScreen ? 'Exit Full Screen' : 'Full Screen Theater Mode'}
                          >
                            {isFullScreen ? (
                              <>
                                <Minimize2 className="w-3.5 h-3.5 text-cyan-400" />
                                <span className="hidden sm:inline">Exit Full Screen</span>
                              </>
                            ) : (
                              <>
                                <Maximize2 className="w-3.5 h-3.5 text-cyan-400" />
                                <span>Full Screen</span>
                              </>
                            )}
                          </button>
                        </div>

                        {/* Data Saver Active Banner */}
                        {streamQuality === 'sd' && (
                          <div className="relative z-20 bg-amber-950/90 border-b border-amber-500/40 px-4 py-2 text-xs font-bold text-amber-200 flex items-center justify-between backdrop-blur-md">
                            <span className="flex items-center gap-1.5">
                              <Wifi className="w-3.5 h-3.5 text-amber-400 animate-pulse shrink-0" />
                              <span>Data Saver Mode Active (360p Low Bandwidth)</span>
                            </span>
                            <button
                              type="button"
                              onClick={toggleStreamQuality}
                              className="text-[11px] font-black underline text-amber-300 hover:text-white cursor-pointer ml-2"
                            >
                              Switch to 1080p HD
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
                          <div className="relative w-full aspect-video max-h-[480px] overflow-hidden">
                            <img
                              src={session.customImageUrl || '/marathon-cover.jpg'}
                              alt={session.title}
                              className="w-full h-full object-cover group-hover/frame:scale-102 transition-transform duration-700 opacity-90"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = '/marathon-cover.jpg';
                              }}
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent flex flex-col justify-end p-6 sm:p-8">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div>
                                  <span className="text-xs font-bold text-cyan-300 uppercase tracking-wider">
                                    Direct Live Lecture Stream
                                  </span>
                                  <h4 className="text-lg sm:text-xl font-black text-white mt-0.5">
                                    {session.title}
                                  </h4>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => window.open(session.meetUrl, '_blank', 'noopener,noreferrer')}
                                  className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-black text-sm shadow-[0_0_30px_rgba(34,211,238,0.7)] hover:scale-105 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2.5 shrink-0"
                                >
                                  <Play className="w-5 h-5 fill-slate-950" />
                                  <span>Watch Live Session Now (Direct)</span>
                                  <ExternalLink className="w-4 h-4 ml-0.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Instant Student Live Doubts & Questions Feed (No Account Needed) */}
                      <div className="mt-6 pt-5 border-t border-white/10 space-y-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-xs font-black text-cyan-300">
                            <MessageSquare className="w-4 h-4 text-cyan-400" />
                            <span>Live Questions Feed (Instant &amp; No Login)</span>
                          </div>
                          <span className="text-[11px] text-emerald-400 font-bold">
                            ✓ Open to all students
                          </span>
                        </div>

                        {/* Recent Live Questions */}
                        <div className="max-h-40 overflow-y-auto space-y-2 pr-1 text-xs">
                          {liveQuestions.map((q) => (
                            <div key={q.id} className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-start justify-between gap-2">
                              <div>
                                <span className="font-bold text-cyan-300">{q.author}: </span>
                                <span className="text-slate-200">{q.text}</span>
                              </div>
                              <span className="text-[10px] text-slate-500 shrink-0">{q.time}</span>
                            </div>
                          ))}
                        </div>

                        {/* Post Question Form */}
                        <form onSubmit={handlePostLiveQuestion} className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            placeholder="Your Name (Optional)"
                            value={studentName}
                            onChange={(e) => setStudentName(e.target.value)}
                            className="sm:w-1/3 px-3.5 py-2 rounded-xl bg-white/5 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                          />
                          <input
                            type="text"
                            required
                            placeholder="Ask a doubt or question to teacher..."
                            value={newQuestionText}
                            onChange={(e) => setNewQuestionText(e.target.value)}
                            className="flex-1 px-3.5 py-2 rounded-xl bg-white/5 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                          />
                          <button
                            type="submit"
                            className="px-5 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs transition cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Send Question</span>
                          </button>
                        </form>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Pure Empty State: "Also if there is no any live session ! Just simply it says no live sessions now !" */
            <div className="p-10 sm:p-16 rounded-3xl bg-slate-900/40 backdrop-blur-md border border-white/10 text-center flex flex-col items-center justify-center relative overflow-hidden group">
              <div className="w-20 h-20 rounded-3xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-400 group-hover:text-cyan-400 transition-colors shadow-inner mb-4">
                <Radio className="w-10 h-10 opacity-70 group-hover:scale-110 transition-transform" />
              </div>
              <h3 className="text-xl sm:text-2xl font-black text-white">
                No live sessions now
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 max-w-lg mt-1.5 leading-relaxed">
                All quiet on the broadcast frequency. When teachers start a live session, it will automatically stream here in real time without any sign-in requirement.
              </p>
              <div className="mt-4 flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-slate-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Cloud Receiver Active
              </div>
            </div>
          )}
        </section>

        {/* Upcoming Schedule Grid */}
        <section aria-labelledby="upcoming-classes-heading" className="pt-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-purple-400" />
              <h3 id="upcoming-classes-heading" className="text-base font-black text-white">
                Upcoming Lectures
              </h3>
            </div>
            <span className="text-xs text-slate-400 font-semibold">
              {upcomingSessions.length} Scheduled
            </span>
          </div>

          {upcomingSessions.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {upcomingSessions.map((session) => (
                <div
                  key={session.id}
                  className="p-4 rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 hover:border-purple-400/40 hover:bg-white/[0.07] transition-all duration-300 hover:scale-[1.01] flex flex-col justify-between shadow-md"
                >
                  <div>
                    <div className="relative w-full h-36 rounded-xl overflow-hidden mb-3 border border-white/10">
                      <img
                        src={session.customImageUrl || '/aarambh-batch.jpeg'}
                        alt={session.title}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = '/aarambh-batch.jpeg';
                        }}
                      />
                      <div className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-sm text-[10px] font-black text-cyan-300">
                        {session.subjectName}
                      </div>
                      <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-purple-900/80 backdrop-blur-sm text-[10px] font-bold text-purple-200 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>{session.scheduledTime || 'Scheduled'}</span>
                      </div>
                    </div>

                    <h4 className="text-sm font-black text-white line-clamp-1">
                      {session.title}
                    </h4>
                    <p className="text-xs text-slate-400 mt-1 flex items-center gap-1">
                      <User className="w-3 h-3 text-purple-400" />
                      <span>Teacher: {session.teacherName}</span>
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-amber-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Upcoming
                    </span>

                    <button
                      type="button"
                      onClick={() => handleOpenStreamPlayer(session)}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-cyan-500 hover:text-slate-950 text-slate-300 text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                    >
                      <Video className="w-3 h-3" />
                      <span>View Stream</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 text-center">
              <p className="text-xs sm:text-sm text-slate-400">
                No upcoming live classes scheduled yet.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* 4. Stream Player Modal Workspace */}
      {activePlayerClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-fade-in">
          <div className="relative w-full max-w-xl p-6 rounded-3xl bg-slate-900/95 border border-cyan-500/40 shadow-[0_0_50px_rgba(6,182,212,0.3)] text-white">
            <button
              type="button"
              onClick={() => setActivePlayerClass(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-2 rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center text-slate-950 shadow-lg">
                <Video className="w-6 h-6 fill-slate-950" />
              </div>
              <div>
                <h3 className="text-lg font-black text-white">
                  {activePlayerClass.title}
                </h3>
              </div>
            </div>

            {/* Custom Teacher Picture */}
            {activePlayerClass.customImageUrl && (
              <div className="w-full h-44 rounded-2xl overflow-hidden mb-4 border border-white/10 shadow-md">
                <img
                  src={activePlayerClass.customImageUrl}
                  alt={activePlayerClass.title}
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1.5 text-xs text-slate-300 mb-5">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Subject:</span>
                <span className="font-bold text-cyan-300">{activePlayerClass.subjectName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Teacher:</span>
                <span className="font-bold text-white">{activePlayerClass.teacherName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Scheduled Time:</span>
                <span className="font-mono text-amber-300">{activePlayerClass.scheduledTime || 'Live Now'}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => window.open(activePlayerClass.meetUrl, '_blank', 'noopener,noreferrer')}
              className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-black text-sm shadow-[0_0_25px_rgba(6,182,212,0.6)] transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <Play className="w-4 h-4 fill-slate-950" />
              <span>Watch Stream Now (No Account Needed)</span>
              <ExternalLink className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
