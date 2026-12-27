import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Calendar, ChevronRight, Clock, Play, Radio, X } from 'lucide-react';
import { EXTRA_BATCH_DPS } from '../data/initialData';
import { emitCrispBlurTransition } from '../context/MotionBlurContext';
import { StudyMaterial } from '../types';
import { ProgressiveFolderImage } from './ProgressiveFolderImage';
import abhayTimeTableMain from '../assets/images/abhay_time_table_main.jpg';
import abhayWeeklyPlanner from '../assets/images/abhay_weekly_planner.jpg';

export type NextToppersCourseTab = 'overview' | 'timetable' | 'content' | 'live';

interface NextToppersBatchCourseTabsProps {
  batchId: string;
  batchTitle: string;
  batchImage?: string;
  subjects: Array<{ id: string; title: string; code?: string; avatarUrl?: string }>;
  totalLectures: number;
  totalDocs: number;
  activeTab: NextToppersCourseTab;
  onTabChange: (tab: NextToppersCourseTab) => void;
  onSelectSubject: (subjectId: string) => void;
  liveMaterials?: StudyMaterial[];
  onOpenLiveMaterial?: (material: StudyMaterial) => void;
  contentSlot: React.ReactNode;
}

const TIMETABLE_IMAGES: Array<{
  id: string;
  src: string;
  fallbackSrc: string;
  alt: string;
  width: number;
  height: number;
}> = [
  {
    id: 'tt-1',
    src: abhayTimeTableMain,
    fallbackSrc: '/assets/aistudio/1213367_161_Harshita_time_table_9___10__2__8f060fe5.jpg',
    alt: 'Abhay Class 10th Time Table',
    width: 1600,
    height: 1600
  },
  {
    id: 'tt-2',
    src: abhayWeeklyPlanner,
    fallbackSrc: '/assets/aistudio/2142529_161_Harshita_time_table_9___10__3__f7b458d6.jpg',
    alt: 'Abhay Class 10th Weekly Planner',
    width: 1600,
    height: 1600
  }
];

const ABHAY_DESCRIPTION_LINES: string[] = [
  "We'll cover Science, Maths, Social Science, English (Course A and B), Hindi (Course A and B), Sanskrit, IT, AI.",
  'Live lectures will be conducted, and in case you miss a session, recordings will be available to students in the app/website.',
  'Classes will be scheduled according to your school timings.',
  'There will be two classes per day, each lasting 1 hour 30 mins, timings will be shared in the orientation session.',
  'Every fifth class will be a dedicated doubt-solving session.',
  'A weekly schedule will be provided for your convenience.',
  'Class notes will be provided in PDF format after each class on the app/website.',
  'Tests will be conducted to assess your progress.',
  'Classes will commence on 1st December 2026 and the syllabus will be completed by mid January.',
  'The entire course will remain accessible to you until your exams in 2027.',
  'English, Hindi, Sanskrit and IT will be provided in recorded format.',
  'This Course is Without Brahmastra.'
];

const AARAMBH_DESCRIPTION_LINES: string[] = [
  "We'll cover Science, Maths, Social Science, English (Course A and B), Hindi (Course A and B), Sanskrit, IT, AI.",
  'Live lectures will be conducted, and recordings will be available in the app/website if you miss a class.',
  'Class notes will be provided in PDF format after each class.',
  'Regular tests and practice sheets will be provided to assess your progress.',
  'The course will remain accessible until your Class 10th board exams.'
];

export const NtRowSkeletonList: React.FC<{ count?: number; variant?: 'square' | 'video' }> = ({
  count = 4,
  variant = 'square'
}) => (
  <div className="space-y-3" aria-hidden="true">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="nt-web-panel rounded-2xl p-3.5 flex items-center gap-4"
      >
        <div
          className={`nt-skeleton shrink-0 ${
            variant === 'video' ? 'w-[120px] sm:w-[152px] aspect-[16/9] rounded-xl' : 'w-16 h-16 rounded-xl'
          }`}
        />
        <div className="flex-1 min-w-0 space-y-2.5">
          <div className="nt-skeleton h-4 w-2/3 rounded-md" />
          <div className="nt-skeleton h-3.5 w-2/5 rounded-md" />
        </div>
        <div className="nt-skeleton w-9 h-9 rounded-full shrink-0" />
      </div>
    ))}
  </div>
);

