import React, { useState, useRef, useEffect } from 'react';
import { useStudy } from '../context/StudyContext';
import {
  Volume2,
  VolumeX,
  Moon,
  Sun,
  Shield,
  Send,
  ArrowLeft,
  GraduationCap,
  Headphones,
  Settings,
  X,
  RefreshCw,
  Sparkles
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface HeaderProps {
  activeNavTab: 'explore' | 'support';
  setActiveNavTab: (tab: 'explore' | 'support') => void;
  onOpenAdminPinModal: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeNavTab,
  setActiveNavTab,
  onOpenAdminPinModal
}) => {
  const {
    selectedSubjectId,
    setSelectedSubjectId,
    setSelectedSubFolderId,
    isAdmin,
    soundEnabled,
    setSoundEnabled,
    hapticsEnabled,
    theme,
    setTheme,
    showToast
  } = useStudy();

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const isAmoled = theme === 'amoled' || theme === 'dark';

  const toggleTheme = () => {
    const next = isAmoled ? 'light' : 'amoled';
    setTheme(next);
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    showToast(next === 'amoled' ? 'Switched to AMOLED Dark Mode' : 'Switched to Light Mode', 'theme');
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) playSound('success', true);
    triggerHaptic('light', hapticsEnabled);
    showToast(next ? 'Sound Effects Enabled' : 'Sound Effects Muted', 'info');
  };

  const handleBackToBatches = () => {
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Nav Switcher Component with yellow/amber glow for Class 10th and emerald green glow for Support
  const NavSwitcher = ({ isMobile = false }: { isMobile?: boolean }) => (
    <nav
      style={{
        transition: 'border-color 0.65s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.65s cubic-bezier(0.22, 1, 0.36, 1)'
      }}
      className={`relative grid grid-cols-2 p-1 rounded-2xl bg-slate-950/95 border text-xs font-bold shrink-0 select-none shadow-md ${
        isMobile ? 'w-full max-w-[340px] mx-auto' : 'w-[230px] lg:w-[260px]'
      } ${
        activeNavTab === 'explore'
          ? 'border-yellow-400/60 shadow-[0_0_18px_rgba(250,204,21,0.3)]'
          : 'border-emerald-400/60 shadow-[0_0_18px_rgba(52,211,153,0.3)]'
      }`}
    >
      {/* Dynamic Animated Sliding Background with Slow Smooth Transition */}
      <div
        style={{
          transform: activeNavTab === 'explore' ? 'translate3d(0, 0, 0)' : 'translate3d(100%, 0, 0)',
          transition: 'transform 0.65s cubic-bezier(0.22, 1, 0.36, 1), background 0.65s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.65s cubic-bezier(0.22, 1, 0.36, 1)'
        }}
        className={`absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-xl z-0 will-change-transform ${
          activeNavTab === 'explore'
            ? 'bg-gradient-to-r from-amber-400 via-yellow-400 to-yellow-500 shadow-[0_0_22px_rgba(250,204,21,0.9)]'
            : 'bg-gradient-to-r from-emerald-400 via-green-400 to-emerald-500 shadow-[0_0_22px_rgba(52,211,153,0.9)]'
        }`}
      />

      {/* Class 10th Button */}
      <button
        type="button"
        onClick={() => {
          setSelectedSubjectId(null);
          setSelectedSubFolderId(null);
          setActiveNavTab('explore');
          playSound('click', soundEnabled);
          triggerHaptic('light', hapticsEnabled);
        }}
        className={`relative z-10 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl transition-colors duration-200 cursor-pointer w-full text-center ${
          activeNavTab === 'explore'
            ? 'text-slate-950 font-black'
            : 'text-slate-300 hover:text-white font-bold'
        }`}
      >
        <GraduationCap
          className={`w-3.5 h-3.5 shrink-0 transition-colors duration-200 ${
            activeNavTab === 'explore' ? 'text-slate-950' : 'text-amber-400'
          }`}
        />
        <span className="whitespace-nowrap text-[11px] sm:text-xs">Class 10th</span>
      </button>

      {/* Support Button */}
      <button
        type="button"
        onClick={() => {
          setSelectedSubjectId(null);
          setSelectedSubFolderId(null);
          setActiveNavTab('support');
          playSound('click', soundEnabled);
          triggerHaptic('light', hapticsEnabled);
        }}
        className={`relative z-10 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl transition-colors duration-200 cursor-pointer w-full text-center ${
          activeNavTab === 'support'
            ? 'text-slate-950 font-black'
            : 'text-slate-300 hover:text-white font-bold'
        }`}
      >
        <Headphones
          className={`w-3.5 h-3.5 shrink-0 transition-colors duration-200 ${
            activeNavTab === 'support' ? 'text-slate-950' : 'text-emerald-400'
          }`}
        />
        <span className="whitespace-nowrap text-[11px] sm:text-xs">Support</span>
      </button>
    </nav>
  );

  return (
    <>
      {isMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px]"
          onClick={() => setIsMenuOpen(false)}
        />
      )}

      {/* Top Header with Dynamic Color Shift: Amber for Explore, Emerald for Support */}
      <header
        className={`sticky top-0 z-50 w-full border-b backdrop-blur-md pt-[max(0.4rem,env(safe-area-inset-top))] pb-2 shadow-xs select-none transition-colors duration-300 ${
          activeNavTab === 'explore'
            ? 'border-yellow-500/20 bg-white/95 dark:bg-[#050811]/95 shadow-[0_4px_20px_rgba(250,204,21,0.06)]'
            : 'border-emerald-500/20 bg-white/95 dark:bg-[#050811]/95 shadow-[0_4px_20px_rgba(52,211,153,0.06)]'
        }`}
      >
        {/* Dynamic Top Edge Ambient Glow Beam */}
        <div
          className={`h-[1px] w-full transition-all duration-300 ${
            activeNavTab === 'explore'
              ? 'bg-gradient-to-r from-transparent via-amber-400/80 to-transparent'
              : 'bg-gradient-to-r from-transparent via-emerald-400/80 to-transparent'
          }`}
        />

        <div className="mx-auto max-w-7xl px-3 sm:px-6 pt-1">
          {/* MOBILE HEADER: 2 Non-Overlapping Rows */}
          <div className="flex md:hidden flex-col gap-2">
            {/* Mobile Row 1: Logo & Actions */}
            <div className="flex items-center justify-between gap-1.5 min-w-0 w-full">
              {/* Left Logo / Back */}
              <div className="flex items-center gap-1.5 shrink-0 min-w-0">
                {selectedSubjectId && (
                  <button
                    onClick={handleBackToBatches}
                    className="flex items-center justify-center h-8 w-8 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 transition active:scale-95 shadow-2xs cursor-pointer shrink-0"
                    title="Back to All Subjects"
                  >
                    <ArrowLeft className="w-4 h-4 text-cyan-400" />
                  </button>
                )}

                <div
                  onClick={() => {
                    handleBackToBatches();
                    setActiveNavTab('explore');
                  }}
                  className="flex items-center gap-1.5 cursor-pointer group shrink-0"
                >
                  <div className="relative flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-tr from-blue-600 via-sky-500 to-indigo-600 p-0.5 shadow-sm shrink-0 overflow-hidden">
                    <div className="absolute inset-0 rounded-[12px] p-[2px] bg-gradient-to-tr from-amber-400 via-emerald-400 via-cyan-400 to-rose-500 animate-spin opacity-90 pointer-events-none" style={{ animationDuration: '4s' }} />
                    <img
                      src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                      alt="Study Alpha Logo"
                      loading="eager"
                      decoding="async"
                      className="relative z-10 h-full w-full object-cover rounded-[10px]"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs font-black tracking-tight text-slate-900 dark:text-white font-sans uppercase">
                      <span className="hidden min-[360px]:inline">STUDY </span>ALPHA
                    </span>
                    <span className="text-yellow-400 font-black text-[10px] drop-shadow-[0_0_8px_rgba(250,204,21,0.7)] uppercase tracking-wider">
                      PRO
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Action Icons: Strictly Spaced */}
              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                {/* Telegram Channel Button */}
                <a
                  href="https://t.me/Studyalphapro"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center h-8 w-8 sm:w-auto sm:px-2 rounded-xl border border-sky-300 dark:border-sky-800/80 bg-sky-50/90 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 shadow-2xs active:scale-95 transition shrink-0"
                  title="Join Telegram Channel"
                >
                  <Send className="w-3.5 h-3.5 text-sky-500" />
                  <span className="hidden sm:inline text-[10px] font-black">Telegram</span>
                </a>

                {/* Live Access Status Badge */}
                <div
                  className="hidden min-[380px]:flex items-center gap-1 rounded-xl border border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/90 dark:bg-emerald-950/60 px-1.5 py-1 text-[10px] font-black text-emerald-700 dark:text-emerald-300 shadow-2xs shrink-0"
                  title="Free Student Pass Active"
                >
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  <span className="hidden min-[420px]:inline">Access</span>
                </div>

                {/* High-Visibility Admin Button for Small Hand Devices */}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light', hapticsEnabled);
                    onOpenAdminPinModal();
                  }}
                  className={`flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-xl border font-black text-xs shadow-md transition-all active:scale-95 shrink-0 cursor-pointer ${
                    isAdmin
                      ? 'border-amber-400 bg-amber-500/30 text-amber-200 ring-1 ring-amber-400/50 shadow-amber-500/20'
                      : 'border-yellow-400/80 bg-gradient-to-r from-amber-500/30 via-yellow-500/20 to-amber-600/30 text-yellow-300 hover:text-white shadow-[0_0_12px_rgba(250,204,21,0.25)]'
                  }`}
                  title="Open Admin Control Portal"
                >
                  <Shield className="w-3.5 h-3.5 text-yellow-400 shrink-0" />
                  <span className="tracking-wide">Admin</span>
                </button>

                {/* Settings / Account Menu Trigger */}
                <div ref={menuRef} className="relative z-50">
                  <button
                    type="button"
                    onClick={() => setIsMenuOpen(!isMenuOpen)}
                    className="flex items-center justify-center h-8 w-8 rounded-xl border border-slate-200 dark:border-white/20 bg-white dark:bg-slate-900 p-0.5 shadow-2xs cursor-pointer active:scale-95 transition hover:ring-2 hover:ring-cyan-400/50 shrink-0"
                    title="Account & Settings"
                  >
                    <img
                      src="/thunder-logo.svg"
                      alt="Thunder Logo"
                      loading="eager"
                      decoding="async"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = "/thunder-logo.svg";
                      }}
                      className="h-full w-full rounded-lg object-cover"
                    />
                  </button>

                  {/* Dropdown Menu */}
                  {isMenuOpen && (
                    <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-950 p-2 shadow-2xl backdrop-blur-xl z-50 animate-fadeIn space-y-1">
                      <div className="px-3 py-2 border-b border-slate-100 dark:border-white/10">
                        <p className="text-xs font-black text-slate-900 dark:text-white">Student Account</p>
                        <p className="text-[10px] font-mono text-emerald-400 font-bold flex items-center gap-1 mt-0.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block" />
                          <span>{isAdmin ? 'Admin' : 'Active'}</span>
                        </p>
                      </div>

                      <button
                        onClick={() => {
                          toggleSound();
                          setIsMenuOpen(false);
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-left hover:bg-slate-100 dark:hover:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          {soundEnabled ? (
                            <Volume2 className="w-4 h-4 text-cyan-400" />
                          ) : (
                            <VolumeX className="w-4 h-4 text-slate-400" />
                          )}
                          <span>Sound Effects</span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400">
                          {soundEnabled ? 'ON' : 'OFF'}
                        </span>
                      </button>

                      <button
                        onClick={() => {
                          onOpenAdminPinModal();
                          setIsMenuOpen(false);
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-left hover:bg-cyan-50 dark:hover:bg-cyan-950/50 text-xs font-bold text-cyan-600 dark:text-cyan-400 transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <Shield className="w-4 h-4 text-cyan-400" />
                          <span>Admin Console</span>
                        </div>
                        <span className="text-[10px] bg-cyan-500/20 px-1.5 py-0.5 rounded font-mono font-bold">
                          PIN
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Mobile Row 2: Full-Width Center Sliding Nav Switcher */}
            <div className="w-full pt-0.5">
              <NavSwitcher isMobile={true} />
            </div>
          </div>

          {/* DESKTOP HEADER */}
          <div className="hidden md:flex items-center justify-between gap-3">
            {/* Left Desktop: Logo & Back Button */}
            <div className="flex items-center gap-3 shrink-0">
              {selectedSubjectId && (
                <button
                  onClick={handleBackToBatches}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition active:scale-95 shadow-2xs cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 text-cyan-400" />
                  <span>All Subjects</span>
                </button>
              )}

              <div
                onClick={() => {
                  handleBackToBatches();
                  setActiveNavTab('explore');
                }}
                className="flex items-center gap-2 cursor-pointer group shrink-0"
              >
                <div className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-tr from-blue-600 via-sky-500 to-indigo-600 p-0.5 shadow-sm shrink-0 overflow-hidden">
                  <div className="absolute inset-0 rounded-[12px] p-[2px] bg-gradient-to-tr from-amber-400 via-emerald-400 via-cyan-400 to-rose-500 animate-spin opacity-90 pointer-events-none" style={{ animationDuration: '4s' }} />
                  <img
                    src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                    alt="Study Alpha Logo"
                    loading="eager"
                    decoding="async"
                    className="relative z-10 h-full w-full object-cover rounded-[10px]"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-base lg:text-lg font-black tracking-tight text-slate-900 dark:text-white font-sans uppercase">
                    STUDY ALPHA
                  </span>
                  <span className="text-yellow-400 font-black text-xs sm:text-sm drop-shadow-[0_0_8px_rgba(250,204,21,0.7)] uppercase tracking-wider">
                    PRO
                  </span>
                </div>
              </div>
            </div>

            {/* Center Desktop: Navigation Switcher with Glowing Shift */}
            <div className="shrink-0">
              <NavSwitcher isMobile={false} />
            </div>

            {/* Right Desktop: Quick Actions */}
            <div className="flex items-center gap-2 shrink-0">
              <a
                href="https://t.me/Studyalphapro"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/80 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/60 px-3 py-1.5 text-xs font-bold text-sky-700 dark:text-sky-300 transition active:scale-95 shadow-2xs"
              >
                <Send className="w-3.5 h-3.5 text-sky-500" />
                <span>Telegram</span>
              </a>

              <button
                type="button"
                onClick={toggleSound}
                className="flex items-center justify-center h-8 w-8 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-slate-300 shadow-2xs active:scale-95 transition shrink-0 cursor-pointer"
                title={soundEnabled ? 'Mute Sounds' : 'Enable Sounds'}
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-500" />
                )}
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                className="flex items-center justify-center h-8 w-8 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-slate-300 shadow-2xs active:scale-95 transition shrink-0 cursor-pointer"
                title={isAmoled ? 'Light Mode' : 'AMOLED Dark Mode'}
              >
                {isAmoled ? (
                  <Moon className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                )}
              </button>

              <button
                type="button"
                onClick={onOpenAdminPinModal}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-black shadow-2xs active:scale-95 transition shrink-0 cursor-pointer ${
                  isAdmin
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-300'
                    : 'border-yellow-400/60 bg-yellow-500/10 text-yellow-300 hover:bg-yellow-500/20 hover:border-yellow-400'
                }`}
              >
                <Shield className="w-3.5 h-3.5 text-yellow-400" />
                <span>Admin</span>
              </button>
            </div>
          </div>
        </div>
      </header>
    </>
  );
};
