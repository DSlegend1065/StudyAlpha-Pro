import React from 'react';
import { motion } from 'framer-motion';
import {
  Mail,
  Send,
  ShieldCheck,
  Headphones,
  ArrowUpRight,
  Heart,
  Sparkles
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
          className="relative rounded-[22px] bg-[#0e1412]/80 backdrop-blur-xl border border-emerald-500/20 shadow-[0_14px_38px_-14px_rgba(0,0,0,0.7)] p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 overflow-hidden"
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
              Reach out directly for batch assistance, technical help, or study resources.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center shrink-0 rounded-full bg-zinc-900 border border-emerald-500/35 px-4 py-2 text-xs font-bold uppercase tracking-wider text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.16)]">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Free Access Active</span>
          </div>
        </motion.div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Telegram Channel */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
            whileHover={{ y: -4 }}
            className="group rounded-[22px] bg-[#0e1412]/80 backdrop-blur-xl border border-emerald-500/18 hover:border-emerald-500/50 hover:shadow-[0_10px_30px_rgba(16,185,129,0.14)] p-5 flex flex-col justify-between gap-4 transition-[border-color,box-shadow] duration-200"
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-zinc-900 border border-emerald-500/35 text-emerald-400 flex items-center justify-center">
                <Send className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white group-hover:text-emerald-400 transition-colors">
                  Telegram Channel
                </h3>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Join for daily updates, batch announcements & study resources.
                </p>
              </div>
            </div>
            <a
              href="https://t.me/StudyAlphaPro"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-between gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2.5 text-xs font-bold text-black transition-colors shadow-[0_4px_12px_rgba(16,185,129,0.2)]"
            >
              <span>@StudyAlphaPro</span>
              <ArrowUpRight className="w-4 h-4 shrink-0 stroke-[2.5]" />
            </a>
          </motion.div>

          {/* Admin (@Anonymous6691) */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.09, ease: [0.22, 1, 0.36, 1] }}
            whileHover={{ y: -4 }}
            className="group rounded-[22px] bg-[#0e1412]/80 backdrop-blur-xl border border-emerald-500/18 hover:border-emerald-500/50 hover:shadow-[0_10px_30px_rgba(16,185,129,0.14)] p-5 flex flex-col justify-between gap-4 transition-[border-color,box-shadow] duration-200"
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-zinc-900 border border-emerald-500/35 text-emerald-400 flex items-center justify-center">
                <Send className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white group-hover:text-emerald-400 transition-colors">
                  Admin
                </h3>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Admin of the app · Reach out on Telegram for quick help &amp; access codes.
                </p>
              </div>
            </div>
            <a
              href="https://t.me/Anonymous6691"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-between gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2.5 text-xs font-bold text-black transition-colors shadow-[0_4px_12px_rgba(16,185,129,0.2)]"
            >
              <span>@Anonymous6691</span>
              <ArrowUpRight className="w-4 h-4 shrink-0 stroke-[2.5]" />
            </a>
          </motion.div>

          {/* Admin (@Itsruhi14) — Pink Heart Pookie Girl Profile */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
            whileHover={{ y: -4 }}
            className="group relative overflow-hidden rounded-[22px] bg-gradient-to-br from-[#2A1020] via-[#1F0C18] to-[#2D1225] border border-pink-400/45 hover:border-pink-300/80 shadow-[0_12px_32px_-10px_rgba(236,72,153,0.34)] hover:shadow-[0_16px_38px_-10px_rgba(244,114,182,0.5)] p-5 flex flex-col justify-between gap-4 transition-[border-color,box-shadow] duration-200"
          >
            {/* Soft pink ambient glow & floating tiny hearts */}
            <div className="pointer-events-none absolute -top-10 -right-10 w-32 h-32 rounded-full bg-pink-500/20 blur-2xl" />
            <Heart className="pointer-events-none absolute top-4 right-4 w-5 h-5 text-pink-400/35 fill-pink-400/30 rotate-12" />
            <Heart className="pointer-events-none absolute top-11 right-10 w-3 h-3 text-rose-300/35 fill-rose-300/30 -rotate-12" />

            <div className="space-y-3 relative z-10">
              <div className="flex items-center justify-between">
                <div className="relative w-11 h-11 rounded-2xl bg-gradient-to-br from-pink-400 via-rose-400 to-fuchsia-500 text-white flex items-center justify-center shadow-[0_0_18px_rgba(244,114,182,0.5)]">
                  <Heart className="w-5 h-5 fill-white text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.75)]" />
                  <Sparkles className="w-3 h-3 text-pink-100 absolute -top-1 -right-1 drop-shadow-[0_0_6px_rgba(244,114,182,0.9)]" />
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-pink-300">
                  <Heart className="w-3 h-3 fill-pink-400 text-pink-400 drop-shadow-[0_0_6px_rgba(244,114,182,0.85)]" />
                  <span>Pookie Profile</span>
                </span>
              </div>
              <div>
                <h3 className="text-base font-bold text-pink-100 flex items-center gap-1.5 group-hover:text-pink-200 transition-colors">
                  <span>ruuhhhiii</span>
                  <Heart className="w-4 h-4 fill-pink-400 text-pink-400 drop-shadow-[0_0_10px_rgba(244,114,182,0.9)]" />
                </h3>
                <p className="text-xs text-pink-200/75 mt-1 leading-relaxed">
                  Admin · Connect on Telegram for warm help, announcements &amp; guidance.
                </p>
              </div>
            </div>
            <a
              href="https://t.me/Itsruhi14"
              target="_blank"
              rel="noreferrer"
              className="relative z-10 inline-flex items-center justify-between gap-2 rounded-xl bg-gradient-to-r from-pink-500 via-rose-500 to-fuchsia-500 hover:brightness-110 px-3.5 py-2.5 text-xs font-bold text-white transition shadow-[0_6px_18px_rgba(236,72,153,0.4)]"
            >
              <span className="inline-flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 fill-white/95 text-white shrink-0" />
                <span>@Itsruhi14</span>
              </span>
              <ArrowUpRight className="w-4 h-4 shrink-0 stroke-[2.5]" />
            </a>
          </motion.div>
        </div>

        <div className="rounded-[22px] bg-[#0e1412]/80 backdrop-blur-xl border border-emerald-500/20 p-4 sm:p-5 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <div className="font-bold text-white">Free Access Policy</div>
            <p className="text-zinc-400 leading-relaxed">
              All batches, notes, lectures, DPPs, and Q&amp;A banks open freely without any device keycode.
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
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Direct Free Access Active</span>
          </div>
        </motion.div>

        {/* Official Support Channels Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {/* Telegram Channel */}
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...FLUID_SPRING, delay: 0.04 }}
            className="coloros-folder-card rounded-[22px] bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75 p-5 sm:p-6 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3 relative z-10">
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-amber-400 to-amber-600 text-[#09090B] flex items-center justify-center shadow-md shadow-amber-500/20">
                  <Send className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-bold text-amber-300">
                  Telegram
                </span>
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  Telegram Channel
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Join for daily updates, batch announcements & study resources.
                </p>
              </div>
            </div>

            <a
              href="https://t.me/StudyAlphaPro"
              target="_blank"
              rel="noreferrer"
              className="relative z-10 flex items-center justify-between gap-2 text-xs text-[#09090B] font-mono font-extrabold bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 hover:brightness-105 px-4 py-2.5 rounded-xl transition shadow-[0_6px_16px_-4px_rgba(245,158,11,0.35)]"
            >
              <span>@StudyAlphaPro</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </a>
          </motion.div>

          {/* Admin (@Anonymous6691) */}
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...FLUID_SPRING, delay: 0.08 }}
            className="coloros-folder-card rounded-[22px] bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75 p-5 sm:p-6 flex flex-col justify-between gap-4"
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
                  Admin
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Admin of the app · Reach out for SA-PRO access codes and quick help.
                </p>
              </div>
            </div>

            <a
              href="https://t.me/Anonymous6691"
              target="_blank"
              rel="noreferrer"
              className="relative z-10 flex items-center justify-between gap-2 text-xs text-[#09090B] font-mono font-extrabold bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 hover:brightness-105 px-4 py-2.5 rounded-xl transition shadow-[0_6px_16px_-4px_rgba(245,158,11,0.35)]"
            >
              <span>@Anonymous6691</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </a>
          </motion.div>

          {/* Admin (@Itsruhi14) — Pink Heart Pookie Girl Profile */}
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...FLUID_SPRING, delay: 0.12 }}
            className="coloros-folder-card relative overflow-hidden rounded-[22px] bg-gradient-to-br from-[#2B1021] via-[#200C19] to-[#301228] border border-pink-400/50 hover:border-pink-300/85 shadow-[0_14px_34px_-10px_rgba(236,72,153,0.38)] p-5 sm:p-6 flex flex-col justify-between gap-4 sm:col-span-2 lg:col-span-1"
          >
            <div className="pointer-events-none absolute -top-10 -right-10 w-32 h-32 rounded-full bg-pink-500/20 blur-2xl" />
            <Heart className="pointer-events-none absolute top-4 right-4 w-5 h-5 text-pink-400/35 fill-pink-400/30 rotate-12" />
            <Heart className="pointer-events-none absolute top-12 right-11 w-3 h-3 text-rose-300/35 fill-rose-300/30 -rotate-12" />

            <div className="space-y-3 relative z-10">
              <div className="flex items-center justify-between">
                <div className="relative w-11 h-11 rounded-[16px] bg-gradient-to-br from-pink-400 via-rose-400 to-fuchsia-500 text-white flex items-center justify-center shadow-[0_0_20px_rgba(244,114,182,0.55)]">
                  <Heart className="w-5 h-5 fill-white text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.8)]" />
                  <Sparkles className="w-3 h-3 text-pink-100 absolute -top-1 -right-1 drop-shadow-[0_0_6px_rgba(244,114,182,0.9)]" />
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-pink-300">
                  <Heart className="w-3 h-3 fill-pink-400 text-pink-400 drop-shadow-[0_0_6px_rgba(244,114,182,0.85)]" />
                  <span>Telegram</span>
                </span>
              </div>
              <div>
                <h2 className="text-base font-bold text-pink-100 flex items-center gap-1.5">
                  <span>ruuhhhiii</span>
                  <Heart className="w-4 h-4 fill-pink-400 text-pink-400 drop-shadow-[0_0_10px_rgba(244,114,182,0.9)]" />
                </h2>
                <p className="text-xs text-pink-200/80 mt-1">
                  Admin · Connect on Telegram for warm help, announcements &amp; guidance.
                </p>
              </div>
            </div>

            <a
              href="https://t.me/Itsruhi14"
              target="_blank"
              rel="noreferrer"
              className="relative z-10 flex items-center justify-between gap-2 text-xs text-white font-mono font-extrabold bg-gradient-to-r from-pink-500 via-rose-500 to-fuchsia-500 hover:brightness-110 px-4 py-2.5 rounded-xl transition shadow-[0_8px_20px_-4px_rgba(236,72,153,0.5)]"
            >
              <span className="inline-flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 fill-white/95 text-white shrink-0" />
                <span>@Itsruhi14</span>
              </span>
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
                <Send className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-bold text-[#1A73E8]">
                Telegram
              </span>
            </div>
            <div>
              <h2 className="text-base font-bold text-[#14171F]">
                Telegram Channel
              </h2>
              <p className="text-xs text-[#5A6275] mt-1">
                Join for daily updates, batch announcements & study resources.
              </p>
            </div>
          </div>

          <a
            href="https://t.me/StudyAlphaPro"
            target="_blank"
            rel="noreferrer"
            className="relative z-10 flex items-center justify-between gap-2 text-xs text-white font-mono font-bold bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105 px-4 py-2.5 rounded-xl transition shadow-[0_6px_16px_-4px_rgba(26,115,232,0.35)]"
          >
            <span>@StudyAlphaPro</span>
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
              <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-md shadow-sky-500/20">
                <Send className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-bold text-sky-600">
                Telegram
              </span>
            </div>
            <div>
              <h2 className="text-base font-bold text-[#14171F]">
                Admin
              </h2>
              <p className="text-xs text-[#5A6275] mt-1">
                Admin of the app · Reach out for SA-PRO access codes and quick help.
              </p>
            </div>
          </div>

          <a
            href="https://t.me/Anonymous6691"
            target="_blank"
            rel="noreferrer"
            className="relative z-10 flex items-center justify-between gap-2 text-xs text-white font-mono font-bold bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105 px-4 py-2.5 rounded-xl transition shadow-[0_6px_16px_-4px_rgba(26,115,232,0.32)]"
          >
            <span>@Anonymous6691</span>
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
          </a>
        </motion.div>

        {/* Admin (@Itsruhi14) — Soft Pink Heart Pookie Girl Profile */}
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ ...FLUID_SPRING, delay: 0.12 }}
          className="coloros-folder-card relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#FFF0F7] via-[#FFE2F0] to-[#FCD6E9] border border-pink-300/90 hover:border-pink-400 p-5 sm:p-6 flex flex-col justify-between gap-4 sm:col-span-2 lg:col-span-1 shadow-[0_14px_34px_-12px_rgba(244,114,182,0.48)] hover:shadow-[0_18px_40px_-10px_rgba(236,72,153,0.5)] transition-[border-color,box-shadow] duration-200"
        >
          {/* Dreamy blush aura & cute floating hearts */}
          <div className="pointer-events-none absolute -top-10 -right-10 w-36 h-36 rounded-full bg-pink-300/35 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-10 -left-8 w-28 h-28 rounded-full bg-rose-300/30 blur-2xl" />
          <Heart className="pointer-events-none absolute top-4 right-5 w-5 h-5 text-pink-400/45 fill-pink-300/55 rotate-12" />
          <Heart className="pointer-events-none absolute top-12 right-12 w-3 h-3 text-rose-400/50 fill-rose-300/60 -rotate-12" />
          <Heart className="pointer-events-none absolute bottom-16 right-4 w-3.5 h-3.5 text-fuchsia-400/35 fill-pink-300/45 rotate-6" />

          <div className="space-y-3 relative z-10">
            <div className="flex items-center justify-between">
              <div className="relative w-12 h-12 rounded-[18px] bg-gradient-to-br from-pink-400 via-rose-400 to-fuchsia-500 text-white flex items-center justify-center shadow-[0_8px_20px_-4px_rgba(236,72,153,0.55)] ring-2 ring-white/80">
                <Heart className="w-5 h-5 fill-white text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.9)]" />
                <Sparkles className="w-3.5 h-3.5 text-pink-600 absolute -top-1.5 -right-1.5 drop-shadow-[0_0_6px_rgba(244,114,182,0.8)]" />
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-pink-700">
                <Heart className="w-3 h-3 fill-pink-500 text-pink-500 drop-shadow-[0_0_6px_rgba(236,72,153,0.75)]" />
                <span>Telegram</span>
              </span>
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#831843] flex items-center gap-1.5">
                <span>ruuhhhiii</span>
                <Heart className="w-4 h-4 fill-pink-500 text-pink-500 drop-shadow-[0_0_8px_rgba(236,72,153,0.8)]" />
              </h2>
              <p className="text-xs text-[#9D174D]/85 mt-1 leading-relaxed">
                Admin · Connect on Telegram for warm help, announcements &amp; guidance.
              </p>
            </div>
          </div>

          <a
            href="https://t.me/Itsruhi14"
            target="_blank"
            rel="noreferrer"
            className="relative z-10 flex items-center justify-between gap-2 text-xs text-white font-mono font-bold bg-gradient-to-r from-pink-500 via-rose-500 to-fuchsia-500 hover:brightness-105 px-4 py-2.5 rounded-xl transition shadow-[0_8px_20px_-4px_rgba(236,72,153,0.5)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Heart className="w-3.5 h-3.5 fill-white text-white drop-shadow-[0_0_6px_rgba(255,255,255,0.7)] shrink-0" />
              <span>@Itsruhi14</span>
            </span>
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