export const NextToppersBatchCourseTabs: React.FC<NextToppersBatchCourseTabsProps> = ({
  batchId,
  batchTitle,
  batchImage,
  activeTab,
  onTabChange,
  liveMaterials = [],
  onOpenLiveMaterial,
  contentSlot
}) => {
  const isAbhay = batchId.toLowerCase().includes('abhay');

  const [zoomedImage, setZoomedImage] = useState<{
    src: string;
    fallbackSrc: string;
    alt: string;
    width: number;
    height: number;
  } | null>(null);

  const courseDisplayTitle = isAbhay
    ? '10TH Abhay Batch 2027 (Without Brahmastra)'
    : batchTitle || '10TH Aarambh Batch 2.0';

  const heroImage = isAbhay
    ? EXTRA_BATCH_DPS.abhay_26
    : batchImage || EXTRA_BATCH_DPS.aarambh;

  const descriptionLines = isAbhay ? ABHAY_DESCRIPTION_LINES : AARAMBH_DESCRIPTION_LINES;

  const tabItems: ReadonlyArray<{ id: NextToppersCourseTab; label: string; dot?: boolean }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'timetable', label: 'Time Table' },
    { id: 'content', label: 'Content' },
    { id: 'live', label: 'Live', dot: true }
  ];

  const hasLiveSessions = liveMaterials.length > 0;

  return (
    <div className="space-y-4 sm:space-y-5 text-[#0F172A] dark:text-slate-100">
      {/* Clean Boxed Tabs Bar matching Screenshot with Sliding Active Highlight */}
      <div
        role="tablist"
        aria-label="Course sections"
        className="w-full grid grid-cols-4 sm:flex sm:items-center gap-1 sm:gap-1.5 bg-white dark:bg-[#0F1623] border border-[#D4EFE0] sm:border-[#E7F0EC] dark:border-[#243247] rounded-[18px] sm:rounded-2xl p-1.5 sm:px-2.5 sm:py-1.5 shadow-[0_3px_12px_-5px_rgba(16,185,129,0.14)]"
      >
        {tabItems.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                if (activeTab !== tab.id) {
                  emitCrispBlurTransition('micro');
                  onTabChange(tab.id);
                }
              }}
              className={`no-liquid relative inline-flex items-center justify-center gap-1 sm:gap-1.5 h-9 sm:h-10 px-1 sm:px-5 rounded-[14px] sm:rounded-xl text-[11.5px] sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                isActive
                  ? 'text-[#059669] dark:text-emerald-200 font-bold'
                  : 'text-[#334155] sm:text-[#4B5563] hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="nt-active-tab-box"
                  transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-[14px] sm:rounded-xl bg-white dark:bg-[#064E3B] border border-[#CDEBD9] sm:border-[#DCEEE4] dark:border-[#34D399]/70 shadow-[0_2px_8px_-2px_rgba(16,185,129,0.22)]"
                />
              )}
              <span className="relative z-10 truncate">{tab.label}</span>
              {tab.dot && (
                <span
                  aria-hidden="true"
                  className={`relative z-10 w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0 ${
                    hasLiveSessions
                      ? 'bg-red-500 animate-pulse shadow-[0_0_8px_rgba(239,68,68,0.65)]'
                      : 'bg-red-500'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* TAB: CONTENT */}
      {activeTab === 'content' && (
        <motion.div
          key="nt-tab-content"
          initial={{ opacity: 0, y: 10, scale: 0.992 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-3.5"
        >
          {contentSlot}
        </motion.div>
      )}

      {/* TAB: OVERVIEW (Side-by-side title & 16:9 poster + clean description list) */}
      {activeTab === 'overview' && (
        <motion.div
          key="nt-tab-overview"
          initial={{ opacity: 0, y: 10, scale: 0.992 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="nt-web-panel rounded-2xl overflow-hidden"
        >
          <div className="p-5 sm:p-7 flex flex-col md:flex-row md:items-center gap-5 md:gap-8">
            <div className="flex-1 min-w-0 space-y-3.5">
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] dark:text-white leading-snug tracking-tight text-balance">
                {courseDisplayTitle}
              </h2>
              {isAbhay ? (
                <p className="text-sm sm:text-[15px] text-[#334155] dark:text-slate-300 leading-relaxed font-medium">
                  Unfortunately, all Brahmastra Kits are now out of stock. However, you can still enrol in the course and enjoy all its learning benefits, without the physical kit delivery. Thank you for your understanding!
                </p>
              ) : (
                <p className="text-sm sm:text-[15px] text-[#334155] dark:text-slate-300 leading-relaxed font-medium">
                  Structured recorded lectures, chapter notes, worksheets, and practice tests organized neatly by subject.
                </p>
              )}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => onTabChange('content')}
                  className="no-liquid inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#10B981] to-[#059669] hover:from-[#059669] hover:to-[#047857] text-white text-xs sm:text-sm font-bold h-10 px-5 cursor-pointer transition-all whitespace-nowrap shadow-[0_6px_16px_-6px_rgba(5,150,105,0.55)]"
                >
                  <span>Go to Content</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="w-full md:w-[380px] lg:w-[420px] shrink-0">
              <div className="relative aspect-[16/9] w-full rounded-xl overflow-hidden border border-[#DCEEE4] dark:border-white/10 bg-[#EFF6F1] dark:bg-slate-900 shadow-sm">
                <ProgressiveFolderImage
                  src={heroImage}
                  fallbackSrc={EXTRA_BATCH_DPS.aarambh}
                  alt={courseDisplayTitle}
                  priority="high"
                  wrapperClassName="absolute inset-0 w-full h-full overflow-hidden"
                  className="w-full h-full object-cover object-center"
                />
              </div>
            </div>
          </div>

          <div className="px-5 sm:px-7 pb-7 pt-5 border-t border-[#D4E9DC] dark:border-white/10 space-y-3">
            <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">
              About This Batch
            </h3>
            <ul className="list-disc pl-5 space-y-2.5 text-sm sm:text-[15px] text-[#334155] dark:text-slate-300 marker:text-[#059669] leading-relaxed">
              {descriptionLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </motion.div>
      )}

      {/* TAB: TIME TABLE */}
      {activeTab === 'timetable' && (
        <motion.div
          key="nt-tab-timetable"
          initial={{ opacity: 0, y: 10, scale: 0.992 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        >
          {isAbhay ? (
            <div className="space-y-3">
              <p className="inline-flex items-center gap-1.5 rounded-full bg-[#DCFCE7] border border-[#10B981] text-[#065F46] dark:bg-[#064E3B] dark:border-[#34D399] dark:text-emerald-200 px-3.5 py-1 text-xs font-bold">
                Tap image for full screen zoom
              </p>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {TIMETABLE_IMAGES.map((img) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => {
                      emitCrispBlurTransition('micro');
                      setZoomedImage({
                        src: img.src,
                        fallbackSrc: img.fallbackSrc,
                        alt: img.alt,
                        width: img.width,
                        height: img.height
                      });
                    }}
                    className="no-liquid nt-web-card block w-full rounded-2xl overflow-hidden cursor-zoom-in p-2"
                  >
                    <img
                      src={img.src}
                      alt={img.alt}
                      width={img.width}
                      height={img.height}
                      loading="eager"
                      decoding="sync"
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (target.dataset.fallbackApplied === '1') return;
                        target.dataset.fallbackApplied = '1';
                        target.src = img.fallbackSrc;
                      }}
                      className="w-full h-auto block rounded-xl object-contain bg-[#0F172A]"
                    />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="nt-web-panel rounded-2xl py-12 px-6 text-center space-y-3">
              <div className="w-14 h-14 rounded-full bg-[#E9FBF1] border border-[#9CE3C1] dark:bg-[#064E3B] dark:border-[#34D399]/60 text-[#059669] dark:text-emerald-300 flex items-center justify-center mx-auto">
                <Calendar className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">
                  No timetable uploaded yet
                </h3>
                <p className="text-sm text-[#4B5563] dark:text-slate-400 max-w-sm mx-auto">
                  The weekly schedule for this batch will appear here once published.
                </p>
              </div>
            </div>
          )}
        </motion.div>
      )}

      {/* TAB: LIVE (Shows real live/scheduled items only — zero fake streams) */}
      {activeTab === 'live' && (
        <motion.div
          key="nt-tab-live"
          initial={{ opacity: 0, y: 10, scale: 0.992 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-3"
        >
          {hasLiveSessions ? (
            liveMaterials.map((mat) => (
              <button
                key={mat.id}
                type="button"
                onClick={() => onOpenLiveMaterial?.(mat)}
                className="no-liquid nt-web-card group w-full rounded-2xl p-3.5 flex items-center gap-4 text-left cursor-pointer"
              >
                <div className="relative w-[120px] sm:w-[152px] aspect-[16/9] rounded-xl overflow-hidden bg-gradient-to-br from-[#DEF3E7] to-[#C8E9D7] dark:from-[#064E3B]/45 dark:to-[#0B221B] shrink-0 flex items-center justify-center border border-[#C7E7D5] dark:border-emerald-500/30">
                  {mat.thumbnailUrl && (
                    <img
                      src={mat.thumbnailUrl}
                      alt={mat.title}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                  <span className="relative z-10 w-9 h-9 rounded-full bg-gradient-to-br from-[#10B981] to-[#059669] text-white flex items-center justify-center shadow-[0_4px_12px_-2px_rgba(5,150,105,0.45)]">
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </span>
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <h4 className="text-[15px] sm:text-base font-bold text-[#0F172A] dark:text-white group-hover:text-[#059669] dark:group-hover:text-emerald-300 transition-colors line-clamp-2 leading-snug">
                    {mat.title}
                  </h4>
                  <div className="flex items-center gap-2.5 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 border border-red-300 px-2.5 py-0.5 font-bold text-red-700 dark:bg-red-500/20 dark:border-red-400/50 dark:text-red-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                      <span>Live</span>
                    </span>
                    {mat.createdAt && (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#4B5563] dark:text-slate-400 tabular-nums">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{new Date(mat.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</span>
                      </span>
                    )}
                  </div>
                </div>

                <span className="w-9 h-9 rounded-xl bg-white dark:bg-[#131F30] border border-[#E5ECE8] dark:border-slate-700 text-[#10B981] dark:text-emerald-300 group-hover:bg-[#EAF8F0] dark:group-hover:bg-[#064E3B] group-hover:border-[#A7F3D0] flex items-center justify-center shrink-0 transition-all group-hover:translate-x-0.5">
                  <ChevronRight className="w-4 h-4 stroke-[2.2]" />
                </span>
              </button>
            ))
          ) : (
            <div className="nt-web-panel rounded-2xl py-12 px-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-[#E9FBF1] border border-[#9CE3C1] dark:bg-[#064E3B] dark:border-[#34D399]/60 text-[#059669] dark:text-emerald-300 flex items-center justify-center mx-auto">
                <Radio className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">
                  No live session right now
                </h3>
                <p className="text-sm text-[#4B5563] dark:text-slate-400 max-w-sm mx-auto">
                  When a live class starts for this batch, it will show up here automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onTabChange('content')}
                className="no-liquid inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#10B981] to-[#059669] hover:from-[#059669] hover:to-[#047857] text-white text-xs sm:text-sm font-bold h-10 px-6 cursor-pointer transition-all shadow-[0_6px_16px_-6px_rgba(5,150,105,0.55)]"
              >
                <span>Browse Content</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </motion.div>
      )}

      {/* Fullscreen Lightbox for Timetable Image */}
      {zoomedImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={zoomedImage.alt}
          onClick={() => {
            emitCrispBlurTransition('micro');
            setZoomedImage(null);
          }}
          className="sapro-modal-backdrop-blur fixed inset-0 z-[120] bg-black/82 flex items-center justify-center p-2 sm:p-5"
        >
          <button
            type="button"
            onClick={() => {
              emitCrispBlurTransition('micro');
              setZoomedImage(null);
            }}
            aria-label="Close image"
            className="no-liquid fixed top-4 right-4 z-[121] w-10 h-10 rounded-full bg-white dark:bg-slate-800 text-[#0F172A] dark:text-white border border-[#D4E9DC] dark:border-white/15 flex items-center justify-center shadow-lg cursor-pointer hover:bg-[#DCFCE7] dark:hover:bg-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomedImage.src}
            alt={zoomedImage.alt}
            width={zoomedImage.width}
            height={zoomedImage.height}
            loading="eager"
            decoding="sync"
            onError={(e) => {
              const target = e.currentTarget;
              if (target.dataset.fallbackApplied === '1') return;
              target.dataset.fallbackApplied = '1';
              target.src = zoomedImage.fallbackSrc;
            }}
            onClick={(e) => e.stopPropagation()}
            className="sapro-modal-blur-enter max-w-[96vw] max-h-[94vh] w-auto h-auto rounded-lg bg-[#120305] shadow-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
};
