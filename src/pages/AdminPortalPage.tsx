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
  CheckCircle2,
  Save,
  GripVertical,
  Video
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
    deleteStudyMaterial,
    reorderStudyMaterials,
    pushAllLocalMaterialsToCloud,
    restoreAllDataFromGoogleDriveBackup,
    exportBackupJson,
    importBackupJson,
    logoutAdmin,
    showToast,
    soundEnabled,
    hapticsEnabled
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

  // Move item up in reorder list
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

  // Move item down in reorder list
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

  // Drag and drop handlers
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

  // Save reordered list to Cloud Firestore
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

  // Push local data to Firestore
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

  // Restore from initial seed
  const handleRestore = async () => {
    setIsRestoring(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      await restoreAllDataFromGoogleDriveBackup();
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('Restored default materials', 'success');
    } catch {
      showToast('Restore failed', 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  // Export JSON backup
  const handleExportBackup = () => {
    exportBackupJson();
    showToast('Exporting backup JSON', 'info');
  };

  // Import JSON backup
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

  return (
    <div className="space-y-5 pb-16 md:pb-8 max-w-6xl mx-auto select-none font-bold animate-fadeIn">
      {/* Top Header & Fast Live Action Strip */}
      <div className="rounded-2xl border border-white/10 bg-[#080d20] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-lg">
        <div className="flex items-center gap-3">
          <button
            onClick={onSwitchToLiveMode}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/10 bg-slate-900 text-xs font-bold text-slate-300 hover:text-white hover:border-cyan-400 transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-400" />
            <span>App View</span>
          </button>
          <div>
            <h1 className="text-base sm:text-lg font-black text-white flex items-center gap-2 uppercase tracking-wide">
              <Shield className="w-4 h-4 text-cyan-400" />
              <span>Admin Portal</span>
            </h1>
          </div>
        </div>

        {/* Quick Power Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleBroadcast}
            disabled={isBroadcasting}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/15 text-cyan-300 text-xs font-bold hover:bg-cyan-500/25 transition cursor-pointer disabled:opacity-50"
            title="Push local data to Firebase Cloud"
          >
            <UploadCloud className="w-3.5 h-3.5 text-cyan-400" />
            <span>{isBroadcasting ? 'Syncing...' : 'Sync Cloud'}</span>
          </button>

          <button
            onClick={handleRestore}
            disabled={isRestoring}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-400/30 bg-amber-500/15 text-amber-300 text-xs font-bold hover:bg-amber-500/25 transition cursor-pointer disabled:opacity-50"
            title="Restore default materials"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
            <span>{isRestoring ? 'Restoring...' : 'Reset Default'}</span>
          </button>

          <button
            onClick={handleExportBackup}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/10 bg-slate-900 text-slate-300 text-xs font-bold hover:text-white transition cursor-pointer"
            title="Export JSON backup"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Backup</span>
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/10 bg-slate-900 text-slate-300 text-xs font-bold hover:text-white transition cursor-pointer"
            title="Import JSON backup"
          >
            <Sparkles className="w-3.5 h-3.5 text-purple-400" />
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
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-300 text-xs font-bold hover:bg-rose-500/25 transition cursor-pointer"
          >
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Mode Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-white/10 pb-2">
        <button
          onClick={() => {
            setActiveAdminTab('materials');
            playSound('pop', soundEnabled);
          }}
          className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center gap-2 ${
            activeAdminTab === 'materials'
              ? 'bg-cyan-500 text-slate-950 shadow-md'
              : 'bg-slate-900/80 text-slate-300 hover:text-white border border-white/10'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Study Material</span>
        </button>

        <button
          onClick={() => {
            setActiveAdminTab('reorder');
            playSound('pop', soundEnabled);
          }}
          className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center gap-2 ${
            activeAdminTab === 'reorder'
              ? 'bg-cyan-500 text-slate-950 shadow-md'
              : 'bg-slate-900/80 text-slate-300 hover:text-white border border-white/10'
          }`}
        >
          <GripVertical className="w-3.5 h-3.5" />
          <span>Reorder Content</span>
        </button>
      </div>

      {/* ============================================================== */}
      {/* TAB 1: ADD NEW STUDY MATERIAL                                 */}
      {/* ============================================================== */}
      {activeAdminTab === 'materials' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-white/10 bg-[#080d20] p-4 sm:p-6 shadow-md">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                <Plus className="w-4 h-4 text-cyan-400" />
                <span>Add Notes or Lecture</span>
              </h2>
            </div>

            <form onSubmit={handleAddMaterial} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Title */}
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs text-slate-300 font-bold uppercase">Material Title *</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Light Reflection & Refraction - Lecture 01"
                  className="w-full rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>

              {/* Subject */}
              <div className="space-y-1">
                <label className="text-xs text-slate-300 font-bold uppercase">Subject *</label>
                <select
                  value={newSubjectId}
                  onChange={(e) => setNewSubjectId(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Subfolder Category */}
              <div className="space-y-1">
                <label className="text-xs text-slate-300 font-bold uppercase">Category Folder *</label>
                <select
                  value={newSubFolderId}
                  onChange={(e) => setNewSubFolderId(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                >
                  {subFolders.map((sf) => (
                    <option key={sf.id} value={sf.id}>
                      {sf.title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Drive or Video URL */}
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs text-slate-300 font-bold uppercase">Drive / Video URL *</label>
                <input
                  type="url"
                  required
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://drive.google.com/file/d/... or YouTube URL"
                  className="w-full rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 font-mono focus:border-cyan-400 focus:outline-none"
                />
              </div>

              {/* Chapter Name */}
              <div className="space-y-1">
                <label className="text-xs text-slate-300 font-bold uppercase">Chapter Name</label>
                <input
                  type="text"
                  value={newChapter}
                  onChange={(e) => setNewChapter(e.target.value)}
                  placeholder="e.g. Chapter 01"
                  className="w-full rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>

              {/* Size */}
              <div className="space-y-1">
                <label className="text-xs text-slate-300 font-bold uppercase">File Size</label>
                <input
                  type="text"
                  value={newSize}
                  onChange={(e) => setNewSize(e.target.value)}
                  placeholder="e.g. 2.4 MB or 45 Min"
                  className="w-full rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>

              {/* Submit Button */}
              <div className="sm:col-span-2 pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black uppercase tracking-wider transition active:scale-95 cursor-pointer disabled:opacity-50 shadow-md"
                >
                  <Plus className="w-4 h-4" />
                  <span>{isSubmitting ? 'Adding...' : 'Add Material Now'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Recent Materials List */}
          <div className="rounded-2xl border border-white/10 bg-[#080d20] p-4 sm:p-5 shadow-md space-y-3">
            <h3 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
              <FileText className="w-4 h-4 text-cyan-400" />
              <span>Existing Materials ({studyMaterials.length})</span>
            </h3>

            <div className="divide-y divide-white/5 max-h-96 overflow-y-auto">
              {studyMaterials.slice(0, 40).map((mat) => (
                <div key={mat.id} className="py-2.5 flex items-center justify-between gap-3 px-1">
                  <div className="min-w-0 flex items-center gap-2.5">
                    {mat.type === 'video' ? (
                      <Video className="w-4 h-4 text-cyan-400 shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-rose-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{mat.title}</p>
                      <p className="text-[10px] text-slate-400 font-mono">
                        {mat.subjectId.toUpperCase()} • {(mat.subFolderId || 'general').toUpperCase()}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      if (confirm(`Delete "${mat.title}"?`)) {
                        deleteStudyMaterial(mat.id);
                        showToast('Deleted', 'info');
                      }
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer shrink-0"
                    title="Delete item"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: LIVE REORDER CONTENT                                   */}
      {/* ============================================================== */}
      {activeAdminTab === 'reorder' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="rounded-2xl border border-white/10 bg-[#080d20] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 shadow-md">
            <div className="space-y-1">
              <label className="text-xs text-slate-300 font-bold uppercase">Filter Subject</label>
              <select
                value={filterSubject}
                onChange={(e) => setFilterSubject(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-slate-300 font-bold uppercase">Filter Category</label>
              <select
                value={filterSubFolder}
                onChange={(e) => setFilterSubFolder(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
              >
                {subFolders.map((sf) => (
                  <option key={sf.id} value={sf.id}>
                    {sf.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Reorder Header with Save Button */}
          <div className="flex items-center justify-between px-1">
            <span className="text-xs text-slate-300 font-bold uppercase">
              {currentSubjectObj?.title} • {currentSubFolderObj?.title} ({reorderList.length} items)
            </span>
            {hasReorderChanges && (
              <button
                onClick={handleSaveReorder}
                disabled={isPublishingOrder}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black uppercase tracking-wider transition cursor-pointer shadow-md"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isPublishingOrder ? 'Saving...' : 'Save Order'}</span>
              </button>
            )}
          </div>

          {/* Draggable Reorder List */}
          <div className="space-y-2">
            {reorderList.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 rounded-2xl border border-white/5 bg-[#080d20]">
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
                  className={`p-3 rounded-xl border flex items-center justify-between gap-3 bg-[#0a0f1d] transition cursor-move ${
                    draggingIndex === index
                      ? 'border-cyan-400 opacity-60'
                      : 'border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-mono font-bold text-slate-500 w-6 text-center">
                      #{index + 1}
                    </span>
                    <GripVertical className="w-4 h-4 text-slate-500 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{mat.title}</p>
                      <p className="text-[10px] text-slate-400 font-mono truncate">{mat.chapter}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => handleMoveUp(index)}
                      disabled={index === 0}
                      className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 transition cursor-pointer"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleMoveDown(index)}
                      disabled={index === reorderList.length - 1}
                      className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 transition cursor-pointer"
                    >
                      <ChevronDown className="w-4 h-4" />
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
