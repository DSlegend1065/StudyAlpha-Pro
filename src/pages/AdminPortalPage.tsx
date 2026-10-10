import React, { useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Save,
  Check,
  RefreshCw,
  Zap,
  Shield,
  Layers
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { StudyMaterial, MaterialType } from '../types';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

export const AdminPortalPage: React.FC = () => {
  const {
    subjects,
    subFolders,
    materials,
    setIsAdminOpen,
    addStudyMaterial,
    deleteStudyMaterial,
    reorderStudyMaterials,
    resetToDefaults
  } = useStudy();

  const [activeTab, setActiveTab] = useState<'upload' | 'reorder'>('reorder');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('physics');
  const [selectedSubFolderId, setSelectedSubFolderId] = useState<'acp' | 'module' | 'formula' | 'pyq' | 'lectures'>('acp');

  // New File Form State
  const [newTitle, setNewTitle] = useState<string>('');
  const [newUrl, setNewUrl] = useState<string>('');
  const [newType, setNewType] = useState<MaterialType>('pdf');
  const [newSize, setNewSize] = useState<string>('3.5 MB');
  const [newDescription, setNewDescription] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [publishedSuccess, setPublishedSuccess] = useState<boolean>(false);

  // Local reordering list copy
  const currentFolderMaterials = materials
    .filter(m => m.subjectId === selectedSubjectId && m.subFolderId === selectedSubFolderId)
    .sort((a, b) => a.orderIndex - b.orderIndex);

  const [localReorderedList, setLocalReorderedList] = useState<StudyMaterial[]>(currentFolderMaterials);

  // Update local list when folder selection changes
  React.useEffect(() => {
    const items = materials
      .filter(m => m.subjectId === selectedSubjectId && m.subFolderId === selectedSubFolderId)
      .sort((a, b) => a.orderIndex - b.orderIndex);
    setLocalReorderedList(items);
  }, [selectedSubjectId, selectedSubFolderId, materials]);

  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    triggerHaptic('light');
    playSound('click');
    const updated = [...localReorderedList];
    const temp = updated[index - 1];
    updated[index - 1] = updated[index];
    updated[index] = temp;
    setLocalReorderedList(updated);
  };

  const handleMoveDown = (index: number) => {
    if (index === localReorderedList.length - 1) return;
    triggerHaptic('light');
    playSound('click');
    const updated = [...localReorderedList];
    const temp = updated[index + 1];
    updated[index + 1] = updated[index];
    updated[index] = temp;
    setLocalReorderedList(updated);
  };

  const handleSetIndex = (currentIndex: number, newPosStr: string) => {
    const newPos = parseInt(newPosStr, 10) - 1;
    if (isNaN(newPos) || newPos < 0 || newPos >= localReorderedList.length) return;
    triggerHaptic('light');
    const updated = [...localReorderedList];
    const [item] = updated.splice(currentIndex, 1);
    updated.splice(newPos, 0, item);
    setLocalReorderedList(updated);
  };

  const handlePublishLive = async () => {
    triggerHaptic('heavy');
    playSound('success');
    setIsPublishing(true);

    const otherMaterials = materials.filter(
      m => !(m.subjectId === selectedSubjectId && m.subFolderId === selectedSubFolderId)
    );

    const reorderedFolderItems = localReorderedList.map((item, idx) => ({
      ...item,
      orderIndex: idx + 1
    }));

    await reorderStudyMaterials([...otherMaterials, ...reorderedFolderItems]);
    setIsPublishing(false);
    setPublishedSuccess(true);
    setTimeout(() => setPublishedSuccess(false), 2500);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newUrl.trim()) return;

    triggerHaptic('medium');
    playSound('success');
    setIsSubmitting(true);

    const folderItems = materials.filter(
      m => m.subjectId === selectedSubjectId && m.subFolderId === selectedSubFolderId
    );

    await addStudyMaterial({
      title: newTitle.trim(),
      gdriveUrl: newUrl.trim(),
      type: newType,
      subjectId: selectedSubjectId,
      subFolderId: selectedSubFolderId,
      orderIndex: folderItems.length + 1,
      size: newSize.trim() || '3.5 MB',
      description: newDescription.trim() || 'Uploaded via Admin Portal'
    });

    setNewTitle('');
    setNewUrl('');
    setNewDescription('');
    setIsSubmitting(false);
  };

  const handleDeleteItem = async (id: string, title: string) => {
    if (window.confirm(`Permanently delete "${title}"?`)) {
      triggerHaptic('heavy');
      playSound('pop');
      await deleteStudyMaterial(id);
    }
  };

  return (
    <div className="fixed inset-0 z-[9950] flex items-center justify-center bg-slate-950/90 backdrop-blur-md p-2 sm:p-4 overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col my-auto max-h-[92vh]">
        
        {/* Header Bar */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-950 border-b border-slate-800 text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Developer Admin Portal
                <span className="text-[10px] font-mono bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 px-2 py-0.5 rounded-full font-bold">
                  LIVE CLOUD
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Manage study materials, upload PDFs, and reorder files live across all devices
              </p>
            </div>
          </div>

          <button
            onClick={() => {
              triggerHaptic('light');
              playSound('click');
              setIsAdminOpen(false);
            }}
            className="p-2 hover:bg-slate-800 text-slate-400 hover:text-white rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Room Tab Selectors */}
        <div className="flex border-b border-slate-800 bg-slate-950/60 px-6 pt-3 gap-3">
          <button
            onClick={() => {
              triggerHaptic('light');
              setActiveTab('reorder');
            }}
            className={`flex items-center gap-2 px-4 py-2.5 font-bold text-xs rounded-t-xl transition-colors border-b-2 cursor-pointer ${
              activeTab === 'reorder'
                ? 'border-indigo-500 text-indigo-400 bg-slate-900'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>2. Live Reorder Room</span>
          </button>

          <button
            onClick={() => {
              triggerHaptic('light');
              setActiveTab('upload');
            }}
            className={`flex items-center gap-2 px-4 py-2.5 font-bold text-xs rounded-t-xl transition-colors border-b-2 cursor-pointer ${
              activeTab === 'upload'
                ? 'border-indigo-500 text-indigo-400 bg-slate-900'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>1. Upload / Delete Files</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          
          {/* Folder & Subject Selection Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-950/80 p-4 rounded-2xl border border-slate-800">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                Select Subject
              </label>
              <select
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 text-slate-100 text-xs rounded-xl p-2.5 outline-none focus:border-indigo-500"
              >
                {subjects.map(s => (
                  <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                Select Folder Room
              </label>
              <select
                value={selectedSubFolderId}
                onChange={(e) => setSelectedSubFolderId(e.target.value as any)}
                className="w-full bg-slate-900 border border-slate-700 text-slate-100 text-xs rounded-xl p-2.5 outline-none focus:border-indigo-500"
              >
                {subFolders.map(f => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* TAB 1: LIVE REORDER ROOM */}
          {activeTab === 'reorder' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-indigo-950/30 border border-indigo-500/20 p-4 rounded-2xl">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Zap className="w-4 h-4 text-amber-400" />
                    Rearrange Files in {subFolders.find(f => f.id === selectedSubFolderId)?.name}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Use Up/Down controls or enter target position to reorder, then click Publish Live.
                  </p>
                </div>

                <button
                  onClick={handlePublishLive}
                  disabled={isPublishing}
                  className={`flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs shadow-lg transition-all active:scale-95 cursor-pointer ${
                    publishedSuccess
                      ? 'bg-emerald-600 text-white shadow-emerald-600/30'
                      : 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white shadow-indigo-600/30'
                  }`}
                >
                  {publishedSuccess ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Published Live ⚡</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>{isPublishing ? 'Publishing...' : 'Publish Changes Live ⚡'}</span>
                    </>
                  )}
                </button>
              </div>

              {localReorderedList.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-xs">
                  No materials inside this folder yet. Switch to "Upload / Delete Files" tab to add notes!
                </div>
              ) : (
                <div className="space-y-2">
                  {localReorderedList.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between p-3 bg-slate-950 border border-slate-800 hover:border-slate-700 rounded-xl transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0 pr-2">
                        <span className="w-6 h-6 rounded-lg bg-indigo-500/20 text-indigo-400 font-mono font-bold text-xs flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-slate-200 truncate">{item.title}</h4>
                          <p className="text-[10px] text-slate-500">{item.size || 'PDF Document'}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {/* Position Number Input */}
                        <div className="flex items-center gap-1 bg-slate-900 border border-slate-700/80 rounded-lg px-2 py-1 text-xs">
                          <span className="text-[10px] text-slate-500">Pos:</span>
                          <input
                            type="number"
                            min={1}
                            max={localReorderedList.length}
                            value={idx + 1}
                            onChange={(e) => handleSetIndex(idx, e.target.value)}
                            className="w-8 text-center bg-transparent text-cyan-400 font-mono font-bold outline-none"
                          />
                        </div>

                        {/* Move Up/Down Arrow buttons */}
                        <button
                          onClick={() => handleMoveUp(idx)}
                          disabled={idx === 0}
                          className="p-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-300 rounded-lg transition-colors cursor-pointer"
                          title="Move Up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleMoveDown(idx)}
                          disabled={idx === localReorderedList.length - 1}
                          className="p-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-300 rounded-lg transition-colors cursor-pointer"
                          title="Move Down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: UPLOAD & DELETE FILES */}
          {activeTab === 'upload' && (
            <div className="space-y-6">
              {/* Form */}
              <form onSubmit={handleAddSubmit} className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-3">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                  <Plus className="w-4 h-4 text-indigo-400" />
                  Add New Study Note / Video
                </h3>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Title</label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Chapter 1: Thermodynamics Complete Notes"
                    className="w-full bg-slate-900 border border-slate-800 text-slate-100 text-xs rounded-xl p-2.5 outline-none focus:border-indigo-500"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Google Drive / File URL</label>
                    <input
                      type="url"
                      value={newUrl}
                      onChange={(e) => setNewUrl(e.target.value)}
                      placeholder="https://drive.google.com/file/d/..."
                      className="w-full bg-slate-900 border border-slate-800 text-slate-100 text-xs rounded-xl p-2.5 outline-none focus:border-indigo-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Material Type</label>
                    <select
                      value={newType}
                      onChange={(e) => setNewType(e.target.value as MaterialType)}
                      className="w-full bg-slate-900 border border-slate-800 text-slate-100 text-xs rounded-xl p-2.5 outline-none focus:border-indigo-500"
                    >
                      <option value="pdf">PDF Document</option>
                      <option value="video">Video Lecture</option>
                      <option value="notes">Handwritten Notes</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-indigo-600/30 transition-all cursor-pointer"
                >
                  {isSubmitting ? 'Uploading to Cloud...' : 'Upload & Add to Folder'}
                </button>
              </form>

              {/* Manage Existing Files */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                  Manage Files in {selectedSubjectId.toUpperCase()} ({currentFolderMaterials.length})
                </h3>

                {currentFolderMaterials.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between p-3 bg-slate-950 border border-slate-800 rounded-xl"
                  >
                    <div className="min-w-0 pr-2">
                      <h4 className="text-xs font-bold text-slate-200 truncate">{item.title}</h4>
                      <p className="text-[10px] text-slate-500">{item.size || 'PDF'} • {item.subFolderId.toUpperCase()}</p>
                    </div>

                    <button
                      onClick={() => handleDeleteItem(item.id, item.title)}
                      className="p-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-xl border border-rose-500/30 transition-colors cursor-pointer"
                      title="Permanently Delete File"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>Cloud Sync: Active (ai-studio-studypulseapp)</span>
          <button
            onClick={resetToDefaults}
            className="text-slate-400 hover:text-white flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" /> Reset Sample Materials
          </button>
        </div>
      </div>
    </div>
  );
};
