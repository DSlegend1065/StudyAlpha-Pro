import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import {
  Volume2,
  VolumeX,
  Shield,
  ArrowLeft,
  GraduationCap,
  Headphones,
  Radio,
  Bell,
  BellRing,
  BrainCircuit
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { getNotificationPermissionStatus } from '../utils/liveClassroomService';

export type MainNavTab = 'explore' | 'live' | 'support' | 'ai_chat';

interface HeaderProps {
  activeNavTab: MainNavTab;
  setActiveNavTab: (tab: MainNavTab) => void;
  onOpenAdminPinModal: () => void;
}

const TELEGRAM_GROUP_URL = 'https://t.me/+7ZRui0Iw2aRiZDZl';

const TelegramLogoIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M21.94 4.66c.29-1.22-.46-1.7-1.26-1.4L2.69 10.2c-1.22.48-1.2 1.17-.21 1.48l4.6 1.44 10.67-6.73c.5-.31.96-.14.59.2l-8.65 7.81-.33 4.86c.48 0 .69-.22.96-.48l2.31-2.24 4.8 3.55c.88.49 1.52.24 1.74-.82l2.76-13.61z" />
  </svg>
);

const NAV_ITEMS: Array<{
  id: MainNavTab;
  label: string;
  pillBg: string;
  pillShadow: string;
  oldUiPill: string;
  iconColor: string;
}> = [
  {
    id: 'explore',
    label: 'Batches',
    pillBg: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
    pillShadow: '0 6px 16px rgba(26, 115, 232, 0.30)',
    oldUiPill: 'bg-zinc-900 border border-zinc-700/80 shadow-[0_0_20px_rgba(0,0,0,0.65)]',
    iconColor: 'text-sky-600'
  },
  {
    id: 'live',
    label: 'Live',
    pillBg: 'linear-gradient(135deg, #10b981 0%, #16a34a 52%, #059669 100%)',
    pillShadow: '0 6px 18px rgba(16, 185, 129, 0.38)',
    oldUiPill: 'bg-gradient-to-r from-emerald-600 via-green-600 to-emerald-700 border border-emerald-400/50 shadow-[0_6px_18px_rgba(16,185,129,0.42)]',
    iconColor: 'text-emerald-600'
  },
  {
    id: 'support',
    label: 'Support',
    pillBg: 'linear-gradient(135deg, #1e40af 0%, #1e3a8a 55%, #172554 100%)',
    pillShadow: '0 6px 18px rgba(30, 58, 138, 0.44)',
    oldUiPill: 'bg-gradient-to-r from-blue-800 via-blue-900 to-indigo-950 border border-blue-500/45 shadow-[0_6px_18px_rgba(30,58,138,0.5)]',
    iconColor: 'text-blue-700'
  },
  {
    id: 'ai_chat',
    label: 'Yuki',
    pillBg: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 52%, #0ea5e9 100%)',
    pillShadow: '0 6px 18px rgba(99, 102, 241, 0.36)',
    oldUiPill: 'bg-gradient-to-r from-indigo-500 via-violet-500 to-sky-500 border border-indigo-400/45 shadow-[0_6px_18px_rgba(99,102,241,0.4)]',
    iconColor: 'text-indigo-600'
  }
];

interface NavDropletPillProps {
  layoutGroup: string;
  compact?: boolean;
  activeNavTab: MainNavTab;
  onSelectTab: (tab: MainNavTab) => void;
}

