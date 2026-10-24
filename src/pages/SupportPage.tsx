import React from 'react';
import {
  Mail,
  Phone,
  Send,
  ShieldCheck
} from 'lucide-react';

export const SupportPage: React.FC = () => {
  return (
    <div className="max-w-4xl mx-auto py-6 sm:py-8 px-2 sm:px-4 space-y-6 animate-fadeIn font-bold select-none">
      {/* Header */}
      <div className="text-center space-y-1.5 max-w-xl mx-auto">
        <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase">
          Support
        </h1>
        <p className="text-xs text-slate-400">
          Official help and contact channels
        </p>
      </div>

      {/* Official Support Channels */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {/* Email Support */}
        <div className="p-4 rounded-2xl border border-white/10 bg-[#0a0f1d] shadow-sm space-y-2 hover:border-rose-400/50 transition">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-rose-400" />
            <span className="text-xs font-black text-white">
              Email Support
            </span>
          </div>
          <a
            href="mailto:helpstudyalphapro1065@gmail.com?subject=Study%20Alpha%20Pro%20Query"
            className="flex items-center gap-2 text-xs text-rose-400 font-mono font-bold bg-rose-950/40 hover:bg-rose-900/50 p-2.5 rounded-xl border border-rose-900/50 transition"
          >
            <Mail className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">helpstudyalphapro1065@gmail.com</span>
          </a>
        </div>

        {/* WhatsApp Business Direct */}
        <div className="p-4 rounded-2xl border border-white/10 bg-[#0a0f1d] shadow-sm space-y-2 hover:border-emerald-400/50 transition">
          <div className="flex items-center gap-2 text-emerald-400">
            <Phone className="w-4 h-4 text-emerald-400" />
            <span className="text-xs font-black text-white">
              WhatsApp Business
            </span>
          </div>
          <a
            href="https://wa.me/918249953796?text=Hello%20Study%20Alpha%20Pro"
            target="_blank"
            rel="noreferrer"
            className="block text-xs text-emerald-400 font-mono font-bold bg-emerald-950/40 hover:bg-emerald-900/50 p-2.5 rounded-xl border border-emerald-900/50 transition"
          >
            WhatsApp Business: 8249953796
          </a>
        </div>

        {/* Telegram Direct */}
        <div className="p-4 rounded-2xl border border-white/10 bg-[#0a0f1d] shadow-sm space-y-2 hover:border-sky-400/50 transition sm:col-span-2 lg:col-span-1">
          <div className="flex items-center gap-2 text-sky-400">
            <Send className="w-4 h-4 text-sky-400" />
            <span className="text-xs font-black text-white">
              Telegram Direct
            </span>
          </div>
          <a
            href="https://t.me/ItsDSlegend1065"
            target="_blank"
            rel="noreferrer"
            className="block text-xs text-sky-400 font-mono font-bold bg-sky-950/40 hover:bg-sky-900/50 p-2.5 rounded-xl border border-sky-900/50 transition"
          >
            @ItsDSlegend1065
          </a>
        </div>
      </div>

      {/* Free Access Note */}
      <div className="p-4 rounded-2xl border border-white/10 bg-[#0a0f1d] flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-400 shrink-0">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-xs font-black text-white uppercase">Direct Free Access</h3>
          <p className="text-[11px] text-slate-400 font-bold">
            All study notes and video lectures are accessible directly without sign-in.
          </p>
        </div>
      </div>
    </div>
  );
};
