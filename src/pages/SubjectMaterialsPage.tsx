import React from 'react';
import {
  FileText,
  Video,
  BookOpen,
  Zap,
  FileSpreadsheet,
  HelpCircle,
  Eye,
  Download,
  Calendar,
  Sparkles,
  ArrowRight,
  FolderOpen
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { StudyMaterial, SubFolder } from '../types';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { getGDriveDownloadUrl } from '../utils/driveUtils';

export const SubjectMaterialsPage: React.FC = () => {
  const {
    subjects,
    selectedSubjectId,
    setSelectedSubjectId,
    subFolders,
    selectedSubFolderId,
    setSelectedSubFolderId,
    materials,
    searchQuery,
    setActivePreviewMaterial,
    isLiveSyncing
  } = useStudy();

  const activeSubject = subjects.find(s => s.id === selectedSubjectId) || subjects[0];

  // Filter materials for active subject & subfolder, or search query
  const filteredMaterials = materials.filter((m) => {
    const matchesSubject = m.subjectId === selectedSubjectId;
    const matchesFolder = m.subFolderId === selectedSubFolderId;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        matchesSubject &&
        (m.title.toLowerCase().includes(q) ||
          m.description?.toLowerCase().includes(q) ||
          m.subFolderId.includes(q))
      );
    }

    return matchesSubject && matchesFolder;
  });

  // Sort by orderIndex first, then createdAt
  const sortedMaterials = [...filteredMaterials].sort((a, b) => {
    if (a.orderIndex !== b.orderIndex) {
      return a.orderIndex - b.orderIndex;
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const getSubFolderIcon = (id: string) => {
    switch (id) {
      case 'acp': return Zap;
      case 'module': return BookOpen;
      case 'formula': return FileSpreadsheet;
      case 'pyq': return HelpCircle;
      case 'lectures': return Video;
      default: return FileText;
    }
  };

  return (
    <div className="min-h-[calc(100vh-65px)] bg-slate-950 text-slate-100 pb-20">
      
      {/* Subject Tabs Navigation */}
      <div className="bg-slate-900/60 border-b border-slate-800/80 sticky top-[61px] z-30 backdrop-blur-md px-4 py-3">
        <div className="max-w-7xl mx-auto flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {subjects.map((subj) => {
            const isSelected = subj.id === selectedSubjectId;
            return (
              <button
                key={subj.id}
                onClick={() => {
                  triggerHaptic('light');
                  playSound('click');
                  setSelectedSubjectId(subj.id);
                }}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  isSelected
                    ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-lg shadow-indigo-600/25 border border-indigo-400/30'
                    : 'bg-slate-800/60 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/50'
                }`}
              >
                <span>{subj.name}</span>
                <span className="text-[10px] opacity-75 font-mono font-semibold bg-black/20 px-1.5 py-0.5 rounded">
                  {subj.code}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-7xl mx-auto px-4 pt-6">
        
        {/* Subject Header Banner */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border border-slate-800 p-6 mb-6 shadow-xl">
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-semibold mb-2">
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                <span>Active Course Stream</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                {activeSubject.name} <span className="text-indigo-400">Study Pulse</span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 max-w-xl mt-1">
                {activeSubject.description}
              </p>
            </div>
            
            <div className="flex items-center gap-3">
              <div className="bg-slate-800/80 border border-slate-700/60 rounded-2xl px-4 py-2.5 text-center">
                <div className="text-xs text-slate-400 uppercase font-semibold">Total Files</div>
                <div className="text-lg font-bold text-cyan-400 font-mono">
                  {materials.filter(m => m.subjectId === selectedSubjectId).length}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* SubFolders Tab Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 mb-8">
          {subFolders.map((folder) => {
            const isSelected = folder.id === selectedSubFolderId && !searchQuery;
            const Icon = getSubFolderIcon(folder.id);
            const count = materials.filter(
              m => m.subjectId === selectedSubjectId && m.subFolderId === folder.id
            ).length;

            return (
              <button
                key={folder.id}
                onClick={() => {
                  triggerHaptic('light');
                  playSound('click');
                  setSelectedSubFolderId(folder.id);
                }}
                className={`flex flex-col p-3.5 rounded-2xl text-left border transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-slate-800/90 border-indigo-500/60 shadow-lg shadow-indigo-500/10 ring-1 ring-indigo-500/40'
                    : 'bg-slate-900/60 hover:bg-slate-800/60 border-slate-800 text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                      isSelected
                        ? 'bg-indigo-600 text-white shadow-md'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700/50">
                    {count}
                  </span>
                </div>
                <h3 className="text-xs font-bold text-slate-100 truncate">{folder.name}</h3>
                <p className="text-[10px] text-slate-400 line-clamp-1 mt-0.5">
                  {folder.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Material Cards List */}
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-indigo-400" />
            <span>
              {searchQuery ? `Search Results (${sortedMaterials.length})` : subFolders.find(f => f.id === selectedSubFolderId)?.name}
            </span>
          </h2>
          {isLiveSyncing && (
            <span className="text-[11px] text-cyan-400 font-mono animate-pulse">
              ⚡ Syncing Live
            </span>
          )}
        </div>

        {sortedMaterials.length === 0 ? (
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-3xl p-12 text-center my-8">
            <FileText className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-300">No notes found in this folder yet</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
              Developer can add new notes or reorder uploaded materials directly in the Admin Portal!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {sortedMaterials.map((material, index) => {
              const isVideo = material.type === 'video';

              return (
                <div
                  key={material.id}
                  className="group relative bg-slate-900/80 hover:bg-slate-800/90 border border-slate-800 hover:border-slate-700 rounded-2xl p-4 transition-all shadow-lg flex flex-col justify-between"
                >
                  <div>
                    {/* Header Row */}
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            isVideo
                              ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                              : 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30'
                          }`}
                        >
                          {isVideo ? <Video className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                        </div>
                        <div>
                          <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded-full border border-indigo-500/20">
                            #{index + 1} {material.subFolderId.toUpperCase()}
                          </span>
                        </div>
                      </div>
                      
                      <span className="text-[11px] text-slate-500 font-mono">
                        {material.size || 'PDF'}
                      </span>
                    </div>

                    {/* Title */}
                    <h3 className="text-sm font-bold text-slate-100 group-hover:text-indigo-300 transition-colors line-clamp-2 mb-1.5">
                      {material.title}
                    </h3>

                    {/* Description */}
                    {material.description && (
                      <p className="text-xs text-slate-400 line-clamp-2 mb-4">
                        {material.description}
                      </p>
                    )}
                  </div>

                  {/* Footer Actions (NO DELETE BUTTON for normal users!) */}
                  <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2 mt-2">
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-slate-600" />
                      {new Date(material.createdAt).toLocaleDateString()}
                    </span>

                    <div className="flex items-center gap-2">
                      <a
                        href={getGDriveDownloadUrl(material.gdriveUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        download
                        className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl transition-colors"
                        title="Download Note"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </a>

                      <button
                        onClick={() => {
                          triggerHaptic('medium');
                          playSound('click');
                          setActivePreviewMaterial(material);
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-indigo-600/30 transition-all active:scale-95 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isVideo ? 'Watch' : 'View Note'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

      </div>
    </div>
  );
};
