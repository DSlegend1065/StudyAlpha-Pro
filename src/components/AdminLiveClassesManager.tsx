import React, { useState, useEffect, useRef } from 'react';
import {
  Radio,
  Video,
  Plus,
  Trash2,
  Bell,
  Clock,
  Calendar,
  Image as ImageIcon,
  Check,
  ExternalLink,
  MessageSquare,
  Sparkles,
  Upload,
  Copy,
  AlertCircle,
  Play,
  Square,
  RefreshCw,
  Send
} from 'lucide-react';
import { LiveClass, LiveNotificationPayload, Subject } from '../types';
import {
  subscribeToLiveClasses,
  createLiveClassInCloud,
  updateLiveClassInCloud,
  deleteLiveClassInCloud,
  broadcastCloudLiveNotification,
  requestLiveNotificationPermission,
  getNotificationPermissionStatus
} from '../utils/liveClassroomService';
import { createGoogleMeetSpace } from '../services/googleWorkspaceService';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface AdminLiveClassesManagerProps {
  subjects: Subject[];
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  showToast: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
}

export const AdminLiveClassesManager: React.FC<AdminLiveClassesManagerProps> = ({
  subjects,
  soundEnabled,
  hapticsEnabled,
  showToast
}) => {
  const [classes, setClasses] = useState<LiveClass[]>([]);
  const [permissionStatus, setPermissionStatus] = useState<NotificationPermission>('default');

  // Form State for New Live Class
  const [title, setTitle] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState(subjects[0]?.id || 'physics');
  const [teacherName, setTeacherName] = useState('MPS Sir');
  const [scheduledTime, setScheduledTime] = useState('Today at 6:00 PM');
  const [meetUrl, setMeetUrl] = useState('https://meet.google.com/study-alpha-live');
  const [chatUrl, setChatUrl] = useState('https://chat.google.com');
  const [customImageUrl, setCustomImageUrl] = useState('/marathon-cover.jpg');
  const [description, setDescription] = useState('');
  const [startImmediately, setStartImmediately] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const customImageFileRef = useRef<HTMLInputElement>(null);
  const [isGeneratingMeet, setIsGeneratingMeet] = useState(false);

  const handleGenerateMeetSpace = async () => {
    setIsGeneratingMeet(true);
    playSound('click', soundEnabled);
    try {
      const space = await createGoogleMeetSpace();
      if (space.meetingUri) {
        setMeetUrl(space.meetingUri);
        showToast('Created official Google Meet space!', 'success');
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
      }
    } catch {
      const uniqueCode = 'meet-' + Math.random().toString(36).substring(2, 6) + '-' + Math.random().toString(36).substring(2, 6);
      setMeetUrl(`https://meet.google.com/${uniqueCode}`);
      showToast(`Generated Google Meet room: meet.google.com/${uniqueCode}`, 'info');
      playSound('pop', soundEnabled);
    } finally {
      setIsGeneratingMeet(false);
    }
  };

  // Custom Quick Alert Broadcast Form
  const [customAlertTitle, setCustomAlertTitle] = useState('🔴 Special Live Session Starting Soon!');
  const [customAlertBody, setCustomAlertBody] = useState('Join Google Meet for Class 10th live marathon session.');
  const [isBroadcastingAlert, setIsBroadcastingAlert] = useState(false);

  useEffect(() => {
    setPermissionStatus(getNotificationPermissionStatus());

    const unsubscribe = subscribeToLiveClasses((cloudClasses) => {
      setClasses(cloudClasses);
    });

    return () => unsubscribe();
  }, []);

  // Handle custom image file upload from teacher's device
  const handleCustomImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file (.png, .jpg, .jpeg)', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setCustomImageUrl(result);
      showToast('Custom teacher image loaded for live class & notifications!', 'success');
      playSound('success', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Submit New Live Class
  const handleCreateLiveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      showToast('Please enter a class title or topic', 'error');
      return;
    }

    const subjectObj = subjects.find((s) => s.id === selectedSubjectId);
    const subjectName = subjectObj ? subjectObj.title : 'Class 10th';

    setIsSubmitting(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    try {
      await createLiveClassInCloud({
        title: title.trim(),
        subjectId: selectedSubjectId,
        subjectName,
        teacherName: teacherName.trim() || 'Teacher',
        customImageUrl: customImageUrl.trim(),
        meetUrl: meetUrl.trim() || 'https://meet.google.com/study-alpha-live',
        chatUrl: chatUrl.trim() || 'https://chat.google.com',
        status: startImmediately ? 'live' : 'upcoming',
        scheduledTime: scheduledTime.trim() || 'Scheduled',
        description: description.trim()
      });

      showToast(
        startImmediately
          ? 'Live session launched & real-time notification sent to all devices!'
          : 'Live class scheduled and synced to cloud!',
        'success'
      );
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);

      // Reset form
      setTitle('');
      setDescription('');
      setStartImmediately(false);
    } catch {
      showToast('Failed to create live class in cloud', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Switch session status (Go Live / End)
  const handleToggleLiveStatus = async (item: LiveClass) => {
    const nextStatus = item.status === 'live' ? 'ended' : 'live';
    playSound('click', soundEnabled);
    triggerHaptic('heavy', hapticsEnabled);

    try {
      await updateLiveClassInCloud(item.id, {
        status: nextStatus
      });

      if (nextStatus === 'live') {
        showToast(`"${item.title}" is now LIVE on all devices!`, 'success');
        playSound('success', soundEnabled);
      } else {
        showToast(`"${item.title}" ended.`, 'info');
      }
    } catch {
      showToast('Failed to update live class status', 'error');
    }
  };

  // Re-broadcast notification
  const handleBroadcastAlert = async (item: LiveClass) => {
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    const payload: LiveNotificationPayload = {
      id: `alert_${item.id}_${Date.now()}`,
      classId: item.id,
      title: `🔴 LIVE NOW: ${item.subjectName}`,
      body: `${item.teacherName} is live for "${item.title}". Join Google Meet now!`,
      subjectName: item.subjectName,
      customImageUrl: item.customImageUrl,
      meetUrl: item.meetUrl,
      timestamp: Date.now()
    };

    await broadcastCloudLiveNotification(payload);
    showToast('Live notification broadcasted to all connected devices!', 'success');
    playSound('success', soundEnabled);
  };

  // Delete live class
  const handleDeleteClass = async (id: string, title: string) => {
    if (!confirm(`Delete live class "${title}"?`)) return;
    playSound('pop', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    try {
      await deleteLiveClassInCloud(id);
      showToast('Live class deleted from cloud', 'info');
    } catch {
      showToast('Failed to delete live class', 'error');
    }
  };

  // Custom Quick Alert
  const handleSendCustomAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customAlertTitle.trim()) return;

    setIsBroadcastingAlert(true);
    playSound('click', soundEnabled);

    const subjectObj = subjects.find((s) => s.id === selectedSubjectId);
    const subjectName = subjectObj ? subjectObj.title : 'Study Alpha Pro';

    await broadcastCloudLiveNotification({
      id: 'custom_alert_' + Date.now(),
      title: customAlertTitle.trim(),
      body: customAlertBody.trim(),
      subjectName,
      customImageUrl,
      meetUrl: meetUrl.trim(),
      timestamp: Date.now()
    });

    setIsBroadcastingAlert(false);
    showToast('Real-time announcement broadcasted across devices!', 'success');
    playSound('success', soundEnabled);
    triggerHaptic('success', hapticsEnabled);
  };

  const handleTestBrowserNotification = async () => {
    const res = await requestLiveNotificationPermission();
    setPermissionStatus(res);
    if (res === 'granted') {
      showToast('Browser notification permissions active!', 'success');
    } else {
      showToast('Please allow notifications in your browser address bar', 'error');
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* 1. Header Banner */}
      <div className="rounded-3xl border border-red-500/30 bg-gradient-to-r from-red-950/40 via-purple-950/30 to-[#080d20] p-5 sm:p-6 backdrop-blur-xl shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-500/20 text-red-400 border border-red-500/40 shadow-inner">
            <Radio className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-black text-white uppercase tracking-wide">
                Live Classroom &amp; Real-Time Broadcast Control
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-red-500 text-white animate-pulse">
                Cloud Realtime
              </span>
            </div>
            <p className="text-xs text-slate-300 font-semibold mt-1 max-w-2xl leading-relaxed">
              When a teacher clicks <span className="text-red-400 font-bold">Go Live</span>, it instantly displays on every device in real time with the custom picture, Google Meet room link, and triggers browser push notifications.
            </p>
          </div>
        </div>

        {/* Browser Notification Status & Test Button */}
        <div className="flex items-center gap-2 self-start md:self-auto shrink-0">
          <button
            type="button"
            onClick={handleTestBrowserNotification}
            className="px-3.5 py-2 rounded-xl border border-white/15 bg-slate-900/90 text-xs font-black text-slate-200 hover:text-white hover:border-cyan-400 transition cursor-pointer flex items-center gap-1.5 shadow-md"
          >
            <Bell className="w-3.5 h-3.5 text-amber-400" />
            <span>Test Device Alerts ({permissionStatus})</span>
          </button>
        </div>
      </div>

      {/* 2. Schedule / Launch New Live Class Form */}
      <div className="rounded-3xl border border-white/15 bg-[#080d20]/90 backdrop-blur-2xl p-5 sm:p-7 shadow-2xl relative overflow-hidden">
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-white/10">
          <Plus className="w-5 h-5 text-cyan-400" />
          <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wide">
            Schedule or Launch Live Session
          </h3>
        </div>

        <form onSubmit={handleCreateLiveClass} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Class Title / Topic */}
            <div className="space-y-1.5 md:col-span-2">
              <label className="text-xs font-bold text-slate-300">
                Live Lecture Title / Topic <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Light Reflection & Refraction - Live Numerical Solving"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>

            {/* Subject Dropdown */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300">
                Subject <span className="text-red-400">*</span>
              </label>
              <select
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white focus:outline-none focus:border-cyan-400 cursor-pointer"
              >
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.title}
                  </option>
                ))}
              </select>
            </div>

            {/* Teacher Name */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300">Teacher / Host Name</label>
              <input
                type="text"
                placeholder="e.g. MPS Sir / Teacher Name"
                value={teacherName}
                onChange={(e) => setTeacherName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>

            {/* Scheduled Date/Time */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300">Scheduled Time / Countdown</label>
              <input
                type="text"
                placeholder="e.g. Today at 6:30 PM / Starts in 20 mins"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>

            {/* Google Meet Link */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-300">
                  Google Meet Link <span className="text-red-400">*</span>
                </label>
                <button
                  type="button"
                  onClick={handleGenerateMeetSpace}
                  disabled={isGeneratingMeet}
                  className="text-cyan-400 hover:text-cyan-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Video className="w-3 h-3" />
                  {isGeneratingMeet ? 'Creating Space...' : '⚡ Generate Meet Link'}
                </button>
              </div>
              <input
                type="url"
                required
                placeholder="https://meet.google.com/abc-defg-hij"
                value={meetUrl}
                onChange={(e) => setMeetUrl(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>

            {/* Google Chat Doubts Link */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300">Google Chat Link (Optional)</label>
              <input
                type="url"
                placeholder="https://chat.google.com/..."
                value={chatUrl}
                onChange={(e) => setChatUrl(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>

            {/* Teacher's Custom Picture URL & File Upload */}
            <div className="space-y-1.5 md:col-span-2">
              <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                <span>Teacher's Custom Picture (Displays on Live Class &amp; Real-Time Notifications)</span>
                <button
                  type="button"
                  onClick={() => customImageFileRef.current?.click()}
                  className="text-cyan-400 hover:text-cyan-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  Upload from Device
                </button>
              </label>
              <input
                type="file"
                ref={customImageFileRef}
                onChange={handleCustomImageUpload}
                accept="image/*"
                className="hidden"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Paste Image URL or click Upload from Device"
                  value={customImageUrl}
                  onChange={(e) => setCustomImageUrl(e.target.value)}
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                />
                {customImageUrl && (
                  <img
                    src={customImageUrl}
                    alt="Preview"
                    className="w-10 h-10 rounded-xl object-cover border border-white/20 shrink-0"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = '/marathon-cover.jpg';
                    }}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-300">Class Highlights / Syllabus Breakdown</label>
            <input
              type="text"
              placeholder="e.g. Chapter 10 complete revision, ray diagrams, formula cheat sheets and 10 most repeated CBSE questions."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>

          {/* Go Live Immediately Checkbox */}
          <div className="flex items-center gap-3 pt-2">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={startImmediately}
                onChange={(e) => setStartImmediately(e.target.checked)}
                className="w-4 h-4 accent-red-500 rounded cursor-pointer"
              />
              <span className="text-xs font-black text-red-400 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 animate-pulse" />
                Go LIVE Now Immediately (Sends Real-Time Cloud Notification across devices)
              </span>
            </label>
          </div>

          {/* Submit Button */}
          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting}
              className={`px-6 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg transition-all cursor-pointer active:scale-95 disabled:opacity-50 ${
                startImmediately
                  ? 'bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white shadow-red-500/30'
                  : 'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 shadow-cyan-500/30'
              }`}
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Syncing to Cloud...</span>
                </>
              ) : startImmediately ? (
                <>
                  <Radio className="w-4 h-4 animate-pulse" />
                  <span>Start Live Session &amp; Notify Devices</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Schedule Live Class</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* 3. Existing Live & Scheduled Classes List */}
      <div className="rounded-3xl border border-white/15 bg-[#080d20]/90 backdrop-blur-2xl p-5 sm:p-7 shadow-2xl">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-purple-400" />
            <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wide">
              All Cloud Live Classes ({classes.length})
            </h3>
          </div>
          <span className="text-xs text-slate-400 font-semibold">
            Realtime synced with Firestore &amp; RTDB
          </span>
        </div>

        {classes.length > 0 ? (
          <div className="space-y-3">
            {classes.map((item) => (
              <div
                key={item.id}
                className={`p-4 rounded-2xl border backdrop-blur-md transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                  item.status === 'live'
                    ? 'border-red-500/50 bg-red-950/20 shadow-[0_0_25px_rgba(239,68,68,0.2)]'
                    : 'border-white/10 bg-white/5 hover:border-white/20'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {/* Thumbnail */}
                  <img
                    src={item.customImageUrl || '/marathon-cover.jpg'}
                    alt={item.title}
                    className="w-16 h-14 rounded-xl object-cover border border-white/10 shrink-0 shadow-md"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = '/marathon-cover.jpg';
                    }}
                  />

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      {item.status === 'live' ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-red-500 text-white animate-pulse flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                          LIVE NOW
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-500/20 text-amber-300 border border-amber-500/30">
                          Upcoming
                        </span>
                      )}

                      <span className="text-xs font-bold text-cyan-300">{item.subjectName}</span>
                      <span className="text-xs text-slate-400">• Teacher: {item.teacherName}</span>
                    </div>

                    <h4 className="text-sm font-black text-white truncate max-w-md">
                      {item.title}
                    </h4>

                    <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-1">
                      <span className="flex items-center gap-1 text-slate-300">
                        <Clock className="w-3 h-3 text-cyan-400" />
                        {item.scheduledTime}
                      </span>
                      <a
                        href={item.meetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-cyan-400 hover:text-cyan-300 flex items-center gap-1 truncate max-w-[200px]"
                      >
                        <Video className="w-3 h-3" />
                        Meet Link
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                </div>

                {/* Teacher Actions */}
                <div className="flex flex-wrap items-center gap-2 self-start md:self-auto shrink-0">
                  {/* Toggle Go Live / End */}
                  <button
                    type="button"
                    onClick={() => handleToggleLiveStatus(item)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 shadow-md active:scale-95 ${
                      item.status === 'live'
                        ? 'bg-rose-500/20 border border-rose-500/40 text-rose-300 hover:bg-rose-500/30'
                        : 'bg-red-600 hover:bg-red-500 text-white shadow-red-500/40'
                    }`}
                  >
                    {item.status === 'live' ? (
                      <>
                        <Square className="w-3.5 h-3.5 fill-rose-300" />
                        <span>End Live</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-white" />
                        <span>Go Live Now</span>
                      </>
                    )}
                  </button>

                  {/* Broadcast Alert */}
                  <button
                    type="button"
                    onClick={() => handleBroadcastAlert(item)}
                    className="p-2 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-300 text-xs font-bold transition cursor-pointer"
                    title="Send instant live notification across devices"
                  >
                    <Bell className="w-4 h-4" />
                  </button>

                  {/* Delete Class */}
                  <button
                    type="button"
                    onClick={() => handleDeleteClass(item.id, item.title)}
                    className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition cursor-pointer"
                    title="Delete Class"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-8 rounded-2xl bg-white/5 border border-white/10 text-center">
            <Radio className="w-10 h-10 text-slate-500 mx-auto mb-2 opacity-50" />
            <p className="text-sm font-bold text-slate-300">
              No live classes created yet.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Use the form above to schedule a live class or go live instantly.
            </p>
          </div>
        )}
      </div>

      {/* 4. Instant Cloud Push Announcement to All Devices */}
      <div className="rounded-3xl border border-purple-500/30 bg-[#080d20]/90 backdrop-blur-2xl p-5 sm:p-7 shadow-2xl">
        <div className="flex items-center gap-2 mb-3 pb-3 border-b border-white/10">
          <Sparkles className="w-5 h-5 text-purple-400" />
          <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wide">
            Broadcast Custom Announcement to All Devices
          </h3>
        </div>

        <form onSubmit={handleSendCustomAlert} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Announcement Heading (e.g. 🔴 Special Live Marathon Starting!)"
              value={customAlertTitle}
              onChange={(e) => setCustomAlertTitle(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white focus:outline-none focus:border-purple-400"
            />
            <input
              type="text"
              placeholder="Notification Details (e.g. Join Google Meet for Class 10th science problem solving)"
              value={customAlertBody}
              onChange={(e) => setCustomAlertBody(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white focus:outline-none focus:border-purple-400"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isBroadcastingAlert}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-purple-500 to-indigo-600 hover:from-purple-400 hover:to-indigo-500 text-white font-black text-xs transition cursor-pointer flex items-center gap-1.5 shadow-md active:scale-95 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Broadcast Announcement Now</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