const NavDropletPill: React.FC<NavDropletPillProps> = ({
  layoutGroup,
  compact = false,
  activeNavTab,
  onSelectTab
}) => (
  <nav
    aria-label="Primary navigation"
    className={`solid-liquid-glass-dock isolate relative grid grid-cols-4 p-1 rounded-full select-none ${
      compact ? 'w-full max-w-[460px] mx-auto' : 'w-[368px] lg:w-[416px]'
    }`}
  >
    {NAV_ITEMS.map((item) => {
      const isActive = activeNavTab === item.id;
      const iconCls = `w-3.5 h-3.5 shrink-0 transition-colors duration-150 ${
        isActive ? 'text-white' : item.iconColor
      }`;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelectTab(item.id)}
          className={`nav-segment-btn relative z-10 min-w-0 flex items-center justify-center gap-1 xs:gap-1.5 py-1.5 px-1 xs:px-2.5 rounded-full text-xs whitespace-nowrap cursor-pointer transition-colors duration-150 ${
            isActive
              ? 'text-white font-extrabold'
              : 'text-[#475569] hover:text-[#0F172A] font-semibold'
          }`}
        >
          {isActive && (
            <motion.span
              layoutId={layoutGroup}
              layoutDependency={activeNavTab}
              initial={false}
              transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.78 }}
              style={{
                background: item.pillBg,
                boxShadow: item.pillShadow
              }}
              className="absolute inset-0 rounded-full -z-10 pointer-events-none"
            />
          )}
          {item.id === 'explore' ? (
            <GraduationCap className={iconCls} />
          ) : item.id === 'live' ? (
            <Radio className={iconCls} />
          ) : item.id === 'support' ? (
            <Headphones className={iconCls} />
          ) : (
            <BrainCircuit className={iconCls} />
          )}
          <span className="text-[11px] sm:text-xs truncate">{item.label}</span>
        </button>
      );
    })}
  </nav>
);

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

  const isOldUi = false;
  const [notifGranted, setNotifGranted] = useState<boolean>(
    () => getNotificationPermissionStatus() === 'granted'
  );

  useEffect(() => {
    const syncNotif = () => {
      setNotifGranted(getNotificationPermissionStatus() === 'granted');
    };
    window.addEventListener('focus', syncNotif);
    document.addEventListener('visibilitychange', syncNotif);
    window.addEventListener('notification-permission-changed', syncNotif);
    return () => {
      window.removeEventListener('focus', syncNotif);
      document.removeEventListener('visibilitychange', syncNotif);
      window.removeEventListener('notification-permission-changed', syncNotif);
    };
  }, []);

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

  const handleSelectNavTab = (tab: MainNavTab) => {
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    setActiveNavTab(tab);
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  if (isOldUi) {
    return (
      <header className="sticky top-0 z-50 w-full bg-[#020504] border-b border-zinc-800/80 pt-[max(0.6rem,env(safe-area-inset-top))] pb-2.5 px-3 sm:px-6 select-none font-sans">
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

            {/* Desktop Center Nav */}
            <nav className="hidden md:grid isolate relative grid-cols-4 gap-1 p-1 rounded-2xl bg-[#111111] border border-zinc-800/80 w-[372px] lg:w-[408px] shadow-inner">
              {NAV_ITEMS.map((item) => {
                const isActive = activeNavTab === item.id;
                const iconCls = `w-3.5 h-3.5 shrink-0 transition-colors ${
                  isActive
                    ? item.id === 'explore'
                      ? 'text-emerald-400'
                      : 'text-white'
                    : item.id === 'live'
                    ? 'text-emerald-400'
                    : item.id === 'support'
                    ? 'text-blue-400'
                    : 'text-zinc-500 group-hover:text-zinc-300'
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
                    className={`group no-liquid relative z-10 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-[12px] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="old-ui-desktop-nav-tab"
                        initial={false}
                        transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.78 }}
                        className={`absolute inset-0 rounded-[12px] ${item.oldUiPill} -z-10 pointer-events-none`}
                      />
                    )}
                    {item.id === 'explore' ? (
                      <GraduationCap className={iconCls} />
                    ) : item.id === 'live' ? (
                      <Radio className={iconCls} />
                    ) : item.id === 'support' ? (
                      <Headphones className={iconCls} />
                    ) : (
                      <BrainCircuit className={iconCls} />
                    )}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Quick Actions */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <a
                href={TELEGRAM_GROUP_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  triggerHaptic('light', hapticsEnabled);
                }}
                aria-label="Join Telegram Group"
                title="Join Telegram Group"
                className="no-liquid flex items-center justify-center h-8 w-8 rounded-full bg-zinc-900 border border-sky-500/35 text-sky-400 hover:bg-sky-500 hover:text-black active:scale-95 transition-[background-color,border-color,color,transform] duration-150 cursor-pointer shadow-[0_0_12px_rgba(56,189,248,0.14)]"
              >
                <TelegramLogoIcon className="w-3.5 h-3.5 -ml-0.5" />
              </a>

              <button
                type="button"
                onClick={toggleSound}
                aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
                title={soundEnabled ? 'Mute Sound' : 'Enable Sound'}
                className="no-liquid hidden min-[410px]:flex items-center justify-center h-8 w-8 rounded-full bg-zinc-900 border border-zinc-800 hover:border-emerald-500/40 text-zinc-400 hover:text-emerald-400 active:scale-95 transition-[background-color,border-color,color,transform] duration-150 cursor-pointer"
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
                className={`no-liquid flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-full border text-[11px] font-bold uppercase tracking-wider active:scale-95 transition-[background-color,border-color,color,transform] duration-150 cursor-pointer ${
                  notifGranted
                    ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.18)]'
                    : 'bg-zinc-900 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500 hover:text-black shadow-[0_0_15px_rgba(16,185,129,0.12)]'
                }`}
              >
                {notifGranted ? <Bell className="w-3.5 h-3.5" /> : <BellRing className="w-3.5 h-3.5" />}
                <span className="hidden lg:inline">{notifGranted ? 'Alerts On' : 'Alerts'}</span>
              </button>

              <button
                type="button"
                onClick={onOpenAdminPinModal}
                className={`no-liquid flex items-center gap-1.5 h-8 px-3 rounded-full border text-[11px] font-bold uppercase tracking-wider active:scale-95 transition-[background-color,border-color,color,transform] duration-150 cursor-pointer ${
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

          {/* Mobile Nav Tabs */}
          <nav className="grid md:hidden isolate relative grid-cols-4 gap-1 p-1 rounded-2xl bg-[#111111] border border-zinc-800/80 shadow-inner">
            {NAV_ITEMS.map((item) => {
              const isActive = activeNavTab === item.id;
              const iconCls = `w-3.5 h-3.5 shrink-0 transition-colors ${
                isActive
                  ? item.id === 'explore'
                    ? 'text-emerald-400'
                    : 'text-white'
                  : item.id === 'live'
                  ? 'text-emerald-400'
                  : item.id === 'support'
                  ? 'text-blue-400'
                  : 'text-zinc-500'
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
                  className={`no-liquid relative z-10 min-w-0 flex items-center justify-center gap-1 py-1.5 px-1 rounded-[12px] text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="old-ui-mobile-nav-tab"
                      initial={false}
                      transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.78 }}
                      className={`absolute inset-0 rounded-[12px] ${item.oldUiPill} -z-10 pointer-events-none`}
                    />
                  )}
                  {item.id === 'explore' ? (
                    <GraduationCap className={iconCls} />
                  ) : item.id === 'live' ? (
                    <Radio className={iconCls} />
                  ) : item.id === 'support' ? (
                    <Headphones className={iconCls} />
                  ) : (
                    <BrainCircuit className={iconCls} />
                  )}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-50 w-full bg-[#F5F7FA] pt-[max(0.6rem,env(safe-area-inset-top))] pb-2 px-3 sm:px-6 select-none">
      <div className="mx-auto max-w-7xl">
        <div className="rounded-[22px] md:rounded-full px-3 sm:px-5 py-2 bg-white border border-slate-200 shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)]">
          {/* Desktop Single-Row */}
          <div className="hidden md:flex items-center justify-between gap-4">
            {/* Zone 1: Brand / Back Navigation */}
            <div className="flex items-center gap-2.5 shrink-0">
              {selectedSubjectId && (
                <button
                  type="button"
                  onClick={handleBackToBatches}
                  className="liquid-btn flex items-center justify-center h-8 w-8 rounded-full border bg-white border-slate-200 text-[#1A73E8] hover:border-sky-400 cursor-pointer"
                  title="All Subjects"
                  aria-label="Back to All Subjects"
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
                className="text-base lg:text-lg font-extrabold tracking-tight whitespace-nowrap shrink-0 cursor-pointer text-[#14171F]"
              >
                <span>Study Alpha</span>{' '}
                <span className="text-[#1A73E8]">pro</span>
              </button>
            </div>

            {/* Zone 2: Nav Tabs */}
            <NavDropletPill
              layoutGroup="desktop-island-droplet"
              activeNavTab={activeNavTab}
              onSelectTab={handleSelectNavTab}
            />

            {/* Zone 3: Quick Actions */}
            <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
              <a
                href={TELEGRAM_GROUP_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  triggerHaptic('light', hapticsEnabled);
                }}
                aria-label="Join Telegram Group"
                title="Join Telegram Group"
                className="liquid-btn flex items-center justify-center h-8 w-8 rounded-full border bg-[#229ED9]/12 border-[#229ED9]/35 text-[#229ED9] hover:bg-[#229ED9] hover:text-white cursor-pointer"
              >
                <TelegramLogoIcon className="w-3.5 h-3.5 -ml-0.5" />
              </a>

              <button
                type="button"
                onClick={toggleSound}
                aria-label={soundEnabled ? 'Mute Sounds' : 'Enable Sounds'}
                className="liquid-btn flex items-center justify-center h-8 w-8 rounded-full border bg-white border-slate-200 text-[#14171F] hover:border-sky-400/60 cursor-pointer"
                title={soundEnabled ? 'Mute Sounds' : 'Enable Sounds'}
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-sky-600" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" />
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
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100/80'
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

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light', hapticsEnabled);
                  onOpenAdminPinModal();
                }}
                className={`liquid-btn flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  isAdmin
                    ? 'border-transparent bg-gradient-to-r from-sky-500 to-blue-600 text-white'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-[#14171F] hover:border-sky-400/60'
                }`}
              >
                <Shield
                  className={`w-3.5 h-3.5 ${
                    isAdmin ? 'text-white' : 'text-[#1A73E8]'
                  }`}
                />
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
                    className="liquid-btn flex items-center justify-center h-8 w-8 rounded-full border border-slate-200 bg-white shrink-0 cursor-pointer"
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
                  className="text-[13px] xs:text-sm font-extrabold tracking-tight truncate cursor-pointer text-left text-[#14171F]"
                >
                  <span>Study Alpha</span>{' '}
                  <span className="text-[#1A73E8]">pro</span>
                </button>
              </div>

              <div className="flex items-center gap-1 xs:gap-1.5 shrink-0">
                <a
                  href={TELEGRAM_GROUP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    triggerHaptic('light', hapticsEnabled);
                  }}
                  aria-label="Join Telegram Group"
                  title="Join Telegram Group"
                  className="liquid-btn flex items-center justify-center h-8 w-8 rounded-full border border-[#229ED9]/35 bg-[#229ED9]/12 text-[#229ED9] hover:bg-[#229ED9] hover:text-white cursor-pointer"
                >
                  <TelegramLogoIcon className="w-3.5 h-3.5 -ml-0.5" />
                </a>

                <button
                  type="button"
                  onClick={toggleSound}
                  aria-label={soundEnabled ? 'Mute Sound Effects' : 'Enable Sound Effects'}
                  className="liquid-btn hidden min-[370px]:flex items-center justify-center h-8 w-8 rounded-full border border-slate-200 bg-white text-[#14171F] cursor-pointer"
                  title={soundEnabled ? 'Mute Sounds' : 'Enable Sounds'}
                >
                  {soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 text-sky-600" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light', hapticsEnabled);
                    window.dispatchEvent(new CustomEvent('open-notification-prompt'));
                  }}
                  aria-label="Live Class Alerts"
                  className={`liquid-btn flex items-center justify-center h-8 w-8 rounded-full border cursor-pointer ${
                    notifGranted
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-sky-200 bg-sky-50 text-sky-700'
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
                  className={`liquid-btn flex items-center justify-center gap-1 h-8 px-2.5 rounded-full border text-xs font-bold whitespace-nowrap cursor-pointer ${
                    isAdmin
                      ? 'border-transparent bg-gradient-to-r from-sky-500 to-blue-600 text-white'
                      : 'border-slate-200 bg-white text-[#14171F]'
                  }`}
                >
                  <Shield
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isAdmin ? 'text-white' : 'text-[#1A73E8]'
                    }`}
                  />
                  <span className="hidden min-[340px]:inline">Admin</span>
                </button>
              </div>
            </div>

            <NavDropletPill
              layoutGroup="mobile-island-droplet"
              compact
              activeNavTab={activeNavTab}
              onSelectTab={handleSelectNavTab}
            />
          </div>
        </div>
      </div>
    </header>
  );
};
