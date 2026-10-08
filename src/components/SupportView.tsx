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
        <span className="text-xs font-black uppercase tracking-wider text-blue-600 bg-blue-50 px-3 py-1 rounded-full border border-blue-100">
          Support &amp; Official Channels
        </span>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
          Get In Touch with Study Alpha Pro
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 font-medium leading-relaxed">
          Need help with Class 10th batches, experiencing access issues, or want to join our academic community? Reach out through our official channels.
        </p>
      </div>

      {/* Top 2 Action Cards */}
      <div className="space-y-4">
        
        {/* Card 1: 25-Hour Free Key Pass (Watch Ad) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 sm:p-6 rounded-3xl border border-amber-200/80 bg-gradient-to-r from-amber-50/50 via-white to-orange-50/30 shadow-xs hover:shadow-md transition">
          <div className="flex items-start sm:items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 border border-amber-200">
              {canGenerateKey ? <Sparkles className="w-6 h-6" /> : <Lock className="w-6 h-6 text-rose-500" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-slate-900">
                  {canGenerateKey ? '25-Hour Free Access Key' : 'Key Generation Locked'}
                </h3>
                <span className={`rounded px-2 py-0.5 text-[10px] font-black uppercase ${
                  canGenerateKey ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                }`}>
                  {canGenerateKey ? 'FREE 25 HOURS' : 'LOCKED UNTIL EXPIRY'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1 font-medium">
                {canGenerateKey
                  ? 'Watch 4 minutes of sponsored video and pop-up ads to instantly unlock 25 hours of free full access.'
                  : 'You already have an active access pass. Re-generating a key is locked until your current pass completely expires.'}
              </p>
            </div>
          </div>

          <button
            onClick={onOpenAdModal || onOpenKeyModal}
            className={`flex items-center justify-center gap-2 rounded-2xl px-6 py-3 text-xs font-black uppercase tracking-wider transition active:scale-95 shadow-md shrink-0 ${
              canGenerateKey
                ? 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 shadow-amber-500/20'
                : 'bg-slate-900 hover:bg-slate-800 text-white shadow-slate-900/20'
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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 sm:p-6 rounded-3xl border border-slate-200/80 bg-white shadow-xs hover:shadow-md transition">
          <div className="flex items-start sm:items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 border border-sky-100">
              <Send className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-slate-900">Official Telegram Channel</h3>
                <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-black text-sky-800 uppercase">
                  JOIN NOW
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1 font-medium">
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
          <div className="p-4 rounded-2xl border border-slate-200/80 bg-white shadow-xs space-y-2">
            <div className="flex items-center gap-2.5 text-emerald-600">
              <WhatsAppIcon className="w-5 h-5 shrink-0" />
              <span className="text-xs font-black text-slate-900">WhatsApp Owner Direct</span>
            </div>
            <p className="text-xs text-slate-600 font-mono font-bold bg-slate-50 p-2.5 rounded-xl border border-slate-100">
              WhatsApp: 8018222106 (WhatsApp Only)
            </p>
            <p className="text-[11px] text-slate-400 font-medium">
              Ask directly for batch activation keys, renewal, and VIP student access.
            </p>
          </div>

          {/* Telegram Support */}
          <div className="p-4 rounded-2xl border border-slate-200/80 bg-white shadow-xs space-y-2">
            <div className="flex items-center gap-2.5 text-sky-600">
              <Send className="w-4 h-4" />
              <span className="text-xs font-black text-slate-900">Telegram Direct Support</span>
            </div>
            <p className="text-xs text-slate-600 font-mono font-bold bg-slate-50 p-2.5 rounded-xl border border-slate-100">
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
