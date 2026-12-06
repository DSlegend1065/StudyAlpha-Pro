import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  Maximize2,
  Minimize2,
  RefreshCw,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import {
  markBackendPdfProxyAvailable,
  markBackendPdfProxyUnavailable,
  readSavedPdfPage,
  writeSavedPdfPage
} from '../utils/pdfCacheService';

// Bundle worker cleanly via Vite same-origin URL
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const RENDER_WINDOW_RADIUS_NORMAL = 3; // Keep up to 7 active page bitmaps on standard PDFs
const RENDER_WINDOW_RADIUS_HEAVY = 2; // Keep up to 5 active page bitmaps on heavy 25MB+ / 80+ page PDFs to prevent mobile OOM
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 3.2;
const RANGE_CHUNK_BYTES_DEFAULT = 1048576; // 1 MB chunks for medium/large PDFs
const RANGE_CHUNK_BYTES_HEAVY = 2097152; // 2 MB chunks for 60MB+ heavy PDFs (halves XRef round-trips)
const HEAVY_PDF_THRESHOLD_BYTES = 2 * 1024 * 1024; // Activate pure zero-download byte-range mode above 2 MB
const INITIAL_HEADER_PROBE_END_BYTE = 65535; // 64 KB initial header chunk for instant PDF.js fullReader bootstrap
const MAX_PDF_IMAGE_PIXELS = 64 * 1024 * 1024; // Allow high-DPI 600 DPI scanned SQP pages without rendering blank
const MAX_CANVAS_PIXELS = 10_000_000; // Guard against GPU texture upload stalls on ultra-high-DPR mobile screens
const MAX_PAGE_RETRY_ATTEMPTS = 2;

function formatPdfSizeMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Zero-download byte-range transport for heavy PDFs (2 MB - 500 MB+).
 * Bootstraps PDF.js fullReader immediately with the pre-probed 64 KB `%PDF-1.x` header chunk
 * and `progressiveDone = true`, so PDF.js skips full-file GET completely and switches straight
 * to HTTP 206 byte-range requests for the XRef trailer + visible page objects.
 */
class HeavyPdfRangeTransport extends pdfjsLib.PDFDataRangeTransport {
  private readonly url: string;
  private readonly onActivity: (bytesReceived: number) => void;
  private readonly onFatalError: (status: number) => void;
  private readonly controllers = new Set<AbortController>();
  private aborted = false;

  constructor(
    length: number,
    initialData: Uint8Array,
    url: string,
    onActivity: (bytesReceived: number) => void,
    onFatalError: (status: number) => void
  ) {
    super(length, initialData, true);
    this.url = url;
    this.onActivity = onActivity;
    this.onFatalError = onFatalError;
  }

  override requestDataRange(begin: number, end: number): void {
    if (this.aborted) return;
    const clampedEnd = Math.min(this.length, Math.max(begin + 1, end));
    const rangeEndInclusive = clampedEnd - 1;

    const runFetch = async (attempt: number): Promise<void> => {
      if (this.aborted) return;
      const ctrl = new AbortController();
      this.controllers.add(ctrl);
      try {
        const resp = await fetch(this.url, {
          method: 'GET',
          credentials: 'same-origin',
          headers: { Range: `bytes=${begin}-${rangeEndInclusive}` },
          signal: ctrl.signal
        });
        if (this.aborted) return;

        if (
          resp.status === 401 ||
          resp.status === 403 ||
          resp.status === 429 ||
          resp.status === 422
        ) {
          this.onFatalError(resp.status);
          return;
        }
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }

        const arrBuf = await resp.arrayBuffer();
        if (this.aborted) return;
        let bytes = new Uint8Array(arrBuf);
        if (resp.status === 200 && bytes.byteLength > clampedEnd - begin) {
          bytes = bytes.subarray(begin, Math.min(bytes.byteLength, clampedEnd));
        }
        this.onActivity(bytes.byteLength);
        this.onDataRange(begin, bytes);
      } catch {
        if (this.aborted) return;
        if (attempt < 2) {
          await new Promise((r) => window.setTimeout(r, 250 * (attempt + 1)));
          return runFetch(attempt + 1);
        }
        this.onFatalError(502);
      } finally {
        this.controllers.delete(ctrl);
      }
    };

    void runFetch(0);
  }

  override abort(): void {
    this.aborted = true;
    for (const ctrl of this.controllers) {
      try {
        ctrl.abort();
      } catch {}
    }
    this.controllers.clear();
  }
}

export interface MobilePdfCanvasViewerProps {
  src: string;
  cacheKey?: string;
  title?: string;
  isOldUi?: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onDownload?: () => void;
  onUnlockDrive?: () => void;
  isDriveAuthMissing?: boolean;
  isDriveSigningIn?: boolean;
  nativeViewerUrl?: string;
  onAutoFallback?: () => void;
  onClose?: () => void;
}

const nextAnimationFrame = (): Promise<void> =>
  new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });

interface PdfPageSlotProps {
  pageNumber: number;
  targetWidth: number;
  defaultPageRatio: number;
  pageRatio: number | undefined;
  rendered: boolean;
  isOldUi: boolean;
  registerPageEl: (pageNumber: number, el: HTMLDivElement | null) => void;
  registerCanvasEl: (pageNumber: number, el: HTMLCanvasElement | null) => void;
}

const PdfPageSlot: React.FC<PdfPageSlotProps> = React.memo(
  ({
    pageNumber,
    targetWidth,
    defaultPageRatio,
    pageRatio,
    rendered,
    isOldUi,
    registerPageEl,
    registerCanvasEl
  }) => {
    const ratio = pageRatio && pageRatio > 0.25 && pageRatio < 4 ? pageRatio : defaultPageRatio;
    const targetH = Math.max(120, Math.floor(targetWidth * ratio));

    const setHostRef = useCallback(
      (el: HTMLDivElement | null) => {
        registerPageEl(pageNumber, el);
      },
      [pageNumber, registerPageEl]
    );

    const setCanvasRef = useCallback(
      (el: HTMLCanvasElement | null) => {
        registerCanvasEl(pageNumber, el);
      },
      [pageNumber, registerCanvasEl]
    );

    return (
      <div
        ref={setHostRef}
        data-pdf-page={pageNumber}
        style={{
          width: `${targetWidth}px`,
          height: `${targetH}px`,
          contain: 'layout style paint'
        }}
        className={
          isOldUi
            ? 'relative mx-auto flex items-center justify-center bg-white rounded-md shadow-[0_10px_30px_rgba(0,0,0,0.5)] border border-white/10 overflow-hidden select-none'
            : 'relative mx-auto flex items-center justify-center bg-white rounded-md shadow-[0_6px_22px_rgba(0,0,0,0.4)] overflow-hidden select-none'
        }
      >
        <canvas
          ref={setCanvasRef}
          data-pdf-canvas="true"
          className={`block w-full h-full bg-white ${
            isOldUi ? '' : 'transition-opacity duration-100'
          } ${rendered ? 'opacity-100' : 'opacity-0'}`}
        />
        {!rendered && (
          <div
            aria-hidden="true"
            className={
              isOldUi
                ? 'absolute inset-0 bg-[#141c2c] pointer-events-none flex items-center justify-center text-xs font-medium text-slate-400'
                : 'absolute inset-0 bg-[#1B2233] pointer-events-none'
            }
          >
            {isOldUi ? `Loading page ${pageNumber}...` : null}
          </div>
        )}
      </div>
    );
  }
);

