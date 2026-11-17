import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  NotebookPen,
  Plus,
  Trash2,
  Download,
  Share2,
  Save,
  X,
  Search,
  Pin,
  Upload,
  Check,
  FileText
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { useMotionBlur } from '../context/MotionBlurContext';
import { reportSilentGlitch } from '../services/backgroundOptimizerService';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

export interface StudentNote {
  id: string;
  title: string;
  subject: string;
  content: string;
  pinned: boolean;
  updatedAt: number;
}

const NOTES_STORAGE_KEY = 'study_alpha_student_notes_v1';

const SUBJECT_TAGS = [
  'General',
  'Physics',
  'Chemistry',
  'Biology',
  'Math',
  'English',
  'Hindi',
  'SST',
  'IT'
];

function loadSavedNotes(): StudentNote[] {
  try {
    const raw = localStorage.getItem(NOTES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter((n) => n && typeof n.id === 'string');
      }
    }
  } catch {}
  return [
    {
      id: 'note_welcome_' + Date.now(),
      title: 'My Study Notes',
      subject: 'General',
      content: '',
      pinned: false,
      updatedAt: Date.now()
    }
  ];
}

function persistNotes(notes: StudentNote[]): boolean {
  try {
    localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
    return true;
  } catch {
    return false;
  }
}

