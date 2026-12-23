import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Crop as CropIcon,
  FlipHorizontal2,
  Grid3X3,
  Loader2,
  RotateCcw,
  RotateCw,
  Scissors,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { useModalScrollLock } from '../utils/useModalScrollLock';

export type CropAspectPresetId = '1:1' | '16:9' | '4:3' | 'free';

interface AdminImageCropperModalProps {
  isOpen: boolean;
  imageSrc: string;
  title?: string;
  defaultAspect?: CropAspectPresetId;
  onCancel: () => void;
  onApply: (croppedDataUrl: string) => void | Promise<void>;
}

interface CropRect {
  // Normalized [0..1] in stage coordinates
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ImageRenderBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

type DragMode =
  | { kind: 'pan'; startX: number; startY: number; initPanX: number; initPanY: number }
  | {
      kind: 'handle';
      handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
      startX: number;
      startY: number;
      initCrop: CropRect;
    };

const ASPECT_PRESETS: ReadonlyArray<{
  id: CropAspectPresetId;
  label: string;
  ratio: number | null;
}> = [
  { id: '1:1', label: '1:1 Square', ratio: 1 },
  { id: '16:9', label: '16:9 Wide', ratio: 16 / 9 },
  { id: '4:3', label: '4:3 Card', ratio: 4 / 3 },
  { id: 'free', label: 'Free Crop', ratio: null }
];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getRatioForPreset(preset: CropAspectPresetId): number | null {
  return ASPECT_PRESETS.find((p) => p.id === preset)?.ratio ?? null;
}

export const AdminImageCropperModal: React.FC<AdminImageCropperModalProps> = ({
  isOpen,
  imageSrc,
  title = 'Crop & Frame Profile Picture',
  defaultAspect = '1:1',
  onCancel,
  onApply
}) => {
  useModalScrollLock(isOpen);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragMode | null>(null);

  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [isLoadingImage, setIsLoadingImage] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [aspectPreset, setAspectPreset] = useState<CropAspectPresetId>(defaultAspect);
  const [zoom, setZoom] = useState<number>(1);
  const [panX, setPanX] = useState<number>(0); // normalized to stage width
  const [panY, setPanY] = useState<number>(0); // normalized to stage height
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [flipH, setFlipH] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [cropRect, setCropRect] = useState<CropRect>({ x: 0.14, y: 0.14, w: 0.72, h: 0.72 });
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 460, h: 360 });
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [trimFeedback, setTrimFeedback] = useState<string | null>(null);

  const computeCenteredCropForAspect = useCallback(
    (preset: CropAspectPresetId, containerW: number, containerH: number): CropRect => {
      const ratio = getRatioForPreset(preset);
      const safeW = Math.max(200, containerW);
      const safeH = Math.max(200, containerH);
      if (!ratio) {
        return { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
      }
      const maxPxW = safeW * 0.82;
      const maxPxH = safeH * 0.82;
      let pxW = maxPxW;
      let pxH = pxW / ratio;
      if (pxH > maxPxH) {
        pxH = maxPxH;
        pxW = pxH * ratio;
      }
      const w = clamp(pxW / safeW, 0.18, 0.92);
      const h = clamp(pxH / safeH, 0.18, 0.92);
      return {
        x: (1 - w) / 2,
        y: (1 - h) / 2,
        w,
        h
      };
    },
    []
  );

  // Measure stage dimensions accurately via ResizeObserver
  useEffect(() => {
    if (!isOpen) return;
    const node = stageRef.current;
    if (!node) return;
    const updateSize = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(node);
    return () => ro.disconnect();
  }, [isOpen]);

  // Reset crop state whenever opened with a new image or default aspect
  useEffect(() => {
    if (!isOpen) return;
    setAspectPreset(defaultAspect);
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setRotationDeg(0);
    setFlipH(false);
    setTrimFeedback(null);
    setCropRect(computeCenteredCropForAspect(defaultAspect, stageSize.w, stageSize.h));
  }, [isOpen, imageSrc, defaultAspect, computeCenteredCropForAspect]);

  // Load image cleanly with automatic CORS proxy fallback for external URLs
  useEffect(() => {
    if (!isOpen || !imageSrc) return;
    let cancelled = false;
    setIsLoadingImage(true);
    setLoadError(null);
    setLoadedImage(null);

    const loadUrl = (src: string, useCrossOrigin: boolean): Promise<HTMLImageElement> =>
      new Promise((resolve, reject) => {
        const img = new window.Image();
        if (useCrossOrigin) {
          img.crossOrigin = 'anonymous';
        }
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Could not decode image'));
        img.src = src;
      });

    const isHttp = /^https?:\/\//i.test(imageSrc.trim());

    (async () => {
      try {
        const img = await loadUrl(imageSrc, isHttp);
        if (!cancelled) {
          setLoadedImage(img);
          setIsLoadingImage(false);
        }
      } catch {
        if (isHttp) {
          try {
            const proxied = `/api/media/proxy?url=${encodeURIComponent(imageSrc.trim())}`;
            const img = await loadUrl(proxied, true);
            if (!cancelled) {
              setLoadedImage(img);
              setIsLoadingImage(false);
            }
            return;
          } catch {}
        }
        if (!cancelled) {
          setLoadError('Unable to load this image for cropping. Try uploading the image file directly.');
          setIsLoadingImage(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, imageSrc]);

  // Re-adjust crop box whenever aspect preset changes
  const handleSelectAspect = (preset: CropAspectPresetId) => {
    setAspectPreset(preset);
    setCropRect(computeCenteredCropForAspect(preset, stageSize.w, stageSize.h));
    setTrimFeedback(null);
  };

  // Compute rotated image render box inside stage pixels
  const imageBox = useMemo<ImageRenderBox>(() => {
    if (!loadedImage) {
      return { x: 0, y: 0, w: stageSize.w, h: stageSize.h };
    }
    const rotNorm = ((rotationDeg % 360) + 360) % 360;
    const isSwapped = rotNorm === 90 || rotNorm === 270;
    const effW = isSwapped ? loadedImage.naturalHeight : loadedImage.naturalWidth;
    const effH = isSwapped ? loadedImage.naturalWidth : loadedImage.naturalHeight;
    const imgAspect = effW / Math.max(1, effH);

    // Base fit inside 88% of stage so borders/handles remain easy to reach
    const fitW = stageSize.w * 0.88;
    const fitH = stageSize.h * 0.88;
    let baseW = fitW;
    let baseH = baseW / Math.max(0.05, imgAspect);
    if (baseH > fitH) {
      baseH = fitH;
      baseW = baseH * imgAspect;
    }

    const w = baseW * zoom;
    const h = baseH * zoom;
    const cx = stageSize.w / 2 + panX * stageSize.w;
    const cy = stageSize.h / 2 + panY * stageSize.h;
    return {
      x: cx - w / 2,
      y: cy - h / 2,
      w,
      h
    };
  }, [loadedImage, rotationDeg, stageSize, zoom, panX, panY]);

  // Render live cropped preview in small card preview canvas
  const renderCropToCanvas = useCallback(
    (targetCanvas: HTMLCanvasElement, maxOutputEdge: number): boolean => {
      if (!loadedImage) return false;
      const cropPxX = cropRect.x * stageSize.w;
      const cropPxY = cropRect.y * stageSize.h;
      const cropPxW = Math.max(8, cropRect.w * stageSize.w);
      const cropPxH = Math.max(8, cropRect.h * stageSize.h);

      const outAspect = cropPxW / cropPxH;
      let outW = maxOutputEdge;
      let outH = Math.round(outW / outAspect);
      if (outH > maxOutputEdge) {
        outH = maxOutputEdge;
        outW = Math.round(outH * outAspect);
      }
      outW = Math.max(32, outW);
      outH = Math.max(32, outH);

      targetCanvas.width = outW;
      targetCanvas.height = outH;
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return false;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, outW, outH);
      // Clean dark neutral fill behind semi-transparent PNG edges if user zooms out past image edge
      ctx.fillStyle = '#0B0F17';
      ctx.fillRect(0, 0, outW, outH);

      // Map imageBox (which is in stage coords) into output canvas coords
      const scaleX = outW / cropPxW;
      const scaleY = outH / cropPxH;
      const imgCenterX = (imageBox.x + imageBox.w / 2 - cropPxX) * scaleX;
      const imgCenterY = (imageBox.y + imageBox.h / 2 - cropPxY) * scaleY;

      const rotNorm = ((rotationDeg % 360) + 360) % 360;
      const isSwapped = rotNorm === 90 || rotNorm === 270;
      const drawW = (isSwapped ? imageBox.h : imageBox.w) * scaleX;
      const drawH = (isSwapped ? imageBox.w : imageBox.h) * scaleY;

      ctx.save();
      ctx.translate(imgCenterX, imgCenterY);
      ctx.rotate((rotationDeg * Math.PI) / 180);
      if (flipH) {
        ctx.scale(-1, 1);
      }
      ctx.drawImage(loadedImage, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
      return true;
    },
    [loadedImage, cropRect, stageSize, imageBox, rotationDeg, flipH]
  );

  // Update mini live DP card preview smoothly
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !loadedImage) return;
    renderCropToCanvas(canvas, 240);
  }, [loadedImage, renderCropToCanvas]);

  // Auto-Trim Black Bars: scans edges of rendered image to detect dark pillarbox/letterbox strips
  const handleAutoTrimBlackBars = () => {
    if (!loadedImage) return;
    const rotNorm = ((rotationDeg % 360) + 360) % 360;
    const isSwapped = rotNorm === 90 || rotNorm === 270;
    const natW = isSwapped ? loadedImage.naturalHeight : loadedImage.naturalWidth;
    const natH = isSwapped ? loadedImage.naturalWidth : loadedImage.naturalHeight;

    const sampleSize = 220;
    const ratio = natW / Math.max(1, natH);
    const sw = ratio >= 1 ? sampleSize : Math.max(32, Math.round(sampleSize * ratio));
    const sh = ratio >= 1 ? Math.max(32, Math.round(sampleSize / ratio)) : sampleSize;

    const probe = document.createElement('canvas');
    probe.width = sw;
    probe.height = sh;
    const pctx = probe.getContext('2d');
    if (!pctx) return;

    pctx.save();
    pctx.translate(sw / 2, sh / 2);
    pctx.rotate((rotationDeg * Math.PI) / 180);
    if (flipH) pctx.scale(-1, 1);
    const dw = isSwapped ? sh : sw;
    const dh = isSwapped ? sw : sh;
    pctx.drawImage(loadedImage, -dw / 2, -dh / 2, dw, dh);
    pctx.restore();

    let imgData: ImageData;
    try {
      imgData = pctx.getImageData(0, 0, sw, sh);
    } catch {
      setTrimFeedback('Cannot auto-scan this external URL due to browser security; drag & zoom manually.');
      return;
    }

    const data = imgData.data;
    const isPixelBlack = (x: number, y: number) => {
      const idx = (y * sw + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];
      return a < 24 || (r <= 26 && g <= 26 && b <= 26);
    };

    const isColBlack = (x: number) => {
      let darkCount = 0;
      for (let y = 0; y < sh; y++) {
        if (isPixelBlack(x, y)) darkCount++;
      }
      return darkCount / sh >= 0.94;
    };

    const isRowBlack = (y: number) => {
      let darkCount = 0;
      for (let x = 0; x < sw; x++) {
        if (isPixelBlack(x, y)) darkCount++;
      }
      return darkCount / sw >= 0.94;
    };

    let left = 0;
    while (left < sw - 8 && isColBlack(left)) left++;
    let right = sw - 1;
    while (right > left + 8 && isColBlack(right)) right--;
    let top = 0;
    while (top < sh - 8 && isRowBlack(top)) top++;
    let bottom = sh - 1;
    while (bottom > top + 8 && isRowBlack(bottom)) bottom--;

    if (left === 0 && right === sw - 1 && top === 0 && bottom === sh - 1) {
      // No black bars detected: fit nicely so active image fills the crop frame
      setTrimFeedback('No outer black bars found — use zoom or crop handles to reframe.');
      return;
    }

    // Active non-black bounding box normalized [0..1] in image coordinates
    const u0 = left / sw;
    const u1 = (right + 1) / sw;
    const v0 = top / sh;
    const v1 = (bottom + 1) / sh;
    const activeWFrac = Math.max(0.15, u1 - u0);
    const activeHFrac = Math.max(0.15, v1 - v0);

    // Base unzoomed box size at zoom=1, pan=0
    const fitW = stageSize.w * 0.88;
    const fitH = stageSize.h * 0.88;
    const imgAspect = natW / Math.max(1, natH);
    let baseW = fitW;
    let baseH = baseW / Math.max(0.05, imgAspect);
    if (baseH > fitH) {
      baseH = fitH;
      baseW = baseH * imgAspect;
    }

    const cropPxW = cropRect.w * stageSize.w;
    const cropPxH = cropRect.h * stageSize.h;
    const neededZoomW = cropPxW / (baseW * activeWFrac);
    const neededZoomH = cropPxH / (baseH * activeHFrac);
    const nextZoom = clamp(Math.max(neededZoomW, neededZoomH), 1, 4.5);

    const activeCenterU = (u0 + u1) / 2;
    const activeCenterV = (v0 + v1) / 2;
    const cropCenterPxX = (cropRect.x + cropRect.w / 2) * stageSize.w;
    const cropCenterPxY = (cropRect.y + cropRect.h / 2) * stageSize.h;
    const zoomedW = baseW * nextZoom;
    const zoomedH = baseH * nextZoom;

    const nextImgCenterX = cropCenterPxX - (activeCenterU - 0.5) * zoomedW;
    const nextImgCenterY = cropCenterPxY - (activeCenterV - 0.5) * zoomedH;

    setZoom(Number(nextZoom.toFixed(2)));
    setPanX((nextImgCenterX - stageSize.w / 2) / stageSize.w);
    setPanY((nextImgCenterY - stageSize.h / 2) / stageSize.h);
    setTrimFeedback('Black sidebars trimmed cleanly.');
  };

  // Pointer drag handlers (pan image OR resize crop handles)
  const startPan = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      kind: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      initPanX: panX,
      initPanY: panY
    };
  };

  const startHandleDrag = (
    handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w',
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      kind: 'handle',
      handle,
      startX: e.clientX,
      startY: e.clientY,
      initCrop: { ...cropRect }
    };
  };

  useEffect(() => {
    if (!isOpen) return;
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const dx = (e.clientX - drag.startX) / Math.max(100, stageSize.w);
      const dy = (e.clientY - drag.startY) / Math.max(100, stageSize.h);

      if (drag.kind === 'pan') {
        setPanX(clamp(drag.initPanX + dx, -0.95, 0.95));
        setPanY(clamp(drag.initPanY + dy, -0.95, 0.95));
        return;
      }

      // Handle resize
      const { handle, initCrop } = drag;
      const minSize = 0.16;
      const fixedRatio = getRatioForPreset(aspectPreset);

      let left = initCrop.x;
      let top = initCrop.y;
      let right = initCrop.x + initCrop.w;
      let bottom = initCrop.y + initCrop.h;

      if (handle.includes('w')) left = clamp(initCrop.x + dx, 0.02, right - minSize);
      if (handle.includes('e')) right = clamp(initCrop.x + initCrop.w + dx, left + minSize, 0.98);
      if (handle.includes('n')) top = clamp(initCrop.y + dy, 0.02, bottom - minSize);
      if (handle.includes('s')) bottom = clamp(initCrop.y + initCrop.h + dy, top + minSize, 0.98);

      if (fixedRatio) {
        // Keep exact target pixel aspect ratio
        let pxW = (right - left) * stageSize.w;
        let pxH = (bottom - top) * stageSize.h;
        if (handle === 'n' || handle === 's') {
          pxW = pxH * fixedRatio;
          const midX = (left + right) / 2;
          const nextW = clamp(pxW / stageSize.w, minSize, 0.96);
          pxH = (nextW * stageSize.w) / fixedRatio;
          const nextH = clamp(pxH / stageSize.h, minSize, 0.96);
          left = clamp(midX - nextW / 2, 0.02, 0.98 - nextW);
          right = left + nextW;
          if (handle === 'n') {
            top = clamp(bottom - nextH, 0.02, bottom - minSize);
          } else {
            bottom = clamp(top + nextH, top + minSize, 0.98);
          }
        } else {
          pxH = pxW / fixedRatio;
          let nextW = clamp(pxW / stageSize.w, minSize, 0.96);
          let nextH = clamp(pxH / stageSize.h, minSize, 0.96);
          if (nextH >= 0.96) {
            nextH = 0.96;
            nextW = clamp((nextH * stageSize.h * fixedRatio) / stageSize.w, minSize, 0.96);
          }
          if (handle.includes('w')) left = clamp(right - nextW, 0.02, right - minSize);
          else right = clamp(left + nextW, left + minSize, 0.98);

          if (handle.includes('n')) top = clamp(bottom - nextH, 0.02, bottom - minSize);
          else if (handle.includes('s')) bottom = clamp(top + nextH, top + minSize, 0.98);
          else {
            const midY = (top + bottom) / 2;
            top = clamp(midY - nextH / 2, 0.02, 0.98 - nextH);
            bottom = top + nextH;
          }
        }
      }

      setCropRect({
        x: left,
        y: top,
        w: Math.max(minSize, right - left),
        h: Math.max(minSize, bottom - top)
      });
    };

    const onPointerUp = () => {
      dragRef.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [isOpen, aspectPreset, stageSize]);

  // Escape closes cleanly
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSaving, onCancel]);

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((prev) => clamp(Number((prev + step).toFixed(2)), 0.75, 4.5));
  };

  const handleResetAll = () => {
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setRotationDeg(0);
    setFlipH(false);
    setTrimFeedback(null);
    setCropRect(computeCenteredCropForAspect(aspectPreset, stageSize.w, stageSize.h));
  };

  const handleApplyCrop = async () => {
    if (!loadedImage || isSaving) return;
    setIsSaving(true);
    try {
      const outCanvas = document.createElement('canvas');
      const ok = renderCropToCanvas(outCanvas, 760);
      if (!ok) {
        throw new Error('Could not export cropped image.');
      }
      const dataUrl = outCanvas.toDataURL('image/jpeg', 0.85);
      await onApply(dataUrl);
    } catch {
      setLoadError('Failed to export cropped image. Try uploading the image from device storage.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const cropPx = {
    left: cropRect.x * stageSize.w,
    top: cropRect.y * stageSize.h,
    width: cropRect.w * stageSize.w,
    height: cropRect.h * stageSize.h
  };

  const previewIsWide = cropRect.w / Math.max(0.1, cropRect.h) > 1.35;

  return createPortal(
    <div
      data-modal="true"
      data-modal-root="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onCancel();
      }}
      className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-black/80 p-2 sm:p-4 overflow-y-auto overscroll-contain select-none"
    >
      <div
        data-modal-card="true"
        className="relative w-full max-w-4xl rounded-[24px] bg-[#101624] border border-slate-700/80 shadow-2xl text-slate-100 overflow-hidden flex flex-col max-h-[94dvh]"
      >
        {/* Top Studio Bar */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-[#0B0F19] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-400 flex items-center justify-center shrink-0">
              <CropIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">{title}</h2>
              <p className="text-[11px] text-slate-400 truncate">
                Drag photo to move, drag corners to crop, or trim black sidebars automatically
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={onCancel}
            aria-label="Close crop editor"
            className="no-liquid w-9 h-9 rounded-full bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white flex items-center justify-center cursor-pointer transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Studio Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_250px] gap-4 sm:gap-5">
          {/* Interactive Crop Canvas Area */}
          <div className="flex flex-col gap-3 min-w-0">
            <div
              ref={stageRef}
              onWheel={handleStageWheel}
              className="relative w-full h-[300px] sm:h-[390px] rounded-2xl overflow-hidden bg-[#070A12] border border-slate-800 touch-none"
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #0D1322 25%, transparent 25%), linear-gradient(-45deg, #0D1322 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #0D1322 75%), linear-gradient(-45deg, transparent 75%, #0D1322 75%)',
                backgroundSize: '20px 20px',
                backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px'
              }}
            >
              {isLoadingImage ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300">
                  <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
                  <span className="text-xs font-medium">Loading image into crop studio...</span>
                </div>
              ) : loadError ? (
                <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
                  <p className="text-xs sm:text-sm text-rose-300 max-w-sm">{loadError}</p>
                </div>
              ) : loadedImage ? (
                <>
                  {/* Draggable Image Surface */}
                  <div
                    onPointerDown={startPan}
                    className="absolute inset-0 cursor-grab active:cursor-grabbing"
                  >
                    {(() => {
                      const rotNorm = ((rotationDeg % 360) + 360) % 360;
                      const isSwapped = rotNorm === 90 || rotNorm === 270;
                      const elW = isSwapped ? imageBox.h : imageBox.w;
                      const elH = isSwapped ? imageBox.w : imageBox.h;
                      const cx = imageBox.x + imageBox.w / 2;
                      const cy = imageBox.y + imageBox.h / 2;
                      return (
                        <img
                          src={loadedImage.src}
                          alt="Crop source"
                          draggable={false}
                          style={{
                            position: 'absolute',
                            left: `${cx - elW / 2}px`,
                            top: `${cy - elH / 2}px`,
                            width: `${elW}px`,
                            height: `${elH}px`,
                            transform: `rotate(${rotationDeg}deg) scaleX(${flipH ? -1 : 1})`,
                            transformOrigin: 'center center',
                            maxWidth: 'none',
                            maxHeight: 'none',
                            pointerEvents: 'none'
                          }}
                        />
                      );
                    })()}
                  </div>

                  {/* Darkened Outer Dimming Mask Around Crop Frame */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      boxShadow: `0 0 0 9999px rgba(5, 8, 16, 0.72)`,
                      left: `${cropPx.left}px`,
                      top: `${cropPx.top}px`,
                      width: `${cropPx.width}px`,
                      height: `${cropPx.height}px`
                    }}
                  />

                  {/* Interactive Crop Box */}
                  <div
                    onPointerDown={startPan}
                    style={{
                      left: `${cropPx.left}px`,
                      top: `${cropPx.top}px`,
                      width: `${cropPx.width}px`,
                      height: `${cropPx.height}px`
                    }}
                    className="absolute border-2 border-white shadow-[0_0_0_1px_rgba(15,23,42,0.5)] cursor-move"
                  >
                    {/* Rule of Thirds Grid */}
                    {showGrid && (
                      <div className="pointer-events-none absolute inset-0">
                        <div className="absolute inset-y-0 left-1/3 w-px bg-white/30" />
                        <div className="absolute inset-y-0 left-2/3 w-px bg-white/30" />
                        <div className="absolute inset-x-0 top-1/3 h-px bg-white/30" />
                        <div className="absolute inset-x-0 top-2/3 h-px bg-white/30" />
                      </div>
                    )}

                    {/* Corner & Edge Resize Handles */}
                    {(
                      [
                        { id: 'nw', cls: '-top-2 -left-2 cursor-nwse-resize' },
                        { id: 'n', cls: '-top-2 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                        { id: 'ne', cls: '-top-2 -right-2 cursor-nesw-resize' },
                        { id: 'e', cls: 'top-1/2 -right-2 -translate-y-1/2 cursor-ew-resize' },
                        { id: 'se', cls: '-bottom-2 -right-2 cursor-nwse-resize' },
                        { id: 's', cls: '-bottom-2 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                        { id: 'sw', cls: '-bottom-2 -left-2 cursor-nesw-resize' },
                        { id: 'w', cls: 'top-1/2 -left-2 -translate-y-1/2 cursor-ew-resize' }
                      ] as const
                    ).map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        aria-label={`Resize ${h.id}`}
                        onPointerDown={(e) => startHandleDrag(h.id, e)}
                        className={`no-liquid absolute ${h.cls} w-4 h-4 rounded-full bg-white border-2 border-sky-500 shadow-md z-20 touch-none`}
                      />
                    ))}
                  </div>
                </>
              ) : null}
            </div>

            {/* Bottom Zoom & Quick Tools Bar */}
            <div className="rounded-2xl bg-[#0B0F19] border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <button
                  type="button"
                  onClick={() => setZoom((z) => clamp(Number((z - 0.15).toFixed(2)), 0.75, 4.5))}
                  aria-label="Zoom out"
                  className="no-liquid w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <input
                  type="range"
                  min={0.75}
                  max={4.5}
                  step={0.02}
                  value={zoom}
                  onChange={(e) => setZoom(parseFloat(e.target.value))}
                  aria-label="Zoom level"
                  className="flex-1 accent-sky-500 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => setZoom((z) => clamp(Number((z + 0.15).toFixed(2)), 0.75, 4.5))}
                  aria-label="Zoom in"
                  className="no-liquid w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono text-slate-300 tabular-nums w-12 text-right shrink-0">
                  {zoom.toFixed(1)}x
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRotationDeg((r) => (r - 90) % 360)}
                  title="Rotate 90 degrees left"
                  className="no-liquid h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>-90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRotationDeg((r) => (r + 90) % 360)}
                  title="Rotate 90 degrees right"
                  className="no-liquid h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>+90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFlipH((f) => !f)}
                  title="Flip horizontal"
                  className={`no-liquid h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    flipH
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                  }`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowGrid((g) => !g)}
                  title="Toggle grid overlay"
                  className={`no-liquid h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    showGrid
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                  }`}
                >
                  <Grid3X3 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Right Controls & Edge-to-Edge Card Preview */}
          <div className="flex flex-col justify-between gap-4">
            <div className="space-y-4">
              {/* Aspect Ratio Presets */}
              <div className="space-y-2">
                <span className="block text-xs font-bold text-slate-300">DP Frame Ratio</span>
                <div className="grid grid-cols-2 gap-2">
                  {ASPECT_PRESETS.map((preset) => {
                    const active = aspectPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectAspect(preset.id)}
                        className={`no-liquid h-9 px-2.5 rounded-xl text-xs font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-sky-600 text-white border-sky-500'
                            : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Auto-Trim Black Bars + Reset */}
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={!loadedImage || isSaving}
                  onClick={handleAutoTrimBlackBars}
                  className="no-liquid w-full h-10 px-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>Auto-Trim Black Bars</span>
                </button>

                <button
                  type="button"
                  disabled={!loadedImage || isSaving}
                  onClick={handleResetAll}
                  className="no-liquid w-full h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Reset Framing
                </button>

                {trimFeedback && (
                  <p className="text-[11px] text-sky-300 leading-snug">{trimFeedback}</p>
                )}
              </div>

              {/* Live Edge-to-Edge DP Card Preview (Zero Fullscreen Button) */}
              <div className="space-y-2 pt-1 border-t border-slate-800">
                <span className="block text-xs font-bold text-slate-300">
                  Edge-to-Edge DP Preview
                </span>
                <div className="rounded-2xl bg-[#0B0F19] border border-slate-800 p-3 flex items-center justify-center">
                  <div
                    className={`w-full overflow-hidden rounded-[16px] border border-slate-700 bg-slate-900 ${
                      previewIsWide ? 'aspect-[16/9]' : 'aspect-square max-w-[144px]'
                    }`}
                  >
                    <canvas
                      ref={previewCanvasRef}
                      className="w-full h-full object-cover block"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="flex items-center gap-2.5 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={isSaving}
                onClick={onCancel}
                className="no-liquid flex-1 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!loadedImage || isLoadingImage || isSaving}
                onClick={handleApplyCrop}
                className="no-liquid flex-[1.4] h-10 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>{isSaving ? 'Saving DP...' : 'Apply & Save'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
