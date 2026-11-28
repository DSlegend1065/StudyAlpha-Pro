import React from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import {
  Volume2,
  VolumeX,
  Shield,
  Send,
  ArrowLeft,
  GraduationCap,
  Headphones,
  Radio,
  Bell,
  BellRing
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
    showToast,
    uiMode
  } = useStudy();

  const isOldUi = uiMode === 'old';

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
      className={`liquid-acrylic-bar relative grid grid-cols-3 p-1 rounded-full select-none ${
        isOldUi
          ? 'bg-[#0b1222] border border-amber-500/35'
          : 'bg-white/75 border border-white/85 shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.95),0_4px_14px_-4px_rgba(14,165,233,0.18)]'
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
            className={`nav-segment-btn relative z-10 flex items-center justify-center gap-1 xs:gap-1.5 py-1.5 px-1.5 xs:px-2.5 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              isActive
                ? isOldUi && item.id === 'explore'
                  ? 'text-slate-950 font-bold'
                  : 'text-white font-semibold'
                : isOldUi
                ? 'text-slate-300 hover:text-white font-medium'
                : 'text-[#5F6368] hover:text-[#1F1F1F] font-semibold'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={layoutGroup}
                transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.8 }}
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

  if (isOldUi) {
    return (
      <header className="sticky top-0 z-50 w-full bg-[#020504]/85 backdrop-blur-md border-b border-zinc-800/80 pt-[max(0.6rem,env(safe-area-inset-top))] pb-2.5 px-3 sm:px-6 select-none font-sans">
        <div className="mx-auto max-w-7xl space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            {/* Brand + Back */}
            <div className="flex items-center gap-2 min-w-0">
              {selectedSubjectId && (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.94 }}
                  onClick={handleBackToBatches}
                  className="no-liquid flex items-center justify-center h-8 w-8 rounded-full bg-zinc-900 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500 hover:text-black transition-all duration-200 cursor-pointer shrink-0 shadow-[0_0_14px_rgba(16,185,129,0.16)]"
                  title="All Subjects"
                  aria-label="Back to All Subjects"
                >
                  <ArrowLeft className="w-4 h-4" />
                </motion.button>
              )}

              <button
                type="button"
                onClick={() => {
                  handleBackToBatches();
                  setActiveNavTab('explore');
                }}
                className="no-liquid text-xs min-[400px]:text-sm sm:text-lg font-black tracking-tighter uppercase cursor-pointer text-left truncate"
              >
                <span className="text-transparent bg-clip-text bg-gradient-to-b from-white to-zinc-400">
                  Study Alpha
                </span>{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-br from-emerald-300 to-emerald-500 drop-shadow-[0_0_16px_rgba(16,185,129,0.5)]">
                  pro
                </span>
              </button>
            </div>

            {/* Desktop Center Nav — StudyPanda Animated Pill Tabs */}
            <nav className="hidden md:grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#111111] border border-zinc-800/80 w-[300px] lg:w-[316px] shadow-inner">
              {NAV_ITEMS.map((item) => {
                const isActive = activeNavTab === item.id;
                const iconCls = `w-3.5 h-3.5 shrink-0 transition-colors ${
                  isActive ? 'text-emerald-400' : 'text-zinc-500 group-hover:text-zinc-300'
                }`;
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
                    className={`group no-liquid relative z-10 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-[12px] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="old-ui-desktop-nav-tab"
                        transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.8 }}
                        className="absolute inset-0 rounded-[12px] bg-zinc-900 border border-zinc-700/80 shadow-[0_0_20px_rgba(0,0,0,0.65)] -z-10"
                      />
                    )}
                    {item.id === 'explore' ? (
                      <GraduationCap className={iconCls} />
                    ) : item.id === 'live' ? (
                      <Radio className={iconCls} />
                    ) : (
                      <Headphones className={iconCls} />
                    )}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Quick Actions — StudyPanda Emerald-Accent Pill Buttons */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleSound}
                aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
                title={soundEnabled ? 'Mute Sound' : 'Enable Sound'}
                className="no-liquid hidden min-[410px]:flex items-center justify-center h-8 w-8 rounded-full bg-zinc-900 border border-zinc-800 hover:border-emerald-500/40 text-zinc-400 hover:text-emerald-400 active:scale-95 transition-all duration-200 cursor-pointer"
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-zinc-500" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('open-notification-prompt'));
                }}
                aria-label="Live Class Alerts"
                title="Live Class Alerts"
                className={`no-liquid flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-full border text-[11px] font-bold uppercase tracking-wider active:scale-95 transition-all duration-200 cursor-pointer ${
                  notifGranted
                    ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.18)]'
                    : 'bg-zinc-900 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500 hover:text-black shadow-[0_0_15px_rgba(16,185,129,0.12)]'
                }`}
              >
                {notifGranted ? <Bell className="w-3.5 h-3.5" /> : <BellRing className="w-3.5 h-3.5" />}
                <span className="hidden lg:inline">{notifGranted ? 'Alerts On' : 'Alerts'}</span>
              </button>

              <a
                href="https://t.me/Studyalphapro"
                target="_blank"
                rel="noopener noreferrer"
                title="Telegram"
                className="no-liquid flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-full bg-zinc-900 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500 hover:text-black text-[11px] font-bold uppercase tracking-wider active:scale-95 transition-all duration-200 shadow-[0_0_15px_rgba(16,185,129,0.12)]"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Telegram</span>
              </a>

              <button
                type="button"
                onClick={onOpenAdminPinModal}
                className={`no-liquid flex items-center gap-1.5 h-8 px-3 rounded-full border text-[11px] font-bold uppercase tracking-wider active:scale-95 transition-all duration-200 cursor-pointer ${
                  isAdmin
                    ? 'bg-emerald-500 border-emerald-400 text-black shadow-[0_0_18px_rgba(16,185,129,0.35)]'
                    : 'bg-zinc-900 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500 hover:text-black shadow-[0_0_15px_rgba(16,185,129,0.15)]'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Admin</span>
              </button>
            </div>
          </div>

          {/* Mobile Nav Tabs — StudyPanda Sliding Pill Bar */}
          <nav className="grid md:hidden grid-cols-3 gap-1 p-1 rounded-2xl bg-[#111111] border border-zinc-800/80 shadow-inner">
            {NAV_ITEMS.map((item) => {
              const isActive = activeNavTab === item.id;
              const iconCls = `w-3.5 h-3.5 shrink-0 transition-colors ${
                isActive ? 'text-emerald-400' : 'text-zinc-500'
              }`;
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
                  className={`no-liquid relative z-10 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-[12px] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="old-ui-mobile-nav-tab"
                      transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.8 }}
                      className="absolute inset-0 rounded-[12px] bg-zinc-900 border border-zinc-700/80 shadow-[0_0_18px_rgba(0,0,0,0.65)] -z-10"
                    />
                  )}
                  {item.id === 'explore' ? (
                    <GraduationCap className={iconCls} />
                  ) : item.id === 'live' ? (
                    <Radio className={iconCls} />
                  ) : (
                    <Headphones className={iconCls} />
                  )}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-50 w-full pt-[max(0.65rem,env(safe-area-inset-top))] pb-2 px-3 sm:px-6 select-none pointer-events-none">
      <div className="mx-auto max-w-7xl pointer-events-auto">
        {/* Navigation Shell: Google Material 3 Liquid Glass Bar (Varom UI) */}
        <div className="liquid-acrylic-dock rounded-[26px] md:rounded-full px-3 sm:px-5 py-2 transition-colors duration-200">
          {/* Desktop Single-Row */}
          <div className="hidden md:flex items-center justify-between gap-4">
            {/* Zone 1: Brand / Back Navigation */}
            <div className="flex items-center gap-2.5 shrink-0">
              {selectedSubjectId && (
                <button
                  type="button"
                  onClick={handleBackToBatches}
                  className={`liquid-btn flex items-center justify-center h-8 w-8 rounded-full border cursor-pointer ${
                    isOldUi
                      ? 'bg-slate-900 border-white/15 text-slate-100'
                      : 'bg-[#F8FAFC] border-black/10 text-[#1F1F1F]'
                  }`}
                  title="All Subjects"
                >
                  <ArrowLeft className="w-4 h-4 text-[#1A73E8]" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  handleBackToBatches();
                  setActiveNavTab('explore');
                }}
                className={`nav-segment-btn text-base lg:text-lg font-extrabold tracking-tight whitespace-nowrap shrink-0 cursor-pointer ${
                  isOldUi ? 'text-white' : 'text-[#1F1F1F]'
                }`}
              >
                <span className={isOldUi ? 'text-sky-400' : ''}>Study Alpha</span>{' '}
                <span className={isOldUi ? 'text-amber-400' : 'text-[#1A73E8]'}>
                  pro
                </span>
              </button>
            </div>

            {/* Zone 2: Nav Tabs */}
            <NavDropletPill layoutGroup="desktop-island-droplet" />

            {/* Zone 3: Quick Actions */}
            <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleSound}
                className={`liquid-btn flex items-center justify-center h-8 w-8 rounded-full border cursor-pointer ${
                  isOldUi
                    ? 'bg-slate-900 border-white/15 text-slate-200'
                    : 'bg-white/55 border-white/80 text-[#0F172A]'
                }`}
                title={soundEnabled ? 'Mute Water Drop Sounds' : 'Enable Water Drop Sounds'}
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-sky-600" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-[#5F6368]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light', hapticsEnabled);
                  window.dispatchEvent(new CustomEvent('open-notification-prompt'));
                }}
                className={`liquid-btn flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  notifGranted
                    ? isOldUi
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-800'
                    : isOldUi
                    ? 'border-sky-400/35 bg-sky-500/15 text-sky-300'
                    : 'border-sky-400/40 bg-sky-500/12 text-sky-700'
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
                className={`liquid-btn flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 ${
                  isOldUi
                    ? 'border-sky-400/35 bg-sky-500/15 text-sky-300'
                    : 'border-sky-400/40 bg-sky-500/12 text-sky-700'
                }`}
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
                className={`liquid-btn flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  isAdmin
                    ? isOldUi
                      ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                      : 'border-amber-500/45 bg-amber-500/15 text-amber-800'
                    : isOldUi
                    ? 'border-amber-500/45 bg-amber-500/15 text-amber-300'
                    : 'border-white/80 bg-white/55 text-[#0F172A]'
                }`}
              >
                <Shield className="w-3.5 h-3.5 text-amber-600" />
                <span>Admin</span>
              </button>
            </div>
          </div>

          {/* Mobile Compact Navigation Bar */}
          <div className="flex md:hidden flex-col gap-1.5">
            <div className="flex items-center justify-between gap-1.5 xs:gap-2 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {selectedSubjectId && (
                  <button
                    type="button"
                    onClick={handleBackToBatches}
                    aria-label="Back to All Subjects"
                    className={`liquid-btn flex items-center justify-center h-8 w-8 rounded-full border shrink-0 cursor-pointer ${
                      isOldUi
                        ? 'bg-slate-900 border-white/15'
                        : 'bg-[#F8FAFC] border-black/10'
                    }`}
                    title="All Subjects"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 text-[#1A73E8]" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    handleBackToBatches();
                    setActiveNavTab('explore');
                  }}
                  className={`nav-segment-btn text-[13px] xs:text-sm font-extrabold tracking-tight truncate cursor-pointer text-left ${
                    isOldUi ? 'text-white' : 'text-[#1F1F1F]'
                  }`}
                >
                  <span className={isOldUi ? 'text-sky-400' : ''}>Study Alpha</span>{' '}
                  <span className={isOldUi ? 'text-amber-400' : 'text-[#1A73E8]'}>
                    pro
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-1 xs:gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={toggleSound}
                  aria-label={soundEnabled ? 'Mute Sound Effects' : 'Enable Sound Effects'}
                  className={`liquid-btn hidden min-[370px]:flex items-center justify-center h-8 w-8 rounded-full border cursor-pointer ${
                    isOldUi
                      ? 'bg-slate-900 border-white/15 text-slate-200'
                      : 'bg-white/70 border-black/10 text-[#0F172A]'
                  }`}
                  title={soundEnabled ? 'Mute Water Drop Sounds' : 'Enable Water Drop Sounds'}
                >
                  {soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 text-sky-600" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-[#5F6368]" />
                  )}
                </button>

                <a
                  href="https://t.me/Studyalphapro"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Telegram"
                  className={`liquid-btn flex items-center justify-center h-8 w-8 rounded-full border ${
                    isOldUi
                      ? 'border-sky-400/35 bg-sky-500/15 text-sky-300'
                      : 'border-[#1A73E8]/25 bg-[#E8F0FE] text-[#1A73E8]'
                  }`}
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
                  aria-label="Live Class Alerts"
                  className={`liquid-btn flex items-center justify-center h-8 w-8 rounded-full border cursor-pointer ${
                    notifGranted
                      ? isOldUi
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'border-emerald-500/30 bg-emerald-50 text-emerald-700'
                      : isOldUi
                      ? 'border-sky-400/35 bg-sky-500/15 text-sky-300'
                      : 'border-[#1A73E8]/25 bg-[#E8F0FE] text-[#1A73E8]'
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
                  aria-label="Admin Portal"
                  className={`liquid-btn flex items-center justify-center gap-1 h-8 px-2 xs:px-2.5 rounded-full border text-xs font-bold whitespace-nowrap cursor-pointer ${
                    isOldUi
                      ? 'border-amber-500/45 bg-amber-500/15 text-amber-300'
                      : 'border-black/10 bg-[#F8FAFC] text-[#1F1F1F]'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="hidden min-[340px]:inline">Admin</span>
                </button>
              </div>
            </div>

            <NavDropletPill layoutGroup="mobile-island-droplet" compact />
          </div>
        </div>
      </div>
    </header>
  );
};
