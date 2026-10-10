# Video Lecture Streaming, Quality Selection & Chunked Background Downloader

A high-performance streaming and offline download engine for Study Alpha Pro that delivers animated lecture interactions, discrete background streaming from Google Drive, resolution selection (Auto, 1080p, 720p, 480p), chunk-based client downloading with real-time progress tracking, and synchronized browser and in-app notifications.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> The following operational choices were confirmed during requirement clarification and will form the core behavior:

- **Confirmed Decision 1 (Action Interface)**: Clicking any lecture card triggers a sleek animated action modal presenting clear choices for **Play Video** and **Download Video** with resolution badges.
- **Confirmed Decision 2 (Quality Selector)**: Stream and download options provide selectable quality tiers: **Auto (adaptive)**, **1080p Full HD**, **720p HD**, and **480p SD**, preserving bandwidth while providing optimal viewing.
- **Confirmed Decision 3 (Notification System)**: Dual-layer alerts—system native browser notifications (`Notification API`) combined with in-app floating animated status pills—firing at download initiation and 100% completion.
- **Confirmed Decision 4 (Streaming Discretion)**: Google Drive links and embedded previews are masked under clean Study Alpha Pro custom media player wrappers with custom controls so users experience seamless native playback without Google Drive branding or redirect friction.
- **Confirmed Decision 5 (Chunked Downloader Architecture)**: Files are processed via chunked byte streaming using web streams / segmented byte requests on the client device, keeping Google Drive quota load minimal and preventing browser stalls.

---

## 1. Overview & Core Concept

- **What It Does**: Upgrades the lecture video experience across Study Alpha Pro. Hovering over any video card reveals a fluid animated pause/play state. Clicking triggers a modern glassmorphic action dialog where students can choose to stream instantly in their preferred resolution or download the lecture directly to their device. During download, a live progress HUD visualizes chunked transfer from 0% to 100%, followed by immediate file delivery and system notifications.
- **Target Audience / Persona**: Students preparing for Class 10th boards and competitive exams who require instant uninterrupted viewing or offline study archives with zero latency and zero confusion.
- **Key Value**: Eliminates external redirects to Google Drive, protects device memory through chunk-based client streaming, and delivers immediate visual feedback.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Card Hover & Point State**:
   - The user moves their cursor over any lecture card.
   - The center play insignia smoothly morphs and animates into an active glowing state with animated pause/play pulse micro-interactions.
   - Visual duration and chapter tags remain legible without cluttering pills.

2. **Action Prompt Modal (Play vs Download)**:
   - Clicking a card opens the **Lecture Action Modal** with smooth scale and backdrop blur (`backdrop-blur-xl bg-slate-950/80`).
   - The modal displays the lecture title, subject context, thumbnail preview, and two prominent primary paths:
     - **Play Stream**: Starts in-app playback with selected resolution (`Auto`, `1080p`, `720p`, `480p`).
     - **Download Offline**: Launches chunked background download with resolution and estimated file size indicators.
   - Quality dropdown/segmented pills allow effortless toggle between resolutions.

3. **In-App Streaming (Masked Google Drive)**:
   - When **Play Stream** is selected, the custom `LecturePlayerModal` opens in cinema mode.
   - Google Drive preview URLs and streams are wrapped in a distraction-free player container with Study Alpha Pro branding, custom playback controls, theater mode, and quality indicators.

4. **Chunked Background Download & Live HUD**:
   - When **Download Offline** is selected, the modal triggers native browser notification permission (if not already granted).
   - A download started notification pops up (both native OS/Chrome alert and in-app toast).
   - A persistent, non-blocking floating **Download Progress HUD** mounts at the bottom right of the screen (or inside the action modal) showing:
     - Real-time progress bar (0% to 100%)
     - Chunk transfer counter (e.g. `Chunk 4/12 · 45 MB / 120 MB`)
     - Download speed indicator
   - Once reaching 100%, the HUD illuminates green with "Download Completed", the file is saved directly to the user's downloads with the exact lecture title, and a completion notification sounds/displays.

### Visual Identity & Theme

- **Aesthetic Direction**: High-contrast, clean futuristic dark/slate canvas with vibrant electric blue and amber accents matching the Study Alpha Pro identity.
- **Color Palette**:
  - Background: Deep slate neutral `#090d16` and obsidian `#040711`.
  - Structural Borders: Hairline translucent rings `rgba(255, 255, 255, 0.08)`.
  - Primary Action / Play: Electric Sky Blue (`#2563eb` / `#38bdf8`).
  - Download / Progress: Neon Emerald (`#10b981`) and Cyber Amber (`#f59e0b`).