export const MobilePdfCanvasViewer: React.FC<MobilePdfCanvasViewerProps> = ({
  src,
  cacheKey,
  title,
  isOldUi = false,
  isFullscreen = false,
  onToggleFullscreen,
  onDownload,
  onUnlockDrive,
  isDriveAuthMissing = false,
  isDriveSigningIn = false,
  nativeViewerUrl,
  onAutoFallback,
  onClose
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stackRef = useRef<HTMLDivElement | null>(null);
  const pageElsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const canvasElsRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const visiblePagesRef = useRef<Set<number>>(new Set());
  const onAutoFallbackRef = useRef(onAutoFallback);
  onAutoFallbackRef.current = onAutoFallback;

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [activePage, setActivePage] = useState<number>(1);
  const [defaultPageRatio, setDefaultPageRatio] = useState<number>(1.414);
  const [pageRatios, setPageRatios] = useState<Record<number, number>>({});
  const [renderedPages, setRenderedPages] = useState<Record<number, boolean>>({});
  const [renderEpoch, setRenderEpoch] = useState<number>(0);

  const [error, setError] = useState<string | null>(null);
  const [authNeededError, setAuthNeededError] = useState<boolean>(false);
  const [fileSizeBytes, setFileSizeBytes] = useState<number>(0);
  const [loadProgressText, setLoadProgressText] = useState<string>('');

  // Encrypted PDF password unlock state
  const passwordCallbackRef = useRef<((password: string) => void) | null>(null);
  const [passwordRequired, setPasswordRequired] = useState<boolean>(false);
  const [passwordIncorrect, setPasswordIncorrect] = useState<boolean>(false);
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);

  const [zoom, setZoom] = useState<number>(1);
  const [debouncedZoom, setDebouncedZoom] = useState<number>(1);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(280, Math.min(window.innerWidth - 24, 1080)) : 360
  );
  const [retrySeed, setRetrySeed] = useState<number>(0);

  const zoomRef = useRef<number>(1);
  zoomRef.current = zoom;
  const debouncedZoomRef = useRef<number>(1);
  debouncedZoomRef.current = debouncedZoom;
  const activePageRef = useRef<number>(1);
  activePageRef.current = activePage;
  const containerWidthRef = useRef<number>(containerWidth);
  containerWidthRef.current = containerWidth;

  // Track the exact width+zoom signature each canvas was rasterized at so zooming NEVER flashes blank!
  const renderedSignatureRef = useRef<Map<number, string>>(new Map());
  const renderedPagesRef = useRef<Record<number, boolean>>({});
  renderedPagesRef.current = renderedPages;
  const pageRetryCountRef = useRef<Map<number, number>>(new Map());
  const prefetchedPagesRef = useRef<Set<number>>(new Set());

  const isProcessingQueueRef = useRef<boolean>(false);
  const rescheduleNeededRef = useRef<boolean>(false);
  const activeRenderTaskRef = useRef<{
    pageNum: number;
    cancel: () => void;
  } | null>(null);
  const restoredSavedPageRef = useRef<boolean>(false);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const pinchStateRef = useRef<{
    active: boolean;
    initialDist: number;
    scale: number;
    focalRelX: number;
    focalRelY: number;
    startScrollLeft: number;
    startScrollTop: number;
  }>({
    active: false,
    initialDist: 0,
    scale: 1,
    focalRelX: 0,
    focalRelY: 0,
    startScrollLeft: 0,
    startScrollTop: 0
  });

  const getCurrentRenderSignature = useCallback((): string => {
    const wBucket = Math.round(containerWidthRef.current / 16) * 16;
    const zBucket = Math.round(debouncedZoomRef.current * 50);
    return `${wBucket}:${zBucket}`;
  }, []);

  const registerPageEl = useCallback((pageNumber: number, el: HTMLDivElement | null) => {
    if (el) {
      pageElsRef.current.set(pageNumber, el);
    } else {
      pageElsRef.current.delete(pageNumber);
    }
  }, []);

  const registerCanvasEl = useCallback((pageNumber: number, el: HTMLCanvasElement | null) => {
    if (el) {
      canvasElsRef.current.set(pageNumber, el);
    } else {
      canvasElsRef.current.delete(pageNumber);
    }
  }, []);

  // Measure available reader width cleanly
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || window.innerWidth || 360;
      const maxCap = isFullscreen ? 1280 : 1040;
      const clamped = Math.max(280, Math.min(w, maxCap));
      setContainerWidth((prev) => {
        if (Math.abs(prev - clamped) >= 12) {
          setRenderEpoch((e) => e + 1);
          return clamped;
        }
        return prev;
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isFullscreen]);

  // Debounce high-res canvas re-rasterization after pinch/wheel zoom settles (ZERO blank flash: existing canvases remain scaled smoothly until swapped!)
  useEffect(() => {
    if (Math.abs(zoom - debouncedZoom) < 0.005) return;
    const timer = window.setTimeout(() => {
      setDebouncedZoom(zoom);
      setRenderEpoch((e) => e + 1);
    }, 110);
    return () => window.clearTimeout(timer);
  }, [zoom, debouncedZoom]);

  const applyZoom = useCallback(
    (targetZoomRaw: number, focalClientX?: number, focalClientY?: number) => {
      const clamped = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, Math.round(targetZoomRaw * 100) / 100)
      );
      const el = scrollRef.current;
      const prevZoom = zoomRef.current;
      if (!el || Math.abs(clamped - prevZoom) < 0.005) {
        setZoom(clamped);
        return;
      }

      const rect = el.getBoundingClientRect();
      const relX =
        typeof focalClientX === 'number' ? focalClientX - rect.left : el.clientWidth / 2;
      const relY =
        typeof focalClientY === 'number' ? focalClientY - rect.top : el.clientHeight / 2;
      const ratio = clamped / prevZoom;
      const nextScrollLeft = Math.max(0, (el.scrollLeft + relX) * ratio - relX);
      const nextScrollTop = Math.max(0, (el.scrollTop + relY) * ratio - relY);

      setZoom(clamped);
      window.requestAnimationFrame(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollLeft = nextScrollLeft;
          scrollRef.current.scrollTop = nextScrollTop;
        }
      });
    },
    []
  );

  // Heavy-PDF-aware progressive HTTP 206 byte-range document loader:
  // 1) Pre-probes /api/pdf/stream with GET Range: bytes=0-65535 (64 KB) to get the `%PDF-1.x` header bytes,
  //    exact total file size, and HTTP 206 range support in a single fast round-trip.
  // 2) For heavy PDFs (> 2 MB) with range support, passes the 64 KB header chunk into HeavyPdfRangeTransport
  //    with `progressiveDone: true`, so PDF.js immediately finishes its initial fullReader bootstrap and switches
  //    straight to byte-range requests for the XRef trailer + Page 1 without downloading the whole file.
  // 3) Supplies PDF.js v6 WASM (OpenJPEG/JBIG2/QCMS), CMaps & standard fonts for scanned/math heavy PDFs.
  // 4) Automatically falls back to the in-app Drive Preview engine if Drive download quota (429) or stream failure occurs.
  useEffect(() => {
    if (!src) return;
    let active = true;
    let loadedDoc: pdfjsLib.PDFDocumentProxy | null = null;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let stallTimerId: number | null = null;
    let settled = false;
    const probeController = new AbortController();

    setError(null);
    setAuthNeededError(false);
    setPasswordRequired(false);
    setPasswordIncorrect(false);
    setPasswordInput('');
    setFileSizeBytes(0);
    setLoadProgressText('');
    passwordCallbackRef.current = null;
    setPdfDoc(null);
    setNumPages(0);
    setPageRatios({});
    renderedSignatureRef.current.clear();
    pageRetryCountRef.current.clear();
    prefetchedPagesRef.current.clear();
    renderedPagesRef.current = {};
    setRenderedPages({});
    visiblePagesRef.current.clear();
    restoredSavedPageRef.current = false;

    const savedPage = cacheKey ? readSavedPdfPage(cacheKey) : 1;
    setActivePage(savedPage);

    const startDocumentLoad = async () => {
      let probedLength = 0;
      let probedSupportsRanges = false;
      let probedInitialChunk: Uint8Array | null = null;

      if (src.startsWith('/api/pdf/stream')) {
        try {
          const probeTimeout = window.setTimeout(() => probeController.abort(), 9000);
          let probeResp: Response;
          try {
            probeResp = await fetch(src, {
              method: 'GET',
              credentials: 'same-origin',
              headers: {
                Range: `bytes=0-${INITIAL_HEADER_PROBE_END_BYTE}`
              },
              signal: probeController.signal
            });
          } finally {
            window.clearTimeout(probeTimeout);
          }
          if (!active) return;

          const ct = (probeResp.headers.get('content-type') || '').toLowerCase();
          if (probeResp.status === 401 || probeResp.status === 403) {
            settled = true;
            setAuthNeededError(true);
            setError('This document requires Google Drive access to unlock.');
            return;
          }

          if (ct.includes('text/html')) {
            markBackendPdfProxyUnavailable();
            if (onAutoFallbackRef.current) {
              settled = true;
              onAutoFallbackRef.current();
              return;
            }
          }

          if (probeResp.status === 429 || probeResp.status === 422 || probeResp.status >= 500) {
            if (onAutoFallbackRef.current) {
              settled = true;
              onAutoFallbackRef.current();
              return;
            }
            settled = true;
            setError(
              probeResp.status === 429
                ? 'Google Drive temporarily limited direct downloads for this popular PDF.'
                : 'Could not stream this PDF directly. Try Native Viewer or Retry.'
            );
            return;
          }

          if (probeResp.ok) {
            markBackendPdfProxyAvailable();
            const contentRange = probeResp.headers.get('content-range') || '';
            const contentRangeMatch = contentRange.match(/\/(\d+)\s*$/);
            const totalFromRange = contentRangeMatch ? Number(contentRangeMatch[1]) : 0;
            const hdrTotal = Number(
              probeResp.headers.get('x-pdf-total-bytes') ||
                totalFromRange ||
                (probeResp.status === 200 ? probeResp.headers.get('content-length') : 0) ||
                0
            );
            const supportsHeader = probeResp.headers.get('x-pdf-supports-ranges');
            const acceptRanges = (probeResp.headers.get('accept-ranges') || '').toLowerCase();
            if (Number.isFinite(hdrTotal) && hdrTotal > 0) {
              probedLength = hdrTotal;
              setFileSizeBytes(hdrTotal);
              if (hdrTotal >= 10 * 1024 * 1024) {
                setLoadProgressText(`Opening heavy PDF (${formatPdfSizeMb(hdrTotal)})...`);
              }
            }
            probedSupportsRanges =
              probeResp.status === 206 ||
              supportsHeader === '1' ||
              (supportsHeader !== '0' && acceptRanges.includes('bytes'));

            // Only read the body buffer if it's a partial 206 chunk or a small full response (< 5 MB)
            if (probeResp.status === 206 || (probedLength > 0 && probedLength <= 5 * 1024 * 1024)) {
              const buf = await probeResp.arrayBuffer();
              if (!active) return;
              if (buf.byteLength > 0) {
                const rawBytes = new Uint8Array(buf);
                probedInitialChunk =
                  rawBytes.byteLength > INITIAL_HEADER_PROBE_END_BYTE + 1
                    ? rawBytes.subarray(0, INITIAL_HEADER_PROBE_END_BYTE + 1)
                    : rawBytes;
              }
            } else {
              try {
                await probeResp.body?.cancel();
              } catch {}
            }
          }
        } catch {
          if (!active) return;
          // Fall through cleanly to standard PDF.js getDocument(src) on transient probe timeout
        }
      }

      if (!active || settled) return;

      const isHeavyRangeMode =
        probedLength >= HEAVY_PDF_THRESHOLD_BYTES &&
        probedSupportsRanges &&
        probedInitialChunk !== null &&
        probedInitialChunk.byteLength > 0;
      const adaptiveChunkSize =
        probedLength >= 60 * 1024 * 1024
          ? RANGE_CHUNK_BYTES_HEAVY
          : RANGE_CHUNK_BYTES_DEFAULT;
      const watchdogMs = onAutoFallbackRef.current
        ? 22000
        : probedLength >= 25 * 1024 * 1024
        ? 45000
        : 28000;

      const resetStallWatchdog = () => {
        if (stallTimerId !== null) window.clearTimeout(stallTimerId);
        stallTimerId = window.setTimeout(() => {
          if (!active || settled) return;
          settled = true;
          loadingTask?.destroy().catch(() => {});
          if (onAutoFallbackRef.current) {
            onAutoFallbackRef.current();
            return;
          }
          setError('Connection stalled while streaming this heavy PDF. Tap Retry to resume.');
        }, watchdogMs);
      };

      let rangeTransport: HeavyPdfRangeTransport | null = null;
      let rangeBytesFetched = probedInitialChunk?.byteLength || 0;

      if (isHeavyRangeMode && probedLength > 0 && probedInitialChunk) {
        rangeTransport = new HeavyPdfRangeTransport(
          probedLength,
          probedInitialChunk,
          src,
          (chunkBytes) => {
            if (!active || settled) return;
            rangeBytesFetched += chunkBytes;
            resetStallWatchdog();
            if (probedLength >= 10 * 1024 * 1024) {
              setLoadProgressText(
                `Opening heavy PDF (${formatPdfSizeMb(probedLength)}) — fetched ${formatPdfSizeMb(rangeBytesFetched)}`
              );
            }
          },
          (status) => {
            if (!active || settled) return;
            settled = true;
            if (stallTimerId !== null) window.clearTimeout(stallTimerId);
            rangeTransport?.abort();
            loadingTask?.destroy().catch(() => {});
            if (status === 401 || status === 403) {
              setAuthNeededError(true);
              setError('This document requires Google Drive access to unlock.');
              return;
            }
            if (onAutoFallbackRef.current) {
              onAutoFallbackRef.current();
              return;
            }
            setError('Could not stream this heavy PDF. Tap Retry or open in Native Viewer.');
          }
        );
      }

      loadingTask = pdfjsLib.getDocument({
        ...(rangeTransport
          ? { range: rangeTransport, length: probedLength }
          : { url: src, ...(probedLength > 0 ? { length: probedLength } : {}) }),
        withCredentials: false,
        disableRange: !probedSupportsRanges && probedLength > 0 ? true : false,
        disableStream: isHeavyRangeMode || (probedLength >= HEAVY_PDF_THRESHOLD_BYTES && probedSupportsRanges),
        disableAutoFetch: true,
        rangeChunkSize: adaptiveChunkSize,
        maxImageSize: MAX_PDF_IMAGE_PIXELS,
        useSystemFonts: true,
        useWasm: true,
        cMapUrl: '/pdfjs/cmaps/',
        cMapPacked: true,
        standardFontDataUrl: '/pdfjs/standard_fonts/',
        wasmUrl: '/pdfjs/wasm/',
        iccUrl: '/pdfjs/iccs/'
      });

      loadingTask.onPassword = (updatePassword: (password: string) => void, reason: number) => {
        if (!active) return;
        if (stallTimerId !== null) {
          window.clearTimeout(stallTimerId);
          stallTimerId = null;
        }
        passwordCallbackRef.current = updatePassword;
        setPasswordRequired(true);
        setPasswordIncorrect(reason === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD);
      };

      loadingTask.onProgress = (progressData: { loaded: number; total?: number }) => {
        if (!active || settled) return;
        resetStallWatchdog();
        const total = progressData.total || probedLength;
        if (total >= 10 * 1024 * 1024 && progressData.loaded > 0) {
          const pct = Math.min(99, Math.round((progressData.loaded / total) * 100));
          setLoadProgressText(
            isHeavyRangeMode
              ? `Opening heavy PDF (${formatPdfSizeMb(total)}) — streaming pages...`
              : `Loading PDF (${formatPdfSizeMb(progressData.loaded)} / ${formatPdfSizeMb(total)} • ${pct}%)`
          );
        }
      };

      resetStallWatchdog();

      try {
        const doc = await loadingTask.promise;
        if (!active || settled) {
          doc.cleanup(false).catch(() => {});
          return;
        }
        settled = true;
        if (stallTimerId !== null) window.clearTimeout(stallTimerId);
        if (src.startsWith('/api/pdf/stream')) {
          markBackendPdfProxyAvailable();
        }
        loadedDoc = doc;
        const clampedSaved = Math.max(1, Math.min(doc.numPages, savedPage));

        // Immediately pre-warm the active page & next page inside the PDF.js worker before React even paints slots!
        prefetchedPagesRef.current.add(clampedSaved);
        void doc.getPage(clampedSaved).catch(() => {});
        if (clampedSaved + 1 <= doc.numPages) {
          prefetchedPagesRef.current.add(clampedSaved + 1);
          void doc.getPage(clampedSaved + 1).catch(() => {});
        }

        setLoadProgressText('');
        setPasswordRequired(false);
        setPasswordIncorrect(false);
        passwordCallbackRef.current = null;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setActivePage(clampedSaved);
        setRenderEpoch((e) => e + 1);
      } catch (err: unknown) {
        if (!active || settled) return;
        settled = true;
        if (stallTimerId !== null) window.clearTimeout(stallTimerId);

        const errAny = err as { status?: number; message?: string; name?: string };
        const msg = errAny?.message || '';
        const status = Number(errAny?.status || 0);

        if (status === 401 || status === 403 || /403|DRIVE_AUTH_REQUIRED/i.test(msg)) {
          setAuthNeededError(true);
          setError('This document requires Google Drive access to unlock.');
          return;
        }

        // Seamless in-app fallback for quota-limited (429), corrupted/complex, or non-streamable heavy PDFs
        if (onAutoFallbackRef.current) {
          onAutoFallbackRef.current();
          return;
        }

        if (!active) return;
        setError(msg || 'Could not load this PDF document. Tap Retry to try again.');
      }
    };

    void startDocumentLoad();

    return () => {
      active = false;
      settled = true;
      probeController.abort();
      if (stallTimerId !== null) window.clearTimeout(stallTimerId);
      if (activeRenderTaskRef.current) {
        try {
          activeRenderTaskRef.current.cancel();
        } catch {}
        activeRenderTaskRef.current = null;
      }
      loadedDoc?.cleanup(false).catch(() => {});
      loadingTask?.destroy().catch(() => {});
    };
  }, [cacheKey, retrySeed, src]);

  const scrollToPage = useCallback(
    (targetPage: number, smooth = false) => {
      if (!numPages) return;
      const clamped = Math.max(1, Math.min(numPages, Math.round(targetPage)));
      setActivePage(clamped);
      const host = pageElsRef.current.get(clamped);
      const viewport = scrollRef.current;
      if (host && viewport) {
        const top = Math.max(0, host.offsetTop - 8);
        viewport.scrollTo({
          top,
          behavior: smooth ? 'smooth' : 'auto'
        });
      }
    },
    [numPages]
  );

  // Restore last read page smoothly once page containers mount
  useEffect(() => {
    if (!pdfDoc || numPages <= 1 || restoredSavedPageRef.current) return;
    restoredSavedPageRef.current = true;
    const saved = cacheKey ? readSavedPdfPage(cacheKey) : 1;
    if (saved > 1 && saved <= numPages) {
      window.requestAnimationFrame(() => {
        scrollToPage(saved, false);
      });
    }
  }, [cacheKey, numPages, pdfDoc, scrollToPage]);

  const isHeavyPdf = fileSizeBytes >= 25 * 1024 * 1024 || numPages > 80;
  const renderWindowRadius = isHeavyPdf ? RENDER_WINDOW_RADIUS_HEAVY : RENDER_WINDOW_RADIUS_NORMAL;

  // Evict off-screen canvas bitmaps & keep memory flat (~35-55 MB max even on 500-page heavy PDFs)
  const evictOffscreenPages = useCallback(
    (centerPage: number) => {
      if (!numPages) return;
      const minKeep = Math.max(1, centerPage - renderWindowRadius);
      const maxKeep = Math.min(numPages, centerPage + renderWindowRadius);

      let evictedAny = false;
      const nextRendered: Record<number, boolean> = { ...renderedPagesRef.current };

      for (const [pageNum, canvas] of canvasElsRef.current.entries()) {
        if (pageNum < minKeep || pageNum > maxKeep) {
          if (canvas.width > 0 || canvas.height > 0) {
            canvas.width = 0;
            canvas.height = 0;
          }
          renderedSignatureRef.current.delete(pageNum);
          pageRetryCountRef.current.delete(pageNum);
          if (nextRendered[pageNum]) {
            delete nextRendered[pageNum];
            evictedAny = true;
          }
        }
      }

      if (evictedAny) {
        renderedPagesRef.current = nextRendered;
        setRenderedPages(nextRendered);
      }
    },
    [numPages, renderWindowRadius]
  );

  // Ultra-fast prioritized progressive render queue with offscreen double-buffering & pipelined worker prefetch:
  // Zero flicker on zoom, instant Page-1 paint, and automatic recovery from transient range glitches.
  const processRenderQueue = useCallback(async () => {
    if (!pdfDoc || numPages <= 0) return;
    if (isProcessingQueueRef.current) {
      rescheduleNeededRef.current = true;
      return;
    }

    isProcessingQueueRef.current = true;
    let renderedInBatch = 0;

    try {
      while (true) {
        rescheduleNeededRef.current = false;
        const center = activePageRef.current;
        const targetSig = getCurrentRenderSignature();
        evictOffscreenPages(center);

        const minWin = Math.max(1, center - renderWindowRadius);
        const maxWin = Math.min(numPages, center + renderWindowRadius);

        const candidates: number[] = [];
        for (let p = minWin; p <= maxWin; p++) {
          const alreadyAtSig =
            renderedPagesRef.current[p] && renderedSignatureRef.current.get(p) === targetSig;
          const retries = pageRetryCountRef.current.get(p) || 0;
          if (!alreadyAtSig && retries <= MAX_PAGE_RETRY_ATTEMPTS) {
            candidates.push(p);
          }
        }

        if (candidates.length === 0) break;

        candidates.sort((a, b) => {
          // Always paint unrendered pages before re-sharpening already-visible pages after zoom
          const aUnrendered = renderedPagesRef.current[a] ? 1 : 0;
          const bUnrendered = renderedPagesRef.current[b] ? 1 : 0;
          if (aUnrendered !== bUnrendered) return aUnrendered - bUnrendered;

          const aVis = visiblePagesRef.current.has(a) ? 0 : 1;
          const bVis = visiblePagesRef.current.has(b) ? 0 : 1;
          if (aVis !== bVis) return aVis - bVis;
          return Math.abs(a - center) - Math.abs(b - center);
        });

        const nextPageNum = candidates[0];
        const liveCanvas = canvasElsRef.current.get(nextPageNum);
        if (!liveCanvas) {
          await nextAnimationFrame();
          continue;
        }

        // Pipelined worker prefetch: warm the next candidate's byte ranges in the background while we paint this page!
        const prefetchPageNum = candidates[1] ?? (nextPageNum + 1 <= maxWin ? nextPageNum + 1 : 0);
        if (
          prefetchPageNum > 0 &&
          prefetchPageNum <= numPages &&
          !prefetchedPagesRef.current.has(prefetchPageNum)
        ) {
          prefetchedPagesRef.current.add(prefetchPageNum);
          void pdfDoc.getPage(prefetchPageNum).catch(() => {
            prefetchedPagesRef.current.delete(prefetchPageNum);
          });
        }

        let resolvedPage: pdfjsLib.PDFPageProxy | null = null;
        let cancelledDuringRender = false;

        try {
          resolvedPage = await pdfDoc.getPage(nextPageNum);
          if (Math.abs(nextPageNum - activePageRef.current) > renderWindowRadius + 1) {
            try {
              resolvedPage.cleanup();
            } catch {}
            continue;
          }

          const baseViewport = resolvedPage.getViewport({ scale: 1 });
          const ratio = baseViewport.height / Math.max(1, baseViewport.width);
          if (Number.isFinite(ratio) && ratio > 0.25 && ratio < 4) {
            setPageRatios((prev) =>
              prev[nextPageNum] && Math.abs(prev[nextPageNum] - ratio) < 0.002
                ? prev
                : { ...prev, [nextPageNum]: ratio }
            );
            if (nextPageNum === 1) {
              setDefaultPageRatio((prev) => (Math.abs(prev - ratio) < 0.002 ? prev : ratio));
            }
          }

          const curZoom = debouncedZoomRef.current;
          const targetCssWidth = Math.max(240, (containerWidthRef.current - 20) * curZoom);
          const cssScale = targetCssWidth / Math.max(1, baseViewport.width);
          const rawDpr = window.devicePixelRatio || 1;
          const maxBaseDpr = isHeavyPdf ? 1.45 : 1.75;
          let dpr = curZoom > 1.8 ? Math.min(rawDpr, 1.3) : Math.min(rawDpr, maxBaseDpr);

          // Cap total pixel count cleanly so huge pages never stall GPU texture upload
          let renderViewport = resolvedPage.getViewport({ scale: cssScale * dpr });
          const rawPixels = renderViewport.width * renderViewport.height;
          if (rawPixels > MAX_CANVAS_PIXELS) {
            const shrink = Math.sqrt(MAX_CANVAS_PIXELS / rawPixels);
            dpr = Math.max(0.75, dpr * shrink);
            renderViewport = resolvedPage.getViewport({ scale: cssScale * dpr });
          }

          const targetPixelW = Math.max(1, Math.floor(renderViewport.width));
          const targetPixelH = Math.max(1, Math.floor(renderViewport.height));

          const mountedCanvas = canvasElsRef.current.get(nextPageNum);
          if (!mountedCanvas) {
            try {
              resolvedPage.cleanup();
            } catch {}
            continue;
          }

          // Double-buffer onto an offscreen canvas when re-rasterizing an already-visible page (ZERO flicker!)
          const isResharpeningVisible =
            Boolean(renderedPagesRef.current[nextPageNum]) &&
            mountedCanvas.width > 0 &&
            mountedCanvas.height > 0;

          const drawTarget: HTMLCanvasElement = isResharpeningVisible
            ? document.createElement('canvas')
            : mountedCanvas;

          drawTarget.width = targetPixelW;
          drawTarget.height = targetPixelH;

          const drawCtx = drawTarget.getContext('2d', { alpha: false });
          if (!drawCtx) {
            try {
              resolvedPage.cleanup();
            } catch {}
            continue;
          }

          drawCtx.fillStyle = '#ffffff';
          drawCtx.fillRect(0, 0, targetPixelW, targetPixelH);

          const renderTask = resolvedPage.render({
            canvasContext: drawCtx,
            viewport: renderViewport,
            canvas: drawTarget
          }) as unknown as { cancel: () => void; promise: Promise<void> };

          activeRenderTaskRef.current = {
            pageNum: nextPageNum,
            cancel: () => {
              cancelledDuringRender = true;
              renderTask.cancel();
            }
          };

          await renderTask.promise;
          activeRenderTaskRef.current = null;

          // Verify still within active window before committing bitmap
          if (
            !cancelledDuringRender &&
            Math.abs(nextPageNum - activePageRef.current) <= renderWindowRadius + 1
          ) {
            const finalCanvas = canvasElsRef.current.get(nextPageNum);
            if (finalCanvas) {
              if (isResharpeningVisible) {
                finalCanvas.width = targetPixelW;
                finalCanvas.height = targetPixelH;
                const liveCtx = finalCanvas.getContext('2d', { alpha: false });
                if (liveCtx) {
                  liveCtx.drawImage(drawTarget, 0, 0);
                }
                drawTarget.width = 0;
                drawTarget.height = 0;
              }
              renderedSignatureRef.current.set(nextPageNum, targetSig);
              pageRetryCountRef.current.delete(nextPageNum);
              if (!renderedPagesRef.current[nextPageNum]) {
                renderedPagesRef.current = { ...renderedPagesRef.current, [nextPageNum]: true };
                setRenderedPages((prev) =>
                  prev[nextPageNum] ? prev : { ...prev, [nextPageNum]: true }
                );
              }
              renderedInBatch += 1;
            }
          }
        } catch {
          activeRenderTaskRef.current = null;
          if (!cancelledDuringRender) {
            const prevRetries = pageRetryCountRef.current.get(nextPageNum) || 0;
            pageRetryCountRef.current.set(nextPageNum, prevRetries + 1);
            if (prevRetries < MAX_PAGE_RETRY_ATTEMPTS) {
              await new Promise((r) => window.setTimeout(r, 220));
            }
          }
        } finally {
          if (resolvedPage) {
            try {
              resolvedPage.cleanup();
            } catch {}
          }
        }

        // Yield cleanly to compositor on next animation frame after painting so scrolling stays butter-smooth 120fps
        if (renderedInBatch > 0) {
          await nextAnimationFrame();
        }
      }
    } finally {
      isProcessingQueueRef.current = false;
      if (rescheduleNeededRef.current) {
        rescheduleNeededRef.current = false;
        void processRenderQueue();
      }
    }
  }, [evictOffscreenPages, getCurrentRenderSignature, isHeavyPdf, numPages, pdfDoc, renderWindowRadius]);

  // Trigger queue when doc mounts, activePage changes, or zoom settles
  useEffect(() => {
    if (!pdfDoc || numPages <= 0) return;

    const activeTask = activeRenderTaskRef.current;
    if (activeTask && Math.abs(activeTask.pageNum - activePage) > renderWindowRadius + 1) {
      try {
        activeTask.cancel();
      } catch {}
      activeRenderTaskRef.current = null;
    }

    void processRenderQueue();
  }, [activePage, numPages, pdfDoc, processRenderQueue, renderEpoch, renderWindowRadius]);

  // Track visible page wrappers via IntersectionObserver + active page center on scroll
  useEffect(() => {
    const viewport = scrollRef.current;
    if (!viewport || numPages === 0) return;

    const io = new IntersectionObserver(
      (entries) => {
        let changed = false;
        for (const entry of entries) {
          const pAttr = (entry.target as HTMLElement).dataset.pdfPage;
          const p = pAttr ? Number(pAttr) : 0;
          if (!p) continue;
          if (entry.isIntersecting) {
            if (!visiblePagesRef.current.has(p)) {
              visiblePagesRef.current.add(p);
              changed = true;
            }
          } else if (visiblePagesRef.current.has(p)) {
            visiblePagesRef.current.delete(p);
          }
        }
        if (changed) {
          void processRenderQueue();
        }
      },
      {
        root: viewport,
        rootMargin: '320px 0px',
        threshold: 0.01
      }
    );

    for (let p = 1; p <= numPages; p++) {
      const el = pageElsRef.current.get(p);
      if (el) io.observe(el);
    }

    let rafId = 0;
    const updateActiveFromScroll = () => {
      rafId = 0;
      const viewTop = viewport.scrollTop;
      const viewCenter = viewTop + viewport.clientHeight * 0.42;
      let bestPage = activePageRef.current;
      let bestDist = Infinity;

      for (let p = 1; p <= numPages; p++) {
        const el = pageElsRef.current.get(p);
        if (!el) continue;
        const elMid = el.offsetTop + el.offsetHeight * 0.5;
        const dist = Math.abs(elMid - viewCenter);
        if (dist < bestDist) {
          bestDist = dist;
          bestPage = p;
        }
        if (el.offsetTop > viewTop + viewport.clientHeight + 240) break;
      }

      if (bestPage !== activePageRef.current) {
        setActivePage(bestPage);
      }
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateActiveFromScroll);
      }
    };

    viewport.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      io.disconnect();
      viewport.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [numPages, debouncedZoom, processRenderQueue]);

  // Persist current reading page debounced
  useEffect(() => {
    if (!cacheKey || numPages === 0 || activePage < 1) return;
    const timer = window.setTimeout(() => {
      writeSavedPdfPage(cacheKey, activePage);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [activePage, cacheKey, numPages]);

  // Smooth 2-Finger Pinch-to-Zoom, Double-Tap Zoom, and Ctrl/Meta Wheel Zoom
  useEffect(() => {
    const viewport = scrollRef.current;
    if (!viewport) return;

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const dist = Math.max(12, getTouchDist(t1, t2));
        const rect = viewport.getBoundingClientRect();
        const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
        const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
        pinchStateRef.current = {
          active: true,
          initialDist: dist,
          scale: 1,
          focalRelX: midX,
          focalRelY: midY,
          startScrollLeft: viewport.scrollLeft,
          startScrollTop: viewport.scrollTop
        };
        if (stackRef.current) {
          stackRef.current.style.transformOrigin = `${viewport.scrollLeft + midX}px ${viewport.scrollTop + midY}px`;
        }
      } else if (e.touches.length === 1 && !pinchStateRef.current.active) {
        const touch = e.touches[0];
        const now = Date.now();
        const prev = lastTapRef.current;
        const moved = Math.hypot(touch.clientX - prev.x, touch.clientY - prev.y);
        if (now - prev.time < 280 && moved < 32) {
          lastTapRef.current = { time: 0, x: 0, y: 0 };
          const nextZ = zoomRef.current > 1.25 ? 1 : 1.75;
          applyZoom(nextZ, touch.clientX, touch.clientY);
        } else {
          lastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (pinchStateRef.current.active && e.touches.length === 2) {
        e.preventDefault();
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        const rawScale = dist / Math.max(12, pinchStateRef.current.initialDist);
        const minAllowedScale = MIN_ZOOM / zoomRef.current;
        const maxAllowedScale = MAX_ZOOM / zoomRef.current;
        const clampedScale = Math.max(minAllowedScale, Math.min(maxAllowedScale, rawScale));
        pinchStateRef.current.scale = clampedScale;
        if (stackRef.current) {
          stackRef.current.style.transform = `scale(${clampedScale})`;
          stackRef.current.style.willChange = 'transform';
        }
      }
    };

    const finishPinch = () => {
      if (!pinchStateRef.current.active) return;
      const { scale, focalRelX, focalRelY, startScrollLeft, startScrollTop } =
        pinchStateRef.current;
      pinchStateRef.current.active = false;
      if (stackRef.current) {
        stackRef.current.style.transform = '';
        stackRef.current.style.transformOrigin = '';
        stackRef.current.style.willChange = 'auto';
      }
      if (Math.abs(scale - 1) > 0.03) {
        const nextZoom = Math.max(
          MIN_ZOOM,
          Math.min(MAX_ZOOM, Math.round(zoomRef.current * scale * 100) / 100)
        );
        const appliedRatio = nextZoom / zoomRef.current;
        const nextLeft = Math.max(0, (startScrollLeft + focalRelX) * appliedRatio - focalRelX);
        const nextTop = Math.max(0, (startScrollTop + focalRelY) * appliedRatio - focalRelY);
        setZoom(nextZoom);
        window.requestAnimationFrame(() => {
          if (scrollRef.current) {
            scrollRef.current.scrollLeft = nextLeft;
            scrollRef.current.scrollTop = nextTop;
          }
        });
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = -e.deltaY * 0.0025;
        applyZoom(zoomRef.current + delta, e.clientX, e.clientY);
      }
    };

    viewport.addEventListener('touchstart', onTouchStart, { passive: true });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    viewport.addEventListener('touchend', finishPinch, { passive: true });
    viewport.addEventListener('touchcancel', finishPinch, { passive: true });
    viewport.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      viewport.removeEventListener('touchstart', onTouchStart);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('touchend', finishPinch);
      viewport.removeEventListener('touchcancel', finishPinch);
      viewport.removeEventListener('wheel', onWheel);
    };
  }, [applyZoom]);

  // Clean keyboard navigation & zoom shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        applyZoom(zoomRef.current + 0.2);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        applyZoom(zoomRef.current - 0.2);
      } else if (e.key === '0') {
        e.preventDefault();
        applyZoom(1);
      } else if (e.key === 'PageDown' || e.key === ']') {
        if (numPages > 0) {
          e.preventDefault();
          scrollToPage(activePageRef.current + 1, true);
        }
      } else if (e.key === 'PageUp' || e.key === '[') {
        if (numPages > 0) {
          e.preventDefault();
          scrollToPage(activePageRef.current - 1, true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyZoom, numPages, scrollToPage]);

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordCallbackRef.current || !passwordInput) return;
    setPasswordIncorrect(false);
    const cb = passwordCallbackRef.current;
    passwordCallbackRef.current = null;
    cb(passwordInput);
  };

  const pageNumbers = useMemo(
    () => (numPages > 0 ? Array.from({ length: numPages }, (_, i) => i + 1) : []),
    [numPages]
  );

  const baseReadableWidth = isOldUi ? Math.min(containerWidth - 28, 920) : containerWidth - 20;
  const slotWidth = Math.floor(Math.max(240, baseReadableWidth * zoom));

  return (
    <div
      className={`relative w-full h-full flex flex-col overflow-hidden select-none ${
        isOldUi ? 'bg-[#0f1420] text-slate-100 font-sans' : 'bg-[#F4F7FC] dark:bg-[#111521] text-[#14171F] dark:text-slate-100'
      }`}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement)?.closest('[data-pdf-hud="true"]')) return;
        applyZoom(zoomRef.current > 1.25 ? 1 : 1.75, e.clientX, e.clientY);
      }}
    >
      {/* Header Toolbar */}
      {isOldUi ? (
        <div
          data-pdf-hud="true"
          className="h-13 px-3 sm:px-5 flex items-center justify-between gap-2.5 bg-[#090d16] border-b border-zinc-800/90 shrink-0 text-xs text-slate-100 z-30"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-4 h-4 shrink-0 text-emerald-400" />
            <span className="font-bold truncate max-w-[120px] xs:max-w-[180px] sm:max-w-xs md:max-w-md text-white">
              {title || 'Document'}
            </span>
          </div>

          {numPages > 0 && !error && !passwordRequired && (
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {/* Page Stepper */}
              <div className="flex items-center gap-0.5 rounded-lg bg-zinc-900 border border-zinc-800 p-0.5">
                <button
                  type="button"
                  disabled={activePage <= 1}
                  onClick={() => scrollToPage(activePage - 1, true)}
                  aria-label="Previous page"
                  title="Previous page"
                  className="no-liquid w-7 h-7 rounded-md hover:bg-zinc-800 disabled:opacity-35 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2 text-[11px] font-mono font-semibold tabular-nums text-slate-200 whitespace-nowrap">
                  {activePage} / {numPages}
                </span>
                <button
                  type="button"
                  disabled={activePage >= numPages}
                  onClick={() => scrollToPage(activePage + 1, true)}
                  aria-label="Next page"
                  title="Next page"
                  className="no-liquid w-7 h-7 rounded-md hover:bg-zinc-800 disabled:opacity-35 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Zoom Stepper */}
              <div className="hidden sm:flex items-center gap-0.5 rounded-lg bg-zinc-900 border border-zinc-800 p-0.5">
                <button
                  type="button"
                  disabled={zoom <= MIN_ZOOM + 0.02}
                  onClick={() => applyZoom(zoom - 0.2)}
                  aria-label="Zoom out"
                  title="Zoom out"
                  className="no-liquid w-7 h-7 rounded-md hover:bg-zinc-800 disabled:opacity-35 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => applyZoom(1)}
                  title="Reset zoom to 100%"
                  className="no-liquid px-2 h-7 rounded-md hover:bg-zinc-800 text-[11px] font-mono font-semibold tabular-nums text-slate-200 cursor-pointer transition-colors whitespace-nowrap"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  disabled={zoom >= MAX_ZOOM - 0.02}
                  onClick={() => applyZoom(zoom + 0.2)}
                  aria-label="Zoom in"
                  title="Zoom in"
                  className="no-liquid w-7 h-7 rounded-md hover:bg-zinc-800 disabled:opacity-35 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            {onDownload && (
              <button
                type="button"
                onClick={onDownload}
                aria-label="Download PDF directly"
                title="Direct Download PDF"
                className="no-liquid h-8 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 border border-emerald-500/35 text-emerald-300 hover:text-black font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Download className="w-4 h-4" />
                <span className="hidden md:inline text-[11px]">Download</span>
              </button>
            )}

            {nativeViewerUrl && onAutoFallback && (
              <button
                type="button"
                onClick={() => {
                  if (onAutoFallbackRef.current) onAutoFallbackRef.current();
                }}
                aria-label="Open in Native Viewer"
                title="Open in Native Viewer"
                className="no-liquid hidden sm:flex w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-slate-300 hover:text-white items-center justify-center cursor-pointer transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
              </button>
            )}

            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen PDF'}
                title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Browser Fullscreen'}
                className="no-liquid w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-slate-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            )}

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close document"
                title="Close PDF (Esc)"
                className="no-liquid w-8 h-8 rounded-lg bg-zinc-900 hover:bg-rose-600 border border-zinc-700/80 text-slate-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div
          data-pdf-hud="true"
          className="h-11 px-3 flex items-center justify-between gap-2 bg-white/95 dark:bg-[#0B0F1A]/95 border-b border-slate-200 dark:border-white/10 shrink-0 text-xs text-[#14171F] dark:text-slate-200 z-30"
        >
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <span className="font-bold truncate max-w-[140px] sm:max-w-[360px] text-[#14171F] dark:text-white">
              {title || 'Document'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {numPages > 0 && !error && !passwordRequired && (
              <span className="px-2 py-0.5 text-[11px] font-mono tabular-nums text-[#5A6275] dark:text-slate-300">
                {activePage} / {numPages}
              </span>
            )}

            {onDownload && (
              <button
                type="button"
                onClick={onDownload}
                aria-label="Download PDF directly"
                title="Direct Download PDF"
                className="no-liquid w-8 h-8 rounded-full bg-emerald-500/15 hover:bg-emerald-500 text-emerald-700 dark:text-emerald-300 hover:text-white flex items-center justify-center cursor-pointer transition"
              >
                <Download className="w-4 h-4" />
              </button>
            )}

            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen PDF'}
                title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen PDF'}
                className="no-liquid w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-sky-500 text-[#14171F] dark:text-white hover:text-white flex items-center justify-center cursor-pointer transition"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            )}

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close document"
                title="Close PDF (Esc)"
                className="no-liquid w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-rose-500 text-[#14171F] dark:text-white hover:text-white flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Progressive Scrollable & Pinch-Zoomable Document Viewport */}
      <div className="relative flex-1 min-h-0 w-full flex flex-col overflow-hidden">
        {/* Animated PDF Loading Screen while document resolves and first page renders */}
        {(!pdfDoc || (numPages > 0 && !renderedPages[activePage] && !renderedPages[1])) &&
          !error &&
          !passwordRequired && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center px-6 text-center select-none bg-[#F4F7FC]/95 dark:bg-[#0D121E]/95 backdrop-blur-sm">
              <div className="w-full max-w-xs flex flex-col items-center gap-4">
                <div className="relative flex items-center justify-center w-20 h-20">
                  <div
                    className={`absolute inset-0 rounded-2xl border-2 border-t-transparent animate-spin ${
                      isOldUi ? 'border-emerald-400/80' : 'border-sky-500/80 dark:border-sky-400/80'
                    }`}
                  />
                  <div
                    className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg animate-pulse ${
                      isOldUi
                        ? 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-300'
                        : 'bg-sky-500/12 border border-sky-500/30 text-sky-600 dark:text-sky-300'
                    }`}
                  >
                    <FileText className="w-7 h-7" />
                  </div>
                </div>

                <div className="space-y-1 w-full">
                  <p className="text-sm font-bold text-[#14171F] dark:text-white truncate">{title}</p>
                  <p className="text-xs font-medium text-[#5A6275] dark:text-slate-300">
                    {loadProgressText ||
                      (pdfDoc ? 'Rendering first page...' : 'Loading PDF document...')}
                  </p>
                </div>

                <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full animate-pulse ${
                      isOldUi
                        ? 'bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-300'
                        : 'bg-gradient-to-r from-sky-500 via-cyan-400 to-indigo-400'
                    }`}
                    style={{ width: pdfDoc ? '85%' : '55%' }}
                  />
                </div>

                {fileSizeBytes > 0 && (
                  <span className="text-[11px] font-mono font-semibold text-[#5A6275] dark:text-slate-400">
                    {formatPdfSizeMb(fileSizeBytes)}
                  </span>
                )}
              </div>
            </div>
          )}

        <div
          ref={scrollRef}
          className={`flex-1 min-h-0 w-full overflow-auto ${
            isOldUi ? 'px-3 sm:px-6 py-4 sm:py-6' : 'px-2.5 py-3'
          }`}
          style={{
            WebkitOverflowScrolling: 'touch',
            touchAction: 'pan-x pan-y'
          }}
        >

        {/* Encrypted / Password-Protected PDF Unlock Prompt */}
        {passwordRequired && !error && (
          <div className="h-full min-h-[280px] flex items-center justify-center p-4">
            <form
              onSubmit={handlePasswordSubmit}
              data-pdf-hud="true"
              className={
                isOldUi
                  ? 'w-full max-w-sm rounded-2xl bg-[#090E16] border border-blue-900/60 p-5 space-y-4'
                  : 'liquid-glass-modal w-full max-w-sm rounded-2xl p-5 border border-white/15 space-y-4 shadow-2xl'
              }
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={
                    isOldUi
                      ? 'w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/40 text-blue-400 flex items-center justify-center shrink-0'
                      : 'w-9 h-9 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0'
                  }
                >
                  <Lock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white">
                    Protected PDF Document
                  </h3>
                  <p className="text-[11px] truncate text-slate-400">
                    Enter the document password to unlock
                  </p>
                </div>
              </div>

              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter PDF password..."
                  autoFocus
                  className={
                    isOldUi
                      ? 'w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[#05080E] border border-blue-800/60 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500'
                      : 'w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-slate-950/75 border border-white/15 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400'
                  }
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="no-liquid absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {passwordIncorrect && (
                <p className={`text-xs font-medium ${isOldUi ? 'text-blue-400' : 'text-rose-400'}`}>
                  Incorrect password. Please try again.
                </p>
              )}

              <button
                type="submit"
                disabled={!passwordInput}
                className={
                  isOldUi
                    ? 'no-liquid w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold text-xs cursor-pointer transition-colors'
                    : 'no-liquid w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-bold text-xs cursor-pointer transition'
                }
              >
                Unlock Document
              </button>
            </form>
          </div>
        )}

        {/* Access / Network Error with Direct Unlock, Direct Download & Retry */}
        {error && (
          <div className="h-full min-h-[260px] flex items-center justify-center p-4">
            <div
              data-pdf-hud="true"
              className={
                isOldUi
                  ? 'w-full max-w-md rounded-2xl bg-[#090E16] border border-blue-900/60 p-5 text-center space-y-4'
                  : 'liquid-glass-modal w-full max-w-md rounded-2xl p-5 border border-white/15 text-center space-y-4 shadow-2xl'
              }
            >
              {authNeededError ? (
                <KeyRound className={`w-9 h-9 mx-auto ${isOldUi ? 'text-emerald-400' : 'text-amber-400'}`} />
              ) : (
                <AlertCircle className={`w-9 h-9 mx-auto ${isOldUi ? 'text-blue-400' : 'text-rose-400'}`} />
              )}
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-white">
                  {authNeededError ? 'Unlock Restricted Document' : 'Unable to Stream PDF'}
                </h3>
                <p className="text-xs leading-relaxed text-slate-400">
                  {error}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {authNeededError && isDriveAuthMissing && onUnlockDrive && (
                  <button
                    type="button"
                    disabled={isDriveSigningIn}
                    onClick={onUnlockDrive}
                    className={
                      isOldUi
                        ? 'no-liquid inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs cursor-pointer transition-colors'
                        : 'no-liquid inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-bold text-xs cursor-pointer transition'
                    }
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{isDriveSigningIn ? 'Unlocking...' : 'Unlock with Google Drive'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRetrySeed((s) => s + 1)}
                  className={
                    isOldUi
                      ? 'no-liquid inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs cursor-pointer transition-colors'
                      : 'no-liquid inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer transition'
                  }
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
                {onDownload && (
                  <button
                    type="button"
                    onClick={onDownload}
                    className={
                      isOldUi
                        ? 'no-liquid inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600 border border-emerald-500/45 text-emerald-300 hover:text-white font-semibold text-xs cursor-pointer transition-colors'
                        : 'no-liquid inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300 font-semibold text-xs cursor-pointer transition'
                    }
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Direct Download</span>
                  </button>
                )}
                {(onAutoFallback || nativeViewerUrl) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onAutoFallbackRef.current) onAutoFallbackRef.current();
                    }}
                    className={
                      isOldUi
                        ? 'no-liquid inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0E1624] hover:bg-blue-600 border border-blue-900/60 text-slate-200 hover:text-white font-semibold text-xs cursor-pointer transition-colors'
                        : 'no-liquid inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white font-semibold text-xs cursor-pointer transition'
                    }
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Native Viewer</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Virtualized Progressive Page Stack */}
        {pdfDoc && !error && !passwordRequired && (
          <div ref={stackRef} className="space-y-3 pb-6">
            {pageNumbers.map((pageNum) => (
              <PdfPageSlot
                key={`${src}-${pageNum}`}
                pageNumber={pageNum}
                targetWidth={slotWidth}
                defaultPageRatio={defaultPageRatio}
                pageRatio={pageRatios[pageNum]}
                rendered={Boolean(renderedPages[pageNum])}
                isOldUi={isOldUi}
                registerPageEl={registerPageEl}
                registerCanvasEl={registerCanvasEl}
              />
            ))}
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
