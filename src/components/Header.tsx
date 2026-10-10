import React, { useState, useEffect, useRef } from 'react';
import {
  GraduationCap,
  Headphones,
  Send,
  ChevronLeft,
  Sparkles,
  RefreshCw,
  Sun,
  Moon,
  LogOut,
  User,
  CheckCircle2,
  X,
  Mail,
  ArrowRight,
  Loader2,
  ShieldCheck,
  Settings,
  Key
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PWAInstallButton } from './PWAInstallButton';
import { GoogleIcon } from './GoogleIcon';
import { forcePurgeCacheAndReload } from '../utils/versionSync';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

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
  onOpenAdmin
}) => {
  const {
    user,
    profile,
    isAdmin,
    logout,
    loginWithGoogle,
    loginWithGoogleDirect,
    theme,
    setTheme,
    soundEnabled,
    setSoundEnabled,
    hapticsEnabled,
    setHapticsEnabled,
    openSignInBox
  } = useAuth();
  const { showToast } = useToast();

  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Distinct refs for mobile and desktop containers to prevent ref overwrite bug
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const desktopMenuRef = useRef<HTMLDivElement>(null);

  const isDarkMode = theme === 'dark' || theme === 'amoled';

  const toggleTheme = () => {
    const nextTheme: 'light' | 'amoled' = isDarkMode ? 'light' : 'amoled';
    setTheme(nextTheme);
    showToast(
      nextTheme === 'amoled' ? 'Switched to AMOLED Dark Mode' : 'Switched to Light Mode',
      'theme'
    );
  };

  // Close profile dropdown menu when clicking anywhere outside
  // Uses mousedown only (NOT touchstart) so mobile taps on buttons are never swallowed!
  useEffect(() => {
    if (!showAccountMenu) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        (mobileMenuRef.current && mobileMenuRef.current.contains(target)) ||
        (desktopMenuRef.current && desktopMenuRef.current.contains(target))
      ) {
        return;
      }
      setShowAccountMenu(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showAccountMenu]);

  // Real-life Logout Action
  const handleLogout = async () => {
    playSound('tap', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    setIsLoggingOut(true);
    setShowAccountMenu(false);
    setShowProfileModal(false);
    showToast('Logging out...', 'info');

    try {
      await logout();
      showToast('Logged out successfully', 'info');
    } catch (err) {
      console.warn('Logout notice:', err);
      showToast('Logged out', 'info');
    } finally {
      setIsLoggingOut(false);
    }
  };

  // Open Sign In Box Action
  const handleGoogleAction = () => {
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setShowAccountMenu(false);
    setShowProfileModal(false);
    openSignInBox();
  };

  // Reusable Nav Component for Class 10th & Support
  const NavigationTabs = ({ isMobile = false }: { isMobile?: boolean }) => (
    <nav
      className={`relative grid grid-cols-2 p-1 rounded-2xl bg-slate-950/95 border text-xs font-bold shrink-0 select-none transition-all duration-300 ease-out shadow-md ${
        isMobile ? 'w-full max-w-[340px] mx-auto' : 'w-[230px] lg:w-[250px]'
      } ${
        activeNavTab === 'explore'
          ? 'border-yellow-400/60 shadow-[0_0_18px_rgba(250,204,21,0.3)]'
          : 'border-emerald-400/60 shadow-[0_0_18px_rgba(52,211,153,0.3)]'
      }`}
    >
      {/* Absolute 50/50 Sliding Indicator */}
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

      {/* Button 2: Support */}
      <button
        type="button"
        onClick={() => {
          if (onBackToBatches) onBackToBatches();
          setActiveNavTab('support');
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

  // The Rich Profile Dropdown Menu Content
  const AccountDropdownContent = () => (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0a0a0a] p-2 shadow-2xl z-50 text-xs font-medium text-slate-700 dark:text-slate-200 animate-fadeIn"
    >
      {/* User Header Profile Info */}
      <div className="px-3 py-2.5 border-b border-slate-100 dark:border-white/10 flex items-center gap-3">
        <div className="relative h-10 w-10 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-white/15 shrink-0">
          <img
            src={profile?.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${profile?.displayName || 'Student'}`}
            alt="User"
            className="h-full w-full object-cover"
          />
          <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-black" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-black text-slate-900 dark:text-white truncate text-xs sm:text-sm">
            {profile?.displayName || 'Student User'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {user?.email || profile?.email || 'student@studyalpha.pro'}
          </p>
          <p className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 font-bold flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block" />
            <span>{isAdmin ? '👑 Super Admin' : '⭐ Student Pass Active'}</span>
          </p>
        </div>
      </div>

      {/* Menu Actions List */}
      <div className="py-1.5 space-y-1">
        {/* Admin Portal (if Admin) */}
        {isAdmin && onOpenAdmin && (
          <button
            type="button"
            onClick={() => {
              setShowAccountMenu(false);
              onOpenAdmin();
            }}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-left hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-bold transition cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              <span>Admin Portal</span>
            </div>
            <span className="text-[10px] bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 px-1.5 py-0.5 rounded font-mono font-bold">
              ACTIVE
            </span>
          </button>
        )}

        {/* View Profile & App Settings */}
        <button
          type="button"
          onClick={() => {
            setShowAccountMenu(false);
            setShowProfileModal(true);
          }}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left hover:bg-slate-100 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-200 font-bold transition cursor-pointer"
        >
          <User className="w-4 h-4 text-violet-500" />
          <span>Account & Settings</span>
        </button>

        {/* Sync Latest App Update */}
        <button
          type="button"
          onClick={async () => {
            setShowAccountMenu(false);
            await forcePurgeCacheAndReload();
          }}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-600 dark:text-blue-400 font-bold transition cursor-pointer"
        >
          <RefreshCw className="w-4 h-4 text-blue-500" />
          <span>Sync Latest Update ⚡</span>
        </button>

        {/* Open Direct Sign In Box */}
        <button
          type="button"
          onClick={() => {
            setShowAccountMenu(false);
            openSignInBox();
          }}
          className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-left hover:bg-cyan-50 dark:hover:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400 font-bold transition cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-cyan-500" />
            <span>Sign In / Switch Account</span>
          </div>
          <span className="text-[10px] bg-cyan-500/20 text-cyan-600 dark:text-cyan-400 px-1.5 py-0.5 rounded font-mono font-bold">
            BOX
          </span>
        </button>

        {/* Sign In / Switch with Google */}
        <button
          type="button"
          onClick={handleGoogleAction}
          className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-left hover:bg-sky-50 dark:hover:bg-sky-950/50 text-sky-600 dark:text-sky-400 font-bold transition cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <GoogleIcon className="w-4 h-4" />
            <span>Sign In / Switch with Google</span>
          </div>
        </button>

        <div className="my-1 border-t border-slate-100 dark:border-white/10" />

        {/* Real Log Out Button */}
        <button
          type="button"
          onClick={handleLogout}
          disabled={isLoggingOut}
          className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-left hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 font-bold transition cursor-pointer disabled:opacity-50"
        >
          <div className="flex items-center gap-2">
            <LogOut className="w-4 h-4 text-rose-500" />
            <span>Log Out</span>
          </div>
          {isLoggingOut && <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-500" />}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Transparent Click-Dismiss Backdrop */}
      {showAccountMenu && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px]"
          onClick={(e) => {
            e.stopPropagation();
            setShowAccountMenu(false);
          }}
        />
      )}

      <header className="sticky top-0 z-50 w-full border-b border-slate-200/80 dark:border-white/10 bg-white/95 dark:bg-black/95 backdrop-blur-md pt-[max(0.4rem,env(safe-area-inset-top))] pb-2 shadow-xs select-none transition-colors">
        <div className="mx-auto max-w-7xl px-3 sm:px-6">
          
          {/* ============================================================== */}
          {/* 1. MOBILE SEPARATION UI (VISIBLE ON MOBILE SCREENS < md)      */}
          {/* ============================================================== */}
          <div className="flex md:hidden flex-col gap-2">
            
            {/* Top Row: Logo, Telegram, Access Badge, & User Profile */}
            <div className="flex items-center justify-between gap-1.5 min-w-0 w-full">
              
              {/* Left: Logo & Back Button */}
              <div className="flex items-center gap-1.5 shrink-0 min-w-0">
                {isInsideSubject && onBackToBatches && (
                  <button
                    onClick={onBackToBatches}
                    className="flex items-center justify-center h-8 w-8 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 transition active:scale-95 shadow-2xs cursor-pointer shrink-0"
                    title="Back to All Subjects"
                  >
                    <ChevronLeft className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  </button>
                )}

                <div
                  onClick={() => {
                    if (onBackToBatches) onBackToBatches();
                    setActiveNavTab('explore');
                  }}
                  className="flex items-center gap-1.5 cursor-pointer group shrink-0"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-tr from-blue-600 via-sky-500 to-indigo-600 p-0.5 shadow-sm shrink-0">
                    <img
                      src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                      alt="Study Alpha Logo"
                      className="h-full w-full object-cover rounded-[10px]"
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

              {/* Right: Telegram, Access Badge, & Profile */}
              <div className="flex items-center gap-1.5 shrink-0">
                
                {/* Telegram Link */}
                <a
                  href="https://t.me/Studyalphapro"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 rounded-xl border border-sky-300 dark:border-sky-800/80 bg-sky-50/90 dark:bg-sky-950/60 px-2 py-1 text-[10px] font-black text-sky-700 dark:text-sky-300 shadow-2xs active:scale-95 transition shrink-0"
                  title="Join Telegram Channel"
                >
                  <Send className="w-3 h-3 text-sky-500" />
                  <span className="hidden min-[350px]:inline">Telegram</span>
                </a>

                {/* Student Access Badge */}
                <div
                  className="flex items-center gap-1 rounded-xl border border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/90 dark:bg-emerald-950/60 px-2 py-1 text-[10px] font-black text-emerald-700 dark:text-emerald-300 shadow-2xs shrink-0"
                  title="Active Access Status"
                >
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  <span className="hidden min-[340px]:inline">Access</span>
                </div>

                {/* Admin Entry Quick Button on Mobile Header */}
                {onOpenAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      playSound('tap', soundEnabled);
                      triggerHaptic('light', hapticsEnabled);
                      onOpenAdmin();
                    }}
                    className="flex items-center gap-1 rounded-xl border border-cyan-400/50 bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 px-2.5 py-1 text-[10px] font-black shadow-2xs active:scale-95 transition shrink-0 cursor-pointer"
                    title="Open Admin Control Portal"
                  >
                    <Sparkles className="w-3 h-3 text-cyan-400 shrink-0" />
                    <span>Admin</span>
                  </button>
                )}

                {/* User Profile Avatar - Mobile Container */}
                <div ref={mobileMenuRef} className="relative z-50">
                  <button
                    type="button"
                    onClick={() => setShowAccountMenu(!showAccountMenu)}
                    className="flex items-center justify-center h-8 w-8 rounded-xl border border-slate-200 dark:border-white/20 bg-white dark:bg-slate-900 p-0.5 shadow-2xs cursor-pointer active:scale-95 transition hover:ring-2 hover:ring-cyan-400/50"
                    title={profile?.displayName || 'Student Account'}
                  >
                    <img
                      src={profile?.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${profile?.displayName || 'Student'}`}
                      alt="User Avatar"
                      className="h-full w-full rounded-lg object-cover"
                    />
                  </button>

                  {/* Account Menu Dropdown on Mobile */}
                  {showAccountMenu && <AccountDropdownContent />}
                </div>

              </div>
            </div>

            {/* Bottom Row: Centered Navigation Tabs */}
            <div className="w-full pt-0.5">
              <NavigationTabs isMobile={true} />
            </div>

          </div>

          {/* ============================================================== */}
          {/* 2. DESKTOP SINGLE ROW UI (VISIBLE ON DESKTOP / TABLET >= md)  */}
          {/* ============================================================== */}
          <div className="hidden md:flex items-center justify-between gap-3">
            
            {/* Left: Back Button & Logo */}
            <div className="flex items-center gap-3 shrink-0">
              {isInsideSubject && onBackToBatches && (
                <button
                  onClick={onBackToBatches}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition active:scale-95 shadow-2xs cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <span>All Subjects</span>
                </button>
              )}

              <div
                onClick={() => {
                  if (onBackToBatches) onBackToBatches();
                  setActiveNavTab('explore');
                }}
                className="flex items-center gap-2 cursor-pointer group shrink-0"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-tr from-blue-600 via-sky-500 to-indigo-600 p-0.5 shadow-sm shrink-0">
                  <img
                    src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                    alt="Study Alpha Logo"
                    className="h-full w-full object-cover rounded-[10px]"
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

            {/* Center Navigation Tabs */}
            <div className="shrink-0">
              <NavigationTabs isMobile={false} />
            </div>

            {/* Right Controls: Telegram, Access Badge, & Account Menu */}
            <div className="flex items-center gap-2 shrink-0">
              
              {/* Telegram Channel Button */}
              <a
                href="https://t.me/Studyalphapro"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/80 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/60 px-3 py-1.5 text-xs font-bold text-sky-700 dark:text-sky-300 transition active:scale-95 shadow-2xs"
              >
                <Send className="w-3.5 h-3.5 text-sky-500" />
                <span>Telegram</span>
              </a>

              {/* Access Status Badge */}
              <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1.5 text-[11px] font-black text-emerald-700 dark:text-emerald-300 shadow-2xs">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                <span>Student Access</span>
                <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 hidden lg:inline">
                  {isAdmin ? '(Admin)' : '(Active)'}
                </span>
              </div>

              {/* Admin Entry Quick Button on Desktop Header */}
              {onOpenAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    playSound('tap', soundEnabled);
                    triggerHaptic('light', hapticsEnabled);
                    onOpenAdmin();
                  }}
                  className="flex items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 px-3 py-1.5 text-xs font-black shadow-2xs active:scale-95 transition cursor-pointer"
                  title="Open Admin Control Portal"
                >
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span>Admin Portal</span>
                </button>
              )}

              {/* User Profile Avatar - Desktop Container */}
              <div ref={desktopMenuRef} className="relative z-50">
                <button
                  type="button"
                  onClick={() => setShowAccountMenu(!showAccountMenu)}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 transition shadow-2xs cursor-pointer hover:ring-2 hover:ring-cyan-400/50"
                >
                  <div className="h-6 w-6 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-white/10 shrink-0">
                    <img
                      src={profile?.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${profile?.displayName || 'Student'}`}
                      alt="User"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <span className="hidden lg:inline max-w-[90px] truncate">
                    {profile?.displayName || 'Account'}
                  </span>
                </button>

                {/* Account Dropdown Menu */}
                {showAccountMenu && <AccountDropdownContent />}
              </div>

              <PWAInstallButton />
            </div>

          </div>

        </div>
      </header>

      {/* ============================================================== */}
      {/* 3. FULL ACCOUNT PROFILE & SETTINGS MODAL                       */}
      {/* ============================================================== */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-700/70 bg-[#0c1322] p-6 shadow-2xl relative text-white flex flex-col space-y-5"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <Settings className="w-5 h-5 text-cyan-400" />
                <h2 className="text-base font-black tracking-wide uppercase">Account & Settings</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="p-1.5 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Profile User Info Card */}
            <div className="p-4 rounded-2xl border border-slate-800 bg-[#0f172a] flex items-center gap-4">
              <div className="relative h-14 w-14 rounded-full overflow-hidden bg-slate-800 border border-cyan-400/40 shrink-0 shadow-md">
                <img
                  src={profile?.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${profile?.displayName || 'Student'}`}
                  alt="Profile"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-extrabold text-white text-base truncate">{profile?.displayName || 'Student'}</h3>
                <p className="text-xs text-slate-400 truncate">{user?.email || profile?.email || 'student@studyalpha.pro'}</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    <span>{isAdmin ? 'Super Admin' : 'Active Pass'}</span>
                  </span>
                  {profile?.licenseKey && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                      <Key className="w-3 h-3 text-cyan-400" />
                      <span className="truncate max-w-[100px]">{profile.licenseKey}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Quick App Preferences */}
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">App Preferences</p>
              
              {/* Theme Mode Toggle */}
              <div className="flex items-center justify-between p-3 rounded-2xl bg-[#0f172a] border border-slate-800/80">
                <div className="flex items-center gap-3">
                  {isDarkMode ? <Moon className="w-4 h-4 text-violet-400" /> : <Sun className="w-4 h-4 text-amber-400" />}
                  <div>
                    <span className="text-xs font-bold text-white block">Theme Mode</span>
                    <span className="text-[10px] text-slate-400">{isDarkMode ? 'AMOLED Dark Mode' : 'Light Mode'}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="px-3 py-1 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 text-violet-300 border border-violet-500/40 text-xs font-bold transition cursor-pointer"
                >
                  Switch
                </button>
              </div>

              {/* Sound Audio Effects */}
              <div className="flex items-center justify-between p-3 rounded-2xl bg-[#0f172a] border border-slate-800/80">
                <div>
                  <span className="text-xs font-bold text-white block">Sound & Vibrations</span>
                  <span className="text-[10px] text-slate-400">Feedback for interactions</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSoundEnabled(!soundEnabled);
                    setHapticsEnabled(!hapticsEnabled);
                    showToast(soundEnabled ? 'Audio muted' : 'Audio enabled', 'info');
                  }}
                  className={`px-3 py-1 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    soundEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {soundEnabled ? 'Enabled' : 'Muted'}
                </button>
              </div>
            </div>

            {/* Action Buttons: Sign up / Switch with Google & Logout */}
            <div className="pt-2 space-y-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setShowProfileModal(false);
                  openSignInBox();
                }}
                className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs sm:text-sm shadow-md transition cursor-pointer"
              >
                <Mail className="w-4 h-4 text-slate-950 stroke-[2.5]" />
                <span>Open Sign In Box (Gmail & Password)</span>
              </button>

              <button
                type="button"
                onClick={handleGoogleAction}
                className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-2xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs sm:text-sm shadow-md transition cursor-pointer"
              >
                <GoogleIcon className="w-4 h-4" />
                <span>Sign In / Switch Google Account</span>
              </button>

              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 hover:text-white font-bold text-xs sm:text-sm transition cursor-pointer disabled:opacity-50"
              >
                <LogOut className="w-4 h-4 text-rose-400" />
                <span>{isLoggingOut ? 'Logging out...' : 'Log Out from Account'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