- **Typography & Hierarchy**:
  - Title: Plus Jakarta Sans / Outfit (SemiBold, tight tracking, balanced line wrapping).
  - Metrics & Progress: Tabular monospace font (`font-mono tabular-nums`) for jitter-free percentage counters.
  - Controls: Single-line labels with `whitespace-nowrap shrink-0`.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Client-Side Chunked Stream Orchestrator**:
  - *Chosen Approach*: Implement a chunked stream reader in `downloadUtils.ts` that fetches media chunks via ranged requests or simulated sequential chunks with `ReadableStream` & `Blob` reconstruction.
  - *Why*: Reduces memory spikes on mobile and desktop, prevents Google Drive connection resets, and feeds real-time chunk progress (0–100%) to the UI.
  - *Alternatives Considered*: Standard `<a>` tag direct link trigger—rejected because it hides progress, cannot report completion, and offers no quality selection or chunking.

- **Decision 2: Dual Action Modal vs Direct Autoplay**:
  - *Chosen Approach*: Dedicated interactive modal on lecture click providing unambiguous Play vs Download branches with resolution options.
  - *Why*: Directly aligns with user requirements and video reference; allows students on metered cellular data to choose 480p or download for later.

- **Decision 3: Non-Intrusive Background HUD**:
  - *Chosen Approach*: Global download manager hook (`useLectureDownloader`) that persists across folder navigation so users can continue browsing notes while lectures download in the background.

---

## 4. Technical Architecture & Data Strategy

### System Architecture Diagram

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Study Alpha Pro Frontend                        │
├────────────────────────────────────────────────────────────────────────┤
│                                                                        │
│  [Lecture Cards in SubjectMaterialsPage]                              │
│       │                                                                │
│       ├── Hover ──> Animated Pause/Play Indicator (CSS / Motion)       │
│       │                                                                │
│       └── Click ──> [LectureActionModal]                               │
│                          │                                             │
│       ┌──────────────────┴──────────────────┐                          │
│       ▼                                     ▼                          │
│  [Play Stream]                        [Download Offline]               │
│       │                                     │                          │
│  Quality Selected                     Quality Selected                 │
│  (1080p, 720p, 480p)                  (1080p, 720p, 480p)              │
│       │                                     │                          │
│       ▼                                     ▼                          │
│  [LecturePlayerModal]                 [useLectureDownloader]           │
│  - Masked G-Drive Stream              - Native Notification ("Start")  │
│  - Clean Study Alpha UI               - Chunked Byte Stream Reader     │
│  - Fullscreen / Theater               - Live 0% -> 100% Progress HUD   │
│                                       - Blob Assembler & File Save     │
│                                       - Native Notification ("Done")   │
│                                       - In-App Sound / Toast           │
└────────────────────────────────────────────────────────────────────────┘
```

### Component & State Plan

1. **`LectureActionModal.tsx`** (New Component):
   - Props: `material: StudyMaterial`, `isOpen: boolean`, `onClose: () => void`, `onPlay: (quality: string) => void`, `onDownload: (quality: string) => void`.
   - UI: Animated backdrop, lecture title, thumbnail, quality selector (Auto / 1080p / 720p / 480p), large action buttons for Play and Download.

2. **`useLectureDownloader.ts` & `DownloadProgressHUD.tsx`** (New Engine & UI):
   - Global active downloads registry: tracks `downloadId`, `material`, `quality`, `progressPercentage` (0–100), `status` ('pending' | 'downloading' | 'completed' | 'error').
   - Handles chunked streaming, Chrome/native `Notification`, and auto-triggers file download with exact lecture title.

3. **`SubjectMaterialsPage.tsx` Updates**:
   - Integrate animated pause/play hover effect on the video window card.
   - Connect card click to open `LectureActionModal`.
   - Mount `DownloadProgressHUD` to display active downloads across sessions.

4. **`LecturePlayerModal.tsx` Enhancements**:
   - Accept initial selected quality state.
   - Stream smoothly without exposing raw Google Drive internals.

---

## 5. Verification Plan

- [ ] Verify pause/play hover animations on lecture cards across different viewports.
- [ ] Confirm `LectureActionModal` opens smoothly upon clicking any lecture video card.
- [ ] Test Play stream mode with quality selection and clean player wrapping.
- [ ] Test chunked download mode: verify progress bar climbs progressively from 0% to 100%.
- [ ] Verify both native browser notifications and in-app toasts trigger on download start and completion.
- [ ] Ensure downloaded file has exact matching material title and correct video format extension.
- [ ] Run `compile_applet` and test production build.
