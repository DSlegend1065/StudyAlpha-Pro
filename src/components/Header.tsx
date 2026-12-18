import React from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { emitCrispBlurTransition } from '../context/MotionBlurContext';
import {
  Volume2,
  VolumeX,
  Shield,
  ArrowLeft,
  GraduationCap,
  Headphones
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { YUKI_DP_URL } from './YukiLiveAvatar';

export type MainNavTab = 'explore' | 'support' | 'ai_chat';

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
    id: 'support',
    label: 'Support',
    pillBg: 'linear-gradient(135deg, #1e40af 0%, #1e3a8a 55%, #172554 100%)',
    pillShadow: '0 6px 18px rgba(30, 58, 138, 0.44)',
    oldUiPill: 'bg-gradient-to-r from-blue-800 via-blue-900 to-indigo-950 border border-blue-500/45 shadow-[0_6px_18px_rgba(30,58,138,0.5)]',
    iconColor: 'text-blue-700'
  },
  {
    id: 'ai_chat',
    label: 'Ruuhhhhiiii',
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
    className={`solid-liquid-glass-dock isolate relative grid grid-cols-3 p-1 rounded-full select-none ${
      compact ? 'w-full max-w-[380px] mx-auto' : 'w-[288px] lg:w-[324px]'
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
          className={`nav-segment-btn relative z-10 min-w-0 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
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
          ) : item.id === 'support' ? (
            <Headphones className={iconCls} />
          ) : (
            <img
              src={YUKI_DP_URL}
              alt=""
              aria-hidden="true"
              draggable={false}
              className={`w-4 h-4 rounded-full object-cover object-[50%_24%] shrink-0 ring-1 ${
                isActive ? 'ring-white/80' : 'ring-indigo-300/80'
              }`}
            />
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

  const isOldUi = uiMode === 'old';

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) playSound('success', true);
    triggerHaptic('light', hapticsEnabled);
    showToast(next ? 'Sound Effects On' : 'Sound Effects Muted', 'info');
  };

  const handleBackToBatches = () => {
    if (selectedSubjectId) {
      emitCrispBlurTransition('crisp');
    }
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
      <header className="sticky top-0 z-50 w-full pointer-events-none bg-transparent pt-[max(0.65rem,env(safe-area-inset-top))] pb-2 px-3 sm:px-6 select-none font-sans">
        <div className="mx-auto max-w-5xl">
          <div className="pointer-events-auto solid-liquid-glass-bar rounded-[24px] md:rounded-full px-3 sm:px-4 py-2 space-y-2 md:space-y-0 transition-shadow duration-200">
            <div className="flex items-center justify-between gap-2 md:gap-4">
              {/* Brand + Back */}
              <div className="flex items-center gap-2 min-w-0 pl-0.5">
                {selectedSubjectId && (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={handleBackToBatches}
                    className="no-liquid flex items-center justify-center h-8 w-8 rounded-full bg-white/[0.08] border border-emerald-400/35 text-emerald-300 hover:bg-emerald-500 hover:text-black transition-all duration-200 cursor-pointer shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_14px_rgba(16,185,129,0.16)]"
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
                  className="no-liquid text-xs min-[400px]:text-sm sm:text-[17px] font-black tracking-tight uppercase whitespace-nowrap shrink-0 cursor-pointer text-left"
                >
                  <span className="text-transparent bg-clip-text bg-gradient-to-b from-white to-zinc-300">
                    Study Alpha
                  </span>{' '}
                  <span className="text-transparent bg-clip-text bg-gradient-to-br from-emerald-300 to-emerald-500 drop-shadow-[0_0_16px_rgba(16,185,129,0.5)]">
                    pro
                  </span>
                </button>
              </div>

              {/* Desktop Center Nav */}
              <nav className="hidden md:grid solid-liquid-glass-dock isolate relative grid-cols-3 gap-1 p-1 rounded-full w-[292px] lg:w-[324px]">
                {NAV_ITEMS.map((item) => {
                  const isActive = activeNavTab === item.id;
                  const iconCls = `w-3.5 h-3.5 shrink-0 transition-colors ${
                    isActive
                      ? item.id === 'explore'
                        ? 'text-emerald-400'
                        : 'text-white'
                      : item.id === 'support'
                      ? 'text-blue-400'
                      : 'text-zinc-400 group-hover:text-zinc-200'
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
                      className={`group no-liquid relative z-10 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-full text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isActive ? 'text-white' : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="old-ui-desktop-nav-tab"
                          initial={false}
                          transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.78 }}
                          className={`absolute inset-0 rounded-full ${item.oldUiPill} -z-10 pointer-events-none`}
                        />
                      )}
                      {item.id === 'explore' ? (
                        <GraduationCap className={iconCls} />
                      ) : item.id === 'support' ? (
                        <Headphones className={iconCls} />
                      ) : (
                        <img
                          src={YUKI_DP_URL}
                          alt=""
                          aria-hidden="true"
                          draggable={false}
                          className="w-4 h-4 rounded-full object-cover object-[50%_24%] shrink-0 ring-1 ring-white/50"
                        />
                      )}
                      <span className="truncate">{item.label}</span>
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
                  className="no-liquid flex items-center justify-center h-8 w-8 sm:h-9 sm:w-9 rounded-full bg-white/[0.06] border border-sky-400/35 text-sky-300 hover:bg-sky-500 hover:text-black active:scale-95 transition-[background-color,border-color,color,transform] duration-150 cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_12px_rgba(56,189,248,0.14)]"
                >
                  <TelegramLogoIcon className="w-3.5 h-3.5 -ml-0.5" />
                </a>

                <button
                  type="button"
                  onClick={toggleSound}
                  aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
                  title={soundEnabled ? 'Mute Sound' : 'Enable Sound'}
                  className="no-liquid hidden min-[410px]:flex items-center justify-center h-8 w-8 sm:h-9 sm:w-9 rounded-full bg-white/[0.06] border border-white/15 hover:border-emerald-400/45 text-zinc-300 hover:text-emerald-300 active:scale-95 transition-[background-color,border-color,color,transform] duration-150 cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
                >
                  {soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-zinc-500" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onOpenAdminPinModal}
                  className={`no-liquid flex items-center gap-1.5 h-8 sm:h-9 px-3 rounded-full border text-[11px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 active:scale-95 transition-[background-color,border-color,color,transform] duration-150 cursor-pointer ${
                    isAdmin
                      ? 'bg-emerald-500 border-emerald-400 text-black shadow-[0_0_18px_rgba(16,185,129,0.35)]'
                      : 'bg-white/[0.07] border-emerald-400/35 text-emerald-300 hover:bg-emerald-500 hover:text-black shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_15px_rgba(16,185,129,0.15)]'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5 shrink-0" />
                  <span>Admin</span>
                </button>
              </div>
            </div>

            {/* Mobile Nav Tabs */}
            <nav className="grid md:hidden solid-liquid-glass-dock isolate relative grid-cols-3 gap-1 p-1 rounded-full">
              {NAV_ITEMS.map((item) => {
                const isActive = activeNavTab === item.id;
                const iconCls = `w-3.5 h-3.5 shrink-0 transition-colors ${
                  isActive
                    ? item.id === 'explore'
                      ? 'text-emerald-400'
                      : 'text-white'
                    : item.id === 'support'
                    ? 'text-blue-400'
                    : 'text-zinc-400'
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
                    className={`no-liquid relative z-10 min-w-0 flex items-center justify-center gap-1 py-1.5 px-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive ? 'text-white' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="old-ui-mobile-nav-tab"
                        initial={false}
                        transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.78 }}
                        className={`absolute inset-0 rounded-full ${item.oldUiPill} -z-10 pointer-events-none`}
                      />
                    )}
                    {item.id === 'explore' ? (
                      <GraduationCap className={iconCls} />
                    ) : item.id === 'support' ? (
                      <Headphones className={iconCls} />
                    ) : (
                      <img
                        src={YUKI_DP_URL}
                        alt=""
                        aria-hidden="true"
                        draggable={false}
                        className="w-4 h-4 rounded-full object-cover object-[50%_24%] shrink-0 ring-1 ring-white/50"
                      />
                    )}
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-50 w-full pointer-events-none bg-transparent pt-[max(0.65rem,env(safe-area-inset-top))] pb-2 px-3 sm:px-6 select-none">
      <div className="mx-auto max-w-5xl">
        <div className="pointer-events-auto solid-liquid-glass-bar rounded-[24px] md:rounded-full px-3 sm:px-4 py-2 transition-shadow duration-200">
          {/* Desktop Single-Row Floating Bar */}
          <div className="hidden md:flex items-center justify-between gap-4">
            {/* Zone 1: Brand / Back Navigation */}
            <div className="flex items-center gap-2.5 shrink-0 pl-1">
              {selectedSubjectId && (
                <button
                  type="button"
                  onClick={handleBackToBatches}
                  className="liquid-btn flex items-center justify-center h-9 w-9 rounded-full border bg-white/60 border-white/85 text-[#1A73E8] hover:bg-white/90 hover:border-blue-300 transition-colors cursor-pointer"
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
                className="text-base lg:text-[17px] font-extrabold tracking-tight whitespace-nowrap shrink-0 cursor-pointer text-[#0F172A] hover:opacity-85 transition-opacity"
              >
                <span>Study Alpha</span>{' '}
                <span className="text-[#2563EB]">pro</span>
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
                className="liquid-btn flex items-center justify-center h-9 w-9 rounded-full border bg-[#229ED9]/12 border-[#229ED9]/30 text-[#229ED9] hover:bg-[#229ED9] hover:text-white transition-colors cursor-pointer"
              >
                <TelegramLogoIcon className="w-3.5 h-3.5 -ml-0.5" />
              </a>

              <button
                type="button"
                onClick={toggleSound}
                aria-label={soundEnabled ? 'Mute Sounds' : 'Enable Sounds'}
                className="liquid-btn flex items-center justify-center h-9 w-9 rounded-full border bg-white/55 border-white/85 text-[#0F172A] hover:border-blue-300 hover:bg-white/85 transition-colors cursor-pointer"
                title={soundEnabled ? 'Mute Sounds' : 'Enable Sounds'}
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-blue-600" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light', hapticsEnabled);
                  onOpenAdminPinModal();
                }}
                className={`liquid-btn flex items-center gap-1.5 h-9 rounded-full border px-3.5 text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isAdmin
                    ? 'border-transparent bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-sm'
                    : 'border-white/85 bg-white/55 hover:bg-white/85 text-[#0F172A] hover:border-blue-300'
                }`}
              >
                <Shield
                  className={`w-3.5 h-3.5 ${
                    isAdmin ? 'text-white' : 'text-[#2563EB]'
                  }`}
                />
                <span>Admin</span>
              </button>
            </div>
          </div>

          {/* Mobile Compact Floating Navigation Capsule */}
          <div className="flex md:hidden flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 min-w-0 px-0.5">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {selectedSubjectId && (
                  <button
                    type="button"
                    onClick={handleBackToBatches}
                    aria-label="Back to All Subjects"
                    className="liquid-btn flex items-center justify-center h-8 w-8 rounded-full border border-white/85 bg-white/60 shrink-0 cursor-pointer"
                    title="All Subjects"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 text-[#2563EB]" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    handleBackToBatches();
                    setActiveNavTab('explore');
                  }}
                  className="text-[13.5px] xs:text-sm font-extrabold tracking-tight truncate cursor-pointer text-left text-[#0F172A]"
                >
                  <span>Study Alpha</span>{' '}
                  <span className="text-[#2563EB]">pro</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={TELEGRAM_GROUP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    triggerHaptic('light', hapticsEnabled);
                  }}
                  aria-label="Join Telegram Group"
                  title="Join Telegram Group"
                  className="liquid-btn flex items-center justify-center h-8 w-8 rounded-full border border-[#229ED9]/30 bg-[#229ED9]/12 text-[#229ED9] hover:bg-[#229ED9] hover:text-white cursor-pointer"
                >
                  <TelegramLogoIcon className="w-3.5 h-3.5 -ml-0.5" />
                </a>

                <button
                  type="button"
                  onClick={toggleSound}
                  aria-label={soundEnabled ? 'Mute Sound Effects' : 'Enable Sound Effects'}
                  className="liquid-btn hidden min-[360px]:flex items-center justify-center h-8 w-8 rounded-full border border-white/85 bg-white/55 text-[#0F172A] cursor-pointer"
                  title={soundEnabled ? 'Mute Sounds' : 'Enable Sounds'}
                >
                  {soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 text-blue-600" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                  )}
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
                      : 'border-white/85 bg-white/55 text-[#0F172A]'
                  }`}
                >
                  <Shield
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isAdmin ? 'text-white' : 'text-[#2563EB]'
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
