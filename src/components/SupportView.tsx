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
import { GmailLogo } from './GmailLogo';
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

      {/* Top Action Card */}
      <div className="space-y-4">
        {/* Card 1: 69-Hour Free Key Pass (Watch Ad) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 sm:p-6 rounded-3xl border border-amber-500/30 dark:border-amber-500/20 bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-transparent shadow-xs">
          <div className="space-y-1 max-w-xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold text-[10px] uppercase tracking-wider">
              <Clock className="w-3 h-3" />
              <span>Instant 69-Hour Pass</span>
            </div>
            <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
              Get 69-Hour Free Access Key
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
              Click below to watch a short sponsored ad page for 4 minutes and instantly unlock 69 hours of unrestricted full-app access.
            </p>
          </div>

          <div className="shrink-0 pt-2 sm:pt-0">
            {onOpenAdModal && canGenerateKey ? (
              <button
                onClick={onOpenAdModal}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-black text-xs shadow-md transition-all active:scale-95"
              >
                <Key className="w-4 h-4" />
                <span>Get 69h Free Key</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold text-xs">
                <ShieldCheck className="w-4 h-4" />
                <span>69h Key Active</span>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="space-y-4">
        <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
          Official Support Channels
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          
          {/* Gmail Email Support */}
          <div className="p-4 rounded-2xl border border-rose-500/25 dark:border-rose-500/20 bg-white dark:bg-[#0a0a0a] shadow-xs space-y-2 hover:border-rose-500/40 transition">
            <div className="flex items-center gap-2.5">
              <GmailLogo className="w-5 h-5 shrink-0" />
              <span className="text-xs font-black text-slate-900 dark:text-white">Gmail Email Support</span>
            </div>
            <a
              href="mailto:helpstudyalphapro1065@gmail.com?subject=Study%20Alpha%20Pro%20Query%20Support"
              className="flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400 font-mono font-bold bg-rose-50/70 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/40 p-2.5 rounded-xl border border-rose-200/80 dark:border-rose-900/50 transition group/mail cursor-pointer"
              title="Click to send email to helpstudyalphapro1065@gmail.com"
            >
              <GmailLogo className="w-4 h-4 shrink-0" />
              <span className="truncate">helpstudyalphapro1065@gmail.com</span>
            </a>
            <p className="text-[11px] text-slate-400 font-medium">
              Official email channel for help, batch inquiries, and queries via email support.
            </p>
          </div>

          {/* WhatsApp Support */}
          <div className="p-4 rounded-2xl border border-emerald-500/25 dark:border-emerald-500/20 bg-white dark:bg-[#0a0a0a] shadow-xs space-y-2 hover:border-emerald-500/40 transition">
            <div className="flex items-center gap-2.5 text-emerald-600 dark:text-emerald-400">
              <WhatsAppIcon className="w-5 h-5 shrink-0" />
              <span className="text-xs font-black text-slate-900 dark:text-white">WhatsApp Owner Direct</span>
            </div>
            <a
              href="https://wa.me/918018222106?text=Hello%20Study%20Alpha%20Pro%20Support"
              target="_blank"
              rel="noreferrer"
              className="block text-xs text-emerald-600 dark:text-emerald-400 font-mono font-bold bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 p-2.5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 transition cursor-pointer"
            >
              WhatsApp: 8018222106 (WhatsApp Only)
            </a>
            <p className="text-[11px] text-slate-400 font-medium">
              Ask directly for batch activation keys, renewal, and VIP student access.
            </p>
          </div>

          {/* Telegram Support */}
          <div className="p-4 rounded-2xl border border-sky-500/25 dark:border-sky-500/20 bg-white dark:bg-[#0a0a0a] shadow-xs space-y-2 hover:border-sky-500/40 transition sm:col-span-2 lg:col-span-1">
            <div className="flex items-center gap-2.5 text-sky-600 dark:text-sky-400">
              <Send className="w-4 h-4" />
              <span className="text-xs font-black text-slate-900 dark:text-white">Telegram Direct Support</span>
            </div>
            <a
              href="https://t.me/ItsDSlegend1065"
              target="_blank"
              rel="noreferrer"
              className="block text-xs text-sky-600 dark:text-sky-400 font-mono font-bold bg-sky-50/70 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/40 p-2.5 rounded-xl border border-slate-100 dark:border-white/10 transition cursor-pointer"
            >
              Telegram: @ItsDSlegend1065
            </a>
            <p className="text-[11px] text-slate-400 font-medium">
              Instant help with video lecture streaming, notes downloads, and updates.
            </p>
          </div>

        </div>
      </div>

    </div>
  );
};
