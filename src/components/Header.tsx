import React from 'react';
import { motion } from 'framer-motion';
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
  Radio,
  Bell,
  BellRing,
  LogOut,
  LogIn
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { getNotificationPermissionStatus } from '../utils/liveClassroomService';

interface HeaderProps {
  activeNavTab: 'explore' | 'live' | 'support';
  setActiveNavTab: (tab: 'explore' | 'live' | 'support') => void;
  onOpenAdminPinModal: () => void;
}

const NAV_ITEMS: Array<{
  id: 'explore' | 'live' | 'support';
  label: string;
  varomGrad: string;
  oldGrad: string;
  iconColor: string;
}> = [
  {
    id: 'explore',
    label: 'Class 10th',
    varomGrad: 'from-sky-500 to-cyan-500 shadow-[0_6px_18px_rgba(14,165,233,0.32)]',
    oldGrad: 'from-amber-500 to-orange-500 shadow-[0_6px_18px_rgba(245,158,11,0.36)]',
    iconColor: 'text-sky-600 dark:text-sky-400'
  },
  {
    id: 'live',
    label: 'Live',
    varomGrad: 'from-emerald-500 to-teal-500 shadow-[0_6px_18px_rgba(16,185,129,0.32)]',
    oldGrad: 'from-emerald-500 to-teal-500 shadow-[0_6px_18px_rgba(16,185,129,0.32)]',
    iconColor: 'text-emerald-600 dark:text-emerald-400'
  },
  {
    id: 'support',
    label: 'Support',
    varomGrad: 'from-amber-500 to-orange-500 shadow-[0_6px_18px_rgba(245,158,11,0.32)]',
    oldGrad: 'from-sky-500 to-cyan-500 shadow-[0_6px_18px_rgba(14,165,233,0.32)]',
    iconColor: 'text-amber-600 dark:text-amber-400'
  }
];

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
    showToast,
    uiMode,
    authUser,
    signOutUser,
    openSignInGate
  } = useStudy();

  const isOldUi = uiMode === 'old';
  const isDark = isOldUi || theme === 'dark' || theme === 'amoled';

  const toggleTheme = () => {
    if (isOldUi) return;
    const next = isDark ? 'light' : 'dark';
    setTheme(next);
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    showToast(next === 'dark' ? 'Obsidian Dark Mode' : 'Porcelain Light Mode', 'theme');
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) playSound('success', true);
    triggerHaptic('light', hapticsEnabled);
    showToast(next ? 'Sound Effects On' : 'Sound Effects Muted', 'info');
  };

  const handleBackToBatches = () => {
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  const handleSignOut = () => {
    triggerHaptic('light', hapticsEnabled);
    signOutUser();
  };

  const renderIcon = (id: 'explore' | 'live' | 'support', isActive: boolean, defaultColor: string) => {
    const cls = `w-3.5 h-3.5 shrink-0 transition-colors ${
      isActive ? (isOldUi && id === 'explore' ? 'text-slate-950' : 'text-white') : defaultColor
    }`;
    if (id === 'explore') return <GraduationCap className={cls} />;
    if (id === 'live') return <Radio className={cls} />;
    return <Headphones className={cls} />;
  };

  const NavDropletPill = ({ layoutGroup, compact = false }: { layoutGroup: string; compact?: boolean }) => (
    <nav
      className={`relative grid grid-cols-3 p-1 rounded-full select-none ${
        isOldUi
          ? 'bg-[#0b1222] border border-amber-500/35'
          : 'bg-black/[0.045] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08]'
      } ${compact ? 'w-full max-w-[380px] mx-auto' : 'w-[285px] lg:w-[320px]'}`}
    >
      {NAV_ITEMS.map((item) => {
        const isActive = activeNavTab === item.id;
        const grad = isOldUi ? item.oldGrad : item.varomGrad;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setSelectedSubjectId(null);
              setSelectedSubFolderId(null);
              setActiveNavTab(item.id);
              playSound('click', soundEnabled);
              triggerHaptic('light', hapticsEnabled);
            }}
            className={`nav-segment-btn relative z-10 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              isActive
                ? isOldUi && item.id === 'explore'
                  ? 'text-slate-950 font-bold'
                  : 'text-white font-semibold'
                : isOldUi
                ? 'text-slate-300 hover:text-white font-medium'
                : 'text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white font-medium'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={layoutGroup}
                transition={{ type: 'spring', stiffness: 460, damping: 30, mass: 0.85 }}
                className={`absolute inset-0 rounded-full bg-gradient-to-r ${grad} -z-10`}
              />
            )}
            {renderIcon(item.id, isActive, item.iconColor)}
            <span className="text-[11px] sm:text-xs">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );

  const notifGranted = getNotificationPermissionStatus() === 'granted';
  const userFirstName =
    authUser?.displayName?.split(' ')[0] || authUser?.email?.split('@')[0] || 'Student';
  const userInitial = userFirstName.charAt(0).toUpperCase();

  return (
    <header
      className={
        isOldUi
          ? 'sticky top-0 z-50 w-full bg-[#060a14]/95 backdrop-blur-md border-b border-white/10 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 px-3 sm:px-6 select-none'
          : 'sticky top-0 z-50 w-full pt-[max(0.65rem,env(safe-area-inset-top))] pb-2 px-3 sm:px-6 select-none pointer-events-none'
      }
    >
      <div className={isOldUi ? 'mx-auto max-w-7xl' : 'mx-auto max-w-7xl pointer-events-auto'}>
        {/* Navigation Shell: Classic Sticky Bar (Old UI dark) vs Global Floating Island Dock (Varom UI beta) */}
        <div
          className={
            isOldUi
              ? 'px-1 py-1'
              : 'liquid-acrylic-dock rounded-[26px] md:rounded-full px-3 sm:px-5 py-2 transition-colors duration-300'
          }
        >
          {/* Desktop Single-Row */}
          <div className="hidden md:flex items-center justify-between gap-4">
            {/* Zone 1: Brand / Back Navigation */}
            <div className="flex items-center gap-2.5 shrink-0">
              {selectedSubjectId && (
                <button
                  type="button"
                  onClick={handleBackToBatches}
                  className={`flex items-center justify-center h-8 w-8 rounded-full border cursor-pointer ${
                    isOldUi
                      ? 'bg-slate-900 border-white/15 text-slate-100'
                      : 'bg-black/[0.05] dark:bg-white/[0.08] border-black/[0.08] dark:border-white/[0.12] text-[#14171F] dark:text-[#F2F4F8]'
                  }`}
                  title="All Subjects"
                >
                  <ArrowLeft className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  handleBackToBatches();
                  setActiveNavTab('explore');
                }}
                className={`nav-segment-btn text-base lg:text-lg font-bold tracking-tight whitespace-nowrap shrink-0 cursor-pointer ${
                  isOldUi ? 'text-white' : 'text-[#14171F] dark:text-[#F2F4F8]'
                }`}
              >
                <span className={isOldUi ? 'text-sky-400' : ''}>Study Alpha</span>{' '}
                <span className={isOldUi ? 'text-amber-400' : 'text-sky-600 dark:text-sky-400'}>
                  pro
                </span>
              </button>
            </div>

            {/* Zone 2: Nav Tabs */}
            <NavDropletPill layoutGroup="desktop-island-droplet" />

            {/* Zone 3: Quick Actions & Google Account */}
            <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
              {!isOldUi && (
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex items-center justify-center h-8 w-8 rounded-full bg-black/[0.045] dark:bg-white/[0.08] border border-black/[0.08] dark:border-white/[0.12] text-[#14171F] dark:text-[#F2F4F8] cursor-pointer"
                  title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                >
                  {isDark ? (
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-slate-700" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={toggleSound}
                className={`flex items-center justify-center h-8 w-8 rounded-full border cursor-pointer ${
                  isOldUi
                    ? 'bg-slate-900 border-white/15 text-slate-200'
                    : 'bg-black/[0.045] dark:bg-white/[0.08] border-black/[0.08] dark:border-white/[0.12] text-[#14171F] dark:text-[#F2F4F8]'
                }`}
                title={soundEnabled ? 'Mute Sounds' : 'Enable Sounds'}
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-[#5A6275] dark:text-[#9AA3B8]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light', hapticsEnabled);
                  window.dispatchEvent(new CustomEvent('open-notification-prompt'));
                }}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  notifGranted
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                }`}
                title="Live Class Alerts"
              >
                {notifGranted ? (
                  <Bell className="w-3.5 h-3.5" />
                ) : (
                  <BellRing className="w-3.5 h-3.5" />
                )}
                <span className="hidden lg:inline">{notifGranted ? 'Alerts On' : 'Alerts'}</span>
              </button>

              <a
                href="https://t.me/Studyalphapro"
                target="_blank"
                rel="noopener noreferrer"
                className="liquid-btn flex items-center gap-1.5 rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 whitespace-nowrap shrink-0"
                title="Telegram"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Telegram</span>
              </a>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light', hapticsEnabled);
                  onOpenAdminPinModal();
                }}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  isAdmin
                    ? 'border-amber-500/45 bg-amber-500/18 text-amber-700 dark:text-amber-300'
                    : isOldUi
                    ? 'border-amber-500/45 bg-amber-500/15 text-amber-300'
                    : 'border-black/[0.1] dark:border-white/[0.15] bg-white/80 dark:bg-white/[0.08] text-[#14171F] dark:text-[#F2F4F8]'
                }`}
              >
                <Shield className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Admin</span>
              </button>

              {authUser ? (
                <div
                  className={`flex items-center gap-1.5 rounded-full border pl-1 pr-2 py-1 text-xs shrink-0 ${
                    isOldUi
                      ? 'border-white/15 bg-slate-900 text-slate-100'
                      : 'border-black/[0.08] dark:border-white/[0.12] bg-black/[0.04] dark:bg-white/[0.07] text-[#14171F] dark:text-[#F2F4F8]'
                  }`}
                >
                  {authUser.photoURL ? (
                    <img
                      src={authUser.photoURL}
                      alt={userFirstName}
                      className="h-6 w-6 rounded-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-500 text-white text-[11px] font-bold">
                      {userInitial}
                    </span>
                  )}
                  <span className="hidden xl:inline max-w-[84px] truncate font-semibold text-[11px]">
                    {userFirstName}
                  </span>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="flex items-center justify-center h-6 w-6 rounded-full text-[#5A6275] dark:text-slate-300 hover:text-rose-500 cursor-pointer"
                    title="Sign out"
                    aria-label="Sign out"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={openSignInGate}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    isOldUi
                      ? 'border-sky-500/45 bg-sky-500/15 text-sky-300'
                      : 'border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                  }`}
                  title="Sign in with Google"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
              )}
            </div>
          </div>

          {/* Mobile Compact Navigation Bar */}
          <div className="flex md:hidden flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0 shrink-0">
                {selectedSubjectId && (
                  <button
                    type="button"
                    onClick={handleBackToBatches}
                    className={`flex items-center justify-center h-8 w-8 rounded-full border shrink-0 cursor-pointer ${
                      isOldUi
                        ? 'bg-slate-900 border-white/15'
                        : 'bg-black/[0.05] dark:bg-white/[0.08] border-black/[0.08] dark:border-white/[0.12]'
                    }`}
                    title="All Subjects"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    handleBackToBatches();
                    setActiveNavTab('explore');
                  }}
                  className={`nav-segment-btn text-sm font-bold tracking-tight whitespace-nowrap cursor-pointer ${
                    isOldUi ? 'text-white' : 'text-[#14171F] dark:text-[#F2F4F8]'
                  }`}
                >
                  <span className={isOldUi ? 'text-sky-400' : ''}>Study Alpha</span>{' '}
                  <span className={isOldUi ? 'text-amber-400' : 'text-sky-600 dark:text-sky-400'}>
                    pro
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {!isOldUi && (
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="flex items-center justify-center h-8 w-8 rounded-full bg-black/[0.05] dark:bg-white/[0.08] border border-black/[0.08] dark:border-white/[0.12] cursor-pointer"
                    title={isDark ? 'Light Mode' : 'Dark Mode'}
                  >
                    {isDark ? (
                      <Sun className="w-3.5 h-3.5 text-amber-400" />
                    ) : (
                      <Moon className="w-3.5 h-3.5 text-slate-700" />
                    )}
                  </button>
                )}

                <a
                  href="https://t.me/Studyalphapro"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="liquid-btn flex items-center justify-center h-8 w-8 rounded-full border border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                  title="Telegram"
                >
                  <Send className="w-3.5 h-3.5" />
                </a>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light', hapticsEnabled);
                    window.dispatchEvent(new CustomEvent('open-notification-prompt'));
                  }}
                  className={`flex items-center justify-center h-8 w-8 rounded-full border cursor-pointer ${
                    notifGranted
                      ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      : 'border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                  }`}
                  title="Live Class Alerts"
                >
                  {notifGranted ? <Bell className="w-3.5 h-3.5" /> : <BellRing className="w-3.5 h-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light', hapticsEnabled);
                    onOpenAdminPinModal();
                  }}
                  className={`flex items-center gap-1 h-8 px-2.5 rounded-full border text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    isOldUi
                      ? 'border-amber-500/45 bg-amber-500/15 text-amber-300'
                      : 'border-black/[0.1] dark:border-white/[0.15] bg-white/80 dark:bg-white/[0.08] text-[#14171F] dark:text-[#F2F4F8]'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Admin</span>
                </button>

                {authUser ? (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className={`flex items-center justify-center h-8 w-8 rounded-full border cursor-pointer ${
                      isOldUi
                        ? 'border-white/15 bg-slate-900 text-slate-300 hover:text-rose-400'
                        : 'border-black/[0.08] dark:border-white/[0.12] bg-black/[0.05] dark:bg-white/[0.08] text-[#5A6275] dark:text-slate-300 hover:text-rose-500'
                    }`}
                    title={`Sign out (${userFirstName})`}
                    aria-label="Sign out"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={openSignInGate}
                    className={`flex items-center gap-1 h-8 px-2.5 rounded-full border text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      isOldUi
                        ? 'border-sky-500/45 bg-sky-500/15 text-sky-300'
                        : 'border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                    }`}
                    title="Sign in with Google"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Sign In</span>
                  </button>
                )}
              </div>
            </div>

            <NavDropletPill layoutGroup="mobile-island-droplet" compact />
          </div>
        </div>
      </div>
    </header>
  );
};
