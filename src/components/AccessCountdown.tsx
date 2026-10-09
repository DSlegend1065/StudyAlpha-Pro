import React from 'react';
import { ShieldCheck, Sparkles, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface AccessCountdownProps {
  onOpenKeyModal?: () => void;
}

export const AccessCountdown: React.FC<AccessCountdownProps> = () => {
  const { profile, isAdmin } = useAuth();

  return (
    <div className="relative overflow-hidden rounded-3xl border border-slate-200 dark:border-emerald-500/30 bg-white dark:bg-slate-950/90 p-5 md:p-6 shadow-md dark:shadow-2xl dark:shadow-emerald-950/20 backdrop-blur-3xl transition-all">
      {/* Soft Glow Background */}
      <div className="absolute -right-10 -top-10 h-44 w-44 rounded-full blur-3xl opacity-20 pointer-events-none bg-emerald-400" />

      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Left: Student Status */}
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border shadow-lg bg-emerald-500/20 border-emerald-500/40 text-emerald-600 dark:text-emerald-300">
            {isAdmin ? <ShieldCheck className="w-6 h-6" /> : <Sparkles className="w-6 h-6" />}
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider border bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
                {isAdmin ? 'ADMIN UNLIMITED' : '100% UNLOCKED STUDENT ACCESS'}
              </span>
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mt-1">
              {profile?.displayName || 'Student Account'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
              All Lectures, Notes, DPPS &amp; Question Banks are active
            </p>
          </div>
        </div>

        {/* Right: Unrestricted Access Badge */}
        <div className="flex items-center gap-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 px-4 py-2.5 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-5 h-5 text-emerald-500 dark:text-emerald-400 shrink-0" />
          <div className="text-left sm:text-right">
            <span className="text-[10px] font-black uppercase tracking-wider block text-emerald-600 dark:text-emerald-400">
              STATUS
            </span>
            <span className="text-xs font-black text-slate-900 dark:text-white">
              Permanent Free Access Active
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
