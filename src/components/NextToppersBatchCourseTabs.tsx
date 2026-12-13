import React, { useState } from 'react';
import { X } from 'lucide-react';
import { EXTRA_BATCH_DPS } from '../data/initialData';
import { ProgressiveFolderImage } from './ProgressiveFolderImage';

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

type WeekDay =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

const WEEK_DAYS: WeekDay[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday'
];

const MONDAY_TIMETABLE_IMAGES: Array<{ id: string; src: string; alt: string }> = [
  {
    id: 'tt-1',
    src: '/assets/aistudio/1213367_161_Harshita_time_table_9___10__2__8f060fe5.jpg',
    alt: 'Abhay Class 10th Time Table'
  },
  {
    id: 'tt-2',
    src: '/assets/aistudio/2142529_161_Harshita_time_table_9___10__3__f7b458d6.jpg',
    alt: 'Abhay Class 10th Weekly Planner'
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
  const [selectedDay, setSelectedDay] = useState<WeekDay>('Monday');
  const [zoomedImage, setZoomedImage] = useState<{ src: string; alt: string } | null>(null);

  const courseDisplayTitle = isAbhay
    ? '10TH Abhay Batch 2027 (Without Brahmastra)'
    : batchTitle || '10TH Aarambh Batch 2.0';

  const heroImage = isAbhay
    ? EXTRA_BATCH_DPS.abhay_26
    : batchImage || EXTRA_BATCH_DPS.aarambh;

  const descriptionLines = isAbhay ? ABHAY_DESCRIPTION_LINES : AARAMBH_DESCRIPTION_LINES;

  return (
    <div className="space-y-4 text-[#111827]">
      {/* Clean Official Next Toppers Tab Bar (Description | Content | Time Table) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div
          role="tablist"
          aria-label="Course sections"
          className="grid grid-cols-3 sm:inline-flex items-center sm:gap-8 px-2 sm:px-6 w-full sm:w-auto"
        >
          {(
            [
              { id: 'description', label: 'Description' },
              { id: 'content', label: 'Content' },
              { id: 'timetable', label: 'Time Table' }
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onTabChange(tab.id)}
                className={`no-liquid relative inline-flex items-center justify-center h-12 px-2 sm:px-1 text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  isActive ? 'text-[#00A884]' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2.5px] bg-[#00A884]"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB: CONTENT */}
      {activeTab === 'content' && <div className="space-y-4">{contentSlot}</div>}

      {/* TAB: DESCRIPTION (Pure Official Plain Text + Course Banner Only — Zero Emojis, Zero Clutter) */}
      {activeTab === 'description' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="w-full max-w-2xl mx-auto pt-4 sm:pt-6 px-4 sm:px-6">
            <div className="aspect-[16/9] w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
              <ProgressiveFolderImage
                src={heroImage}
                fallbackSrc={EXTRA_BATCH_DPS.aarambh}
                alt={courseDisplayTitle}
                priority="high"
                className="w-full h-full object-cover object-center"
              />
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-4">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              {courseDisplayTitle}
            </h2>

            {isAbhay && (
              <p className="text-sm text-slate-700 leading-relaxed">
                Unfortunately, all Brahmastra Kits are now out of stock. However, you can still enrol in the course and enjoy all its learning benefits, without the physical kit delivery. Thank you for your understanding!
              </p>
            )}

            <div className="space-y-2.5 pt-1">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">Description</h3>
              <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700 leading-relaxed">
                {descriptionLines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB: TIME TABLE (Monday Shows ONLY the Two Clean Timetable Images — Zero Extra Text Boxes) */}
      {activeTab === 'timetable' && (
        <div className="space-y-4">
          {/* Day Selector Tabs */}
          <div className="bg-white border border-slate-200 rounded-xl p-2 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            {WEEK_DAYS.map((day) => {
              const active = selectedDay === day;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  className={`no-liquid inline-flex items-center justify-center h-9 px-4 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#00A884] text-white'
                      : 'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {selectedDay === 'Monday' ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {MONDAY_TIMETABLE_IMAGES.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setZoomedImage({ src: img.src, alt: img.alt })}
                  className="no-liquid block w-full bg-[#120305] border border-slate-200 rounded-xl overflow-hidden hover:border-[#00A884] transition-colors cursor-zoom-in p-0"
                >
                  <img
                    src={img.src}
                    alt={img.alt}
                    width={1600}
                    height={1600}
                    loading="eager"
                    decoding="sync"
                    className="w-full h-auto block object-contain bg-[#120305] [image-rendering:high-quality]"
                  />
                </button>
              ))}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl py-14 px-6 text-center">
              <p className="text-sm font-medium text-slate-500">No schedule available</p>
            </div>
          )}
        </div>
      )}

      {/* Fullscreen Lightbox for Timetable Image (Zero Blur, Full Native Quality) */}
      {zoomedImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={zoomedImage.alt}
          onClick={() => setZoomedImage(null)}
          className="fixed inset-0 z-[120] bg-black/92 flex items-center justify-center p-2 sm:p-5"
        >
          <button
            type="button"
            onClick={() => setZoomedImage(null)}
            aria-label="Close image"
            className="no-liquid fixed top-4 right-4 z-[121] w-10 h-10 rounded-full bg-white text-slate-900 flex items-center justify-center shadow-lg cursor-pointer hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomedImage.src}
            alt={zoomedImage.alt}
            width={1600}
            height={1600}
            loading="eager"
            decoding="sync"
            onClick={(e) => e.stopPropagation()}
            className="max-w-[96vw] max-h-[94vh] w-auto h-auto rounded-lg bg-[#120305] shadow-2xl object-contain [image-rendering:high-quality]"
          />
        </div>
      )}
    </div>
  );
};
