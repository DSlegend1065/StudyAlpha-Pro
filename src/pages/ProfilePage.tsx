import { ShieldCheck, Moon, Volume2, VolumeX, Smartphone, LogOut, Sparkles, CheckCircle2, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { GoogleIcon } from '../components/GoogleIcon';
import { IntelligentKeyMonitorCard } from '../components/IntelligentKeyMonitorCard';

interface ProfilePageProps {
  onNavigateToAdmin?: () => void;
  onOpenKeyModal?: () => void;
  onOpenAdModal?: () => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({ onNavigateToAdmin, onOpenKeyModal, onOpenAdModal }) => {
  const { profile, user, logout, loginWithGoogle, theme, setTheme, soundEnabled, setSoundEnabled, hapticsEnabled, setHapticsEnabled, isAdmin, openSignInBox } = useAuth();
  const { showToast } = useToast();

  const handleLogout = async () => {
    try {
      showToast('Logging out...', 'info');
      await logout();
      showToast('Logged out successfully', 'info');
    } catch {
      showToast('Logged out', 'info');
    }
  };

  const handleGoogle = () => {
    openSignInBox();
  };

  return (
    <div className="space-y-6 pb-20 md:pb-8 max-w-3xl mx-auto">
      {/* Account Info Card - AMOLED Pure Black */}
      <div className="rounded-3xl border border-white/10 bg-[#000000] p-6 shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4 text-center sm:text-left">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-600 text-2xl font-black text-white shadow-lg shrink-0">
            {profile?.displayName?.[0]?.toUpperCase() || 'S'}
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">{profile?.displayName || 'Student User'}</h2>
            <p className="text-xs text-slate-400">{profile?.email || user?.email || 'Active Student'}</p>
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3 py-0.5 text-xs font-bold text-emerald-300 uppercase tracking-wider">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isAdmin ? 'Admin Unlimited' : '100% Free Access Unlocked'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={openSignInBox}
            className="flex items-center gap-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 px-3 py-2 text-xs font-black shrink-0 shadow-sm cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Sign In Box</span>
          </button>

          <button
            onClick={handleGoogle}
            className="flex items-center gap-2 rounded-xl bg-white hover:bg-slate-100 text-slate-900 px-3 py-2 text-xs font-bold shrink-0 shadow-sm cursor-pointer"
          >
            <GoogleIcon className="w-3.5 h-3.5" />
            <span>Google</span>
          </button>

          <button
            onClick={handleLogout}
            className="flex items-center gap-2 rounded-xl bg-rose-500/15 border border-rose-500/30 px-4 py-2 text-xs font-bold text-rose-300 hover:bg-rose-600 hover:text-white btn-bounce shrink-0 shadow-sm cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Intelligent Key Monitor & Live Countdown Card */}
      <IntelligentKeyMonitorCard
        onOpenKeyModal={onOpenKeyModal}
        onOpenAdModal={onOpenAdModal}
      />

      {/* Access Status Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-2xl border border-white/10 bg-[#000000] p-4 text-center">
          <ShieldCheck className="w-6 h-6 text-emerald-400 mx-auto mb-1" />
          <span className="text-xl font-extrabold text-white block">
            {isAdmin ? 'Unlimited Admin' : 'Permanent Active'}
          </span>
          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Access Status</span>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#000000] p-4 text-center">
          <Sparkles className="w-6 h-6 text-amber-400 mx-auto mb-1" />
          <span className="text-xl font-extrabold text-white block uppercase">
            {isAdmin ? 'Super Admin' : 'Full Student Pass'}
          </span>
          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Study Access Level</span>
        </div>
      </div>

      {/* Administrator Shortcut if Admin */}
      {isAdmin && onNavigateToAdmin && (
        <div className="rounded-2xl border border-blue-500/30 bg-blue-950/20 p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span className="text-xs text-blue-300 font-bold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-400" />
            <span>Administrator Privileges Active (Unlimited Access)</span>
          </span>
          <button
            type="button"
            onClick={onNavigateToAdmin}
            className="rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-bold text-white shadow btn-bounce flex items-center gap-1.5 cursor-pointer"
          >
            <span>Open Admin Portal</span>
          </button>
        </div>
      )}

      {/* App Preferences & Settings */}
      <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-xl space-y-4">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider">
          App Preferences
        </h3>

        <div className="space-y-3">
          {/* Theme Mode - Fixed AMOLED Dark Mode */}
          <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-950/80 border border-slate-800">
            <div className="flex items-center gap-3">
              <Moon className="w-4 h-4 text-violet-400" />
              <div>
                <span className="text-xs font-bold text-white block">Theme Mode</span>
                <span className="text-[10px] text-slate-400">Native AMOLED Dark Mode Active</span>
              </div>
            </div>
            <div className="flex items-center px-3 py-1 rounded-xl bg-violet-600/20 border border-violet-500/40 text-xs font-bold text-violet-300 font-mono">
              AMOLED DARK
            </div>
          </div>

          {/* Sound Audio Effects */}
          <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-950/80 border border-slate-800">
            <div className="flex items-center gap-3">
              {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
              <div>
                <span className="text-xs font-bold text-white block">Audio Effects</span>
                <span className="text-[10px] text-slate-400">Synthesized audio feedback</span>
              </div>
            </div>
            <input
              type="checkbox"
              checked={soundEnabled}
              onChange={(e) => setSoundEnabled(e.target.checked)}
              className="h-5 w-5 rounded border-slate-700 bg-slate-900 text-violet-600 cursor-pointer"
            />
          </div>

          {/* Haptic Vibrations */}
          <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-950/80 border border-slate-800">
            <div className="flex items-center gap-3">
              <Smartphone className="w-4 h-4 text-cyan-400" />
              <div>
                <span className="text-xs font-bold text-white block">Haptic Vibrations</span>
                <span className="text-[10px] text-slate-400">Vibration feedback for touch interactions</span>
              </div>
            </div>
            <input
              type="checkbox"
              checked={hapticsEnabled}
              onChange={(e) => setHapticsEnabled(e.target.checked)}
              className="h-5 w-5 rounded border-slate-700 bg-slate-900 text-violet-600 cursor-pointer"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
