# Implementation Plan: Preview-First Dynamic YouTube Music Smoke Blur Background

Enable you to see and test the YouTube Music smoke blur effect completely working live in the web app with an instant ON/OFF switch and real-time color switcher before making it the default.

---

## How You Can See It Working First (Preview-First Approach)

To let you evaluate the effect with complete control and zero risk to the original app, we will implement:

1. **Instant Live Toggle Switch**:
   - An ambient glow toggle button `Ambient FX: ON / OFF` placed cleanly in the header/settings bar.
   - Lets you switch between the current crisp dark background and the dynamic smoke blur background with a single tap to compare them side-by-side.

2. **Interactive Live Palette Tester Bar**:
   - A floating, collapsible quick-test bar that lets you test how the smoke blur morphs live across all subject themes (Physics Cyan, Chemistry Purple, Biology Emerald, IT Indigo, Math Violet, SST Amber, etc.) with real-time smooth cross-fades.
   - Slider to adjust smoke blur intensity (Subtle Dark Glow vs Atmospheric Depth).

3. **Lecture Player Live Preview**:
   - Test the effect in action inside the lecture player and document reader modal to see how it frames video and PDF content with subtle theater lighting.

4. **Zero-Risk Rollback**:
   - The effect is non-destructive. If you prefer the original clean solid AMOLED background, turning the toggle OFF restores the exact original look instantly.

---

## Proposed Changes

### 1. Ambient Color Extractor & Dynamic Theme Map
#### [NEW] `src/utils/ambientColors.ts`
- Pre-calculate harmonized dual-color atmospheric palettes for all subjects (`physics`, `chemistry`, `biology`, `math`, `it`, `hindi`, `english`, `sst`, `marathon`, `mps`, and default home).
- Provide smooth 1.2s cubic-bezier transition curves for fluid cross-fading when switching subjects or test colors.

### 2. GPU-Accelerated Dynamic Smoke Blur Background Component
#### [NEW] `src/components/AmbientSmokeBackground.tsx`
- Dedicated fixed background layer (`fixed inset-0 -z-10 overflow-hidden pointer-events-none`).
- 4 GPU-composited radial mesh spheres using `transform: translate3d(...)` and `will-change: transform` with hardware Gaussian blur (`blur-[120px]`).
- Smooth, slow organic drifting animation that simulates fluid atmospheric haze without consuming CPU or battery.
- Respects `prefers-reduced-motion` and automatically pauses when battery saving or motion reduction is enabled.

### 3. Interactive Live Preview & Controls
#### [NEW] `src/components/AmbientPreviewControls.tsx`
- A sleek, floating preview badge on the screen (collapsible with a single click) featuring:
  - **Live Toggle**: Enable/Disable ambient smoke blur instantly.
  - **Color Palette Tester**: Quick buttons for each subject color (Physics, Chemistry, Biology, IT, Math, etc.) to immediately see how the background morphs.
  - **Intensity Selector**: Subtle (default recommended) / Medium.
  - **Close / Hide Controls**: Hides the tester bar once you're satisfied with the look.

### 4. Integration in App & Lecture Modal
#### `src/App.tsx`
- Mount the dynamic background and the preview controls so you can test it on any page.
- Smoothly connects to `selectedSubjectId` and `activePreviewMaterial`.

#### `src/components/LecturePlayerModal.tsx`
- Add the ambient glow backdrop behind the lecture video and PDF player to experience the immersive YouTube Music theater atmosphere.

### 5. CSS Animation Keyframes
#### `src/index.css`
- Add GPU-composited keyframes `@keyframes ambient-drift-1` and `@keyframes ambient-drift-2` for organic, smooth movement.

---

## Verification Plan

### Automated Build & Lint Verification
- Run `compile_applet` to ensure clean TypeScript compilation.
- Run `lint_applet` (`tsc --noEmit`) to confirm zero type errors.

### User Interactive Verification (What You Can Test)
1. **Side-by-Side Comparison**: Use the `Ambient FX: ON / OFF` toggle to switch between the original look and the smoke blur look instantly.
2. **Color Morphing Test**: Tap different subject chips in the tester bar to see the colors morph smoothly just like YouTube Music Web.
3. **Subject Navigation**: Open real subject folders (e.g. Physics, Chemistry, Biology) and verify the background automatically adapts to that folder.
4. **Lecture Preview Theater Glow**: Open a lecture or note to see the subtle ambient aura framing the video/PDF.
5. **Mobile Responsiveness**: Confirm 60fps smooth rendering on mobile devices with zero lag.
