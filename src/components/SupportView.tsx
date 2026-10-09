import React from 'react';
import {
  Key,
  Send,
  ShieldCheck,
  Sparkles,
  ExternalLink,
  Clock,
  PhoneCall,
  ChevronRight,
  Lock
} from 'lucide-react';
import { WhatsAppIcon } from './WhatsAppIcon';
import { useAuth } from '../context/AuthContext';

interface SupportViewProps {
  onOpenKeyModal: () => void;
  onOpenAdModal?: () => void;
}

export const SupportView: React.FC<SupportViewProps> = ({ onOpenKeyModal, onOpenAdModal }) => {
  const { canGenerateKey } = useAuth();
  return (
    <div className="max-w-4xl mx-auto py-6 sm:py-10 px-4 space-y-8 animate-fadeIn font-sans">
      
      {/* Header Info */}
      <div className="text-center space-y-2 max-w-2xl mx-auto">
        <span className="text-xs font-black uppercase tracking-wider text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-3 py-1 rounded-full border border-blue-100 dark:border-blue-900/50">
          Support &amp; Official Channels
        </span>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
          Get In Touch with Study Alpha Pro
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
          Need help with Class 10th batches, experiencing access issues, or want to join our academic community? Reach out through our official channels.
        </p>
      </div>

      {/* Top 2 Action Cards */}
      <div className="space-y-4">
        
        {/* Card 1: 25-Hour Free Key Pass (Watch Ad) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 sm:p-6 rounded-3xl border border-amber-200/80 dark:border-amber-500/30 bg-gradient-to-r from-amber-50/50 via-white to-orange-50/30 dark:from-amber-950/20 dark:via-[#0a0a0a] dark:to-orange-950/20 shadow-xs hover:shadow-md transition">
          <div className="flex items-start sm:items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800/60">
              {canGenerateKey ? <Sparkles className="w-6 h-6" /> : <Lock className="w-6 h-6 text-rose-500" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {canGenerateKey ? '25-Hour Free Access Key' : 'Key Generation Locked'}
                </h3>
                <span className={`rounded px-2 py-0.5 text-[10px] font-black uppercase ${
                  canGenerateKey ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300' : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                }`}>
                  {canGenerateKey ? 'FREE 25 HOURS' : 'LOCKED UNTIL EXPIRY'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-medium">
                {canGenerateKey
                  ? 'Watch 4 minutes of sponsored video and pop-up ads to instantly unlock 25 hours of free full access.'
                  : 'You already have an active access pass. Re-generating a key is locked until your current pass completely expires.'}
              </p>
            </div>
          </div>

          <button
            onClick={onOpenAdModal || onOpenKeyModal}
            className={`flex items-center justify-center gap-2 rounded-2xl px-6 py-3 text-xs font-black uppercase tracking-wider transition active:scale-95 shadow-md shrink-0 cursor-pointer ${
              canGenerateKey
                ? 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 shadow-amber-500/20'
                : 'bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white shadow-slate-900/20'
            }`}
          >
            {canGenerateKey ? (
              <>
                <span>WATCH SPONSORED ADS (4 MIN)</span>
                <ChevronRight className="w-4 h-4 font-black" />
              </>
            ) : (
              <>
                <Lock className="w-4 h-4 text-rose-400" />
                <span>VIEW ACTIVE STATUS</span>
              </>
            )}
          </button>
        </div>

        {/* Card 2: Official Telegram Channel */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 sm:p-6 rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#0a0a0a] shadow-xs hover:shadow-md transition">
          <div className="flex items-start sm:items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 border border-sky-100 dark:border-sky-800/60">
              <Send className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-slate-900 dark:text-white">Official Telegram Channel</h3>
                <span className="rounded bg-sky-100 dark:bg-sky-950/60 px-2 py-0.5 text-[10px] font-black text-sky-800 dark:text-sky-300 uppercase">
                  JOIN NOW
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-medium">
                Join our Telegram for instant class notifications, PDF notes, test updates, and direct support.
              </p>
            </div>
          </div>

          <a
            href="https://t.me/Studyalphapro"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 rounded-2xl bg-sky-500 hover:bg-sky-400 text-white px-6 py-3 text-xs font-black uppercase tracking-wider transition active:scale-95 shadow-md shadow-sky-500/20 shrink-0"
          >
            <span>JOIN CHANNEL</span>
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>

      </div>

      {/* Official Channels List */}
      <div className="space-y-4">
        <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
          Official Support Channels
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          
          {/* WhatsApp Support */}
          <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#0a0a0a] shadow-xs space-y-2">
            <div className="flex items-center gap-2.5 text-emerald-600 dark:text-emerald-400">
              <WhatsAppIcon className="w-5 h-5 shrink-0" />
              <span className="text-xs font-black text-slate-900 dark:text-white">WhatsApp Owner Direct</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 font-mono font-bold bg-slate-50 dark:bg-slate-900/60 p-2.5 rounded-xl border border-slate-100 dark:border-white/10">
              WhatsApp: 8018222106 (WhatsApp Only)
            </p>
            <p className="text-[11px] text-slate-400 font-medium">
              Ask directly for batch activation keys, renewal, and VIP student access.
            </p>
          </div>

          {/* Telegram Support */}
          <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#0a0a0a] shadow-xs space-y-2">
            <div className="flex items-center gap-2.5 text-sky-600 dark:text-sky-400">
              <Send className="w-4 h-4" />
              <span className="text-xs font-black text-slate-900 dark:text-white">Telegram Direct Support</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 font-mono font-bold bg-slate-50 dark:bg-slate-900/60 p-2.5 rounded-xl border border-slate-100 dark:border-white/10">
              Telegram: @ItsDSlegend1065
            </p>
            <p className="text-[11px] text-slate-400 font-medium">
              Instant help with video lecture streaming, notes downloads, and updates.
            </p>
          </div>

        </div>
      </div>

    </div>
  );
};
