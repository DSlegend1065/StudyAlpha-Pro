import React, { useState } from 'react';
import {
  Compass,
  GraduationCap,
  Headphones,
  Send,
  Key,
  LogOut,
  LogIn,
  UserCheck,
  ChevronLeft,
  CheckCircle2,
  Clock,
  ShieldCheck,
  User as UserIcon,
  Sparkles,
  RefreshCw,
  Sun,
  Moon
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ActivationKeyModal } from './ActivationKeyModal';
import { PWAInstallButton } from './PWAInstallButton';
import { forcePurgeCacheAndReload } from '../utils/versionSync';

interface HeaderProps {
  activeNavTab: 'explore' | 'support';
  setActiveNavTab: (tab: 'explore' | 'support') => void;
  isInsideSubject?: boolean;
  onBackToBatches?: () => void;
  onOpenAdmin?: () => void;
  onOpenAdModal?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeNavTab,
  setActiveNavTab,
  isInsideSubject,
  onBackToBatches,
  onOpenAdmin,
  onOpenAdModal
}) => {
  const { user, profile, isAdmin, isAccessExpired, remainingMs, canGenerateKey, logout, theme, setTheme } = useAuth();
  const { showToast } = useToast();
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);

  const isDarkMode = theme === 'dark' || theme === 'amoled';

  const toggleTheme = () => {
    const nextTheme: 'light' | 'amoled' = isDarkMode ? 'light' : 'amoled';
    setTheme(nextTheme);
    showToast(
      nextTheme === 'amoled' ? 'Switched to AMOLED Dark Mode' : 'Switched to Light Mode',
      'theme'
    );
  };

  const formatTimeRemaining = (ms: number) => {
    if (ms <= 0 || !isFinite(ms)) return 'Expired';
    const totalDays = Math.floor(ms / (24 * 3600 * 1000));
    const totalHours = Math.floor((ms % (24 * 3600 * 1000)) / (3600 * 1000));
    if (totalDays > 0) return `${totalDays}d ${totalHours}h left`;
    const totalMins = Math.floor((ms % (3600 * 1000)) / (60 * 1000));
    return `${totalHours}h ${totalMins}m left`;
  };

  const hasAccess = isAdmin || (!isAccessExpired && remainingMs > 0);

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 dark:border-white/10 bg-white/95 dark:bg-black/95 backdrop-blur-md px-3 sm:px-6 py-2.5 shadow-xs select-none transition-colors">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          
          {/* Left: Back to Batches Button & Study Alpha Pro Logo */}
          <div className="flex items-center gap-3 shrink-0">
            {isInsideSubject && onBackToBatches && (
              <button
                onClick={onBackToBatches}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition active:scale-95 shadow-2xs cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <span className="hidden sm:inline">All Subjects</span>
              </button>
            )}

            {/* Logo: Study Alpha + PRO badge */}
            <div
              onClick={() => {
                if (onBackToBatches) onBackToBatches();
                setActiveNavTab('explore');
              }}
              className="flex items-center gap-2 cursor-pointer group"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-tr from-blue-600 via-sky-500 to-indigo-600 p-0.5 shadow-sm">
                <img
                  src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                  alt="Study Alpha Logo"
                  className="h-full w-full object-cover rounded-[10px]"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-white font-sans">
                  Study<span className="text-blue-600 dark:text-blue-400">Alpha</span>
                </span>
                <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[9px] font-black tracking-wider text-white uppercase shadow-2xs">
                  PRO
                </span>
              </div>
            </div>
          </div>

          {/* Center Navigation Tabs (Class 10th Batch, Support) */}
          <nav className="hidden md:flex items-center gap-1 rounded-2xl bg-slate-100/80 dark:bg-slate-900/80 p-1 border border-slate-200/60 dark:border-white/10 text-xs font-bold text-slate-600 dark:text-slate-400">
            <button
              onClick={() => {
                if (onBackToBatches) onBackToBatches();
                setActiveNavTab('explore');
              }}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl transition cursor-pointer ${
                activeNavTab === 'explore'
                  ? 'bg-white dark:bg-black text-blue-600 dark:text-blue-400 shadow-xs font-black'
                  : 'hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              <span>Class 10th</span>
            </button>

            <button
              onClick={() => {
                if (onBackToBatches) onBackToBatches();
                setActiveNavTab('support');
              }}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl transition cursor-pointer ${
                activeNavTab === 'support'
                  ? 'bg-white dark:bg-black text-blue-600 dark:text-blue-400 shadow-xs font-black'
                  : 'hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Headphones className="w-4 h-4" />
              <span>Support</span>
            </button>
          </nav>

          {/* Right: Telegram Channel, Access Badge & Account Dropdown */}
          <div className="flex items-center gap-2 shrink-0">
            
            {/* Telegram Channel Button */}
            <a
              href="https://t.me/Studyalphapro"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:flex items-center gap-1.5 rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/80 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/60 px-3 py-1.5 text-xs font-bold text-sky-700 dark:text-sky-300 transition active:scale-95 shadow-2xs"
            >
              <Send className="w-3.5 h-3.5 text-sky-500" />
              <span>Telegram</span>
            </a>

            {/* Quick 25h Ad Key Button */}
            {onOpenAdModal && (
              <button
                onClick={onOpenAdModal}
                className={`hidden lg:flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-black transition active:scale-95 shadow-2xs cursor-pointer ${
                  canGenerateKey
                    ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-300'
                    : 'border-slate-300 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-850 text-slate-700 dark:text-slate-400'
                }`}
                title={canGenerateKey ? "Watch 4-Minute Sponsored Video & Pop-Up Ads for 25 Hours Free Access" : "Key Active (Locked until current key expires)"}
              >
                {canGenerateKey ? (
                  <Sparkles className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                ) : (
                  <span className="text-xs">🔒</span>
                )}
                <span>{canGenerateKey ? '25h Free Key' : 'Key Active'}</span>
              </button>
            )}

            {/* Light / AMOLED Dark Mode Toggle Button */}
            <button
              onClick={toggleTheme}
              title={isDarkMode ? 'Switch to Light Mode' : 'Switch to AMOLED Dark Mode'}
              className="flex items-center gap-1 rounded-xl border border-slate-200 dark:border-white/20 bg-slate-100 dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-black text-slate-700 dark:text-amber-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition active:scale-95 shadow-2xs cursor-pointer shrink-0"
            >
              {isDarkMode ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
                  <span className="hidden xs:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-700 fill-slate-700" />
                  <span className="hidden xs:inline">Dark</span>
                </>
              )}
            </button>

            {/* Admin Option - Unlocked via 691469 passcode */}
            {onOpenAdmin && (
              <button
                onClick={onOpenAdmin}
                className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-black transition active:scale-95 shadow-2xs cursor-pointer shrink-0 ${
                  isAdmin
                    ? 'border-emerald-500/50 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                    : 'border-blue-300 dark:border-blue-600/40 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50'
                }`}
                title={isAdmin ? "Super Admin Mode Active" : "Admin Option (Unlock with Passcode 691469)"}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
                <span>{isAdmin ? 'Admin Portal ⚡' : 'Admin 🔒'}</span>
              </button>
            )}

            {/* Access Status Badge */}
            {hasAccess ? (
              <div
                onClick={() => setShowKeyModal(true)}
                className="flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1.5 text-[11px] font-black text-emerald-700 dark:text-emerald-300 cursor-pointer hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition shadow-2xs"
                title={isAdmin ? 'Unlimited Admin Access' : `Validity: ${formatTimeRemaining(remainingMs)}`}
              >
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                <span className="hidden sm:inline">Verified access</span>
                <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 hidden md:inline">
                  ({isAdmin ? 'Admin' : formatTimeRemaining(remainingMs)})
                </span>
              </div>
            ) : (
              <button
                onClick={() => setShowKeyModal(true)}
                className="flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 px-2.5 py-1.5 text-[11px] font-black text-amber-800 dark:text-amber-300 transition shadow-2xs cursor-pointer"
              >
                <Key className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Enter Key</span>
              </button>
            )}

            {/* Account Profile / Dropdown */}
            <div className="relative">
              <button
                onClick={() => setShowAccountMenu(!showAccountMenu)}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 transition shadow-2xs cursor-pointer"
              >
                <div className="h-5 w-5 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-white/10 shrink-0">
                  <img
                    src={profile?.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${profile?.displayName || 'Student'}`}
                    alt="User"
                    className="h-full w-full object-cover"
                  />
                </div>
                <span className="hidden lg:inline max-w-[80px] truncate">
                  {profile?.displayName || 'Account'}
                </span>
              </button>

              {/* Account Dropdown Menu */}
              {showAccountMenu && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0a0a0a] p-2 shadow-xl z-50 text-xs font-medium text-slate-700 dark:text-slate-200 animate-fadeIn">
                  <div className="px-3 py-2 border-b border-slate-100 dark:border-white/10">
                    <p className="font-black text-slate-900 dark:text-white truncate">{profile?.displayName || 'Student'}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user?.email || 'student@studyalpha.pro'}</p>
                    <p className="text-[10px] font-mono text-blue-600 dark:text-blue-400 mt-1 font-bold">
                      {isAdmin ? '👑 Super Admin' : hasAccess ? '⭐ Active Student Key' : '🔒 Access Expired'}
                    </p>
                  </div>

                  <div className="py-1 space-y-0.5">
                    {onOpenAdmin && (
                      <button
                        onClick={() => {
                          setShowAccountMenu(false);
                          onOpenAdmin();
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-left hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-bold transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Admin Portal</span>
                        </div>
                        {isAdmin ? (
                          <span className="text-[10px] bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 px-1.5 py-0.5 rounded font-mono font-bold">
                            ACTIVE
                          </span>
                        ) : (
                          <span className="text-[10px] bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 px-1.5 py-0.5 rounded font-mono font-bold">
                            🔒 691469
                          </span>
                        )}
                      </button>
                    )}

                    <button
                      onClick={() => {
                        setShowAccountMenu(false);
                        setShowKeyModal(true);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-200 font-bold transition cursor-pointer"
                    >
                      <Key className="w-3.5 h-3.5 text-slate-400" />
                      <span>{hasAccess ? 'View License Key' : 'Activate Access Key'}</span>
                    </button>

                    <button
                      onClick={async () => {
                        setShowAccountMenu(false);
                        await forcePurgeCacheAndReload();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-bold transition cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-blue-500" />
                      <span>Sync Latest Update ⚡</span>
                    </button>

                    <button
                      onClick={async () => {
                        setShowAccountMenu(false);
                        await logout();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left hover:bg-sky-50 dark:hover:bg-sky-950/50 text-sky-600 dark:text-sky-400 font-bold transition cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-sky-500" />
                      <span>Sign In / Switch Account</span>
                    </button>

                    <button
                      onClick={async () => {
                        setShowAccountMenu(false);
                        await logout();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 font-bold transition cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5 text-rose-500" />
                      <span>Log Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <PWAInstallButton />
          </div>
        </div>
      </header>

      <ActivationKeyModal
        isOpen={showKeyModal}
        onClose={() => setShowKeyModal(false)}
        onOpenAdModal={onOpenAdModal}
      />
    </>
  );
};
