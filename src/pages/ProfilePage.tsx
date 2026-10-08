import React, { useState } from 'react';
import { Key, ShieldCheck, Moon, Sun, Volume2, VolumeX, Smartphone, LogOut, CheckCircle, Clock, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface ProfilePageProps {
  onNavigateToAdmin?: () => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({ onNavigateToAdmin }) => {
  const { profile, user, logout, theme, setTheme, soundEnabled, setSoundEnabled, hapticsEnabled, setHapticsEnabled, redeemActivationKey, remainingMs, isAdmin } = useAuth();

  const [keyInput, setKeyInput] = useState('');
  const [keyMsg, setKeyMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim()) return;

    playSound('tap', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    const res = await redeemActivationKey(keyInput);
    if (res.success) {
      playSound('key', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      setKeyMsg({ type: 'success', text: res.message });
      setKeyInput('');
    } else {
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      setKeyMsg({ type: 'error', text: res.message });
    }
  };

  const remainingDays = Math.ceil(remainingMs / (1000 * 60 * 60 * 24));

  return (
    <div className="space-y-6 pb-20 md:pb-8 max-w-3xl mx-auto">
      {/* Account Info Card - AMOLED Pure Black */}
      <div className="rounded-3xl border border-white/10 bg-[#000000] p-6 shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4 text-center sm:text-left">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-600 text-2xl font-black text-white shadow-lg">
            {profile?.displayName?.[0]?.toUpperCase() || 'S'}
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">{profile?.displayName || 'Student User'}</h2>
            <p className="text-xs text-slate-400">{profile?.email || user?.email || 'Guest Session'}</p>
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-violet-500/15 border border-violet-500/30 px-3 py-0.5 text-xs font-bold text-violet-300 uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{profile?.tier || 'Normal'} Pass</span>
            </div>
          </div>
        </div>

        <button
          onClick={logout}
          className="flex items-center gap-2 rounded-xl bg-rose-500/15 border border-rose-500/30 px-4 py-2.5 text-xs font-bold text-rose-300 hover:bg-rose-600 hover:text-white btn-bounce shrink-0 shadow-sm"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Access Status Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-2xl border border-white/10 bg-[#000000] p-4 text-center">
          <Clock className="w-6 h-6 text-indigo-400 mx-auto mb-1" />
          <span className="text-xl font-extrabold text-white block">
            {isAdmin ? 'Unlimited' : `${remainingDays} Days Left`}
          </span>
          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Remaining Validity</span>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#000000] p-4 text-center">
          <Sparkles className="w-6 h-6 text-amber-400 mx-auto mb-1" />
          <span className="text-xl font-extrabold text-white block uppercase">{profile?.tier || 'Normal'}</span>
          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Key Access Level</span>
        </div>
      </div>

      {/* License Key Redemption Section */}
      <div className="rounded-3xl border border-white/10 bg-[#000000] p-6 shadow-xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
            <Key className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">License & Activation Key</h3>
            <p className="text-xs text-slate-400">Redeem Normal (28 Days) or VIP (1 Year) Access Keys</p>
          </div>
        </div>

        {keyMsg && (
          <div
            className={`rounded-xl p-3 text-xs flex items-center gap-2 ${
              keyMsg.type === 'success'
                ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/15 border border-rose-500/30 text-rose-300'
            }`}
          >
            <CheckCircle className="w-4 h-4 shrink-0" />
            <span>{keyMsg.text}</span>
          </div>
        )}

        <form onSubmit={handleKeySubmit} className="flex gap-2">
          <input
            type="text"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="e.g. NORM-2026-8812-9901 or VIP-2026-7788-1122"
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs font-mono tracking-wider text-amber-300 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 px-5 py-2.5 text-xs font-bold text-white shadow hover:from-amber-500 hover:to-orange-500 btn-bounce shrink-0"
          >
            Redeem Key
          </button>
        </form>

        {isAdmin && onNavigateToAdmin && (
          <div className="pt-3 border-t border-amber-500/20 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-amber-300 font-semibold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-rose-400" />
              Administrator Privileges Active (Unlimited Access)
            </span>
            <button
              type="button"
              onClick={onNavigateToAdmin}
              className="w-full sm:w-auto rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 px-4 py-2 text-xs font-bold text-white shadow hover:from-rose-500 hover:to-pink-500 btn-bounce flex items-center justify-center gap-1.5"
            >
              <Key className="w-3.5 h-3.5" />
              <span>Open Key Inventory & Generator</span>
            </button>
          </div>
        )}
      </div>

      {/* App Preferences & Settings */}
      <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-xl space-y-4">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider">
          App Preferences
        </h3>

        <div className="space-y-3">
          {/* Theme Mode */}
          <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-950/80 border border-slate-800">
            <div className="flex items-center gap-3">
              <Moon className="w-4 h-4 text-violet-400" />
              <div>
                <span className="text-xs font-bold text-white block">Theme Mode</span>
                <span className="text-[10px] text-slate-400 capitalize">{theme} theme active</span>
              </div>
            </div>
            <div className="flex rounded-xl bg-slate-900 p-1 border border-slate-800 text-xs">
              <button
                onClick={() => setTheme('amoled')}
                className={`px-3 py-1 rounded-lg transition ${theme === 'amoled' ? 'bg-violet-600 text-white font-bold' : 'text-slate-400'}`}
              >
                AMOLED
              </button>
              <button
                onClick={() => setTheme('dark')}
                className={`px-3 py-1 rounded-lg transition ${theme === 'dark' ? 'bg-violet-600 text-white font-bold' : 'text-slate-400'}`}
              >
                Dark
              </button>
            </div>
          </div>

          {/* Sound Audio Effects */}
          <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-950/80 border border-slate-800">
            <div className="flex items-center gap-3">
              {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
              <div>
                <span className="text-xs font-bold text-white block">Audio Effects</span>
                <span className="text-[10px] text-slate-400">Synthesized click feedback</span>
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
