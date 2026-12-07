import type { CustomFolderRecord, LiveClass, StudyMaterial, SubFolder, Subject } from '../types';

export interface YukiAppCatalogInput {
  subjects: Subject[];
  subFolders: SubFolder[];
  studyMaterials: StudyMaterial[];
  customFolders: CustomFolderRecord[];
  liveClasses: LiveClass[];
  userQuery?: string;
}

function getBatchLabelForSubjectId(subjectId: string, customFolders: CustomFolderRecord[]): string {
  if (subjectId.startsWith('udaan_')) return 'Home → Physics Wallah → Udaan 10';
  if (subjectId.startsWith('p45_')) return 'Home → Next Toppers → Project 45';
  if (subjectId.startsWith('abhay_')) return 'Home → Next Toppers → Abhay 26';
  if (subjectId.startsWith('exclusive_')) return 'Home → Exclusive Content';
  if (subjectId === 'mps_works' || subjectId === 'mps') return 'Home → MPS Works';
  if (subjectId === 'science_and_fun') return 'Home → Science and Fun';

  const customSubject = customFolders.find((f) => f.id === subjectId);
  if (customSubject?.parentId) {
    const parent = customFolders.find((f) => f.id === customSubject.parentId);
    if (parent) return `Home → ${parent.title}`;
  }
  return 'Home → Next Toppers → Aarambh';
}

function isAdminSensitiveText(text: string): boolean {
  return /\b(admin\s*portal|admin\s*pin|lights\s*out|device\s*key|secret\s*pin|admin\s*login)\b/i.test(text);
}

/**
 * Builds a concise, real-time student-facing snapshot of the entire Study Alpha Pro app
 * (batches, subjects, subfolders, matching materials, live classes, and support)
 * while strictly excluding all Admin Portal / admin-only information.
 */
