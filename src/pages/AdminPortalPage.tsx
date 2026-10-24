import React, { useState, useRef, useEffect } from 'react';
import { useStudy } from '../context/StudyContext';
import { StudyMaterial } from '../types';
import {
  Shield,
  UploadCloud,
  Download,
  RotateCcw,
  Plus,
  Trash2,
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  Sparkles,
  FileText,
  Play,
  Save,
  GripVertical,
  Video,
  Image as ImageIcon,
  Cloud,
  Check,
  FolderOpen,
  Layers,
  X,
  Database
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface AdminPortalPageProps {
  onSwitchToLiveMode: () => void;
}

export const AdminPortalPage: React.FC<AdminPortalPageProps> = ({ onSwitchToLiveMode }) => {
  const {
    subjects,
    subFolders,
    studyMaterials,
    createStudyMaterial,
    updateStudyMaterial,
    deleteStudyMaterial,
    reorderStudyMaterials,
    pushAllLocalMaterialsToCloud,
    restoreAllDataFromGoogleDriveBackup,
    restoreAllDeletedMaterials,
    restoreAutoErasedData,
    exportBackupJson,
    importBackupJson,
    logoutAdmin,
    showToast,
    soundEnabled,
    hapticsEnabled,
    isFirebaseConnected
  } = useStudy();

  const [activeAdminTab, setActiveAdminTab] = useState<'materials' | 'reorder'>('materials');
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isPublishingOrder, setIsPublishingOrder] = useState(false);

  // Filter state for reordering
  const [filterSubject, setFilterSubject] = useState<string>('physics');
  const [filterSubFolder, setFilterSubFolder] = useState<string>('lecture');

  // Reorder local state & Dragging state
  const [reorderList, setReorderList] = useState<StudyMaterial[]>([]);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [hasReorderChanges, setHasReorderChanges] = useState(false);

  // New Material Form State
  const [newTitle, setNewTitle] = useState('');
  const [newSubjectId, setNewSubjectId] = useState('physics');
  const [newSubFolderId, setNewSubFolderId] = useState('lecture');
  const [newUrl, setNewUrl] = useState('');
  const [newThumbnailUrl, setNewThumbnailUrl] = useState('');
  const [newChapter, setNewChapter] = useState('');
  const [newSize, setNewSize] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lectureDpInputRef = useRef<HTMLInputElement>(null);
  const editDpInputRef = useRef<HTMLInputElement>(null);
  const [editingMaterialForDp, setEditingMaterialForDp] = useState<StudyMaterial | null>(null);

  // Conditional SubFolders based on Selected Subject
  const getAvailableSubFolders = (subjectId: string) => {
    const sid = (subjectId || '').toLowerCase();
    return subFolders.filter((sf) => {
      // If math / maths, do not show ACP folder
      if (['math', 'maths'].includes(sid) && sf.id === 'acp') return false;
      // If physics, chemistry, or biology, do not show module folder
      if (['physics', 'chemistry', 'biology'].includes(sid) && sf.id === 'module') return false;
      // If english, sst, social, or hindi, do not show both ACP and module folder
      if (['english', 'sst', 'social', 'hindi'].includes(sid) && ['acp', 'module'].includes(sf.id)) return false;
      return true;
    });
  };

  const availableSubFolders = getAvailableSubFolders(newSubjectId);

  // Ensure newSubFolderId is valid whenever subject changes
  useEffect(() => {
    const validFolders = getAvailableSubFolders(newSubjectId);
    if (!validFolders.some((sf) => sf.id === newSubFolderId)) {
      if (validFolders.length > 0) {
        setNewSubFolderId(validFolders[0].id);
      }
    }
  }, [newSubjectId, subFolders]);

  // Handle image file selection from Google Files / Device File Picker
  const handleImageFileSelect = (e: React.ChangeEvent<HTMLInputElement>, isEditMode = false) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file', 'error');
      return;
    }

    showToast('Processing selected image...', 'info');

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) {
        const img = new window.Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const maxDim = 800;
          let width = img.width;
          let height = img.height;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            const compressedBase64 = canvas.toDataURL('image/jpeg', 0.85);

            if (isEditMode && editingMaterialForDp) {
              updateStudyMaterial(editingMaterialForDp.id, { thumbnailUrl: compressedBase64 });
              showToast(`Updated DP image for "${editingMaterialForDp.title}"!`, 'success');
              setEditingMaterialForDp(null);
            } else {
              setNewThumbnailUrl(compressedBase64);
              showToast('Image loaded from device / Google Files!', 'success');
            }
            playSound('pop', soundEnabled);
            triggerHaptic('medium', hapticsEnabled);
          }
        };
        img.src = result;
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Sync reorder list when filters change or materials update
  useEffect(() => {
    const list = studyMaterials
      .filter((m) => m.subjectId === filterSubject && m.subFolderId === filterSubFolder)
      .sort((a, b) => (a.orderIndex ?? 9999) - (b.orderIndex ?? 9999));
    setReorderList(list);
    setHasReorderChanges(false);
  }, [filterSubject, filterSubFolder, studyMaterials]);

  // Handle adding new material
  const handleAddMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newUrl.trim()) {
      showToast('Title and Drive/Video URL are required', 'error');
      return;
    }

    setIsSubmitting(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    try {
      const isVideo =
        newSubFolderId === 'lecture' ||
        newUrl.includes('youtube.com') ||
        newUrl.includes('youtu.be') ||
        /\.(mp4|m3u8|webm)/i.test(newUrl);

      await createStudyMaterial({
        title: newTitle.trim(),
        subjectId: newSubjectId,
        subFolderId: newSubFolderId,
        driveUrl: newUrl.trim(),
        thumbnailUrl: newThumbnailUrl.trim() || undefined,
        type: isVideo ? 'video' : 'pdf',
        chapter: newChapter.trim() || 'General',
        size: newSize.trim() || (isVideo ? 'Stream' : '1.2 MB')
      });

      setNewTitle('');
      setNewUrl('');
      setNewThumbnailUrl('');
      setNewChapter('');
      setNewSize('');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('Material added successfully', 'success');
    } catch {
      showToast('Failed to add material', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMoveUp = (index: number) => {
    if (index <= 0) return;
    const updated = [...reorderList];
    const temp = updated[index];
    updated[index] = updated[index - 1];
    updated[index - 1] = temp;
    setReorderList(updated);
    setHasReorderChanges(true);
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  const handleMoveDown = (index: number) => {
    if (index >= reorderList.length - 1) return;
    const updated = [...reorderList];
    const temp = updated[index];
    updated[index] = updated[index + 1];
    updated[index + 1] = temp;
    setReorderList(updated);
    setHasReorderChanges(true);
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggingIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggingIndex === null || draggingIndex === index) return;
    const updated = [...reorderList];
    const item = updated.splice(draggingIndex, 1)[0];
    updated.splice(index, 0, item);
    setDraggingIndex(index);
    setReorderList(updated);
    setHasReorderChanges(true);
  };

  const handleDragEnd = () => {
    setDraggingIndex(null);
  };

  const handleSaveReorder = async () => {
    setIsPublishingOrder(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    try {
      const itemsToUpdate = reorderList.map((item, index) => ({
        ...item,
        orderIndex: index + 1
      }));
      await reorderStudyMaterials(itemsToUpdate);
      setHasReorderChanges(false);
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('Order saved to cloud', 'success');
    } catch {
      showToast('Failed to save order', 'error');
    } finally {
      setIsPublishingOrder(false);
    }
  };

  const handleBroadcast = async () => {
    setIsBroadcasting(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      await pushAllLocalMaterialsToCloud();
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('All materials synced to cloud', 'success');
    } catch {
      showToast('Cloud sync failed', 'error');
    } finally {
      setIsBroadcasting(false);
    }
  };

  const handleRestoreAutoErased = async () => {
    setIsRestoring(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      const res = await restoreAutoErasedData();
      if (res.success) {
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
      }
    } catch {
      showToast('Cloud auto-recovery failed', 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  const handleExportBackup = () => {
    exportBackupJson();
    showToast('Exporting backup JSON', 'info');
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      const success = await importBackupJson(text);
      if (success) {
        showToast('Backup imported successfully', 'success');
      } else {
        showToast('Invalid backup file', 'error');
      }
    };
    reader.readAsText(file);
  };

  const currentSubjectObj = subjects.find((s) => s.id === filterSubject);
  const currentSubFolderObj = subFolders.find((sf) => sf.id === filterSubFolder);

  // Color punches for subjects & subfolders glass frosted UI
  const subjectColors: Record<string, { bg: string; border: string; text: string; glow: string }> = {
    physics: { bg: 'from-blue-600/20 to-indigo-600/20', border: 'border-blue-500/50', text: 'text-blue-300', glow: 'shadow-[0_0_20px_rgba(59,130,246,0.35)]' },
    chemistry: { bg: 'from-emerald-600/20 to-teal-600/20', border: 'border-emerald-500/50', text: 'text-emerald-300', glow: 'shadow-[0_0_20px_rgba(16,185,129,0.35)]' },
    biology: { bg: 'from-rose-600/20 to-pink-600/20', border: 'border-rose-500/50', text: 'text-rose-300', glow: 'shadow-[0_0_20px_rgba(244,63,94,0.35)]' },
    maths: { bg: 'from-amber-600/20 to-orange-600/20', border: 'border-amber-500/50', text: 'text-amber-300', glow: 'shadow-[0_0_20px_rgba(245,158,11,0.35)]' },
    english: { bg: 'from-purple-600/20 to-fuchsia-600/20', border: 'border-purple-500/50', text: 'text-purple-300', glow: 'shadow-[0_0_20px_rgba(168,85,247,0.35)]' },
    social: { bg: 'from-cyan-600/20 to-sky-600/20', border: 'border-cyan-500/50', text: 'text-cyan-300', glow: 'shadow-[0_0_20px_rgba(6,182,212,0.35)]' },
    hindi: { bg: 'from-orange-600/20 to-amber-600/20', border: 'border-orange-500/50', text: 'text-orange-300', glow: 'shadow-[0_0_20px_rgba(249,115,22,0.35)]' },
    mps_works: { bg: 'from-violet-600/20 to-purple-600/20', border: 'border-violet-500/50', text: 'text-violet-300', glow: 'shadow-[0_0_20px_rgba(139,92,246,0.35)]' }
  };

  const subFolderColors: Record<string, { bg: string; border: string; text: string; glow: string }> = {
    lecture: { bg: 'from-blue-600/20 to-cyan-600/20', border: 'border-blue-400/50', text: 'text-blue-300', glow: 'shadow-[0_0_20px_rgba(59,130,246,0.35)]' },
    notes: { bg: 'from-emerald-600/20 to-teal-600/20', border: 'border-emerald-400/50', text: 'text-emerald-300', glow: 'shadow-[0_0_20px_rgba(16,185,129,0.35)]' },
    dpp: { bg: 'from-amber-600/20 to-yellow-600/20', border: 'border-amber-400/50', text: 'text-amber-300', glow: 'shadow-[0_0_20px_rgba(245,158,11,0.35)]' },
    acp: { bg: 'from-purple-600/20 to-indigo-600/20', border: 'border-purple-400/50', text: 'text-purple-300', glow: 'shadow-[0_0_20px_rgba(168,85,247,0.35)]' },
    module: { bg: 'from-rose-600/20 to-pink-600/20', border: 'border-rose-400/50', text: 'text-rose-300', glow: 'shadow-[0_0_20px_rgba(244,63,94,0.35)]' },
    test: { bg: 'from-cyan-600/20 to-sky-600/20', border: 'border-cyan-400/50', text: 'text-cyan-300', glow: 'shadow-[0_0_20px_rgba(6,182,212,0.35)]' }
  };

  return (
    <div className="space-y-6 pb-20 md:pb-12 max-w-6xl mx-auto select-none font-bold animate-fadeIn">
      {/* Top Header & Fast Live Action Strip */}
      <div className="rounded-3xl border border-white/10 bg-[#080d20]/80 backdrop-blur-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-72 h-72 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />
        <div className="flex items-center gap-3 relative z-10">
          <button
            onClick={onSwitchToLiveMode}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 bg-slate-900/90 text-xs font-black text-slate-300 hover:text-white hover:border-cyan-400 transition cursor-pointer active:scale-95 shadow-lg"
          >
            <ArrowLeft className="w-4 h-4 text-cyan-400" />
            <span>App View</span>
          </button>
          <div>
            <h1 className="text-base sm:text-lg font-black text-white flex items-center gap-2 uppercase tracking-wide">
              <Shield className="w-5 h-5 text-cyan-400" />
              <span>Admin Management Portal</span>
            </h1>
            <p className="text-[11px] text-slate-400 font-semibold mt-0.5">
              Upload study materials with dynamic conditional subfolder selection.
            </p>
          </div>
        </div>

        {/* Quick Power Actions */}
        <div className="flex flex-wrap items-center gap-2 relative z-10">
          <button
            onClick={handleBroadcast}
            disabled={isBroadcasting}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-cyan-400/40 bg-cyan-500/20 text-cyan-300 text-xs font-black hover:bg-cyan-500/30 transition cursor-pointer disabled:opacity-50 shadow-md active:scale-95"
            title="Broadcast and sync all current study materials to real-time cloud"
          >
            <UploadCloud className="w-4 h-4 text-cyan-400" />
            <span>{isBroadcasting ? 'Syncing...' : 'Sync Cloud'}</span>
          </button>

          <button
            onClick={handleRestoreAutoErased}
            disabled={isRestoring}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-400/50 bg-emerald-500/25 text-emerald-300 text-xs font-black hover:bg-emerald-500/35 transition cursor-pointer disabled:opacity-50 shadow-md active:scale-95"
            title="Restores all automatically erased data from real-time cloud database. Files deleted manually by developer can never be restored."
          >
            <RotateCcw className={`w-4 h-4 text-emerald-400 ${isRestoring ? 'animate-spin' : ''}`} />
            <span>{isRestoring ? 'Restoring Live...' : 'Restore Auto-Erased Data'}</span>
          </button>

          <button
            onClick={handleExportBackup}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 bg-slate-900/90 text-slate-300 text-xs font-black hover:text-white transition cursor-pointer shadow-md active:scale-95"
          >
            <Download className="w-4 h-4" />
            <span>Backup</span>
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 bg-slate-900/90 text-slate-300 text-xs font-black hover:text-white transition cursor-pointer shadow-md active:scale-95"
          >
            <Sparkles className="w-4 h-4 text-purple-400" />
            <span>Import</span>
          </button>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleImportBackup}
            accept=".json"
            className="hidden"
          />

          <button
            onClick={() => {
              logoutAdmin();
              onSwitchToLiveMode();
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-500/40 bg-rose-500/20 text-rose-300 text-xs font-black hover:bg-rose-500/30 transition cursor-pointer shadow-md active:scale-95"
          >
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Real-time Cloud Data Sync & Auto-Recovery Banner (Lifetime Free Cloud Database) */}
      <div className="rounded-3xl border border-emerald-500/30 bg-gradient-to-r from-emerald-950/40 via-cyan-950/30 to-[#080d20] p-4 sm:p-5 backdrop-blur-xl shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-inner">
            <Database className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-white uppercase tracking-wide">
                Real-Time Cloud Data Sync & Auto-Recovery
              </h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-mono font-bold border border-emerald-500/40 shadow-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Lifetime Free Cloud Database Active</span>
              </span>
            </div>
            <p className="text-xs text-slate-300 font-semibold leading-relaxed">
              If data automatically gets erased from the app due to cache clearing or storage resets, click the restore button to bring it all back live. 
              <span className="text-amber-300 font-bold ml-1">
                🛡️ Note: Files deleted manually by the developer can NEVER be restored (manual deletion protection).
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRestoreAutoErased}
          disabled={isRestoring}
          className="shrink-0 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs shadow-lg shadow-emerald-600/30 active:scale-95 transition cursor-pointer disabled:opacity-50"
        >
          <RotateCcw className={`w-4 h-4 ${isRestoring ? 'animate-spin' : ''}`} />
          <span>{isRestoring ? 'Restoring Live...' : 'Restore Auto-Erased Data'}</span>
        </button>
      </div>

      {/* Mode Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-white/10 pb-2">
        <button
          onClick={() => {
            setActiveAdminTab('materials');
            playSound('pop', soundEnabled);
          }}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center gap-2 shadow-lg ${
            activeAdminTab === 'materials'
              ? 'bg-cyan-500 text-slate-950 font-black shadow-[0_0_20px_rgba(6,182,212,0.4)]'
              : 'bg-slate-900/80 text-slate-300 hover:text-white border border-white/10 backdrop-blur-md'
          }`}
        >
          <Plus className="w-4 h-4" />
          <span>Upload Study Material</span>
        </button>

        <button
          onClick={() => {
            setActiveAdminTab('reorder');
            playSound('pop', soundEnabled);
          }}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center gap-2 shadow-lg ${
            activeAdminTab === 'reorder'
              ? 'bg-cyan-500 text-slate-950 font-black shadow-[0_0_20px_rgba(6,182,212,0.4)]'
              : 'bg-slate-900/80 text-slate-300 hover:text-white border border-white/10 backdrop-blur-md'
          }`}
        >
          <GripVertical className="w-4 h-4" />
          <span>Reorder &amp; Manage Content</span>
        </button>
      </div>

      {/* ============================================================== */}
      {/* TAB 1: ADD NEW STUDY MATERIAL                                 */}
      {/* ============================================================== */}
      {activeAdminTab === 'materials' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-white/15 bg-[#080d20]/90 backdrop-blur-2xl p-5 sm:p-8 shadow-2xl relative overflow-hidden">
            <div className="absolute -top-32 -left-32 w-80 h-80 rounded-full bg-blue-500/15 blur-3xl pointer-events-none" />
            <div className="absolute -bottom-32 -right-32 w-80 h-80 rounded-full bg-purple-500/15 blur-3xl pointer-events-none" />

            <div className="flex items-center justify-between mb-6 border-b border-white/10 pb-4 relative z-10">
              <h2 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 shadow-md">
                  <Plus className="w-5 h-5 text-cyan-400" />
                </div>
                <span>Upload New Study Material or Video Lecture</span>
              </h2>
            </div>

            <form onSubmit={handleAddMaterial} className="space-y-6 relative z-10">
              {/* Title */}
              <div className="space-y-1.5">
                <label className="text-xs text-slate-300 font-black uppercase tracking-wider">Material Title *</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Light Reflection & Refraction - Lecture 01"
                  className="w-full rounded-2xl border border-white/15 bg-slate-900/80 backdrop-blur-xl px-4 py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none shadow-inner"
                />
              </div>

              {/* SUBJECT SELECTOR CARDS */}
              <div className="space-y-2.5">
                <label className="text-xs text-slate-300 font-black uppercase tracking-wider flex items-center gap-1.5">
                  <FolderOpen className="w-4 h-4 text-cyan-400" />
                  <span>Select Subject Folder *</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {subjects.map((sub) => {
                    const isSelected = newSubjectId === sub.id;
                    const colorStyle = subjectColors[sub.id] || subjectColors.physics;
                    return (
                      <div
                        key={sub.id}
                        onClick={() => {
                          setNewSubjectId(sub.id);
                          playSound('pop', soundEnabled);
                          triggerHaptic('light', hapticsEnabled);
                        }}
                        className={`group relative flex flex-col items-center justify-center p-4 rounded-2xl border cursor-pointer transition-all duration-300 backdrop-blur-xl ${
                          isSelected
                            ? `bg-gradient-to-br ${colorStyle.bg} ${colorStyle.border} ${colorStyle.glow} scale-[1.02]`
                            : 'bg-slate-900/60 border-white/10 hover:border-white/30 hover:bg-slate-800/80'
                        }`}
                      >
                        <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/40 to-transparent opacity-60 rounded-t-2xl pointer-events-none" />
                        
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-xs sm:text-sm font-black uppercase tracking-wide ${isSelected ? colorStyle.text : 'text-white group-hover:text-cyan-300'}`}>
                            {sub.title}
                          </span>
                        </div>

                        {isSelected && (
                          <div className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full bg-cyan-400 text-slate-950 shadow-md">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* CONDITIONAL SUBFOLDER SELECTOR CARDS */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-slate-300 font-black uppercase tracking-wider flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-purple-400" />
                    <span>Select Category Folder for {newSubjectId.toUpperCase()} *</span>
                  </label>
                  <span className="text-[10px] font-mono text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded border border-amber-500/30">
                    {newSubjectId === 'maths' ? 'ACP hidden for Maths' : ['physics', 'chemistry', 'biology'].includes(newSubjectId) ? 'Module hidden for Science' : ['english', 'social', 'hindi'].includes(newSubjectId) ? 'ACP & Module hidden' : 'All folders available'}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {availableSubFolders.map((sf) => {
                    const isSelected = newSubFolderId === sf.id;
                    const sfColor = subFolderColors[sf.id] || subFolderColors.lecture;
                    return (
                      <div
                        key={sf.id}
                        onClick={() => {
                          setNewSubFolderId(sf.id);
                          playSound('pop', soundEnabled);
                          triggerHaptic('light', hapticsEnabled);
                        }}
                        className={`group relative flex items-center gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all duration-300 backdrop-blur-xl ${
                          isSelected
                            ? `bg-gradient-to-br ${sfColor.bg} ${sfColor.border} ${sfColor.glow} scale-[1.02]`
                            : 'bg-slate-900/60 border-white/10 hover:border-white/30 hover:bg-slate-800/80'
                        }`}
                      >
                        <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/40 to-transparent opacity-60 rounded-t-2xl pointer-events-none" />
                        
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white shadow-inner">
                          {sf.id === 'lecture' ? <Video className="w-5 h-5 text-blue-400" /> : <FileText className="w-5 h-5 text-rose-400" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className={`text-xs sm:text-sm font-black uppercase tracking-wide truncate ${isSelected ? sfColor.text : 'text-white'}`}>
                            {sf.title}
                          </p>
                          <p className="text-[10px] font-mono text-slate-400 truncate">Folder ID: {sf.id}</p>
                        </div>

                        {isSelected && (
                          <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-400 text-slate-950 shadow-md">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Drive or Video URL */}
              <div className="space-y-1.5">
                <label className="text-xs text-slate-300 font-black uppercase tracking-wider">Drive / Video URL *</label>
                <input
                  type="url"
                  required
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://drive.google.com/file/d/... or YouTube URL"
                  className="w-full rounded-2xl border border-white/15 bg-slate-900/80 backdrop-blur-xl px-4 py-3 text-xs text-white placeholder-slate-500 font-mono focus:border-cyan-400 focus:outline-none shadow-inner"
                />
              </div>

              {/* Add Image Option via Google Files / Device File Picker */}
              <div className="space-y-3 p-4 sm:p-5 rounded-3xl border border-amber-500/40 bg-gradient-to-br from-amber-950/30 via-amber-900/20 to-slate-950/80 backdrop-blur-xl shadow-xl relative overflow-hidden">
                <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-amber-400/50 to-transparent pointer-events-none" />
                
                <div className="flex items-center justify-between">
                  <label className="text-xs text-amber-300 font-black uppercase tracking-wider flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-amber-400" />
                    <span>Add Image (Lecture DP Profile Picture)</span>
                  </label>
                  <span className="text-[10px] font-mono font-bold text-amber-300 bg-amber-500/20 px-2.5 py-0.5 rounded-lg border border-amber-500/30 shadow-sm">
                    Google Files / Device Selection
                  </span>
                </div>

                <input
                  type="file"
                  ref={lectureDpInputRef}
                  accept="image/*"
                  onChange={(e) => handleImageFileSelect(e, false)}
                  className="hidden"
                />

                {newThumbnailUrl ? (
                  <div className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-amber-400/40 bg-slate-950/90 backdrop-blur-md">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <img
                        src={newThumbnailUrl}
                        alt="Selected DP Preview"
                        className="w-12 h-12 rounded-xl object-cover border border-amber-400/60 shrink-0 shadow-lg"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-black text-amber-300">Selected Image Ready!</p>
                        <p className="text-[10px] font-mono text-slate-400 truncate">Assigned to this video&apos;s DP profile picture</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => lectureDpInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-300 text-xs font-bold transition cursor-pointer"
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewThumbnailUrl('')}
                        className="p-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 transition cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => lectureDpInputRef.current?.click()}
                    className="w-full flex items-center justify-center gap-2 py-4 px-5 rounded-2xl border-2 border-dashed border-amber-400/50 hover:border-amber-400 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 hover:text-white text-xs font-black uppercase tracking-wider transition cursor-pointer active:scale-95 shadow-md"
                  >
                    <UploadCloud className="w-5 h-5 text-amber-400" />
                    <span>Select Image from Google Files / Device Storage</span>
                  </button>
                )}

                <p className="text-[11px] text-slate-300 font-semibold leading-relaxed">
                  💡 <span className="text-amber-300 font-bold">Note:</span> This image appears strictly as the lecture/video profile picture (DP). Folder DPs remain untouched.
                </p>
              </div>

              {/* Chapter & Size */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-slate-300 font-black uppercase tracking-wider">Chapter Name</label>
                  <input
                    type="text"
                    value={newChapter}
                    onChange={(e) => setNewChapter(e.target.value)}
                    placeholder="e.g. Chapter 01"
                    className="w-full rounded-2xl border border-white/15 bg-slate-900/80 backdrop-blur-xl px-4 py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none shadow-inner"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-slate-300 font-black uppercase tracking-wider">File Size / Duration</label>
                  <input
                    type="text"
                    value={newSize}
                    onChange={(e) => setNewSize(e.target.value)}
                    placeholder="e.g. 2.4 MB or 45 Min"
                    className="w-full rounded-2xl border border-white/15 bg-slate-900/80 backdrop-blur-xl px-4 py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none shadow-inner"
                  />
                </div>
              </div>

              {/* Submit Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full flex items-center justify-center gap-2.5 py-4 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black uppercase tracking-wider transition active:scale-95 cursor-pointer disabled:opacity-50 shadow-[0_0_25px_rgba(6,182,212,0.5)]"
                >
                  <Plus className="w-5 h-5 stroke-[3]" />
                  <span>{isSubmitting ? 'Uploading Study Material...' : 'Upload Study Material Now'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Existing Materials List */}
          <div className="rounded-3xl border border-white/15 bg-[#080d20]/90 backdrop-blur-2xl p-5 sm:p-6 shadow-2xl space-y-4">
            <h3 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
              <FileText className="w-4 h-4 text-cyan-400" />
              <span>Existing Uploaded Materials &amp; Lecture DPs ({studyMaterials.length})</span>
            </h3>

            <input
              type="file"
              ref={editDpInputRef}
              accept="image/*"
              onChange={(e) => handleImageFileSelect(e, true)}
              className="hidden"
            />

            <div className="divide-y divide-white/5 max-h-[420px] overflow-y-auto pr-1">
              {studyMaterials.slice(0, 50).map((mat) => (
                <div key={mat.id} className="py-3 flex items-center justify-between gap-3 px-2 rounded-xl hover:bg-white/5 transition">
                  <div className="min-w-0 flex items-center gap-3">
                    {mat.thumbnailUrl ? (
                      <img
                        src={mat.thumbnailUrl}
                        alt={mat.title}
                        className="w-10 h-10 rounded-xl object-cover border border-amber-400/40 shrink-0 shadow-sm"
                      />
                    ) : mat.type === 'video' ? (
                      <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0 text-cyan-400">
                        <Video className="w-4 h-4" />
                      </div>
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0 text-rose-400">
                        <FileText className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-black text-white truncate">{mat.title}</p>
                      <p className="text-[10px] text-slate-400 font-mono truncate">
                        {mat.subjectId.toUpperCase()} • {(mat.subFolderId || 'general').toUpperCase()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => {
                        setEditingMaterialForDp(mat);
                        editDpInputRef.current?.click();
                      }}
                      className="p-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-400 transition cursor-pointer shadow-sm"
                      title="Change Lecture DP Image"
                    >
                      <ImageIcon className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => {
                        if (confirm(`Delete "${mat.title}"?`)) {
                          deleteStudyMaterial(mat.id);
                          showToast('Deleted item', 'info');
                        }
                      }}
                      className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-400 transition cursor-pointer shadow-sm"
                      title="Delete item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: REORDER & MANAGE CONTENT                               */}
      {/* ============================================================== */}
      {activeAdminTab === 'reorder' && (
        <div className="space-y-5">
          <div className="rounded-3xl border border-white/15 bg-[#080d20]/90 backdrop-blur-2xl p-5 shadow-2xl space-y-4">
            <h3 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-cyan-400" />
              <span>Filter Category to Reorder</span>
            </h3>

            <div className="space-y-2">
              <label className="text-[11px] text-slate-400 font-bold uppercase">Subject Filter</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {subjects.map((sub) => {
                  const isSelected = filterSubject === sub.id;
                  const cStyle = subjectColors[sub.id] || subjectColors.physics;
                  return (
                    <button
                      key={sub.id}
                      onClick={() => {
                        setFilterSubject(sub.id);
                        playSound('pop', soundEnabled);
                      }}
                      className={`p-3 rounded-2xl border text-left transition backdrop-blur-xl ${
                        isSelected
                          ? `bg-gradient-to-br ${cStyle.bg} ${cStyle.border} ${cStyle.text} font-black shadow-md`
                          : 'bg-slate-900/60 border-white/10 text-slate-300 hover:text-white hover:bg-slate-800/80'
                      }`}
                    >
                      <p className="text-xs uppercase tracking-wide truncate">{sub.title}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[11px] text-slate-400 font-bold uppercase">Category Filter</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {subFolders.map((sf) => {
                  const isSelected = filterSubFolder === sf.id;
                  const sfCol = subFolderColors[sf.id] || subFolderColors.lecture;
                  return (
                    <button
                      key={sf.id}
                      onClick={() => {
                        setFilterSubFolder(sf.id);
                        playSound('pop', soundEnabled);
                      }}
                      className={`p-3 rounded-2xl border text-left transition backdrop-blur-xl ${
                        isSelected
                          ? `bg-gradient-to-br ${sfCol.bg} ${sfCol.border} ${sfCol.text} font-black shadow-md`
                          : 'bg-slate-900/60 border-white/10 text-slate-300 hover:text-white hover:bg-slate-800/80'
                      }`}
                    >
                      <p className="text-xs uppercase tracking-wide truncate">{sf.title}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between px-2">
            <span className="text-xs text-slate-300 font-black uppercase tracking-wider">
              {currentSubjectObj?.title} • {currentSubFolderObj?.title} ({reorderList.length} items)
            </span>
            {hasReorderChanges && (
              <button
                onClick={handleSaveReorder}
                disabled={isPublishingOrder}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black uppercase tracking-wider transition cursor-pointer shadow-[0_0_20px_rgba(16,185,129,0.4)]"
              >
                <Save className="w-4 h-4" />
                <span>{isPublishingOrder ? 'Saving...' : 'Save Reorder Sequence'}</span>
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {reorderList.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 rounded-3xl border border-white/10 bg-[#080d20]/90 backdrop-blur-2xl shadow-xl">
                No materials found in this category.
              </div>
            ) : (
              reorderList.map((mat, index) => (
                <div
                  key={mat.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, index)}
                  onDragOver={(e) => handleDragOver(e, index)}
                  onDragEnd={handleDragEnd}
                  className={`p-4 rounded-2xl border flex items-center justify-between gap-3 bg-[#0a0f1d]/90 backdrop-blur-xl transition cursor-move shadow-lg ${
                    draggingIndex === index
                      ? 'border-cyan-400 opacity-60 scale-[0.99]'
                      : 'border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="text-xs font-mono font-bold text-slate-500 w-6 text-center">
                      #{index + 1}
                    </span>
                    <GripVertical className="w-4 h-4 text-slate-500 shrink-0" />

                    {mat.thumbnailUrl ? (
                      <img
                        src={mat.thumbnailUrl}
                        alt={mat.title}
                        className="w-10 h-10 rounded-xl object-cover border border-amber-400/40 shrink-0 shadow-sm"
                      />
                    ) : mat.type === 'video' ? (
                      <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0 text-cyan-400">
                        <Video className="w-4 h-4" />
                      </div>
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0 text-rose-400">
                        <FileText className="w-4 h-4" />
                      </div>
                    )}

                    <div className="min-w-0">
                      <p className="text-xs font-black text-white truncate">{mat.title}</p>
                      <p className="text-[10px] text-slate-400 font-mono truncate">{mat.chapter}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleMoveUp(index)}
                      disabled={index === 0}
                      className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 transition cursor-pointer"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleMoveDown(index)}
                      disabled={index === reorderList.length - 1}
                      className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 transition cursor-pointer"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => {
                        if (confirm(`Delete "${mat.title}"?`)) {
                          deleteStudyMaterial(mat.id);
                          showToast('Deleted item', 'info');
                        }
                      }}
                      className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-400 transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
