import React from 'react';
import { motion } from 'framer-motion';
import {
  Mail,
  Phone,
  Send,
  ShieldCheck,
  Headphones,
  ArrowUpRight
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';

const FLUID_SPRING = { type: 'spring' as const, stiffness: 360, damping: 28, mass: 0.85 };

export const SupportPage: React.FC = () => {
  const { uiMode } = useStudy();
  const isOldUi = uiMode === 'old';

  if (isOldUi) {
    return (
      <div className="max-w-5xl mx-auto py-4 sm:py-6 px-1 space-y-6 font-sans text-zinc-100 select-none">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="relative rounded-[22px] bg-[#111111] border border-zinc-800/80 p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 overflow-hidden"
        >
          <div className="space-y-1.5 relative z-10">
            <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-emerald-400">
              <Headphones className="w-4 h-4" />
              <span>Help Desk</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Official{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-br from-emerald-300 to-emerald-500 drop-shadow-[0_0_16px_rgba(16,185,129,0.45)]">
                Support
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 max-w-xl">
              Reach out directly for batch assistance, Exclusive Vault access codes, or study resources.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center shrink-0 rounded-full bg-zinc-900 border border-emerald-500/35 px-4 py-2 text-xs font-bold uppercase tracking-wider text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.16)]">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Free Access Active</span>
          </div>
        </motion.div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Email Support */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
            whileHover={{ y: -4 }}
            className="group rounded-[22px] bg-[#111111] border border-zinc-800/80 hover:border-emerald-500/50 hover:shadow-[0_10px_30px_rgba(16,185,129,0.12)] p-5 flex flex-col justify-between gap-4 transition-all duration-200"
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-zinc-900 border border-emerald-500/35 text-emerald-400 flex items-center justify-center">
                <Mail className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white group-hover:text-emerald-400 transition-colors">
                  Email Support
                </h3>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Send questions or study resource requests anytime.
                </p>
              </div>
            </div>
            <a
              href="mailto:helpstudyalphapro1065@gmail.com?subject=Study%20Alpha%20Pro%20Query"
              className="inline-flex items-center justify-between gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2.5 text-xs font-bold text-black transition-colors shadow-[0_4px_12px_rgba(16,185,129,0.2)]"
            >
              <span className="truncate">helpstudyalphapro1065@gmail.com</span>
              <ArrowUpRight className="w-4 h-4 shrink-0 stroke-[2.5]" />
            </a>
          </motion.div>

          {/* WhatsApp Business */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.09, ease: [0.22, 1, 0.36, 1] }}
            whileHover={{ y: -4 }}
            className="group rounded-[22px] bg-[#111111] border border-zinc-800/80 hover:border-emerald-500/50 hover:shadow-[0_10px_30px_rgba(16,185,129,0.12)] p-5 flex flex-col justify-between gap-4 transition-all duration-200"
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-zinc-900 border border-emerald-500/35 text-emerald-400 flex items-center justify-center">
                <Phone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white group-hover:text-emerald-400 transition-colors">
                  WhatsApp Business
                </h3>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Request Exclusive Content codes and fast direct help.
                </p>
              </div>
            </div>
            <a
              href="https://wa.me/918249953796?text=Hello%20Study%20Alpha%20Pro"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-between gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2.5 text-xs font-bold text-black transition-colors shadow-[0_4px_12px_rgba(16,185,129,0.2)]"
            >
              <span>WhatsApp · 8249953796</span>
              <ArrowUpRight className="w-4 h-4 shrink-0 stroke-[2.5]" />
            </a>
          </motion.div>

          {/* Telegram Direct */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
            whileHover={{ y: -4 }}
            className="group rounded-[22px] bg-[#111111] border border-zinc-800/80 hover:border-emerald-500/50 hover:shadow-[0_10px_30px_rgba(16,185,129,0.12)] p-5 flex flex-col justify-between gap-4 transition-all duration-200"
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-zinc-900 border border-emerald-500/35 text-emerald-400 flex items-center justify-center">
                <Send className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white group-hover:text-emerald-400 transition-colors">
                  Telegram Direct
                </h3>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Connect on Telegram for fast announcements &amp; guidance.
                </p>
              </div>
            </div>
            <a
              href="https://t.me/ItsDSlegend1065"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-between gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2.5 text-xs font-bold text-black transition-colors shadow-[0_4px_12px_rgba(16,185,129,0.2)]"
            >
              <span>@ItsDSlegend1065</span>
              <ArrowUpRight className="w-4 h-4 shrink-0 stroke-[2.5]" />
            </a>
          </motion.div>
        </div>

        <div className="rounded-[22px] bg-[#111111] border border-zinc-800/80 p-4 sm:p-5 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <div className="font-bold text-white">Free Access Policy</div>
            <p className="text-zinc-400 leading-relaxed">
              All regular batches, notes, lectures, DPPs, and Q&amp;A banks open freely without any device keycode. Only the Exclusive Content folder requires an access code.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const isSudharshanUi = uiMode === 'sudharshan';

  if (isSudharshanUi) {
    return (
      <div className="max-w-5xl mx-auto py-4 sm:py-8 px-1 sm:px-2 space-y-6 select-none">
        {/* Header Bento Card */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={FLUID_SPRING}
          className="rounded-[24px] bg-[#0E1015] border border-amber-500/30 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_16px_40px_-14px_rgba(0,0,0,0.8)]"
        >
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-amber-500/12 border border-amber-500/30 px-3 py-1 text-[11px] font-bold text-amber-400">
              <Headphones className="w-3.5 h-3.5" />
              <span>Help Desk</span>
            </div>
            <h1 className="font-display-serif text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Official{' '}
              <span className="bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-500 bg-clip-text text-transparent">
                Support &amp; Contact
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 max-w-xl">
              Reach out directly for batch access codes, study resources, or live class assistance.
            </p>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-center shrink-0 rounded-full bg-[#141720] border border-amber-500/30 px-4 py-2 text-xs font-bold text-zinc-200">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>Direct Free Access Active</span>
          </div>
        </motion.div>

        {/* Official Support Channels Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {/* Email Support */}
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...FLUID_SPRING, delay: 0.04 }}
            className="coloros-folder-card rounded-[22px] bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75 p-5 sm:p-6 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3 relative z-10">
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-amber-400 to-amber-600 text-[#09090B] flex items-center justify-center shadow-md shadow-amber-500/20">
                  <Mail className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-bold text-amber-300">
                  Email
                </span>
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  Email Support
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Send questions or resource requests anytime.
                </p>
              </div>
            </div>

            <a
              href="mailto:helpstudyalphapro1065@gmail.com?subject=Study%20Alpha%20Pro%20Query"
              className="relative z-10 flex items-center justify-between gap-2 text-xs text-[#09090B] font-mono font-extrabold bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 hover:brightness-105 px-4 py-2.5 rounded-xl transition shadow-[0_6px_16px_-4px_rgba(245,158,11,0.35)]"
            >
              <span className="truncate">helpstudyalphapro1065@gmail.com</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </a>
          </motion.div>

          {/* WhatsApp Business Direct */}
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...FLUID_SPRING, delay: 0.08 }}
            className="coloros-folder-card rounded-[22px] bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75 p-5 sm:p-6 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3 relative z-10">
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-emerald-400 to-emerald-600 text-[#09090B] flex items-center justify-center shadow-md shadow-emerald-500/20">
                  <Phone className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-bold text-emerald-300">
                  WhatsApp
                </span>
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  WhatsApp Business
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Request SA-PRO access codes and quick help.
                </p>
              </div>
            </div>

            <a
              href="https://wa.me/918249953796?text=Hello%20Study%20Alpha%20Pro"
              target="_blank"
              rel="noreferrer"
              className="relative z-10 flex items-center justify-between gap-2 text-xs text-[#09090B] font-mono font-extrabold bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 hover:brightness-105 px-4 py-2.5 rounded-xl transition shadow-[0_6px_16px_-4px_rgba(245,158,11,0.35)]"
            >
              <span>WhatsApp: 8249953796</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </a>
          </motion.div>

          {/* Telegram Direct */}
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...FLUID_SPRING, delay: 0.12 }}
            className="coloros-folder-card rounded-[22px] bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75 p-5 sm:p-6 flex flex-col justify-between gap-4 sm:col-span-2 lg:col-span-1"
          >
            <div className="space-y-3 relative z-10">
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-sky-400 to-blue-600 text-white flex items-center justify-center shadow-md shadow-sky-500/20">
                  <Send className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-bold text-sky-300">
                  Telegram
                </span>
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  Telegram Direct
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Connect on Telegram for fast announcements &amp; guidance.
                </p>
              </div>
            </div>

            <a
              href="https://t.me/ItsDSlegend1065"
              target="_blank"
              rel="noreferrer"
              className="relative z-10 flex items-center justify-between gap-2 text-xs text-[#09090B] font-mono font-extrabold bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 hover:brightness-105 px-4 py-2.5 rounded-xl transition shadow-[0_6px_16px_-4px_rgba(245,158,11,0.35)]"
            >
              <span>@ItsDSlegend1065</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </a>
          </motion.div>
        </div>

        {/* Free Access Note */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...FLUID_SPRING, delay: 0.16 }}
          className="rounded-[22px] bg-[#0E1015] border border-amber-500/25 p-5 flex items-center gap-4"
        >
          <div className="w-11 h-11 rounded-[16px] bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">
              Direct Free Access
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              All study notes, DPPs, Q&amp;A banks, and study resources are accessible directly without sign-in.
            </p>
          </div>
        </motion.div>
      </div>
    );
  }

  // Clean Light Liquid Glass Support Page (matching studyalphapro.netlify.app)
  return (
    <div className="max-w-5xl mx-auto py-4 sm:py-8 px-1 sm:px-2 space-y-6 select-none">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={FLUID_SPRING}
        className="liquid-acrylic-card rounded-[26px] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1A73E8]">
            <Headphones className="w-3.5 h-3.5" />
            <span>Help Desk</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#14171F] tracking-tight">
            Official{' '}
            <span className="bg-gradient-to-r from-sky-500 to-blue-600 bg-clip-text text-transparent">
              Support &amp; Contact
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-[#5A6275] max-w-xl">
            Reach out directly for batch access codes, study resources, or live class assistance.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center shrink-0 rounded-full bg-emerald-50 border border-emerald-200 px-4 py-2 text-xs font-bold text-emerald-700">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Direct Free Access Active</span>
        </div>
      </motion.div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ ...FLUID_SPRING, delay: 0.04 }}
          className="coloros-folder-card liquid-acrylic-card rounded-[24px] p-5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="space-y-3 relative z-10">
            <div className="flex items-center justify-between">
              <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-md shadow-sky-500/20">
                <Mail className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-bold text-[#1A73E8]">
                Email
              </span>
            </div>
            <div>
              <h2 className="text-base font-bold text-[#14171F]">
                Email Support
              </h2>
              <p className="text-xs text-[#5A6275] mt-1">
                Send questions or resource requests anytime.
              </p>
            </div>
          </div>

          <a
            href="mailto:helpstudyalphapro1065@gmail.com?subject=Study%20Alpha%20Pro%20Query"
            className="relative z-10 flex items-center justify-between gap-2 text-xs text-white font-mono font-bold bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105 px-4 py-2.5 rounded-xl transition shadow-[0_6px_16px_-4px_rgba(26,115,232,0.35)]"
          >
            <span className="truncate">helpstudyalphapro1065@gmail.com</span>
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
          </a>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ ...FLUID_SPRING, delay: 0.08 }}
          className="coloros-folder-card liquid-acrylic-card rounded-[24px] p-5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="space-y-3 relative z-10">
            <div className="flex items-center justify-between">
              <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/20">
                <Phone className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-bold text-emerald-600">
                WhatsApp
              </span>
            </div>
            <div>
              <h2 className="text-base font-bold text-[#14171F]">
                WhatsApp Business
              </h2>
              <p className="text-xs text-[#5A6275] mt-1">
                Request SA-PRO access codes and quick help.
              </p>
            </div>
          </div>

          <a
            href="https://wa.me/918249953796?text=Hello%20Study%20Alpha%20Pro"
            target="_blank"
            rel="noreferrer"
            className="relative z-10 flex items-center justify-between gap-2 text-xs text-white font-mono font-bold bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-105 px-4 py-2.5 rounded-xl transition shadow-[0_6px_16px_-4px_rgba(16,185,129,0.32)]"
          >
            <span>WhatsApp: 8249953796</span>
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
          </a>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ ...FLUID_SPRING, delay: 0.12 }}
          className="coloros-folder-card liquid-acrylic-card rounded-[24px] p-5 sm:p-6 flex flex-col justify-between gap-4 sm:col-span-2 lg:col-span-1"
        >
          <div className="space-y-3 relative z-10">
            <div className="flex items-center justify-between">
              <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/20">
                <Send className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-bold text-indigo-600">
                Telegram
              </span>
            </div>
            <div>
              <h2 className="text-base font-bold text-[#14171F]">
                Telegram Direct
              </h2>
              <p className="text-xs text-[#5A6275] mt-1">
                Connect on Telegram for fast announcements &amp; guidance.
              </p>
            </div>
          </div>

          <a
            href="https://t.me/ItsDSlegend1065"
            target="_blank"
            rel="noreferrer"
            className="relative z-10 flex items-center justify-between gap-2 text-xs text-white font-mono font-bold bg-gradient-to-r from-blue-500 to-indigo-600 hover:brightness-105 px-4 py-2.5 rounded-xl transition shadow-[0_6px_16px_-4px_rgba(59,130,246,0.32)]"
          >
            <span>@ItsDSlegend1065</span>
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
          </a>
        </motion.div>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...FLUID_SPRING, delay: 0.16 }}
        className="liquid-acrylic-card rounded-[24px] p-5 flex items-center gap-4"
      >
        <div className="w-11 h-11 rounded-[16px] bg-sky-50 border border-sky-200 flex items-center justify-center text-[#1A73E8] shrink-0">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-[#14171F]">
            Direct Free Access
          </h3>
          <p className="text-xs text-[#5A6275] mt-0.5">
            All study notes, DPPs, Q&amp;A banks, and study resources are accessible directly without sign-in.
          </p>
        </div>
      </motion.div>
    </div>
  );
};