export function buildYukiStudyAlphaProCatalog(input: YukiAppCatalogInput): string {
  const { subjects, subFolders, studyMaterials, customFolders, liveClasses, userQuery } = input;

  const subjectMap = new Map<string, Subject>();
  for (const s of subjects) {
    if (!isAdminSensitiveText(`${s.id} ${s.title}`)) {
      subjectMap.set(s.id, s);
    }
  }
  const subFolderMap = new Map<string, SubFolder>();
  for (const sf of subFolders) {
    subFolderMap.set(sf.id, sf);
  }

  const lines: string[] = [];

  lines.push('APP OVERVIEW: Study Alpha Pro (Student Learning Platform)');
  lines.push(
    'MAIN NAVIGATION TABS (Top Bar): Home/Explore (study batches, subjects, lectures, notes, DPPs, tests, photos), Live (green tab — live & upcoming classes), Support (dark blue tab — official help desk), Yuki AI (AI companion & voice chat).'
  );
  lines.push(
    'ROOT BATCHES INSIDE HOME: Next Toppers (contains Aarambh, Abhay 26, Project 45), Physics Wallah (contains Udaan 10), Science and Fun, MPS Works, Exclusive Content.'
  );

  const customBatches = customFolders.filter(
    (f) => (f.kind === 'batch' || f.kind === 'sub_batch') && !isAdminSensitiveText(f.title)
  );
  if (customBatches.length > 0) {
    lines.push(
      `ADDITIONAL CUSTOM BATCHES: ${customBatches.map((b) => b.title).slice(0, 20).join(', ')}.`
    );
  }

  lines.push(
    'SUPPORT TAB INFO: Email helpstudyalphapro1065@gmail.com or Telegram support handles shown inside the Support tab for batch assistance or study resource requests.'
  );

  // Live Classes (public student live & upcoming sessions)
  const visibleLive = liveClasses.filter((c) => c.status === 'live' || c.status === 'upcoming');
  if (visibleLive.length > 0) {
    lines.push('LIVE TAB CLASSES (Live & Upcoming):');
    for (const lc of visibleLive.slice(0, 12)) {
      lines.push(
        `- [${lc.status.toUpperCase()}] "${lc.title}" (${lc.subjectName}) by ${lc.teacherName} — Scheduled: ${lc.scheduledTime || 'Live now'}`
      );
    }
  } else {
    lines.push('LIVE TAB CLASSES: Open the green Live tab to check scheduled and ongoing live classes.');
  }

  // Query-matched exact items so Yuki immediately locates specific lectures/notes/chapters even in huge libraries
  const safeMaterials = studyMaterials.filter(
    (m) => !isAdminSensitiveText(`${m.title} ${m.description || ''} ${m.chapter || ''}`)
  );

  const queryTerms = String(userQuery || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['the', 'and', 'for', 'where', 'what', 'how', 'explain', 'study', 'alpha', 'pro', 'this', 'that', 'with', 'from', 'have', 'does', 'can', 'you', 'tell', 'about', 'find', 'show', 'please', 'yuki'].includes(w));

  if (queryTerms.length > 0 && safeMaterials.length > 0) {
    const scored = safeMaterials
      .map((m) => {
        const subj = subjectMap.get(m.subjectId);
        const sf = m.subFolderId ? subFolderMap.get(m.subFolderId) : undefined;
        const haystack = `${m.title} ${m.chapter || ''} ${m.description || ''} ${subj?.title || ''} ${sf?.title || ''} ${m.type || ''}`.toLowerCase();
        let score = 0;
        for (const term of queryTerms) {
          if (haystack.includes(term)) score += 1;
        }
        return { m, subj, sf, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 22);

    if (scored.length > 0) {
      lines.push('EXACT MATCHING ITEMS IN STUDY ALPHA PRO FOR THIS QUESTION:');
      for (const { m, subj, sf } of scored) {
        const batchPath = getBatchLabelForSubjectId(m.subjectId, customFolders);
        const subjectTitle = subj?.title || m.subjectId;
        const folderTitle = sf?.title || m.subFolderId || (m.type === 'video' ? 'Lectures' : 'Notes');
        const chapterPart = m.chapter ? ` | Chapter: ${m.chapter}` : '';
        const descPart = m.description ? ` — ${m.description.slice(0, 90)}` : '';
        lines.push(
          `- "${m.title}" (${m.type || 'resource'}${chapterPart}) → Location: ${batchPath} → ${subjectTitle} → ${folderTitle}${descPart}`
        );
      }
    }
  }

  // Subject & library directory summary
  const bySubject = new Map<string, StudyMaterial[]>();
  for (const m of safeMaterials) {
    const arr = bySubject.get(m.subjectId) || [];
    arr.push(m);
    bySubject.set(m.subjectId, arr);
  }

  lines.push(`LIBRARY CATALOG (${safeMaterials.length} total study items across ${subjects.length} subjects):`);
  for (const s of subjects.slice(0, 32)) {
    if (isAdminSensitiveText(s.title)) continue;
    const mats = bySubject.get(s.id) || [];
    const batchPath = getBatchLabelForSubjectId(s.id, customFolders);
    const folderCounts = new Map<string, number>();
    for (const m of mats) {
      const fTitle = (m.subFolderId && subFolderMap.get(m.subFolderId)?.title) || m.subFolderId || 'Materials';
      folderCounts.set(fTitle, (folderCounts.get(fTitle) || 0) + 1);
    }
    const folderSummary = Array.from(folderCounts.entries())
      .map(([k, v]) => `${k}(${v})`)
      .join(', ');
    const sampleTitles = mats
      .slice(0, 5)
      .map((m) => m.title.slice(0, 48))
      .join('; ');

    lines.push(
      `• ${s.title} [${batchPath}] — ${mats.length} items${folderSummary ? ` (${folderSummary})` : ''}${
        sampleTitles ? ` | Examples: ${sampleTitles}` : ''
      }`
    );
  }

  return lines.join('\n').slice(0, 17000);
}
