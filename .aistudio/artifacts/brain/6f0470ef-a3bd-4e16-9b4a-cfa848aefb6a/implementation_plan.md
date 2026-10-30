# SA-PRO 20,000 Brand New Keys & Video Thumbnail Auto-Recognition System

Complete implementation of the 20,000 brand new access keys, instant file exports, anti-proxy device locking, and exclusive content video thumbnail recognition.

---

## 1. 20,000 Brand New Keys Architecture (`src/utils/twentyThousandKeys.ts`)
- **Key Count**: Exactly **20,003 keys** available immediately upon launch:
  - **20,000 standard 28-Day keys**: Formatted with the strict `SA-PRO-XXXXXX` prefix followed by 6 unambiguous alphanumeric characters (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`).
  - **3 Special 1-Hour Emergency Keys**: `DSlegend1065`, `ADMIN1065`, and `6370830738` (Strictly 3,600,000 ms from activation).
- **Zero-Latency In-Memory Generation**: Mulberry32 deterministic generator builds and loads the entire 20,003 keys in <15ms. The admin portal never opens empty or with 0 keys.
- **Strict Anti-Proxy 1-Device Locking**:
  - Each key locks to `detectedDeviceName` on first activation.
  - Case A (Non-existent / Proxy key): Output exact message: `incorrect key code`.
  - Case B (Different device or expired): Output exact message: `code expired`.
  - Case C (Valid unused or same device within validity): Unlocks, sets session in `localStorage`, and opens content.

---

## 2. Instant One-Click Export & Distribution Toolbar
Located directly at the top of the Admin Key Portal:
1. **📥 Download All 20,000 Keys (.TXT)**:
   - Downloads `StudyPulse_20000_Brand_New_Keys.txt` containing all 20,000 keys (1 per line). Ready to copy/paste and distribute to students over WhatsApp, Telegram, or SMS.
2. **📊 Export All Keys (.CSV)**:
   - Downloads `StudyPulse_20000_Access_Keys.csv` with Index, Key Code, Type, Validity, Status, Bound Device, Activated Date, and Expiration Date.
3. **💾 Export Database Backup (.JSON)**:
   - Downloads full schema JSON bundle.
4. **📋 Copy 50 Fresh Unused Keys**:
   - Copies next 50 available keys directly to the clipboard with one tap.
5. **☁️ Sync 20,000 Keys to Firebase RTDB**:
   - Safe chunked background uploader (500 keys per chunk) with live progress percentage.
6. **🔄 Roll Brand New 20,000 Batch**:
   - Allows regenerating an entirely new batch of 20,000 keys anytime with a new seed.

---

## 3. High-Performance Search & Pagination
- Virtual table rendering 50 keys per page without lag.
- Quick Jump-to-Page input: Jump straight to any page (1 to 401).
- Quick filters: `All Keys (20,003)`, `Unused Only`, `Active / Bound`, `Expired`, `Special 1-Hr (3)`.

---

## 4. Exclusive Content: Auto-Recognize Video Thumbnails
- Works specifically within the **Exclusive Content** folder (`exclusive_content`).
- When uploading an exclusive video lecture, the **"🎥 Auto-Recognize Thumbnail From Video"** feature:
  1. Accepts any local video file (MP4, WebM, etc.).
  2. Uses HTML5 `<video>` and `<canvas>` to seek into the video at 1.5s–2.0s.
  3. Automatically captures the high-resolution frame.
  4. Sets it as the official cover thumbnail and populates the title from the file name.

---

---

## 5. Standalone Deliverable (`public/device-access-key-system.html`)
- Upgraded with the 20,000 keys generator, one-click TXT/CSV downloads, copy button, and offline fallback verification.

---

## 6. Multi-Device Human Experience Audit & Fixes (Smartphone & PC)

### A. Smartphone / Mobile Experience (320px – 480px)
1. **Virtual Keyboard & Keypad Access**:
   - `DeviceAccessKeyModal` updated with `max-h-[92dvh] overflow-y-auto` and smooth scrolling. When phone virtual keyboard pops up, inputs, the "Verify & Open" button, and WhatsApp support link remain accessible without clipping.
   - Input configured with `autoCapitalize="characters"`, `autoCorrect="off"`, and `spellCheck="false"`.
2. **Touch Targets ($\ge 44\text{px}$)**:
   - Close button (`X`) expanded to a 44px thumb target (`w-11 h-11`).
   - Verify button enhanced to `min-h-[48px]` for effortless single-thumb tapping.
   - WhatsApp link styled with tap-friendly pill area.
   - `AdminPinModal` close button and verify button expanded to `min-h-[44px]` with `max-h-[90dvh]` scroll.
3. **Viewport Fixed Position Shield**:
   - Fixed CSS issue in `deviceAdapter.ts` where root-level `transform: translate3d(0,0,0)` was breaking `position: fixed` containing blocks in Chromium and WebKit.
   - Fixed missing CSS closing brace `}` on line 98 in `App.tsx` global DOM shield stylesheet.

### B. PC / Desktop Experience ($\ge 1024\text{px}$)
1. **Full Keyboard Accessibility**:
   - Added standard desktop `Escape` key listeners to dismiss modals (`DeviceAccessKeyModal`, `AdminPinModal`, `ExclusiveVideoUploadModal`).
   - `Enter` key automatically submits key verification or admin PIN.
2. **Backdrop Click Dismissal**:
   - Clicking anywhere on the backdrop overlay smoothly dismisses modals on desktop.
3. **Widescreen Centering & Spacing**:
   - Containers constrained with `max-w-7xl mx-auto` to prevent wide-display stretching.
   - Table controls and 6 bulk export buttons maintain clean desktop grid columns with hover feedback.
