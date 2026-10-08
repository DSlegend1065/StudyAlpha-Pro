import React, { useState } from 'react';
import {
  Folder,
  PlayCircle,
  FileText,
  Download,
  ChevronRight,
  ChevronLeft,
  Clock,
  Sparkles,
  BookOpen,
  CheckCircle,
  Layers,
  Video,
  ArrowRight,
  Search,
  Filter,
  CheckSquare,
  Share2,
  Bookmark
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { useAuth } from '../context/AuthContext';
import { SubjectId, SubFolderId, StudyMaterial } from '../types';
import { ALL_SUB_FOLDERS, THE_SUBJECTS } from '../utils/initialData';
import { ContentLoadingSpinner } from '../components/ContentLoadingSpinner';
import { browserAgent } from '../utils/browserAgent';
import { LecturePlayerModal } from '../components/LecturePlayerModal';

interface SubjectMaterialsPageProps {
  subjectId: SubjectId;
  onBack: () => void;
  onOpenKeyModal: () => void;
}

export const SubjectMaterialsPage: React.FC<SubjectMaterialsPageProps> = ({
  subjectId,
  onBack,
  onOpenKeyModal
}) => {
  const { studyMaterials } = useStudy();
  const { isAccessExpired, isAdmin } = useAuth();

  const currentSubject = THE_SUBJECTS.find((s) => s.id === subjectId) || THE_SUBJECTS[0];

  // Batch navigation tabs: Course Overview | Learning Materials | Recorded Lectures
  const [activeTab, setActiveTab] = useState<'overview' | 'materials' | 'recorded'>('materials');

  // Folder navigation state: null = root subfolders, otherwise active subfolder ID (e.g. 'lecture', 'notes')
  const [selectedSubFolder, setSelectedSubFolder] = useState<SubFolderId | null>(null);

  // Chapter filter state for Recorded Lectures tab & Lecture subfolder
  const [selectedChapterFilter, setSelectedChapterFilter] = useState<string>('all');
  const [searchLectureQuery, setSearchLectureQuery] = useState<string>('');

  // Loading animation state for folder / file transitions
  const [isLoadingTransition, setIsLoadingTransition] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState({ title: 'Fetching course contents...', subtitle: 'Organizing modules and chapters' });

  // Video / Material preview modal
  const [activePreviewMaterial, setActivePreviewMaterial] = useState<StudyMaterial | null>(null);

  const subjectMaterials = studyMaterials.filter((m) => m.subjectId === subjectId);

  // All lectures for this subject (materials in 'lecture' folder or of type 'video')
  const allSubjectLectures = subjectMaterials.filter(
    (m) => m.subFolderId === 'lecture' || m.type === 'video'
  );

  // Filter materials for the selected subfolder
  const activeFolderMaterials = selectedSubFolder
    ? subjectMaterials.filter((m) => m.subFolderId === selectedSubFolder)
    : [];

  // Get distinct chapters for this subject's lectures
  const distinctChapters = Array.from(
    new Set(allSubjectLectures.map((m) => m.chapter).filter(Boolean))
  );

  const handleOpenFolder = (folderId: SubFolderId, folderName: string) => {
    setLoadingMsg({
      title: `Fetching ${folderName}...`,
      subtitle: 'Organizing modules and chapters'
    });
    setIsLoadingTransition(true);

    const relevant = subjectMaterials.filter((m) => m.subFolderId === folderId);
    browserAgent.auditDriveStreams(relevant);
    browserAgent.optimizeNotesReading(relevant);

    setTimeout(() => {
      setSelectedSubFolder(folderId);
      setIsLoadingTransition(false);
    }, 350);
  };

  const handleBackToFolders = () => {
    setLoadingMsg({
      title: 'Returning to course content...',
      subtitle: 'Syncing folders'
    });
    setIsLoadingTransition(true);
    setTimeout(() => {
      setSelectedSubFolder(null);
      setIsLoadingTransition(false);
    }, 250);
  };

  const handleOpenMaterial = (mat: StudyMaterial) => {
    if (isAccessExpired && !isAdmin) {
      onOpenKeyModal();
      return;
    }

    setLoadingMsg({
      title: `Preparing ${mat.title}...`,
      subtitle: 'Bypassing stream latency & buffering'
    });
    setIsLoadingTransition(true);

    setTimeout(() => {
      setIsLoadingTransition(false);
      setActivePreviewMaterial(mat);
    }, 300);
  };

  // Direct 1-Tap opening of handwritten lecture notes attached to this lecture
  const handleOpenNotes = (mat: StudyMaterial) => {
    if (isAccessExpired && !isAdmin) {
      onOpenKeyModal();
      return;
    }

    // Try finding explicit matching notes in notes subfolder first
    const existingNotes = subjectMaterials.find(
      (m) => m.subFolderId === 'notes' && m.chapter === mat.chapter
    );

    const cleanTitle = mat.title.replace(/^Lecture\s*\d+\s*:\s*/i, '');
    const notesMat: StudyMaterial = existingNotes || {
      id: `${mat.id}-notes`,
      subjectId: mat.subjectId,
      subFolderId: 'notes',
      title: `${cleanTitle} - PDF`,
      chapter: mat.chapter,
      type: 'notes',
      content: `Handwritten Revision Notes & Formula Sheet for ${mat.title}.\n\n• Class 10th Aarambh 2.0 Academic Batch\n• Chapter: ${mat.chapter}\n• Complete NCERT textbook line-by-line summary, key definitions, diagrams, and board exam formula cheat sheet.\n• High-yield topper handwritten notes.`,
      driveUrl: mat.pdfNotesUrl || mat.pdfUrl || mat.driveUrl,
      pdfUrl: mat.pdfNotesUrl || mat.pdfUrl,
      createdAt: mat.createdAt
    };

    setActivePreviewMaterial(notesMat);
  };

  // Direct 1-Tap opening of Daily Practice Problem (DPP)
  const handleOpenDpp = (mat: StudyMaterial) => {
    if (isAccessExpired && !isAdmin) {
      onOpenKeyModal();
      return;
    }

    const existingDpp = subjectMaterials.find(
      (m) => m.subFolderId === 'dpp' && m.chapter === mat.chapter
    );

    const cleanTitle = mat.title.replace(/^Lecture\s*\d+\s*:\s*/i, '');
    const dppMat: StudyMaterial = existingDpp || {
      id: `${mat.id}-dpp`,
      subjectId: mat.subjectId,
      subFolderId: 'dpp',
      title: `${cleanTitle} - DPP Practice Problems`,
      chapter: mat.chapter,
      type: 'questions',
      content: `Daily Practice Problem (DPP) Worksheet for ${mat.title}.\n\n• 25 Important Questions (MCQs + Assertion Reason + Case Study)\n• Class 10th CBSE & State Boards pattern\n• Includes complete step-by-step solutions and answer keys.`,
      driveUrl: mat.dppUrl || mat.driveUrl,
      pdfUrl: mat.dppUrl,
      createdAt: mat.createdAt
    };

    setActivePreviewMaterial(dppMat);
  };

  // Filter lectures based on chapter selector and search term
  const filterLecturesList = (lectures: StudyMaterial[]) => {
    return lectures.filter((l) => {
      const matchChapter =
        selectedChapterFilter === 'all' || l.chapter === selectedChapterFilter;
      const matchSearch =
        !searchLectureQuery ||
        l.title.toLowerCase().includes(searchLectureQuery.toLowerCase()) ||
        l.chapter.toLowerCase().includes(searchLectureQuery.toLowerCase());
      return matchChapter && matchSearch;
    });
  };

  /**
   * Renders a lecture in the exact PW / Aarambh mobile app lecture card format (the "3rd image")
   */
  const renderLectureCard3rdImageFormat = (mat: StudyMaterial, idx: number) => {
    const numVal = Number(mat.lectureNumber || idx + 1);
    const formattedNum = !isNaN(numVal) && numVal < 10 ? `0${numVal}` : `${numVal || idx + 1}`;
    const duration = mat.duration || '58:20';
    const faculty = mat.faculty || 'Master Faculty (Aarambh Team)';
    const lecTag = `Lec ${formattedNum}`;

    return (
      <div
        key={mat.id}
        className="group relative flex flex-col md:flex-row items-stretch gap-4 sm:gap-5 rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs hover:border-blue-500 hover:shadow-xl transition-all duration-300 overflow-hidden font-sans"
      >
        {/* 1. Left Thumbnail Preview (16:9 Aspect Ratio) */}
        <div
          onClick={() => handleOpenMaterial(mat)}
          className="relative w-full md:w-64 lg:w-72 aspect-video rounded-2xl overflow-hidden bg-slate-950 shrink-0 group/thumb cursor-pointer shadow-sm border border-slate-200/60"
        >
          {/* Background Artwork */}
          <img
            src="/aarambh-batch.jpeg"
            alt={mat.title}
            className="w-full h-full object-cover object-top group-hover/thumb:scale-105 transition-transform duration-500 opacity-80"
            onError={(e) => {
              const target = e.target as HTMLImageElement;
              if (!target.src.endsWith('/aarambh-batch.jpeg')) {
                target.src = '/aarambh-batch.jpeg';
              }
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/20" />

          {/* Top-Left Lecture Tag */}
          <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-lg bg-blue-600 text-white text-[10px] font-black px-2.5 py-0.5 shadow-md uppercase tracking-wider">
            <Sparkles className="w-3 h-3 text-amber-300 fill-amber-300" />
            <span>{lecTag}</span>
          </div>

          {/* Top-Right FHD Badge */}
          <div className="absolute top-2.5 right-2.5 rounded-md bg-slate-950/80 backdrop-blur-xs text-sky-300 text-[9px] font-mono font-black px-2 py-0.5 border border-white/15">
            1080p FHD
          </div>

          {/* Center Prominent Play Button */}
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-blue-600/95 text-white shadow-xl border-2 border-white/40 group-hover/thumb:scale-115 group-hover/thumb:bg-blue-500 transition-all duration-300">
              <PlayCircle className="w-7 h-7 sm:w-8 sm:h-8 fill-current translate-x-0.5" />
            </div>
          </div>

          {/* Bottom Banner Info */}
          <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-white">
            <span className="text-[9px] font-mono font-bold text-sky-300 uppercase tracking-wider truncate max-w-[130px]">
              AARAMBH 2.0 &bull; 26-27
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-black bg-black/80 backdrop-blur-xs px-2 py-0.5 rounded-md text-slate-100 border border-white/10">
              <Clock className="w-3 h-3 text-sky-300" />
              {duration}
            </span>
          </div>
        </div>

        {/* 2. Right Lecture Metadata & The 3rd Image Dual Action Buttons */}
        <div className="flex-1 flex flex-col justify-between py-1 min-w-0 space-y-3">
          <div>
            {/* Top Row: Lecture Tag + Chapter */}
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="rounded-md bg-blue-50 border border-blue-200/80 text-blue-700 text-[10px] font-black px-2.5 py-0.5 uppercase tracking-wide">
                LECTURE {formattedNum}
              </span>
              <span className="text-xs font-bold text-slate-500 truncate max-w-xs">
                {mat.chapter}
              </span>
              <span className="hidden sm:inline text-slate-300">•</span>
              <span className="hidden sm:inline text-[11px] font-black text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                FREE CONTENT
              </span>
            </div>

            {/* Lecture Main Title (Weighted Bold Vivo Sans) */}
            <h3
              onClick={() => handleOpenMaterial(mat)}
              className="text-sm sm:text-base md:text-lg font-black text-slate-900 hover:text-blue-600 transition tracking-tight line-clamp-2 cursor-pointer"
            >
              {mat.title}
            </h3>

            {/* Teacher / Faculty Line */}
            <div className="flex items-center gap-2 mt-2 text-xs font-bold text-slate-500">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-100 text-blue-700 text-[10px] font-black">
                ✓
              </div>
              <span className="font-bold text-slate-700">{faculty}</span>
              <span className="text-slate-300">•</span>
              <span className="text-[11px] text-slate-400 font-mono">
                Academic Year 2026-27
              </span>
            </div>
          </div>

          {/* 3. Action Buttons Row (The Signature PW / Aarambh Lecture Format with Dual Watch & Notes!) */}
          <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-slate-100">
            {/* [ ▶ Watch Video ] */}
            <button
              type="button"
              onClick={() => handleOpenMaterial(mat)}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 text-xs sm:text-sm font-black transition active:scale-95 shadow-md shadow-blue-500/20 cursor-pointer"
            >
              <PlayCircle className="w-4 h-4 fill-current" />
              <span>Watch Video</span>
            </button>

            {/* [ 📄 Lecture Notes (PDF) ] */}
            <button
              type="button"
              onClick={() => handleOpenNotes(mat)}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 px-4 py-2.5 text-xs sm:text-sm font-black transition active:scale-95 cursor-pointer"
            >
              <FileText className="w-4 h-4 text-emerald-600" />
              <span>Notes (PDF)</span>
            </button>

            {/* [ 📝 DPP Worksheet ] */}
            <button
              type="button"
              onClick={() => handleOpenDpp(mat)}
              className="hidden xs:inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-3.5 py-2.5 text-xs font-black transition active:scale-95 cursor-pointer"
            >
              <CheckSquare className="w-3.5 h-3.5 text-amber-600" />
              <span>DPP</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-24 md:pb-12 max-w-7xl mx-auto select-none font-sans">
      
      {/* 1. BATCH HEADER BANNER */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          
          {/* Left: Academic Batch Title & Meta */}
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-blue-50 border border-blue-100 px-2.5 py-0.5 text-[10px] font-black text-blue-600 uppercase">
                ACADEMIC BATCH
              </span>
              <span className="rounded-md bg-emerald-50 border border-emerald-100 px-2.5 py-0.5 text-[10px] font-black text-emerald-700 uppercase">
                FREE CONTENT
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-slate-900 uppercase tracking-tight">
              {currentSubject.title} AARAMBH 2.0 10TH BATCH 26-27
            </h1>

            <p className="text-xs text-slate-500 font-bold">
              Browse chapters, video lectures, practice tests, and study notes below.
            </p>
          </div>

          {/* Right: Banner Artwork / Profile Picture */}
          <div className="relative h-24 w-48 sm:h-28 sm:w-64 rounded-2xl overflow-hidden bg-slate-950 border border-slate-200/90 shadow-sm shrink-0 group">
            <img
              src="/aarambh-batch.jpeg"
              alt="Aarambh Batch Class 10th Profile"
              className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                if (!target.src.endsWith('/aarambh-batch.jpeg')) {
                  target.src = '/aarambh-batch.jpeg';
                }
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
            
            <div className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-blue-600/90 backdrop-blur-xs px-2 py-0.5 text-[9px] font-black text-white uppercase tracking-wider shadow">
              <Sparkles className="w-3 h-3 text-amber-300 fill-amber-300" />
              <span>{currentSubject.title} 10TH</span>
            </div>

            <div className="absolute bottom-2 left-2.5 right-2.5 text-white">
              <span className="block text-[8px] font-mono text-sky-300 font-bold uppercase tracking-wider">
                AARAMBH 2.0 &bull; 2026-27
              </span>
              <span className="block text-xs font-black truncate uppercase">
                {currentSubject.title} Course Content
              </span>
            </div>
          </div>

        </div>
      </div>

      {/* 2. SUB-NAVIGATION TABS (Course Overview | Learning Materials | Recorded Lectures) */}
      <div className="border-b border-slate-200/80 flex items-center gap-6 text-xs sm:text-sm font-black text-slate-500">
        <button
          onClick={() => setActiveTab('overview')}
          className={`pb-3 transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'overview'
              ? 'border-b-2 border-blue-600 text-blue-600 font-black'
              : 'hover:text-slate-800'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Course Overview</span>
        </button>

        <button
          onClick={() => setActiveTab('materials')}
          className={`pb-3 transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'materials'
              ? 'border-b-2 border-blue-600 text-blue-600 font-black'
              : 'hover:text-slate-800'
          }`}
        >
          <Folder className="w-4 h-4 text-blue-600" />
          <span>Learning Materials</span>
        </button>

        <button
          onClick={() => setActiveTab('recorded')}
          className={`pb-3 transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'recorded'
              ? 'border-b-2 border-blue-600 text-blue-600 font-black'
              : 'hover:text-slate-800'
          }`}
        >
          <Video className="w-4 h-4 text-blue-500" />
          <span>Recorded Lectures</span>
          <span className="rounded-full bg-blue-100 text-blue-700 text-[10px] font-black px-2 py-0.2">
            {allSubjectLectures.length}
          </span>
        </button>
      </div>

      {/* 3. BREADCRUMBS BAR */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs flex items-center justify-between text-xs font-bold text-slate-600">
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
          <button
            onClick={() => {
              setSelectedSubFolder(null);
              if (activeTab !== 'materials') setActiveTab('materials');
            }}
            className="flex items-center gap-1.5 text-blue-600 hover:text-blue-700 shrink-0 font-black cursor-pointer"
          >
            <Folder className="w-4 h-4 text-blue-500" />
            <span>Course Content</span>
          </button>

          <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />

          <span className="text-slate-800 font-black shrink-0">{currentSubject.title}</span>

          {activeTab === 'recorded' && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              <span className="text-blue-600 font-black shrink-0">Recorded Lectures</span>
            </>
          )}

          {activeTab === 'materials' && selectedSubFolder && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              <span className="text-blue-600 font-black shrink-0 capitalize">
                {ALL_SUB_FOLDERS.find((f) => f.id === selectedSubFolder)?.title || selectedSubFolder}
              </span>
            </>
          )}
        </div>

        {((activeTab === 'materials' && selectedSubFolder) || activeTab === 'recorded') && (
          <button
            onClick={handleBackToFolders}
            className="flex items-center gap-1 text-[11px] font-black text-slate-500 hover:text-slate-900 shrink-0 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-lg transition cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        )}
      </div>

      {/* 4. MAIN CONTENT AREA WITH LOADING TRANSITION */}
      {isLoadingTransition ? (
        <div className="rounded-3xl border border-slate-200 bg-white shadow-xs">
          <ContentLoadingSpinner title={loadingMsg.title} subtitle={loadingMsg.subtitle} />
        </div>
      ) : activeTab === 'overview' ? (
        
        /* COURSE OVERVIEW TAB */
        <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6 font-sans">
          <div className="flex flex-col lg:flex-row items-center gap-6">
            <div className="relative w-full lg:w-72 h-48 rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 shadow-md shrink-0">
              <img
                src="/aarambh-batch.jpeg"
                alt="Aarambh Batch Class 10th Profile"
                className="w-full h-full object-cover object-top"
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  if (!target.src.endsWith('/aarambh-batch.jpeg')) {
                    target.src = '/aarambh-batch.jpeg';
                  }
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-black/30" />
              <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-blue-600/90 backdrop-blur-xs px-2.5 py-0.5 text-[10px] font-black text-white uppercase tracking-wider">
                <Sparkles className="w-3 h-3 text-amber-300 fill-amber-300" />
                <span>Class 10th Batch</span>
              </div>
              <div className="absolute bottom-3 left-3 right-3 text-white">
                <span className="block text-[10px] font-mono text-sky-300 font-bold uppercase tracking-wider">
                  AARAMBH 2.0 2026-27
                </span>
                <span className="block text-sm font-black truncate">
                  {currentSubject.title} Course Content
                </span>
              </div>
            </div>

            <div className="flex-1 space-y-3">
              <h3 className="text-lg font-black text-slate-900">About {currentSubject.title} Batch Content</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed font-bold">
                This comprehensive academic batch covers the complete syllabus for {currentSubject.title} Class 10th (2026-27). Features interactive chapter lectures, structured PDF revision notes, DPPs, and formula cheat sheets.
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-3 text-xs font-black text-slate-500">
                <span className="rounded-lg bg-emerald-50 border border-emerald-100 text-emerald-700 px-2.5 py-1">✓ 100% Free Access</span>
                <span className="rounded-lg bg-blue-50 border border-blue-100 text-blue-700 px-2.5 py-1">✓ Full Video Lectures</span>
                <span className="rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-700 px-2.5 py-1">✓ Instant Notes Download</span>
              </div>
            </div>
          </div>
        </div>

      ) : activeTab === 'recorded' ? (
        
        /* ------------------------------------------------------------- */
        /* RECORDED LECTURES TAB (Direct 3rd Image Format Listing!)      */
        /* ------------------------------------------------------------- */
        <div className="space-y-5 font-sans">
          {/* Top Control Bar: Chapter Filter + Search */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
                  <Video className="w-5 h-5 text-blue-600" />
                  <span>Full HD Recorded Lectures &bull; {currentSubject.title}</span>
                </h2>
                <p className="text-xs text-slate-500 font-bold mt-0.5">
                  Showing {filterLecturesList(allSubjectLectures).length} lectures &bull; Aarambh 2.0 Class 10th Batch
                </p>
              </div>

              {/* Search Bar */}
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchLectureQuery}
                  onChange={(e) => setSearchLectureQuery(e.target.value)}
                  placeholder="Search lecture or topic..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 bg-slate-50/50"
                />
              </div>
            </div>

            {/* Chapter Filter Pills */}
            {distinctChapters.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pt-1">
                <span className="text-[11px] font-black text-slate-400 uppercase tracking-wider shrink-0 flex items-center gap-1">
                  <Filter className="w-3 h-3" />
                  Chapter:
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedChapterFilter('all')}
                  className={`px-3 py-1 rounded-xl text-xs font-black shrink-0 transition cursor-pointer ${
                    selectedChapterFilter === 'all'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  All Chapters
                </button>
                {distinctChapters.map((chap) => (
                  <button
                    key={chap}
                    type="button"
                    onClick={() => setSelectedChapterFilter(chap)}
                    className={`px-3 py-1 rounded-xl text-xs font-black shrink-0 transition cursor-pointer truncate max-w-[220px] ${
                      selectedChapterFilter === chap
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {chap}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* List of Lectures in the 3rd Image Format */}
          {filterLecturesList(allSubjectLectures).length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center space-y-3">
              <Video className="w-10 h-10 mx-auto text-slate-300" />
              <h3 className="text-base font-black text-slate-800">No Lectures Found</h3>
              <p className="text-xs text-slate-400 font-bold">
                {searchLectureQuery
                  ? 'No lectures matching your search. Try another topic or clear the search.'
                  : 'New lectures are being recorded for this chapter. Check back soon!'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filterLecturesList(allSubjectLectures).map((mat, idx) =>
                renderLectureCard3rdImageFormat(mat, idx)
              )}
            </div>
          )}
        </div>

      ) : selectedSubFolder === null ? (

        /* ROOT SUBFOLDERS GRID (Overview of PDF, Module, Notes, DPP, Test, Lecture) */
        <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4 font-sans">
          {ALL_SUB_FOLDERS.map((folder) => {
            const folderMats = subjectMaterials.filter((m) => m.subFolderId === folder.id);
            const count = folderMats.length;
            const isLectureFolder = folder.id === 'lecture';

            return (
              <div
                key={folder.id}
                onClick={() => handleOpenFolder(folder.id, folder.title)}
                className="group folder-hover-premium relative aspect-square flex flex-col items-center justify-between p-3.5 sm:p-4 text-center rounded-2xl border border-slate-200/90 bg-white shadow-2xs hover:border-blue-500 hover:shadow-md cursor-pointer overflow-hidden"
              >
                {/* Curved Corner Folder Icon Box */}
                <div className="flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-500 border border-sky-100 group-hover:bg-blue-600 group-hover:text-white group-hover:scale-105 transition duration-300">
                  <Folder className="w-6 h-6 sm:w-7 sm:h-7 fill-sky-500/20 group-hover:fill-white transition" />
                </div>

                {/* Folder Info */}
                <div className="min-w-0 w-full px-1 text-center my-1">
                  <h4 className="text-xs sm:text-sm font-black text-slate-900 group-hover:text-blue-600 transition truncate">
                    {folder.title}
                  </h4>
                </div>

                <span className="text-[9px] sm:text-[10px] font-black font-mono text-slate-500 bg-slate-100 group-hover:bg-blue-50 group-hover:text-blue-600 px-2.5 py-0.5 rounded-full transition">
                  {count > 0 ? (isLectureFolder ? `${count} Lec` : `${count} PDF`) : '0 PDF'}
                </span>
              </div>
            );
          })}
        </div>

      ) : (

        /* MATERIALS / LECTURES INSIDE SELECTED SUBFOLDER */
        <div className="space-y-4 font-sans">
          {activeFolderMaterials.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center space-y-3">
              <Folder className="w-10 h-10 mx-auto text-slate-300" />
              <h3 className="text-base font-black text-slate-800">Coming Soon</h3>
              <p className="text-xs text-slate-400 font-bold">
                No files uploaded to this folder yet. Check back soon for new materials and notes!
              </p>
            </div>
          ) : selectedSubFolder === 'lecture' ? (
            
            /* LECTURES SUBFOLDER: Renders in the EXACT 3rd Image Lecture Format */
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-1">
                <h3 className="text-sm font-black text-slate-800 flex items-center gap-2">
                  <Video className="w-4 h-4 text-blue-600" />
                  <span>Available Lectures ({activeFolderMaterials.length})</span>
                </h3>
                <span className="text-xs text-slate-500 font-bold">
                  Class 10th Aarambh 2.0
                </span>
              </div>
              {activeFolderMaterials.map((mat, idx) =>
                renderLectureCard3rdImageFormat(mat, idx)
              )}
            </div>

          ) : (

            /* PDF / NOTES / ACP / MODULE / DPP / TEST SUBFOLDERS (Strictly PDF documents, NEVER "recorded lecture") */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeFolderMaterials.map((mat, idx) => {
                // Determine accurate badge based on subfolder
                const getFolderBadge = () => {
                  return 'PDF';
                };

                return (
                  <div
                    key={mat.id}
                    onClick={() => handleOpenMaterial(mat)}
                    className="group folder-hover-premium relative flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs hover:border-blue-400 cursor-pointer"
                  >
                    <div>
                      {/* Top Badge: Clear PDF Label */}
                      <div className="flex items-center justify-between mb-2">
                        <span className="rounded bg-rose-50 border border-rose-100 px-2 py-0.5 text-[9px] font-black text-rose-600 uppercase tracking-wide">
                          {getFolderBadge()}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono font-bold">
                          #{idx + 1}
                        </span>
                      </div>

                      {/* Title & Document Content Preview */}
                      <div className="flex items-start gap-3 my-2">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-500 border border-rose-100">
                          <FileText className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs sm:text-sm font-black text-slate-900 group-hover:text-blue-600 transition truncate">
                            {mat.title}
                          </h4>
                          <p className="text-[10px] text-slate-400 truncate mt-0.5 font-bold">
                            {mat.chapter || 'Study Notes & PDF Material'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Action: Open PDF View / Read */}
                    <div className="mt-3 flex items-center justify-between pt-2 border-t border-slate-100 text-xs font-bold">
                      <span className="text-[10px] text-blue-600 font-black">Open PDF</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenMaterial(mat);
                        }}
                        className="flex items-center gap-1 text-[11px] font-black text-slate-700 bg-slate-100 hover:bg-slate-200 px-3 py-1 rounded-lg transition cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>View / Read</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 5. NATIVE FULLSCREEN HD LECTURE & DOCUMENT PLAYER MODAL */}
      {activePreviewMaterial && (
        <LecturePlayerModal
          material={activePreviewMaterial}
          onClose={() => setActivePreviewMaterial(null)}
        />
      )}

    </div>
  );
};
