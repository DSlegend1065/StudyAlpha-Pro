import React from 'react';
import { Clock, ShieldCheck, Key, AlertTriangle, Sparkles, Infinity } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface AccessCountdownProps {
  onOpenKeyModal: () => void;
}

export const AccessCountdown: React.FC<AccessCountdownProps> = ({ onOpenKeyModal }) => {
  const { profile, isAdmin, remainingMs, soundEnabled, hapticsEnabled } = useAuth();

  const formatCountdown = (ms: number) => {
    if (ms <= 0) return { days: 0, hours: 0, mins: 0, secs: 0 };
    const totalSecs = Math.floor(ms / 1000);
    const days = Math.floor(totalSecs / (24 * 3600));
    const hours = Math.floor((totalSecs % (24 * 3600)) / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    return { days, hours, mins, secs };
  };

  const { days, hours, mins, secs } = formatCountdown(remainingMs);
  const isVip = profile?.tier === 'vip';
  const isExpired = remainingMs === 0 && !isAdmin;

  return (
    <div className="relative overflow-hidden rounded-3xl border border-slate-200 dark:border-sky-400/30 bg-white dark:bg-slate-950/90 p-5 md:p-6 shadow-md dark:shadow-2xl dark:shadow-sky-950/40 backdrop-blur-3xl transition-all">
      {/* Light Blue Prism Refraction Background */}
      <div className={`absolute -right-10 -top-10 h-44 w-44 rounded-full blur-3xl opacity-20 pointer-events-none ${isVip ? 'bg-amber-500' : 'bg-sky-400'}`} />

      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Left: Student Status */}
        <div className="flex items-center gap-3">
          <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border shadow-lg ${
            isAdmin
              ? 'bg-rose-500/20 border-rose-500/40 text-rose-500 dark:text-rose-300'
              : isVip
              ? 'bg-amber-500/20 border-amber-500/40 text-amber-500 dark:text-amber-300'
              : 'bg-sky-500/20 border-sky-400/40 text-sky-600 dark:text-sky-300'
          }`}>
            {isAdmin ? <ShieldCheck className="w-6 h-6" /> : isVip ? <Sparkles className="w-6 h-6" /> : <Clock className="w-6 h-6" />}
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider border ${
                isAdmin
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'
                  : isVip
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-300'
                  : 'bg-sky-500/10 border-sky-400/30 text-sky-600 dark:text-sky-300'
              }`}>
                {isAdmin ? 'ADMIN UNLIMITED' : isVip ? 'VIP PASS (1 YEAR)' : 'NORMAL PASS (28 DAYS)'}
              </span>
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mt-1">
              {profile?.displayName || 'Student Account'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              Key: <span className="text-sky-600 dark:text-sky-200 font-bold">{profile?.licenseKey || 'Active Student Pass'}</span>
            </p>
          </div>
        </div>

        {/* Right: Access Status Display */}
        {isAdmin || profile?.licenseKey ? (
          <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 dark:bg-slate-900/90 border border-emerald-200 dark:border-emerald-500/30 px-5 py-3 text-right">
            <div>
              <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-widest block">
                {isAdmin ? 'ADMIN ACCESS' : 'STARTING KEY ACTIVATED'}
              </span>
              <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 justify-end">
                <span>100% FREE ACCESS</span>
                <Sparkles className="w-4 h-4 text-emerald-500 dark:text-emerald-400 inline" />
              </span>
            </div>
          </div>
        ) : isExpired ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/40 p-3.5 text-rose-700 dark:text-rose-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-rose-500 dark:text-rose-400 shrink-0 animate-bounce" />
              <div>
                <span className="text-xs font-bold text-slate-900 dark:text-white block">ACCESS EXPIRED</span>
                <span className="text-[10px] text-rose-600 dark:text-rose-300">Redeem a key code to unlock study materials</span>
              </div>
            </div>
            <button
              onClick={() => {
                playSound('tap', soundEnabled);
                triggerHaptic('medium', hapticsEnabled);
                onOpenKeyModal();
              }}
              className="rounded-xl bg-rose-600 hover:bg-rose-500 px-3.5 py-2 text-xs font-bold text-white shadow-sm btn-bounce shrink-0 cursor-pointer"
            >
              Enter Key
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 sm:gap-3 rounded-2xl bg-slate-100 dark:bg-slate-900/90 border border-slate-200 dark:border-sky-400/25 p-3 shadow-inner">
            <div className="text-center px-2">
              <span className="text-lg sm:text-2xl font-black font-mono tracking-tight text-slate-900 dark:text-white block">{days}</span>
              <span className="text-[9px] font-bold text-slate-500 dark:text-sky-400/80 uppercase tracking-wider">Days</span>
            </div>
            <span className="text-slate-400 dark:text-sky-500/60 font-bold text-lg">:</span>

            <div className="text-center px-2">
              <span className="text-lg sm:text-2xl font-black font-mono tracking-tight text-slate-900 dark:text-white block">
                {hours.toString().padStart(2, '0')}
              </span>
              <span className="text-[9px] font-bold text-slate-500 dark:text-sky-400/80 uppercase tracking-wider">Hrs</span>
            </div>
            <span className="text-slate-400 dark:text-sky-500/60 font-bold text-lg">:</span>

            <div className="text-center px-2">
              <span className="text-lg sm:text-2xl font-black font-mono tracking-tight text-slate-900 dark:text-white block">
                {mins.toString().padStart(2, '0')}
              </span>
              <span className="text-[9px] font-bold text-slate-500 dark:text-sky-400/80 uppercase tracking-wider">Mins</span>
            </div>
            <span className="text-slate-400 dark:text-sky-500/60 font-bold text-lg">:</span>

            <div className="text-center px-2">
              <span className="text-lg sm:text-2xl font-black font-mono tracking-tight text-sky-600 dark:text-cyan-300 block animate-pulse">
                {secs.toString().padStart(2, '0')}
              </span>
              <span className="text-[9px] font-bold text-slate-500 dark:text-sky-400/80 uppercase tracking-wider">Secs</span>
            </div>

            <button
              onClick={() => {
                playSound('tap', soundEnabled);
                triggerHaptic('light', hapticsEnabled);
                onOpenKeyModal();
              }}
              className="ml-2 rounded-xl bg-sky-100 dark:bg-sky-500/20 border border-sky-300 dark:border-sky-400/30 p-2 text-sky-700 dark:text-sky-300 hover:bg-sky-600 hover:text-white btn-bounce shrink-0 cursor-pointer"
              title="Extend Access Key"
            >
              <Key className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
