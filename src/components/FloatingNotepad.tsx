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
import { useSwipeDrag } from '../utils/swipePhysics';
import { useModalScrollLock } from '../utils/useModalScrollLock';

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
  const { soundEnabled, hapticsEnabled, showToast, uiMode, activePreviewMaterial } = useStudy();
  const { notesSyncDebounceMs, isLowEndDevice } = useMotionBlur();

  const [isOpen, setIsOpen] = useState(false);
  useModalScrollLock(isOpen);
  const [isVideoFullscreen, setIsVideoFullscreen] = useState(false);
  const [notes, setNotes] = useState<StudentNote[]>(() => loadSavedNotes());
  const [activeNoteId, setActiveNoteId] = useState<string>(() => {
    const initial = loadSavedNotes();
    return initial[0]?.id || '';
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');

  const fileImportRef = useRef<HTMLInputElement>(null);
  const { targetRef: notepadSheetRef, handleRef: notepadHandleRef } = useSwipeDrag<HTMLDivElement>({
    axis: 'y',
    threshold: 95,
    velocityThreshold: 0.48,
    oppositeResistance: 0.18,
    tiltDeg: 1.4,
    enabled: isOpen && !isLowEndDevice && uiMode !== 'old',
    onDismiss: () => setIsOpen(false)
  });

  // Auto-hide the floating Notes button strictly during fullscreen video mode
  useEffect(() => {
    const syncFullscreen = () => {
      const docAny = document as Document & { webkitFullscreenElement?: Element | null };
      const nativeFs = Boolean(document.fullscreenElement || docAny.webkitFullscreenElement);
      const videoFsClass = document.body.classList.contains('video-fullscreen-active');
      setIsVideoFullscreen(nativeFs || videoFsClass);
    };

    const onCustomVideoFs = (e: Event) => {
      const detail = (e as CustomEvent<{ active?: boolean }>).detail;
      if (typeof detail?.active === 'boolean') {
        setIsVideoFullscreen(detail.active);
      } else {
        syncFullscreen();
      }
    };

    syncFullscreen();
    window.addEventListener('sapro:video-fullscreen', onCustomVideoFs);
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen as EventListener);
    return () => {
      window.removeEventListener('sapro:video-fullscreen', onCustomVideoFs);
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen as EventListener);
    };
  }, []);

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

  const isOldUi = uiMode === 'old';
  const isSudharshanUi = uiMode === 'sudharshan';

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      {/* Persistent Floating Bottom-Right Notes Action Button (Auto-hidden during video/PDF modal or fullscreen) */}
      {!isVideoFullscreen && !activePreviewMaterial && (
        isOldUi ? (
          <button
            type="button"
            onClick={handleOpen}
            aria-label="Open Notepad"
            style={{
              position: 'fixed',
              right: '1rem',
              bottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)',
              zIndex: 2147483640
            }}
            className="no-liquid fixed flex items-center gap-2 rounded-full bg-zinc-900 hover:bg-emerald-500 border border-emerald-500/40 text-emerald-400 hover:text-black px-4 py-2.5 font-sans text-xs font-bold uppercase tracking-wider shadow-[0_0_20px_rgba(16,185,129,0.22)] active:scale-95 cursor-pointer transition-all duration-200"
          >
            <NotebookPen className="w-4 h-4 shrink-0" />
            <span>Notes{nonEmptyCount > 0 ? ` (${nonEmptyCount})` : ''}</span>
          </button>
        ) : isSudharshanUi ? (
          <button
            type="button"
            onClick={handleOpen}
            aria-label="Open Notepad"
            style={{
              position: 'fixed',
              right: '1.25rem',
              bottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.25rem)',
              zIndex: 2147483640,
              transform: 'translate3d(0, 0, 0)'
            }}
            className="liquid-btn fixed right-4 sm:right-6 flex items-center gap-2.5 px-4 sm:px-5 py-2.5 sm:py-3 rounded-full cursor-pointer min-h-[48px] bg-[#0E1015]/95 border border-amber-500/45 text-white shadow-[0_12px_32px_rgba(0,0,0,0.85),0_0_20px_rgba(245,158,11,0.22)]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-yellow-500 text-[#09090B] shadow-[0_4px_10px_rgba(245,158,11,0.35)]">
              <NotebookPen className="w-4 h-4 stroke-[2.4]" />
            </span>
            <span className="text-xs sm:text-sm font-extrabold tracking-tight text-amber-100">
              Notes
            </span>
            {nonEmptyCount > 0 && (
              <span className="rounded-full px-2 py-0.5 text-[10px] font-mono font-bold tabular-nums bg-amber-500/20 text-amber-300 border border-amber-500/40">
                {nonEmptyCount}
              </span>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleOpen}
            aria-label="Open Notepad"
            style={{
              position: 'fixed',
              right: '1.25rem',
              bottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.25rem)',
              zIndex: 2147483640,
              transform: 'translate3d(0, 0, 0)',
              background:
                'linear-gradient(135deg, rgba(255, 255, 255, 0.88) 0%, rgba(232, 246, 255, 0.82) 100%)',
              backdropFilter: 'blur(18px) saturate(185%)',
              WebkitBackdropFilter: 'blur(18px) saturate(185%)',
              border: '1px solid rgba(255, 255, 255, 0.92)',
              boxShadow:
                'inset 0 1.5px 2px rgba(255, 255, 255, 0.96), 0 10px 28px -4px rgba(14, 165, 233, 0.28), 0 4px 12px rgba(15, 23, 42, 0.12)'
            }}
            className="liquid-btn fixed right-4 sm:right-6 flex items-center gap-2.5 px-4 sm:px-5 py-2.5 sm:py-3 rounded-full cursor-pointer min-h-[48px] varom-water-lens-pill text-[#0F172A]"
          >
            <span
              style={{
                background: 'linear-gradient(135deg, #0ea5e9 0%, #06b6d4 100%)',
                boxShadow: '0 4px 10px rgba(14, 165, 233, 0.35)'
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full text-white"
            >
              <NotebookPen className="w-4 h-4 stroke-[2.4]" />
            </span>
            <span className="text-xs sm:text-sm font-extrabold tracking-tight">
              Notes
            </span>
            {nonEmptyCount > 0 && (
              <span className="rounded-full px-2 py-0.5 text-[10px] font-mono font-bold tabular-nums bg-sky-500/15 text-sky-800 border border-sky-400/35">
                {nonEmptyCount}
              </span>
            )}
          </button>
        )
      )}

      {/* Full Working Notepad Drawer / Modal */}
      {isOpen && (
        <div
          data-modal="true"
          data-modal-root="true"
          data-notepad-sheet="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsOpen(false);
          }}
          className={`fixed inset-0 z-[2147483647] flex items-end sm:items-center justify-center sm:p-4 overflow-hidden overscroll-none ${
            isOldUi ? 'bg-black/85 font-sans' : ''
          }`}
        >
          {!isOldUi && <div aria-hidden="true" className="liquid-glass-backdrop animate-backdropFade" />}
          <motion.div
            ref={notepadSheetRef}
            data-modal-card="true"
            data-notepad-sheet="true"
            data-swipeable={isOldUi ? undefined : 'true'}
            initial={isOldUi ? false : { opacity: 0, y: isLowEndDevice ? 6 : 24, scale: isLowEndDevice ? 1 : 0.96 }}
            animate={isOldUi ? undefined : { opacity: 1, y: 0, scale: 1 }}
            transition={isOldUi ? { duration: 0 } : isLowEndDevice ? { duration: 0.14 } : { type: 'spring', stiffness: 400, damping: 30, mass: 0.8 }}
            className={`relative z-10 w-full sm:max-w-4xl h-[92dvh] sm:h-[min(86dvh,780px)] pb-[env(safe-area-inset-bottom,0px)] sm:pb-0 flex flex-col overflow-hidden ${
              isOldUi
                ? 'rounded-t-2xl sm:rounded-2xl bg-[#070B12] border border-blue-900/70 text-slate-100 font-sans shadow-2xl'
                : 'rounded-t-[28px] sm:rounded-[28px] liquid-glass-modal text-[#0F172A] dark:text-[#F2F4F8]'
            }`}
          >
            {/* Mobile Grab Handle + Swipeable Header */}
            <div data-allow-touch-drag="true" ref={(el) => { notepadHandleRef.current = el; }}>
              {!isOldUi && (
                <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0 cursor-grab active:cursor-grabbing">
                  <div className="w-10 h-1 rounded-full bg-slate-400/50" />
                </div>
              )}

              {/* Notepad Top Bar */}
              <div
                className={`flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b shrink-0 ${
                  isOldUi
                    ? 'border-blue-900/60 bg-[#0A1019]'
                    : 'border-slate-200/80 dark:border-white/15 bg-white/70 dark:bg-slate-900/60'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-9 h-9 flex items-center justify-center shrink-0 ${
                      isOldUi
                        ? 'rounded-xl bg-blue-600/20 border border-blue-500/40 text-blue-400'
                        : 'rounded-[14px] bg-gradient-to-br from-sky-500 to-cyan-500 text-white shadow-sm'
                    }`}
                  >
                    <NotebookPen className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold truncate">
                      Quick Notepad
                    </h2>
                    <p
                      className={`text-[11px] font-medium flex items-center gap-1.5 ${
                        isOldUi ? 'text-slate-400' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Check className="w-3 h-3 shrink-0 text-emerald-400" />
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
                    className={`px-3.5 sm:px-4 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer min-h-[40px] whitespace-nowrap ${
                      isOldUi
                        ? 'no-liquid rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-colors'
                        : 'liquid-btn rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white shadow-md'
                    }`}
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>New Note</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label="Close Notepad"
                    className={`w-10 h-10 border flex items-center justify-center cursor-pointer ${
                      isOldUi
                        ? 'no-liquid rounded-xl bg-[#0D1626] border-blue-900/70 text-slate-300 hover:border-blue-500 hover:text-white transition-colors'
                        : 'liquid-btn rounded-full bg-white/95 dark:bg-slate-800 border-slate-300 dark:border-white/20 text-slate-700 dark:text-slate-200 hover:text-slate-950 shadow-sm'
                    }`}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>

              {/* Workspace */}
              <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
                {/* Notes List (Horizontal Scroll Strip on Mobile, Vertical Sidebar on Tablet/Desktop) */}
                <aside
                  className={`sm:w-64 md:w-72 border-b sm:border-b-0 sm:border-r flex flex-col shrink-0 ${
                    isOldUi
                      ? 'border-blue-900/60 bg-[#060A10]'
                      : 'border-slate-200/80 dark:border-white/15 bg-slate-100/80 dark:bg-slate-900/65'
                  }`}
                >
                  <div
                    className={`p-2.5 sm:p-3 border-b shrink-0 ${
                      isOldUi ? 'border-blue-900/50' : 'border-slate-200/70 dark:border-white/10'
                    }`}
                  >
                    <div className="relative">
                      <Search
                        className={`w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                          isOldUi ? 'text-blue-400' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      />
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search notes..."
                        className={`w-full pl-9 pr-3 py-2 border text-xs font-medium focus:outline-none ${
                          isOldUi
                            ? 'rounded-xl bg-[#0A1019] border-blue-900/70 text-white placeholder-slate-500 focus:border-emerald-500'
                            : 'rounded-full focus:ring-2 focus:ring-sky-500/40 bg-white/95 dark:bg-slate-800 border-slate-300/80 dark:border-white/15 text-slate-900 dark:text-slate-100 placeholder-slate-500'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="flex sm:flex-col gap-2 overflow-x-auto sm:overflow-x-hidden sm:overflow-y-auto p-2.5 scrollbar-none">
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
                          className={`group p-2.5 border cursor-pointer flex items-center sm:items-start justify-between gap-2 min-w-[185px] sm:min-w-0 sm:w-full shrink-0 transition-colors ${
                            isSelected
                              ? isOldUi
                                ? 'rounded-xl bg-blue-600/20 border-blue-500 text-white'
                                : 'rounded-[16px] transition bg-sky-50 border-sky-500 text-slate-950 dark:bg-sky-500/20 dark:border-sky-400 dark:text-white shadow-sm'
                              : isOldUi
                              ? 'rounded-xl bg-[#0A1019] border-blue-950/80 text-slate-200 hover:border-blue-700'
                              : 'rounded-[16px] transition bg-white/95 dark:bg-slate-800/90 border-slate-200/90 dark:border-white/15 text-slate-900 dark:text-slate-100 hover:border-sky-400'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {note.pinned && (
                                <Pin className={`w-3 h-3 shrink-0 ${isOldUi ? 'text-emerald-400' : 'text-amber-500'}`} />
                              )}
                              <p className="text-xs font-bold truncate">
                                {note.title || 'Untitled Note'}
                              </p>
                            </div>
                            <p
                              className={`text-[11px] font-medium truncate mt-0.5 ${
                                isOldUi ? 'text-slate-400' : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {note.subject} ·{' '}
                              {note.content.trim()
                                ? note.content.trim().slice(0, 32)
                                : 'Empty'}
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
                              className={`no-liquid p-1.5 cursor-pointer border rounded-lg transition-colors ${
                                isOldUi
                                  ? note.pinned
                                    ? 'bg-emerald-600 text-white border-emerald-500'
                                    : 'bg-[#0D1626] text-slate-300 border-blue-900/70 hover:border-emerald-500'
                                  : note.pinned
                                  ? 'text-amber-600 bg-amber-500/15 border-amber-400/40'
                                  : 'text-slate-600 border-slate-200 bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:bg-slate-700 dark:border-white/10'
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
                              className={`no-liquid px-1.5 py-1.5 text-[10px] font-semibold cursor-pointer border rounded-lg transition-colors ${
                                isOldUi
                                  ? isConfirming
                                    ? 'bg-blue-600 text-white border-blue-500'
                                    : 'bg-[#0D1626] text-slate-300 border-blue-900/70 hover:border-blue-500'
                                  : isConfirming
                                  ? 'bg-rose-600 text-white border-rose-600'
                                  : 'text-slate-600 border-slate-200 bg-slate-50 hover:text-rose-600 dark:text-slate-300 dark:bg-slate-700 dark:border-white/10'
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
                  <div className="flex-1 min-h-0 flex flex-col p-3.5 sm:p-5 gap-3 overflow-y-auto">
                    <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
                      <input
                        type="text"
                        value={activeNote.title}
                        onChange={(e) => updateActiveNote({ title: e.target.value })}
                        placeholder="Note title..."
                        className={`flex-1 px-4 py-2.5 border text-sm font-bold focus:outline-none min-h-[44px] ${
                          isOldUi
                            ? 'rounded-xl bg-[#0A1019] border-blue-900/70 text-white placeholder-slate-500 focus:border-emerald-500'
                            : 'rounded-full focus:ring-2 focus:ring-sky-500/40 bg-white/95 dark:bg-slate-800/90 border-slate-300/80 dark:border-white/20 text-slate-950 dark:text-white placeholder-slate-500'
                        }`}
                      />
                      <select
                        value={activeNote.subject}
                        onChange={(e) => updateActiveNote({ subject: e.target.value })}
                        aria-label="Select subject"
                        className={`sm:w-40 px-4 py-2.5 border text-xs font-bold focus:outline-none min-h-[44px] cursor-pointer ${
                          isOldUi
                            ? 'rounded-xl bg-[#0A1019] border-blue-900/70 text-emerald-400 focus:border-emerald-500'
                            : 'rounded-full focus:ring-2 focus:ring-sky-500/40 bg-white/95 dark:bg-slate-800/90 border-slate-300/80 dark:border-white/20 text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        {SUBJECT_TAGS.map((tag) => (
                          <option
                            key={tag}
                            value={tag}
                            className={isOldUi ? 'bg-[#080D15] text-slate-100' : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'}
                          >
                            {tag}
                          </option>
                        ))}
                      </select>
                    </div>

                    <textarea
                      value={activeNote.content}
                      onChange={(e) => updateActiveNote({ content: e.target.value })}
                      placeholder="Write your class notes, formulas, or key points here..."
                      className={`flex-1 min-h-[110px] sm:min-h-[160px] w-full resize-none border p-4 text-sm font-medium leading-relaxed focus:outline-none ${
                        isOldUi
                          ? 'rounded-xl bg-[#0A1019] border-blue-900/70 text-slate-100 placeholder-slate-500 focus:border-emerald-500'
                          : 'rounded-[20px] focus:ring-2 focus:ring-sky-500/40 bg-white/95 dark:bg-slate-800/90 border-slate-300/80 dark:border-white/20 text-slate-900 dark:text-slate-100 placeholder-slate-500'
                      }`}
                    />

                    <div className="flex flex-col gap-2.5 pt-1 shrink-0">
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium tabular-nums ${
                          isOldUi ? 'text-slate-400' : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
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

                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleManualWebsiteSave}
                          className={`px-3.5 py-2.5 border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px] whitespace-nowrap ${
                            isOldUi
                              ? 'no-liquid rounded-xl bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white transition-colors'
                              : 'liquid-btn rounded-full shadow-sm bg-emerald-50 border-emerald-400 text-emerald-800 dark:bg-emerald-500/20 dark:border-emerald-400/50 dark:text-emerald-200'
                          }`}
                        >
                          <Save className="w-4 h-4 shrink-0" />
                          <span>Save on Site</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleSaveToPhone}
                          className={`px-3.5 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px] whitespace-nowrap ${
                            isOldUi
                              ? 'no-liquid rounded-xl bg-blue-600 hover:bg-blue-500 border border-blue-500 text-white transition-colors'
                              : 'liquid-btn rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white shadow-md'
                          }`}
                        >
                          <Download className="w-4 h-4 shrink-0" />
                          <span>Save to Phone</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleShareOrCopyNote}
                          className={`px-3.5 py-2.5 border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px] whitespace-nowrap ${
                            isOldUi
                              ? 'no-liquid rounded-xl bg-[#0D1626] border-blue-900/70 text-slate-200 hover:border-blue-500 transition-colors'
                              : 'liquid-btn rounded-full shadow-sm bg-white/95 dark:bg-slate-800 border-slate-300 dark:border-white/20 text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          <Share2 className={`w-4 h-4 shrink-0 ${isOldUi ? 'text-blue-400' : 'text-sky-600 dark:text-sky-400'}`} />
                          <span>Share</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleExportAllToPhone}
                          className={`px-3.5 py-2.5 border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px] whitespace-nowrap ${
                            isOldUi
                              ? 'no-liquid rounded-xl bg-[#0D1626] border-blue-900/70 text-slate-200 hover:border-blue-500 transition-colors'
                              : 'liquid-btn rounded-full shadow-sm bg-white/95 dark:bg-slate-800 border-slate-300 dark:border-white/20 text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          <FileText className={`w-4 h-4 shrink-0 ${isOldUi ? 'text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`} />
                          <span>Export All</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => fileImportRef.current?.click()}
                          className={`col-span-2 sm:col-span-1 px-3.5 py-2.5 border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px] whitespace-nowrap ${
                            isOldUi
                              ? 'no-liquid rounded-xl bg-[#0D1626] border-blue-900/70 text-slate-200 hover:border-emerald-500 transition-colors'
                              : 'liquid-btn rounded-full shadow-sm bg-white/95 dark:bg-slate-800 border-slate-300 dark:border-white/20 text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          <Upload className={`w-4 h-4 shrink-0 ${isOldUi ? 'text-emerald-400' : 'text-emerald-600 dark:text-emerald-400'}`} />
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
          </div>
        )}
    </>,
    document.body
  );
};
