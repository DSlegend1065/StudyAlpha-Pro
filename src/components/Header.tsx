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
  BellRing,
  CheckCircle2,
  LogOut
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { getNotificationPermissionStatus } from '../utils/liveClassroomService';
import { DEFAULT_DRIVE_GMAIL } from '../services/googleWorkspaceService';
import { GoogleSignInButton } from './GoogleSignInButton';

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
    uiMode,
    driveAccessToken,
    driveConnectedEmail,
    isDriveSigningIn,
    connectGoogleDriveAccount,
    disconnectGoogleDriveAccount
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

  return (
    <header
      className={
        isOldUi
          ? 'sticky top-0 z-50 w-full bg-[#060a14] border-b border-white/10 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 px-3 sm:px-6 select-none'
          : 'sticky top-0 z-50 w-full pt-[max(0.65rem,env(safe-area-inset-top))] pb-2 px-3 sm:px-6 select-none pointer-events-none'
      }
    >
      <div className={isOldUi ? 'mx-auto max-w-7xl' : 'mx-auto max-w-7xl pointer-events-auto'}>
        {/* Navigation Shell: Classic Sticky Bar (Old UI dark) vs Google Material 3 Bar (Varom UI) */}
        <div
          className={
            isOldUi
              ? 'px-1 py-1'
              : 'liquid-acrylic-dock rounded-[26px] md:rounded-full px-3 sm:px-5 py-2 transition-colors duration-200'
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

              {driveAccessToken ? (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light', hapticsEnabled);
                    void disconnectGoogleDriveAccount();
                  }}
                  title={`Google Drive connected as ${driveConnectedEmail || DEFAULT_DRIVE_GMAIL}. Click to sign out.`}
                  className={`liquid-btn flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                    isOldUi
                      ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                      : 'border-emerald-500/35 bg-emerald-50 text-emerald-800'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span className="hidden xl:inline max-w-[130px] truncate">
                    {driveConnectedEmail || 'Drive Ready'}
                  </span>
                  <span className="xl:hidden">Drive</span>
                  <LogOut className="w-3 h-3 opacity-70 shrink-0" />
                </button>
              ) : (
                <GoogleSignInButton
                  compact
                  variant={isOldUi ? 'dark' : 'light'}
                  loading={isDriveSigningIn}
                  label="Sign in"
                  loadingLabel="..."
                  onClick={() => {
                    triggerHaptic('light', hapticsEnabled);
                    void connectGoogleDriveAccount(DEFAULT_DRIVE_GMAIL);
                  }}
                />
              )}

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

                {driveAccessToken ? (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light', hapticsEnabled);
                      void disconnectGoogleDriveAccount();
                    }}
                    aria-label="Google Drive Connected"
                    title={`Google Drive connected as ${driveConnectedEmail || DEFAULT_DRIVE_GMAIL}. Tap to sign out.`}
                    className={`liquid-btn flex items-center justify-center gap-1 h-8 px-2 rounded-full border text-[11px] font-bold cursor-pointer ${
                      isOldUi
                        ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                        : 'border-emerald-500/35 bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden min-[380px]:inline">Drive</span>
                  </button>
                ) : (
                  <GoogleSignInButton
                    compact
                    variant={isOldUi ? 'dark' : 'light'}
                    loading={isDriveSigningIn}
                    label="Drive"
                    loadingLabel="..."
                    onClick={() => {
                      triggerHaptic('light', hapticsEnabled);
                      void connectGoogleDriveAccount(DEFAULT_DRIVE_GMAIL);
                    }}
                    className="!px-2.5 !min-h-[32px] !h-8 !text-[11px]"
                  />
                )}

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
