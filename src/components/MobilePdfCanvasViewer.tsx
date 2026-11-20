import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { AlertCircle, RefreshCw, ZoomIn, ZoomOut, ExternalLink } from 'lucide-react';

// Bundle worker cleanly via Vite same-origin URL (zero external CDN failures on mobile)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface MobilePdfCanvasViewerProps {
  src: string;
  title?: string;
  nativeDriveUrl?: string;
  onAutoFallback?: () => void;
}

interface PdfPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  containerWidth: number;
  zoom: number;
}

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = React.memo(({
  pdfDoc,
  pageNumber,
  containerWidth,
  zoom
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Render Page 1 immediately without fighting Pages 2-3 for CPU; lazy-load remaining pages ahead of scroll
  const [isVisible, setIsVisible] = useState(pageNumber === 1);
  const [pageRatio, setPageRatio] = useState<number>(1.414);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    if (pageNumber === 1) {
      setIsVisible(true);
      return;
    }
    const el = hostRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '900px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [pageNumber]);

  useEffect(() => {
    if (!isVisible) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    pdfDoc
      .getPage(pageNumber)
      .then((page) => {
        if (cancelled) return;
        const baseViewport = page.getViewport({ scale: 1 });
        setPageRatio(baseViewport.height / Math.max(1, baseViewport.width));

        const targetCssWidth = Math.max(240, (containerWidth - 16) * zoom);
        const cssScale = targetCssWidth / Math.max(1, baseViewport.width);
        // Cap DPR at 1.75: crisp Retina sharpness while 2-3x faster to rasterize on 3x phones
        const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
        const renderViewport = page.getViewport({ scale: cssScale * dpr });

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return;

        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);
        canvas.style.width = `${Math.floor(targetCssWidth)}px`;
        canvas.style.height = `${Math.floor(baseViewport.height * cssScale)}px`;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({
          canvasContext: ctx,
          viewport: renderViewport,
          canvas
        }) as unknown as { cancel: () => void; promise: Promise<void> };

        return renderTask.promise.then(() => {
          if (!cancelled) setRendered(true);
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {}
    };
  }, [containerWidth, isVisible, pageNumber, pdfDoc, zoom]);

  const targetW = Math.max(240, (containerWidth - 16) * zoom);
  const placeholderH = Math.floor(targetW * pageRatio);

  return (
    <div
      ref={hostRef}
      style={{ minHeight: rendered ? undefined : `${placeholderH}px` }}
      className="relative mx-auto flex items-center justify-center bg-white rounded-lg shadow-lg overflow-hidden"
    >
      <canvas ref={canvasRef} className="block bg-white" />
      {!rendered && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-900/80 text-xs font-mono text-slate-300">
          Page {pageNumber}...
        </div>
      )}
    </div>
  );
});

export const MobilePdfCanvasViewer: React.FC<MobilePdfCanvasViewerProps> = ({
  src,
  title,
  nativeDriveUrl,
  onAutoFallback
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const onAutoFallbackRef = useRef(onAutoFallback);
  onAutoFallbackRef.current = onAutoFallback;

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(280, Math.min(window.innerWidth - 24, 960)) : 360
  );
  const [retrySeed, setRetrySeed] = useState<number>(0);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || window.innerWidth || 360;
      setContainerWidth(Math.max(280, Math.min(w, 960)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!src) return;
    let active = true;
    let loadedDoc: pdfjsLib.PDFDocumentProxy | null = null;
    setLoading(true);
    setError(null);
    setPdfDoc(null);
    setNumPages(0);

    const loadingTask = pdfjsLib.getDocument({
      url: src,
      withCredentials: false,
      disableRange: false,
      disableStream: false,
      disableAutoFetch: true,
      rangeChunkSize: 65536
    });

    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (!active || settled) return;
      settled = true;
      loadingTask.destroy().catch(() => {});
      if (onAutoFallbackRef.current) {
        onAutoFallbackRef.current();
      } else {
        setError('Document took too long to load directly. Open in Google Drive instead.');
        setLoading(false);
      }
    }, 4500);

    loadingTask.promise
      .then((doc) => {
        if (!active || settled) {
          doc.cleanup(false).catch(() => {});
          return;
        }
        settled = true;
        window.clearTimeout(timeoutId);
        loadedDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active || settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        // Seamless automatic fallback (e.g., private Drive file needing browser cookies) without forcing user refresh
        if (onAutoFallbackRef.current) {
          onAutoFallbackRef.current();
          return;
        }
        const msg =
          (err as { message?: string })?.message ||
          'Could not render this PDF directly. Open in Google Drive instead.';
        setError(msg);
        setLoading(false);
      });

    return () => {
      active = false;
      settled = true;
      window.clearTimeout(timeoutId);
      loadedDoc?.cleanup(false).catch(() => {});
      loadingTask.destroy().catch(() => {});
    };
  }, [src, retrySeed]);

  return (
    <div className="relative w-full h-full flex flex-col bg-[#141824] overflow-hidden">
      {/* Compact zoom & page bar */}
      {numPages > 0 && !error && (
        <div className="h-10 px-3 flex items-center justify-between bg-[#0F131F] border-b border-white/10 shrink-0 text-[11px] font-mono text-slate-300">
          <span>
            {numPages} {numPages === 1 ? 'Page' : 'Pages'}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.2).toFixed(2))))}
              aria-label="Zoom out"
              className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="min-w-[40px] text-center font-bold text-white">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.2).toFixed(2))))}
              aria-label="Zoom in"
              className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div
        ref={scrollRef}
        className="flex-1 min-h-0 w-full overflow-auto px-2 py-3 space-y-3"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {loading && (
          <div className="h-full min-h-[260px] flex flex-col items-center justify-center gap-3 text-sky-400">
            <div className="w-8 h-8 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
            <p className="text-xs font-mono font-bold text-slate-300">
              Opening {title || 'Document'}...
            </p>
          </div>
        )}

        {error && (
          <div className="h-full min-h-[260px] flex flex-col items-center justify-center p-6 text-center space-y-4">
            <AlertCircle className="w-9 h-9 text-rose-400" />
            <p className="text-xs text-slate-300 max-w-sm leading-relaxed">{error}</p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setRetrySeed((s) => s + 1)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
              {nativeDriveUrl && (
                <a
                  href={nativeDriveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white font-bold text-xs"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in Google Drive</span>
                </a>
              )}
            </div>
          </div>
        )}

        {pdfDoc &&
          !loading &&
          !error &&
          Array.from({ length: numPages }, (_, idx) => (
            <PdfPageCanvas
              key={`${src}-${idx + 1}`}
              pdfDoc={pdfDoc}
              pageNumber={idx + 1}
              containerWidth={containerWidth}
              zoom={zoom}
            />
          ))}
      </div>
    </div>
  );
};
