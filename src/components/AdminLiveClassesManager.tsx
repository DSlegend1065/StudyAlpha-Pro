import React, { useState, useEffect, useRef } from 'react';
import {
  Radio,
  Plus,
  Trash2,
  Bell,
  Clock,
  Calendar,
  ExternalLink,
  Upload,
  Play,
  Square,
  RefreshCw,
  GraduationCap,
  ShieldCheck,
  BookOpen,
  Send,
  Check,
  Crop
} from 'lucide-react';
import { AdminImageCropperModal } from './AdminImageCropperModal';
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
import {
  listGoogleClassroomCourses,
  createGoogleClassroomCourse,
  createGoogleClassroomAnnouncement,
  ClassroomCourse,
  googleSignIn,
  getGoogleUser
} from '../services/googleWorkspaceService';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  AdminCustomAvatar,
  ADMIN_AVATAR_OPTIONS,
  AdminAvatarVariant
} from './AdminCustomAvatar';

export interface LiveClassVoicePrefill {
  nonce: number;
  title?: string;
  subjectId?: string;
  teacherName?: string;
  scheduledTime?: string;
}

interface AdminLiveClassesManagerProps {
  subjects: Subject[];
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  showToast: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
  voicePrefill?: LiveClassVoicePrefill | null;
}

