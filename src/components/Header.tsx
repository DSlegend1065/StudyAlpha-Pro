import React from 'react';
import { Shield, Search, BookOpen, Sparkles, RefreshCw } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

export const Header: React.FC = () => {
  const {
    searchQuery,
    setSearchQuery,
    setIsAdminOpen,
    selectedSubjectId,
    subjects,
    isLiveSyncing
  } = useStudy();

  const activeSubject = subjects.find(s => s.id === selectedSubjectId) || subjects[0];

  return (
    <header className="sticky top-0 z-40 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80 px-4 py-3">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
        
        {/* Left: Brand & Admin Entry Link */}
        <div className="flex items-center justify-between w-full sm:w-auto gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 via-purple-600 to-pink-500 p-0.5 shadow-lg shadow-indigo-500/20 flex items-center justify-center">
              <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center text-indigo-400 font-bold text-lg">
                α
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold tracking-tight text-white text-base">
                  STUDY<span className="text-indigo-400">PULSE</span>
                </span>
                <span className="text-[10px] uppercase tracking-wider bg-indigo-500/20 text-indigo-300 font-bold px-1.5 py-0.5 rounded border border-indigo-500/30">
                  PRO
                </span>
              </div>
              <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <span>{activeSubject.name}</span>
                <span className="w-1 h-1 rounded-full bg-slate-600" />
                <span className="text-emerald-400 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  Live Cloud
                </span>
              </p>
            </div>
          </div>

          {/* ADMIN ENTRY BUTTON (Top Header Entry) */}
          <button
            onClick={() => {
              triggerHaptic('medium');
              playSound('click');
              setIsAdminOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-700/80 rounded-xl text-xs font-semibold shadow-sm transition-all active:scale-95 cursor-pointer shrink-0"
            title="Open Developer Admin Portal"
          >
            <Shield className="w-3.5 h-3.5 text-indigo-400" />
            <span className="font-medium">Admin Portal</span>
          </button>
        </div>

        {/* Center/Right: Search Bar */}
        <div className="flex items-center gap-2 w-full sm:w-80">
          <div className="relative w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes, chapters, topics..."
              className="w-full bg-slate-900/90 border border-slate-800 focus:border-indigo-500 text-slate-100 placeholder-slate-500 text-xs rounded-xl pl-9 pr-3 py-2 outline-none transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-500 hover:text-slate-300"
              >
                ✕
              </button>
            )}
          </div>
        </div>

      </div>
    </header>
  );
};
