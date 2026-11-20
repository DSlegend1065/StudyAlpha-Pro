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

const FLUID_SPRING = { type: 'spring' as const, stiffness: 360, damping: 28, mass: 0.85 };

export const SupportPage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto py-4 sm:py-8 px-1 sm:px-2 space-y-6 select-none">
      {/* Header Bento Card */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={FLUID_SPRING}
        className="rounded-[26px] liquid-acrylic-card p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/12 border border-emerald-500/25 px-3 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <Headphones className="w-3.5 h-3.5" />
            <span>Help Desk</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#14171F] dark:text-[#F2F4F8] tracking-tight">
            Official Support &amp; Contact
          </h1>
          <p className="text-xs sm:text-sm text-[#5A6275] dark:text-[#9AA3B8] max-w-xl">
            Reach out directly for batch access codes, study resources, or live class assistance.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-center shrink-0 rounded-full liquid-acrylic-tile px-4 py-2 text-xs font-semibold text-[#14171F] dark:text-[#F2F4F8]">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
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
          whileTap={{ scale: 0.965 }}
          className="coloros-folder-card liquid-acrylic-card rounded-[26px] p-5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="space-y-3 relative z-10">
            <div className="flex items-center justify-between">
              <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center shadow-md shadow-amber-500/20">
                <Mail className="w-5 h-5" />
              </div>
              <span className="rounded-full liquid-acrylic-tile px-3 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                Email
              </span>
            </div>
            <div>
              <h2 className="text-base font-bold text-[#14171F] dark:text-[#F2F4F8]">
                Email Support
              </h2>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1">
                Send questions or resource requests anytime.
              </p>
            </div>
          </div>

          <a
            href="mailto:helpstudyalphapro1065@gmail.com?subject=Study%20Alpha%20Pro%20Query"
            className="relative z-10 flex items-center justify-between gap-2 text-xs text-amber-700 dark:text-amber-300 font-mono font-bold liquid-acrylic-tile hover:border-amber-500/40 px-3.5 py-2.5 rounded-full transition"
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
          whileTap={{ scale: 0.965 }}
          className="coloros-folder-card liquid-acrylic-card rounded-[26px] p-5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="space-y-3 relative z-10">
            <div className="flex items-center justify-between">
              <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-emerald-500 to-teal-500 text-white flex items-center justify-center shadow-md shadow-emerald-500/20">
                <Phone className="w-5 h-5" />
              </div>
              <span className="rounded-full liquid-acrylic-tile px-3 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                WhatsApp
              </span>
            </div>
            <div>
              <h2 className="text-base font-bold text-[#14171F] dark:text-[#F2F4F8]">
                WhatsApp Business
              </h2>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1">
                Request SA-PRO access codes and quick help.
              </p>
            </div>
          </div>

          <a
            href="https://wa.me/918249953796?text=Hello%20Study%20Alpha%20Pro"
            target="_blank"
            rel="noreferrer"
            className="relative z-10 flex items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-300 font-mono font-bold liquid-acrylic-tile hover:border-emerald-500/40 px-3.5 py-2.5 rounded-full transition"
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
          whileTap={{ scale: 0.965 }}
          className="coloros-folder-card liquid-acrylic-card rounded-[26px] p-5 sm:p-6 flex flex-col justify-between gap-4 sm:col-span-2 lg:col-span-1"
        >
          <div className="space-y-3 relative z-10">
            <div className="flex items-center justify-between">
              <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-sky-500 to-cyan-500 text-white flex items-center justify-center shadow-md shadow-sky-500/20">
                <Send className="w-5 h-5" />
              </div>
              <span className="rounded-full liquid-acrylic-tile px-3 py-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                Telegram
              </span>
            </div>
            <div>
              <h2 className="text-base font-bold text-[#14171F] dark:text-[#F2F4F8]">
                Telegram Direct
              </h2>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1">
                Connect on Telegram for fast announcements &amp; guidance.
              </p>
            </div>
          </div>

          <a
            href="https://t.me/ItsDSlegend1065"
            target="_blank"
            rel="noreferrer"
            className="relative z-10 flex items-center justify-between gap-2 text-xs text-sky-700 dark:text-sky-300 font-mono font-bold liquid-acrylic-tile hover:border-sky-500/40 px-3.5 py-2.5 rounded-full transition"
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
        className="rounded-[24px] liquid-acrylic-card p-5 flex items-center gap-4"
      >
        <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-amber-500/20 to-emerald-500/20 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-[#14171F] dark:text-[#F2F4F8]">
            Direct Free Access
          </h3>
          <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-0.5">
            All study notes, DPPs, Q&amp;A banks, and study resources are accessible directly without sign-in.
          </p>
        </div>
      </motion.div>
    </div>
  );
};