export const AdminLiveClassesManager: React.FC<AdminLiveClassesManagerProps> = ({
  subjects,
  soundEnabled,
  hapticsEnabled,
  showToast,
  voicePrefill
}) => {
  const [classes, setClasses] = useState<LiveClass[]>([]);
  const [permissionStatus, setPermissionStatus] = useState<NotificationPermission>('default');

  const [title, setTitle] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState(subjects[0]?.id || 'physics');
  const [teacherName, setTeacherName] = useState('MPS Sir');
  const [scheduledTime, setScheduledTime] = useState('Today at 6:00 PM');
  const [classroomUrl, setClassroomUrl] = useState('https://classroom.google.com');
  const [classroomId, setClassroomId] = useState('');
  const [customImageUrl, setCustomImageUrl] = useState('/marathon-cover.jpg');
  const [selectedPresetAvatar, setSelectedPresetAvatar] = useState<AdminAvatarVariant | null>(null);
  const [description, setDescription] = useState('');
  const [startImmediately, setStartImmediately] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const customImageFileRef = useRef<HTMLInputElement>(null);
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);

  const [classroomCourses, setClassroomCourses] = useState<ClassroomCourse[]>([]);
  const [isLoadingCourses, setIsLoadingCourses] = useState(false);
  const [googleUserEmail, setGoogleUserEmail] = useState<string | null>(null);
  const [isCreatingCourse, setIsCreatingCourse] = useState(false);
  const [newCourseName, setNewCourseName] = useState('');
  const [postingAnnouncementClassId, setPostingAnnouncementClassId] = useState<string | null>(null);
  const [courseIdPromptClassId, setCourseIdPromptClassId] = useState<string | null>(null);
  const [manualCourseIdInput, setManualCourseIdInput] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [customAlertTitle, setCustomAlertTitle] = useState('Special Live Class Starting Soon');
  const [customAlertBody, setCustomAlertBody] = useState('Open Google Classroom to join the live session.');
  const [isBroadcastingAlert, setIsBroadcastingAlert] = useState(false);

  useEffect(() => {
    setPermissionStatus(getNotificationPermissionStatus());

    const unsubscribe = subscribeToLiveClasses((cloudClasses) => {
      setClasses(cloudClasses);
    });

    const user = getGoogleUser();
    if (user?.email) {
      setGoogleUserEmail(user.email);
    }

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!voicePrefill) return;
    if (voicePrefill.title) setTitle(voicePrefill.title);
    if (voicePrefill.subjectId && subjects.some((s) => s.id === voicePrefill.subjectId)) {
      setSelectedSubjectId(voicePrefill.subjectId);
    }
    if (voicePrefill.teacherName) setTeacherName(voicePrefill.teacherName);
    if (voicePrefill.scheduledTime) setScheduledTime(voicePrefill.scheduledTime);
  }, [voicePrefill, subjects]);

  const handleConnectClassroom = async () => {
    setIsLoadingCourses(true);
    playSound('click', soundEnabled);
    try {
      let user = getGoogleUser();
      if (!user) {
        const signinRes = await googleSignIn();
        user = signinRes?.user || null;
      }
      if (user?.email) {
        setGoogleUserEmail(user.email);
      }

      const courses = await listGoogleClassroomCourses();
      setClassroomCourses(courses);
      if (courses.length > 0) {
        showToast(`Loaded ${courses.length} Google Classroom courses.`, 'success');
        if (!classroomId && courses[0]) {
          setClassroomId(courses[0].id);
          setClassroomUrl(courses[0].alternateLink || `https://classroom.google.com/c/${courses[0].id}`);
        }
      } else {
        showToast('Signed in. No active courses found yet.', 'info');
      }
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
    } catch (err: any) {
      showToast(err?.message || 'Could not load Google Classroom courses.', 'error');
    } finally {
      setIsLoadingCourses(false);
    }
  };

  const handleCreateNewClassroomCourse = async () => {
    if (!newCourseName.trim()) {
      showToast('Please enter a course name first', 'error');
      return;
    }

    setIsCreatingCourse(true);
    playSound('click', soundEnabled);
    try {
      const subjectObj = subjects.find((s) => s.id === selectedSubjectId);
      const created = await createGoogleClassroomCourse(
        newCourseName.trim(),
        subjectObj?.title || 'Class 10th Live Batch',
        'Study Alpha pro Official Live Classroom'
      );
      showToast(`Created course: ${created.name}`, 'success');
      setClassroomCourses((prev) => [created, ...prev]);
      setClassroomId(created.id);
      setClassroomUrl(created.alternateLink || `https://classroom.google.com/c/${created.id}`);
      setNewCourseName('');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
    } catch (err: any) {
      showToast(err?.message || 'Could not create Google Classroom course', 'error');
    } finally {
      setIsCreatingCourse(false);
    }
  };

  const handleSelectCourse = (courseId: string) => {
    setClassroomId(courseId);
    const found = classroomCourses.find((c) => c.id === courseId);
    if (found) {
      setClassroomUrl(found.alternateLink || `https://classroom.google.com/c/${found.id}`);
      if (!title) {
        setTitle(found.name);
      }
      showToast(`Selected course: ${found.name}`, 'info');
    }
  };

  const handleCustomImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Please select an image file (.png or .jpg)', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      if (result) {
        setCropImageSrc(result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCreateLiveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      showToast('Please enter a class title', 'error');
      return;
    }

    const subjectObj = subjects.find((s) => s.id === selectedSubjectId);
    const subjectName = subjectObj ? subjectObj.title : 'Class 10th';

    setIsSubmitting(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    try {
      const targetClassroomUrl = classroomUrl.trim() || 'https://classroom.google.com';

      await createLiveClassInCloud({
        title: title.trim(),
        subjectId: selectedSubjectId,
        subjectName,
        teacherName: teacherName.trim() || 'Teacher',
        customImageUrl: customImageUrl.trim(),
        classroomUrl: targetClassroomUrl,
        classroomId: classroomId || undefined,
        meetUrl: targetClassroomUrl,
        status: startImmediately ? 'live' : 'upcoming',
        scheduledTime: scheduledTime.trim() || 'Scheduled',
        description: description.trim()
      });

      showToast(
        startImmediately
          ? 'Class is now live and students have been notified.'
          : 'Live class saved to schedule.',
        'success'
      );
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);

      setTitle('');
      setDescription('');
      setStartImmediately(false);
    } catch {
      showToast('Could not save live class', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleLiveStatus = async (item: LiveClass) => {
    const nextStatus = item.status === 'live' ? 'ended' : 'live';
    playSound('click', soundEnabled);
    triggerHaptic('heavy', hapticsEnabled);

    try {
      await updateLiveClassInCloud(item.id, { status: nextStatus });
      if (nextStatus === 'live') {
        showToast(`"${item.title}" is now live.`, 'success');
        playSound('success', soundEnabled);
      } else {
        showToast(`"${item.title}" has ended.`, 'info');
      }
    } catch {
      showToast('Could not change class status', 'error');
    }
  };

  const handlePostClassroomAnnouncement = async (item: LiveClass) => {
    const targetCourseId = item.classroomId || classroomId;
    if (!targetCourseId) {
      setCourseIdPromptClassId(item.id);
      setManualCourseIdInput('');
      return;
    }
    await executePostAnnouncement(targetCourseId, item);
  };

  const executePostAnnouncement = async (targetCourseId: string, item: LiveClass) => {
    setPostingAnnouncementClassId(item.id);
    setCourseIdPromptClassId(null);
    playSound('click', soundEnabled);
    try {
      const text = `LIVE CLASS NOW: "${item.title}" with ${item.teacherName} (${item.subjectName}). Join here: ${
        item.classroomUrl || item.meetUrl || 'https://classroom.google.com'
      }`;
      await createGoogleClassroomAnnouncement(targetCourseId, text);
      showToast('Posted update to Google Classroom.', 'success');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
    } catch (err: any) {
      showToast(err?.message || 'Could not post to Google Classroom.', 'error');
    } finally {
      setPostingAnnouncementClassId(null);
    }
  };

  const handleBroadcastAlert = async (item: LiveClass) => {
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    const targetUrl = item.classroomUrl || item.meetUrl || 'https://classroom.google.com';
    const payload: LiveNotificationPayload = {
      id: `alert_${item.id}_${Date.now()}`,
      classId: item.id,
      title: `LIVE NOW: ${item.subjectName}`,
      body: `${item.teacherName} is live for "${item.title}". Open Google Classroom to join.`,
      subjectName: item.subjectName,
      customImageUrl: item.customImageUrl,
      classroomUrl: targetUrl,
      meetUrl: targetUrl,
      timestamp: Date.now()
    };

    await broadcastCloudLiveNotification(payload);
    showToast('Alert sent to student devices.', 'success');
    playSound('success', soundEnabled);
  };

  const handleDeleteClass = async (id: string) => {
    setConfirmDeleteId(null);
    playSound('pop', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    try {
      await deleteLiveClassInCloud(id);
      showToast('Class removed.', 'info');
    } catch {
      showToast('Could not remove class', 'error');
    }
  };

  const handleSendCustomAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customAlertTitle.trim()) return;

    setIsBroadcastingAlert(true);
    playSound('click', soundEnabled);

    const subjectObj = subjects.find((s) => s.id === selectedSubjectId);
    const subjectName = subjectObj ? subjectObj.title : 'Study Alpha pro';
    const targetUrl = classroomUrl.trim() || 'https://classroom.google.com';

    await broadcastCloudLiveNotification({
      id: 'custom_alert_' + Date.now(),
      title: customAlertTitle.trim(),
      body: customAlertBody.trim(),
      subjectName,
      customImageUrl,
      classroomUrl: targetUrl,
      meetUrl: targetUrl,
      timestamp: Date.now()
    });

    setIsBroadcastingAlert(false);
    showToast('Message sent to all student devices.', 'success');
    playSound('success', soundEnabled);
    triggerHaptic('success', hapticsEnabled);
  };

  const handleTestBrowserNotification = async () => {
    const res = await requestLiveNotificationPermission();
    setPermissionStatus(res);
    if (res === 'granted') {
      showToast('Alerts are turned on for this browser.', 'success');
    } else {
      showToast('Please allow alerts in your browser bar.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Teacher Host Header & Google Classroom Connect */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-gradient-to-br from-sky-500 to-cyan-500 text-white shadow-sm">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
              Teacher Live Classes
            </h2>
            <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5 max-w-2xl leading-relaxed">
              Only teachers can start or host classes here. Students join from the Live tab using Google Classroom.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleConnectClassroom}
            disabled={isLoadingCourses}
            className="liquid-btn px-4 py-2.5 rounded-full border border-sky-500/35 bg-sky-500/12 text-xs font-bold text-sky-700 dark:text-sky-300 cursor-pointer flex items-center gap-2 whitespace-nowrap min-h-[42px] disabled:opacity-50"
          >
            <BookOpen className="w-4 h-4" />
            <span>
              {isLoadingCourses
                ? 'Connecting...'
                : googleUserEmail
                ? `Connected: ${googleUserEmail.split('@')[0]}`
                : 'Connect Google Classroom'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleTestBrowserNotification}
            className="liquid-btn px-4 py-2.5 rounded-full liquid-acrylic-tile text-xs font-semibold text-[#14171F] dark:text-[#F2F4F8] cursor-pointer flex items-center gap-2 whitespace-nowrap min-h-[42px]"
          >
            <Bell className="w-4 h-4 text-amber-500" />
            <span>Alerts: {permissionStatus === 'granted' ? 'On' : 'Turn On'}</span>
          </button>
        </div>
      </div>

      {/* 2. Google Classroom Course Picker */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.08] pb-3">
          <h3 className="text-sm font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
            Google Classroom Courses
          </h3>
          <span className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
            {classroomCourses.length > 0
              ? `${classroomCourses.length} courses ready`
              : 'Connect your Google account above to pick a course'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
              Pick an Existing Course
            </label>
            <select
              value={classroomId}
              onChange={(e) => handleSelectCourse(e.target.value)}
              className="w-full px-4 py-2.5 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 cursor-pointer min-h-[44px]"
            >
              <option value="" className="bg-white dark:bg-slate-900">
                Choose a Google Classroom course...
              </option>
              {classroomCourses.map((c) => (
                <option key={c.id} value={c.id} className="bg-white dark:bg-slate-900">
                  {c.name} {c.section ? `(${c.section})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
              Or Create a New Course
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Example: Physics Class 10"
                value={newCourseName}
                onChange={(e) => setNewCourseName(e.target.value)}
                className="flex-1 px-4 py-2.5 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px]"
              />
              <button
                type="button"
                onClick={handleCreateNewClassroomCourse}
                disabled={isCreatingCourse || !newCourseName.trim()}
                className="liquid-btn px-4 py-2.5 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 disabled:opacity-40 text-white font-bold text-xs cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 min-h-[44px]"
              >
                <Plus className="w-4 h-4" />
                <span>{isCreatingCourse ? 'Creating...' : 'Create'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Create / Schedule New Live Class */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-5">
        <div className="border-b border-black/[0.06] dark:border-white/[0.08] pb-3">
          <h3 className="text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
            Add a Live Class
          </h3>
          <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
            Fill in the details below to schedule a class or start it right away.
          </p>
        </div>

        <form onSubmit={handleCreateLiveClass} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5 md:col-span-2">
              <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                Class Title <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="Example: Light Chapter Revision"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-4 py-2.5 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                Subject
              </label>
              <select
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="w-full px-4 py-2.5 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 cursor-pointer min-h-[44px]"
              >
                {(() => {
                  const aarambhIds = new Set([
                    'math', 'physics', 'chemistry', 'biology', 'english',
                    'hindi', 'sanskrit', 'sst', 'it', 'marathon'
                  ]);
                  const groups: Array<{ label: string; items: Subject[] }> = [
                    { label: 'Aarambh Batch', items: subjects.filter((s) => aarambhIds.has(s.id.toLowerCase())) },
                    { label: 'Udaan Batch', items: subjects.filter((s) => s.id.toLowerCase().startsWith('udaan_')) },
                    { label: 'Project 45', items: subjects.filter((s) => s.id.toLowerCase().startsWith('p45_')) },
                    { label: 'Abhay Batch', items: subjects.filter((s) => s.id.toLowerCase().startsWith('abhay_')) },
                    {
                      label: 'Partner & Special Batches',
                      items: subjects.filter(
                        (s) =>
                          !aarambhIds.has(s.id.toLowerCase()) &&
                          !s.id.toLowerCase().startsWith('udaan_') &&
                          !s.id.toLowerCase().startsWith('p45_') &&
                          !s.id.toLowerCase().startsWith('abhay_')
                      )
                    }
                  ].filter((g) => g.items.length > 0);
                  return groups.map((group) => (
                    <optgroup key={group.label} label={group.label} className="bg-white dark:bg-slate-900 font-bold">
                      {group.items.map((sub) => (
                        <option key={sub.id} value={sub.id} className="bg-white dark:bg-slate-900">
                          {sub.title}
                        </option>
                      ))}
                    </optgroup>
                  ));
                })()}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                Teacher Name
              </label>
              <input
                type="text"
                placeholder="Example: MPS Sir"
                value={teacherName}
                onChange={(e) => setTeacherName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                Class Time
              </label>
              <input
                type="text"
                placeholder="Example: Today at 6:00 PM"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="w-full px-4 py-2.5 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                Short Note (Optional)
              </label>
              <input
                type="text"
                placeholder="What will be covered in this class"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-4 py-2.5 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px]"
              />
            </div>

            <div className="space-y-1.5 md:col-span-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8]">
                  Google Classroom Link <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setClassroomUrl('https://classroom.google.com');
                    showToast('Reset to main Google Classroom link', 'info');
                  }}
                  className="no-liquid text-sky-600 dark:text-sky-400 text-xs font-bold cursor-pointer"
                >
                  Use Default Link
                </button>
              </div>
              <input
                type="url"
                required
                placeholder="https://classroom.google.com/c/..."
                value={classroomUrl}
                onChange={(e) => setClassroomUrl(e.target.value)}
                className="w-full px-4 py-2.5 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] font-mono placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px]"
              />
            </div>

            <div className="space-y-2.5 md:col-span-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8]">
                  Class Picture (Shown on Student Screen &amp; Alerts)
                </label>
                <button
                  type="button"
                  onClick={() => customImageFileRef.current?.click()}
                  className="no-liquid text-sky-600 dark:text-sky-400 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Choose Photo from Device</span>
                </button>
              </div>
              <input
                type="file"
                ref={customImageFileRef}
                onChange={handleCustomImageUpload}
                accept="image/*"
                className="hidden"
              />
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex items-center gap-2 flex-1">
                  <input
                    type="text"
                    placeholder="Paste image link or upload a photo"
                    value={customImageUrl}
                    onChange={(e) => {
                      setCustomImageUrl(e.target.value);
                      setSelectedPresetAvatar(null);
                    }}
                    className="flex-1 px-4 py-2.5 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px]"
                  />
                  {selectedPresetAvatar ? (
                    <AdminCustomAvatar variant={selectedPresetAvatar} size="sm" />
                  ) : (
                    customImageUrl && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <img
                          src={customImageUrl}
                          alt="Class cover preview"
                          className="w-11 h-11 rounded-[12px] object-cover border border-black/10 dark:border-white/15 shrink-0"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = '/marathon-cover.jpg';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setCropImageSrc(customImageUrl)}
                          title="Crop class DP"
                          className="no-liquid h-9 px-2.5 rounded-xl bg-sky-500/12 hover:bg-sky-500/20 border border-sky-500/25 text-sky-600 dark:text-sky-400 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Crop className="w-3.5 h-3.5" />
                          <span>Crop</span>
                        </button>
                      </div>
                    )
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-[#5A6275] dark:text-[#9AA3B8] mr-1 whitespace-nowrap">
                    Quick DP:
                  </span>
                  {ADMIN_AVATAR_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSelectedPresetAvatar(opt.id);
                        setCustomImageUrl('/marathon-cover.jpg');
                      }}
                      className={`p-0.5 rounded-xl border transition cursor-pointer ${
                        selectedPresetAvatar === opt.id
                          ? 'border-sky-500'
                          : 'border-transparent hover:border-black/20 dark:hover:border-white/25'
                      }`}
                      title={`Preview ${opt.label} badge`}
                    >
                      <AdminCustomAvatar variant={opt.id} size="sm" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
            <label className="flex items-center gap-2.5 cursor-pointer select-none min-h-[40px]">
              <input
                type="checkbox"
                checked={startImmediately}
                onChange={(e) => setStartImmediately(e.target.checked)}
                className="w-4 h-4 accent-rose-500 rounded cursor-pointer"
              />
              <span className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8]">
                Start class live right now and alert students
              </span>
            </label>

            <button
              type="submit"
              disabled={isSubmitting}
              className={`liquid-btn px-6 py-2.5 rounded-full font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap min-h-[44px] ${
                startImmediately
                  ? 'bg-gradient-to-r from-rose-500 to-pink-500 text-white'
                  : 'bg-gradient-to-r from-sky-500 to-cyan-500 text-white'
              }`}
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : startImmediately ? (
                <>
                  <Radio className="w-4 h-4" />
                  <span>Go Live Now</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Save Class</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* 4. Scheduled & Active Classes */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.08] pb-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <h3 className="text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
              Your Classes ({classes.length})
            </h3>
          </div>
          <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            Teacher Host Access Ready
          </span>
        </div>

        {classes.length > 0 ? (
          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {classes.map((item) => {
              const liveUrl = item.classroomUrl || item.meetUrl || 'https://classroom.google.com';

              return (
                <div key={item.id} className="py-4 first:pt-1 last:pb-1 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <img
                        src={item.customImageUrl || '/marathon-cover.jpg'}
                        alt={item.title}
                        className="w-14 h-14 sm:w-16 sm:h-16 rounded-[14px] object-cover border border-black/10 dark:border-white/15 shrink-0"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = '/marathon-cover.jpg';
                        }}
                      />

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`font-bold ${
                              item.status === 'live'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-300'
                            }`}
                          >
                            {item.status === 'live' ? 'Live Now' : 'Scheduled'}
                          </span>
                          <span className="text-[#5A6275] dark:text-[#9AA3B8]" aria-hidden="true">/</span>
                          <span className="text-sky-600 dark:text-sky-400 font-semibold">
                            {item.subjectName}
                          </span>
                          <span className="text-[#5A6275] dark:text-[#9AA3B8]" aria-hidden="true">/</span>
                          <span className="text-[#5A6275] dark:text-[#9AA3B8] font-medium">
                            {item.teacherName}
                          </span>
                        </div>

                        <h4 className="text-sm sm:text-base font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">
                          {item.title}
                        </h4>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                            {item.scheduledTime}
                          </span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                            {item.classroomId ? `Course ${item.classroomId}` : 'Google Classroom Link'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 justify-end">
                      <a
                        href={liveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-4 py-2 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap min-h-[40px]"
                      >
                        <GraduationCap className="w-4 h-4" />
                        <span>Host Class</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>

                      <button
                        type="button"
                        onClick={() => handleToggleLiveStatus(item)}
                        className={`liquid-btn px-3.5 py-2 rounded-full text-xs font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap min-h-[40px] ${
                          item.status === 'live'
                            ? 'bg-rose-500/15 border border-rose-500/35 text-rose-700 dark:text-rose-300'
                            : 'bg-gradient-to-r from-rose-500 to-pink-500 text-white'
                        }`}
                      >
                        {item.status === 'live' ? (
                          <>
                            <Square className="w-3.5 h-3.5 fill-current" />
                            <span>End Class</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Go Live</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handlePostClassroomAnnouncement(item)}
                        disabled={postingAnnouncementClassId === item.id}
                        className="liquid-btn px-3.5 py-2 rounded-full liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8] text-xs font-semibold cursor-pointer flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap min-h-[40px]"
                        title="Post notice to Google Classroom"
                      >
                        <Send className="w-3.5 h-3.5 text-sky-500" />
                        <span>
                          {postingAnnouncementClassId === item.id ? 'Posting...' : 'Post Notice'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleBroadcastAlert(item)}
                        className="liquid-btn p-2.5 rounded-full liquid-acrylic-tile text-amber-600 dark:text-amber-300 cursor-pointer min-h-[40px]"
                        title="Send phone alert to students"
                      >
                        <Bell className="w-4 h-4" />
                      </button>

                      {confirmDeleteId === item.id ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteClass(item.id)}
                          className="liquid-btn px-3.5 py-2 rounded-full bg-rose-600 text-white text-xs font-bold cursor-pointer flex items-center gap-1 min-h-[40px]"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Confirm</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="liquid-btn p-2.5 rounded-full liquid-acrylic-tile text-[#5A6275] dark:text-[#9AA3B8] hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer min-h-[40px]"
                          title="Delete class"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {courseIdPromptClassId === item.id && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-3 rounded-[18px] liquid-acrylic-tile">
                      <input
                        type="text"
                        value={manualCourseIdInput}
                        onChange={(e) => setManualCourseIdInput(e.target.value)}
                        placeholder="Enter Google Classroom Course ID..."
                        className="flex-1 px-4 py-2 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (manualCourseIdInput.trim()) {
                              executePostAnnouncement(manualCourseIdInput.trim(), item);
                            }
                          }}
                          className="liquid-btn px-4 py-2 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white text-xs font-bold cursor-pointer"
                        >
                          Post Now
                        </button>
                        <button
                          type="button"
                          onClick={() => setCourseIdPromptClassId(null)}
                          className="liquid-btn px-3.5 py-2 rounded-full liquid-acrylic-card text-[#5A6275] dark:text-[#9AA3B8] text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-8 rounded-[18px] liquid-acrylic-tile text-center">
            <p className="text-sm text-[#14171F] dark:text-[#F2F4F8] font-semibold">
              No classes added yet.
            </p>
            <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1">
              Use the form above to add your first live class.
            </p>
          </div>
        )}
      </div>

      {/* 5. Send Quick Message to All Students */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-4">
        <div className="border-b border-black/[0.06] dark:border-white/[0.08] pb-3">
          <h3 className="text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
            Send Quick Alert to Students
          </h3>
          <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
            Send an instant alert banner to every student device currently open.
          </p>
        </div>

        <form onSubmit={handleSendCustomAlert} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                Alert Heading
              </label>
              <input
                type="text"
                value={customAlertTitle}
                onChange={(e) => setCustomAlertTitle(e.target.value)}
                className="w-full px-4 py-2.5 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                Message
              </label>
              <input
                type="text"
                value={customAlertBody}
                onChange={(e) => setCustomAlertBody(e.target.value)}
                className="w-full px-4 py-2.5 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px]"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={isBroadcastingAlert}
              className="liquid-btn px-5 py-2.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white font-bold text-xs cursor-pointer flex items-center gap-2 whitespace-nowrap min-h-[44px]"
            >
              <Bell className="w-4 h-4" />
              <span>{isBroadcastingAlert ? 'Sending...' : 'Send Alert'}</span>
            </button>
          </div>
        </form>
      </div>

      <AdminImageCropperModal
        isOpen={Boolean(cropImageSrc)}
        imageSrc={cropImageSrc || ''}
        title="Crop Class Profile Picture"
        defaultAspect="1:1"
        onCancel={() => setCropImageSrc(null)}
        onApply={(croppedDataUrl) => {
          setCustomImageUrl(croppedDataUrl);
          setSelectedPresetAvatar(null);
          setCropImageSrc(null);
          showToast('Cropped class picture ready.', 'success');
          playSound('success', soundEnabled);
          triggerHaptic('light', hapticsEnabled);
        }}
      />
    </div>
  );
};