export const FloatingNotepad: React.FC = () => {
  const { soundEnabled, hapticsEnabled, showToast } = useStudy();
  const { notesSyncDebounceMs, isLowEndDevice } = useMotionBlur();

  const [isOpen, setIsOpen] = useState(false);
  const [notes, setNotes] = useState<StudentNote[]>(() => loadSavedNotes());
  const [activeNoteId, setActiveNoteId] = useState<string>(() => {
    const initial = loadSavedNotes();
    return initial[0]?.id || '';
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');

  const fileImportRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      const ok = persistNotes(notes);
      if (!ok) {
        reportSilentGlitch('notes', 'localStorage note save failed', {
          notesCount: notes.length
        }).catch(() => {});
      }
      setSaveState('saved');
    }, notesSyncDebounceMs || 180);
    return () => window.clearTimeout(timer);
  }, [notes, notesSyncDebounceMs]);

  useEffect(() => {
    if (notes.length > 0 && !notes.some((n) => n.id === activeNoteId)) {
      setActiveNoteId(notes[0].id);
    }
  }, [notes, activeNoteId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const sortedAndFilteredNotes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...notes]
      .filter((n) => {
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q) ||
          n.subject.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });
  }, [notes, searchTerm]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) || notes[0] || null,
    [notes, activeNoteId]
  );

  const nonEmptyCount = useMemo(
    () => notes.filter((n) => n.content.trim().length > 0 || n.title !== 'My Study Notes').length,
    [notes]
  );

  const wordCount = useMemo(() => {
    if (!activeNote?.content.trim()) return 0;
    return activeNote.content.trim().split(/\s+/).length;
  }, [activeNote?.content]);

  const handleOpen = () => {
    playSound('pop', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    setIsOpen(true);
  };

  const handleCreateNote = () => {
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    const created: StudentNote = {
      id: 'note_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      title: `Note ${notes.length + 1}`,
      subject: 'General',
      content: '',
      pinned: false,
      updatedAt: Date.now()
    };
    setNotes((prev) => [created, ...prev]);
    setActiveNoteId(created.id);
    setConfirmDeleteId(null);
  };

  const updateActiveNote = (patch: Partial<StudentNote>) => {
    if (!activeNote) return;
    setNotes((prev) =>
      prev.map((n) =>
        n.id === activeNote.id ? { ...n, ...patch, updatedAt: Date.now() } : n
      )
    );
  };

  const handleDeleteNote = (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    setNotes((prev) => {
      const remaining = prev.filter((n) => n.id !== id);
      if (remaining.length === 0) {
        const blank: StudentNote = {
          id: 'note_' + Date.now(),
          title: 'My Study Notes',
          subject: 'General',
          content: '',
          pinned: false,
          updatedAt: Date.now()
        };
        setActiveNoteId(blank.id);
        return [blank];
      }
      if (activeNoteId === id) {
        setActiveNoteId(remaining[0].id);
      }
      return remaining;
    });
    setConfirmDeleteId(null);
    showToast('Note deleted', 'info');
  };

  const handleManualWebsiteSave = () => {
    const ok = persistNotes(notes);
    setSaveState('saved');
    playSound('success', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    showToast(ok ? 'Saved on website' : 'Could not save to browser storage', ok ? 'success' : 'error');
  };

  const triggerTextFileDownload = (filename: string, textBody: string) => {
    const blob = new Blob([textBody], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSaveToPhone = () => {
    if (!activeNote) return;
    playSound('success', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    const safeTitle =
      (activeNote.title || 'study-note')
        .replace(/[^a-z0-9-_ ]/gi, '')
        .trim()
        .replace(/\s+/g, '_') || 'study_note';

    const formatted = [
      `Title: ${activeNote.title || 'Untitled Note'}`,
      `Subject: ${activeNote.subject}`,
      `Saved: ${new Date(activeNote.updatedAt).toLocaleString()}`,
      '----------------------------------------',
      '',
      activeNote.content
    ].join('\n');

    triggerTextFileDownload(`${safeTitle}.txt`, formatted);
    showToast('Saved note file to your device', 'success');
  };

  const handleExportAllToPhone = () => {
    playSound('success', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    const formatted = notes
      .map((n, i) =>
        [
          `#${i + 1} - ${n.title || 'Untitled Note'} (${n.subject})`,
          `Updated: ${new Date(n.updatedAt).toLocaleString()}`,
          '----------------------------------------',
          n.content || '(Empty)',
          ''
        ].join('\n')
      )
      .join('\n========================================\n\n');

    const dateTag = new Date().toISOString().slice(0, 10);
    triggerTextFileDownload(`StudyAlpha_All_Notes_${dateTag}.txt`, formatted);
    showToast(`Saved all ${notes.length} notes to your device`, 'success');
  };

  const handleShareOrCopyNote = async () => {
    if (!activeNote) return;
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);

    const shareText = `${activeNote.title || 'Study Note'} (${activeNote.subject})\n\n${activeNote.content}`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: activeNote.title || 'Study Note',
          text: shareText
        });
        showToast('Shared to device app', 'success');
        return;
      } catch {}
    }

    try {
      await navigator.clipboard.writeText(shareText);
      showToast('Note copied to clipboard', 'success');
    } catch {
      handleSaveToPhone();
    }
  };

  const handleImportTextFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const cleanName = file.name.replace(/\.(txt|md)$/i, '') || 'Imported Note';
      const imported: StudentNote = {
        id: 'note_imp_' + Date.now(),
        title: cleanName,
        subject: 'General',
        content: text,
        pinned: false,
        updatedAt: Date.now()
      };
      setNotes((prev) => [imported, ...prev]);
      setActiveNoteId(imported.id);
      playSound('success', soundEnabled);
      showToast('Note loaded from device', 'success');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <>
      {/* Floating Bottom-Left Varom UI Liquid Pill Button */}
      <button
        type="button"
        onClick={handleOpen}
        aria-label="Open Notepad"
        style={{
          bottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)'
        }}
        className="liquid-btn liquid-acrylic-dock fixed left-3.5 sm:left-5 z-40 flex items-center gap-2 px-4 py-2.5 rounded-full text-[#14171F] dark:text-[#F2F4F8] cursor-pointer min-h-[44px]"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-cyan-500 text-white shadow-sm">
          <NotebookPen className="w-3.5 h-3.5" />
        </span>
        <span className="text-xs font-bold tracking-tight">Notes</span>
        {nonEmptyCount > 0 && (
          <span className="rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-mono font-bold text-sky-600 dark:text-sky-400 tabular-nums">
            {nonEmptyCount}
          </span>
        )}
      </button>

      {/* Full Working Notepad Drawer / Modal */}
      {isOpen &&
        createPortal(
          <div
            data-modal="true"
            data-notepad-sheet="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsOpen(false);
            }}
            className="fixed inset-0 z-[2147483647] flex items-end sm:items-center justify-center sm:p-4 bg-black/55 backdrop-blur-md animate-fadeIn"
          >
            <motion.div
              data-notepad-sheet="true"
              initial={{ opacity: 0, y: isLowEndDevice ? 6 : 24, scale: isLowEndDevice ? 1 : 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={isLowEndDevice ? { duration: 0.14 } : { type: 'spring', stiffness: 360, damping: 28, mass: 0.85 }}
              className="relative w-full sm:max-w-4xl h-[88dvh] sm:h-[82vh] max-h-[760px] rounded-t-[28px] sm:rounded-[28px] liquid-acrylic-card shadow-2xl flex flex-col overflow-hidden text-[#14171F] dark:text-[#F2F4F8]"
            >
              {/* Mobile Grab Handle */}
              <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-black/20 dark:bg-white/25" />
              </div>

              {/* Notepad Top Bar */}
              <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-black/[0.08] dark:border-white/[0.1] shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-[14px] bg-gradient-to-br from-sky-500 to-cyan-500 flex items-center justify-center text-white shrink-0 shadow-sm">
                    <NotebookPen className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">
                      Quick Notepad
                    </h2>
                    <p className="text-[11px] text-[#5A6275] dark:text-[#9AA3B8] font-medium flex items-center gap-1.5">
                      <Check className="w-3 h-3 text-emerald-500 shrink-0" />
                      <span>
                        {saveState === 'saving'
                          ? 'Saving on website...'
                          : 'Auto-saved on website'}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCreateNote}
                    className="liquid-btn px-4 py-2 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer min-h-[40px] whitespace-nowrap shadow-sm"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>New Note</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label="Close Notepad"
                    className="liquid-btn w-10 h-10 rounded-full liquid-acrylic-tile flex items-center justify-center text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Workspace */}
              <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
                {/* Sidebar Notes List */}
                <aside className="sm:w-64 md:w-72 border-b sm:border-b-0 sm:border-r border-black/[0.08] dark:border-white/[0.1] bg-black/[0.025] dark:bg-black/25 flex flex-col shrink-0 max-h-44 sm:max-h-none">
                  <div className="p-3 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#5A6275] dark:text-[#9AA3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search notes..."
                        className="w-full pl-9 pr-3 py-2 rounded-full liquid-acrylic-input text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                      />
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
                    {sortedAndFilteredNotes.map((note) => {
                      const isSelected = activeNote?.id === note.id;
                      const isConfirming = confirmDeleteId === note.id;
                      return (
                        <div
                          key={note.id}
                          onClick={() => {
                            setActiveNoteId(note.id);
                            setConfirmDeleteId(null);
                          }}
                          className={`group rounded-[16px] p-2.5 border transition cursor-pointer flex items-start justify-between gap-2 ${
                            isSelected
                              ? 'bg-sky-500/14 border-sky-500/45'
                              : 'liquid-acrylic-tile hover:border-sky-500/30'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {note.pinned && (
                                <Pin className="w-3 h-3 text-amber-500 shrink-0" />
                              )}
                              <p className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">
                                {note.title || 'Untitled Note'}
                              </p>
                            </div>
                            <p className="text-[11px] text-[#5A6275] dark:text-[#9AA3B8] font-medium truncate mt-0.5">
                              {note.subject} ·{' '}
                              {note.content.trim()
                                ? note.content.trim().slice(0, 40)
                                : 'Empty note'}
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setNotes((prev) =>
                                  prev.map((item) =>
                                    item.id === note.id
                                      ? { ...item, pinned: !item.pinned }
                                      : item
                                  )
                                );
                              }}
                              title={note.pinned ? 'Unpin' : 'Pin to top'}
                              className={`no-liquid p-1.5 rounded-lg cursor-pointer ${
                                note.pinned
                                  ? 'text-amber-500 bg-amber-500/12'
                                  : 'text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white'
                              }`}
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteNote(note.id);
                              }}
                              title={isConfirming ? 'Tap again to delete' : 'Delete note'}
                              className={`no-liquid px-1.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                                isConfirming
                                  ? 'bg-rose-500 text-white'
                                  : 'text-[#5A6275] dark:text-[#9AA3B8] hover:text-rose-500'
                              }`}
                            >
                              {isConfirming ? 'Delete?' : <Trash2 className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </aside>

                {/* Active Editor */}
                {activeNote && (
                  <div className="flex-1 min-h-0 flex flex-col p-4 sm:p-5 gap-3 overflow-hidden">
                    <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
                      <input
                        type="text"
                        value={activeNote.title}
                        onChange={(e) => updateActiveNote({ title: e.target.value })}
                        placeholder="Note title..."
                        className="flex-1 px-4 py-2.5 rounded-full liquid-acrylic-input text-sm font-bold text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px]"
                      />
                      <select
                        value={activeNote.subject}
                        onChange={(e) => updateActiveNote({ subject: e.target.value })}
                        aria-label="Select subject"
                        className="sm:w-40 px-4 py-2.5 rounded-full liquid-acrylic-input text-xs font-semibold text-sky-700 dark:text-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-500/35 min-h-[44px] cursor-pointer"
                      >
                        {SUBJECT_TAGS.map((tag) => (
                          <option key={tag} value={tag} className="bg-white dark:bg-slate-900">
                            {tag}
                          </option>
                        ))}
                      </select>
                    </div>

                    <textarea
                      value={activeNote.content}
                      onChange={(e) => updateActiveNote({ content: e.target.value })}
                      placeholder="Write your class notes, formulas, or key points here..."
                      className="flex-1 min-h-[160px] w-full resize-none rounded-[20px] liquid-acrylic-input p-4 text-sm font-medium text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] leading-relaxed focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                    />

                    <div className="flex flex-col gap-3 pt-1 shrink-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A6275] dark:text-[#9AA3B8] font-medium tabular-nums">
                        <span>
                          {wordCount} words · {activeNote.content.length} chars
                        </span>
                        <span>
                          Updated{' '}
                          {new Date(activeNote.updatedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleManualWebsiteSave}
                          className="liquid-btn flex-1 sm:flex-none px-4 py-2.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px] whitespace-nowrap"
                        >
                          <Save className="w-4 h-4 shrink-0" />
                          <span>Save on Site</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleSaveToPhone}
                          className="liquid-btn flex-1 sm:flex-none px-4 py-2.5 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px] whitespace-nowrap shadow-sm"
                        >
                          <Download className="w-4 h-4 shrink-0" />
                          <span>Save to Phone (.txt)</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleShareOrCopyNote}
                          className="liquid-btn px-3.5 py-2.5 rounded-full liquid-acrylic-tile text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px] whitespace-nowrap"
                        >
                          <Share2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                          <span>Share</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleExportAllToPhone}
                          className="liquid-btn px-3.5 py-2.5 rounded-full liquid-acrylic-tile text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px] whitespace-nowrap"
                        >
                          <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span>Export All</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => fileImportRef.current?.click()}
                          className="liquid-btn px-3.5 py-2.5 rounded-full liquid-acrylic-tile text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px] whitespace-nowrap"
                        >
                          <Upload className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>Load .txt</span>
                        </button>
                        <input
                          ref={fileImportRef}
                          type="file"
                          accept=".txt,.md,text/plain"
                          onChange={handleImportTextFile}
                          className="hidden"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>,
          document.body
        )}
    </>
  );
};
