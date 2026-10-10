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
import { PWAInstallButton } from './PWAInstallButton';
import { GoogleIcon } from './GoogleIcon';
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
  const { user, profile, isAdmin, logout, theme, setTheme } = useAuth();
  const { showToast } = useToast();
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

  const hasAccess = true;

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 dark:border-white/10 bg-white/95 dark:bg-black/95 backdrop-blur-md px-3 sm:px-6 pt-[max(0.6rem,env(safe-area-inset-top))] pb-2.5 shadow-xs select-none transition-colors">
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
                  loading="eager"
                  decoding="async"
                  fetchPriority="high"
                  className="h-full w-full object-cover rounded-[10px]"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-white font-sans uppercase">
                  STUDY ALPHA
                </span>
                <span className="text-yellow-400 font-black text-xs sm:text-sm drop-shadow-[0_0_8px_rgba(250,204,21,0.7)] uppercase tracking-wider">
                  PRO
                </span>
              </div>
            </div>
          </div>

          {/* Center Navigation Tabs (Class 10th: Yellow -> Support: Green Sliding Indicator) */}
          <nav
            className={`relative flex items-center p-1 rounded-2xl bg-slate-950/90 border text-xs font-bold shrink-0 select-none transition-all duration-300 ease-out ${
              activeNavTab === 'explore'
                ? 'border-yellow-400/60 shadow-[0_0_18px_rgba(250,204,21,0.3)]'
                : 'border-emerald-400/60 shadow-[0_0_18px_rgba(52,211,153,0.3)]'
            }`}
          >
            {/* Sliding Color-Shifting Bar Indicator (Yellow for Class 10th, Green for Support) */}
            <div
              className={`absolute top-1 bottom-1 w-[calc(50%-0.25rem)] rounded-xl transition-all duration-300 ease-out z-0 ${
                activeNavTab === 'explore'
                  ? 'left-1 bg-gradient-to-r from-amber-400 via-yellow-400 to-yellow-500 shadow-[0_0_22px_rgba(250,204,21,0.9)]'
                  : 'left-[calc(50%+0.125rem)] bg-gradient-to-r from-emerald-400 via-green-400 to-emerald-500 shadow-[0_0_22px_rgba(52,211,153,0.9)]'
              }`}
            />

            {/* Button 1: Class 10th */}
            <button
              type="button"
              onClick={() => {
                if (onBackToBatches) onBackToBatches();
                setActiveNavTab('explore');
              }}
              className={`relative z-10 flex items-center justify-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-xl transition-colors duration-200 cursor-pointer ${
                activeNavTab === 'explore'
                  ? 'text-slate-950 font-black'
                  : 'text-slate-300 hover:text-white font-bold'
              }`}
            >
              <GraduationCap className={`w-4 h-4 transition-colors duration-200 ${activeNavTab === 'explore' ? 'text-slate-950' : 'text-amber-400'}`} />
              <span className="whitespace-nowrap">Class 10th</span>
            </button>

            {/* Button 2: Support */}
            <button
              type="button"
              onClick={() => {
                if (onBackToBatches) onBackToBatches();
                setActiveNavTab('support');
              }}
              className={`relative z-10 flex items-center justify-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-xl transition-colors duration-200 cursor-pointer ${
                activeNavTab === 'support'
                  ? 'text-slate-950 font-black'
                  : 'text-slate-300 hover:text-white font-bold'
              }`}
            >
              <Headphones className={`w-4 h-4 transition-colors duration-200 ${activeNavTab === 'support' ? 'text-slate-950' : 'text-emerald-400'}`} />
              <span className="whitespace-nowrap">Support</span>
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



            {/* Access Status Badge - Unlocked for All Students */}
            <div
              className="flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1.5 text-[11px] font-black text-emerald-700 dark:text-emerald-300 shadow-2xs"
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span className="hidden sm:inline">Student Access</span>
              <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 hidden md:inline">
                {isAdmin ? '(Admin)' : '(Active)'}
              </span>
            </div>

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
                    <p className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 mt-1 font-bold">
                      {isAdmin ? '👑 Super Admin' : '⭐ Active Student Access'}
                    </p>
                  </div>

                  <div className="py-1 space-y-0.5">
                    {isAdmin && onOpenAdmin && (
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
                        <span className="text-[10px] bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 px-1.5 py-0.5 rounded font-mono font-bold">
                          ACTIVE
                        </span>
                      </button>
                    )}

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
                      <GoogleIcon className="w-3.5 h-3.5" />
                      <span>Switch Google Account</span>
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
    </>
  );
};
