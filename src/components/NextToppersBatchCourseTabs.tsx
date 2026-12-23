import React, { useState } from 'react';
import { X } from 'lucide-react';
import { EXTRA_BATCH_DPS } from '../data/initialData';
import { emitCrispBlurTransition } from '../context/MotionBlurContext';
import { ProgressiveFolderImage } from './ProgressiveFolderImage';
import abhayTimeTableMain from '../assets/images/abhay_time_table_main.jpg';
import abhayWeeklyPlanner from '../assets/images/abhay_weekly_planner.jpg';

export type NextToppersCourseTab = 'description' | 'content' | 'timetable';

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

export const NextToppersBatchCourseTabs: React.FC<NextToppersBatchCourseTabsProps> = ({
  batchId,
  batchTitle,
  batchImage,
  activeTab,
  onTabChange,
  contentSlot
}) => {
  const isAbhay = batchId.toLowerCase().includes('abhay');
  const supportsTimetable = isAbhay;
  const effectiveActiveTab: NextToppersCourseTab =
    !supportsTimetable && activeTab === 'timetable' ? 'content' : activeTab;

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

  const tabItems: ReadonlyArray<{ id: NextToppersCourseTab; label: string }> = supportsTimetable
    ? [
        { id: 'description', label: 'Description' },
        { id: 'content', label: 'Content' },
        { id: 'timetable', label: 'Time Table' }
      ]
    : [
        { id: 'description', label: 'Description' },
        { id: 'content', label: 'Content' }
      ];

  return (
    <div className="space-y-4 text-[#0F172A] dark:text-slate-100">
      {/* Clean Official Course Tabs Bar */}
      <div className="nt-web-panel rounded-2xl overflow-hidden">
        <div
          role="tablist"
          aria-label="Course sections"
          className={`grid ${
            supportsTimetable ? 'grid-cols-3' : 'grid-cols-2'
          } sm:inline-flex items-center sm:gap-8 px-2 sm:px-6 w-full sm:w-auto`}
        >
          {tabItems.map((tab) => {
            const isActive = effectiveActiveTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  if (effectiveActiveTab !== tab.id) {
                    emitCrispBlurTransition('micro');
                    onTabChange(tab.id);
                  }
                }}
                className={`no-liquid relative inline-flex items-center justify-center h-12 px-2 sm:px-1 text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'text-[#00A884] dark:text-[#10B981]'
                    : 'text-[#64748B] hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-[#00A884]"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB: CONTENT */}
      {effectiveActiveTab === 'content' && (
        <div key="nt-tab-content" className="sapro-subtab-blur-in space-y-4">
          {contentSlot}
        </div>
      )}

      {/* TAB: DESCRIPTION */}
      {effectiveActiveTab === 'description' && (
        <div
          key="nt-tab-description"
          className="sapro-subtab-blur-in nt-web-panel rounded-2xl overflow-hidden"
        >
          <div className="w-full max-w-2xl mx-auto pt-4 sm:pt-6 px-4 sm:px-6">
            <div className="relative aspect-[16/9] w-full rounded-xl overflow-hidden border border-[#E2E8F0] dark:border-white/10 bg-[#F1F5F9] dark:bg-slate-900">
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

          <div className="p-5 sm:p-7 space-y-4">
            <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] dark:text-white leading-snug tracking-tight">
              {courseDisplayTitle}
            </h2>

            {isAbhay && (
              <p className="text-sm text-[#475569] dark:text-slate-300 leading-relaxed">
                Unfortunately, all Brahmastra Kits are now out of stock. However, you can still enrol in the course and enjoy all its learning benefits, without the physical kit delivery. Thank you for your understanding!
              </p>
            )}

            <div className="space-y-2.5 pt-3 border-t border-[#E2E8F0] dark:border-white/10">
              <h3 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-white">Description</h3>
              <ul className="list-disc pl-5 space-y-2 text-sm text-[#334155] dark:text-slate-300 marker:text-[#00A884] leading-relaxed">
                {descriptionLines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB: TIME TABLE (Abhay Batch 2027 Only) */}
      {supportsTimetable && effectiveActiveTab === 'timetable' && (
        <div key="nt-tab-timetable" className="sapro-subtab-blur-in grid grid-cols-1 lg:grid-cols-2 gap-4">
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
              className="no-liquid nt-web-card block w-full rounded-2xl overflow-hidden cursor-zoom-in p-1.5"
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
          className="sapro-modal-backdrop-blur fixed inset-0 z-[120] bg-black/78 flex items-center justify-center p-2 sm:p-5"
        >
          <button
            type="button"
            onClick={() => {
              emitCrispBlurTransition('micro');
              setZoomedImage(null);
            }}
            aria-label="Close image"
            className="no-liquid fixed top-4 right-4 z-[121] w-10 h-10 rounded-full bg-white dark:bg-slate-800 text-[#0F172A] dark:text-white border border-[#E2E8F0] dark:border-white/15 flex items-center justify-center shadow-lg cursor-pointer hover:bg-[#F1F5F9] dark:hover:bg-slate-700"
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
