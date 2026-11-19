/**
 * Stream-Ahead Buffer Manager
 * Pre-fetches the next 10 MB chunk ahead of playback initiation, active playback,
 * and timeline seeks so HTML5 <video> range requests hit warm cache instead of stalling.
 */

export const STREAM_AHEAD_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB steady-state lookahead chunk
export const INITIAL_STARTUP_CHUNK_BYTES = 768 * 1024; // Matches server 768 KB ultra-fast startup chunk
const LOW_BUFFER_LEAD_SECONDS = 45;
const PROGRESS_THROTTLE_MS = 650;

interface PrefetchResponsePayload {
  ok?: boolean;
  totalSize?: number | null;
  cachedStart?: number;
  cachedEnd?: number;
  cachedBytes?: number;
}

export class StreamAheadBufferManager {
  private readonly streamUrl: string;
  private readonly isDriveProxy: boolean;
  private readonly isUniversalProxy: boolean;
  private readonly isHlsManifest: boolean;
  private readonly isEligibleHttpStream: boolean;
  private totalSizeBytes: number | null = null;
  private prefetchedBuckets = new Set<string>();
  private activeControllers = new Set<AbortController>();
  private lastProgressCheckMs = 0;
  private destroyed = false;

  constructor(streamUrl: string) {
    this.streamUrl = streamUrl;
    this.isDriveProxy = streamUrl.includes('/api/media/gdrive-stream/');
    this.isUniversalProxy = streamUrl.includes('/api/media/proxy-stream');
    this.isHlsManifest =
      /\.m3u8(?:$|\?)/i.test(streamUrl) || streamUrl.includes('/api/media/hls-manifest');
    this.isEligibleHttpStream =
      !this.isHlsManifest &&
      (this.isDriveProxy ||
        this.isUniversalProxy ||
        (!streamUrl.startsWith('blob:') &&
          !streamUrl.startsWith('data:') &&
          (streamUrl.startsWith('/') ||
            streamUrl.startsWith('http://') ||
            streamUrl.startsWith('https://'))));
  }

  /**
   * Called immediately when a video source mounts.
   * Pre-fetches 10 MB starting right after the initial 2 MB startup probe chunk
   * so playback transitions seamlessly without startup buffering.
   */
  public start(): void {
    if (this.destroyed || !this.isEligibleHttpStream) return;
    // Kick off next-chunk 10 MB stream-ahead immediately alongside the browser's 0-2MB startup fetch
    void this.prefetchRange(INITIAL_STARTUP_CHUNK_BYTES, STREAM_AHEAD_CHUNK_BYTES);
  }

  /**
   * Called on <video> progress / timeupdate events to keep a rolling 10 MB buffer ahead.
   */
  public onPlaybackProgress(currentTime: number, duration: number, bufferedEnd: number): void {
    if (this.destroyed || !this.isEligibleHttpStream) return;
    if (!Number.isFinite(duration) || duration <= 0) return;

    const now = Date.now();
    if (now - this.lastProgressCheckMs < PROGRESS_THROTTLE_MS) return;
    this.lastProgressCheckMs = now;

    const effectiveBuffered = Math.max(bufferedEnd || 0, currentTime || 0);
    const bufferedLeadSec = effectiveBuffered - (currentTime || 0);
    if (bufferedLeadSec >= LOW_BUFFER_LEAD_SECONDS) return;

    if (!this.totalSizeBytes || this.totalSizeBytes <= INITIAL_STARTUP_CHUNK_BYTES) return;

    const progressRatio = Math.max(0, Math.min(0.995, effectiveBuffered / duration));
    const estimatedByteOffset = Math.floor(progressRatio * this.totalSizeBytes);
    const alignedStart = this.alignChunkStart(estimatedByteOffset);

    if (alignedStart < this.totalSizeBytes) {
      void this.prefetchRange(alignedStart, STREAM_AHEAD_CHUNK_BYTES);
      const nextChunkStart = alignedStart + STREAM_AHEAD_CHUNK_BYTES;
      if (bufferedLeadSec < 20 && nextChunkStart < this.totalSizeBytes) {
        void this.prefetchRange(nextChunkStart, STREAM_AHEAD_CHUNK_BYTES);
      }
    }
  }

  /**
   * Called when the user seeks or scrubs to a new timestamp.
   * Immediately pre-fetches 10 MB starting at the seek destination byte offset.
   */
  public onSeek(targetTime: number, duration: number): void {
    if (this.destroyed || !this.isEligibleHttpStream) return;
    if (!Number.isFinite(duration) || duration <= 0 || !this.totalSizeBytes) return;

    const ratio = Math.max(0, Math.min(0.99, targetTime / duration));
    const targetByte = Math.floor(ratio * this.totalSizeBytes);
    const alignedStart = this.alignChunkStart(targetByte);

    if (alignedStart < this.totalSizeBytes) {
      void this.prefetchRange(alignedStart, STREAM_AHEAD_CHUNK_BYTES);
    }
  }

  /**
   * Aborts all pending stream-ahead fetches and releases internal state.
   */
  public destroy(): void {
    this.destroyed = true;
    this.activeControllers.forEach((ctrl) => {
      try {
        ctrl.abort();
      } catch {}
    });
    this.activeControllers.clear();
    this.prefetchedBuckets.clear();
  }

  private alignChunkStart(byteOffset: number): number {
    if (byteOffset <= INITIAL_STARTUP_CHUNK_BYTES) {
      return INITIAL_STARTUP_CHUNK_BYTES;
    }
    const offsetAfterStartup = byteOffset - INITIAL_STARTUP_CHUNK_BYTES;
    const chunkIndex = Math.floor(offsetAfterStartup / STREAM_AHEAD_CHUNK_BYTES);
    return INITIAL_STARTUP_CHUNK_BYTES + chunkIndex * STREAM_AHEAD_CHUNK_BYTES;
  }

  private buildProxyPrefetchUrl(startByte: number, lengthBytes: number): string {
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
      const parsed = new URL(this.streamUrl, origin);
      const basePath = parsed.pathname.replace(/\/+$/, '');
      const prefetchUrl = new URL(`${basePath}/prefetch`, parsed.origin);
      const urlParam = parsed.searchParams.get('url');
      const rk = parsed.searchParams.get('rk');
      const mode = parsed.searchParams.get('mode');
      const q = parsed.searchParams.get('q');
      const sid = parsed.searchParams.get('sid');
      if (urlParam) prefetchUrl.searchParams.set('url', urlParam);
      if (rk) prefetchUrl.searchParams.set('rk', rk);
      if (mode) prefetchUrl.searchParams.set('mode', mode);
      if (q) prefetchUrl.searchParams.set('q', q);
      if (sid) prefetchUrl.searchParams.set('sid', sid);
      prefetchUrl.searchParams.set('start', String(Math.max(0, Math.floor(startByte))));
      prefetchUrl.searchParams.set('length', String(Math.max(1024, Math.floor(lengthBytes))));
      return parsed.origin === origin
        ? `${prefetchUrl.pathname}${prefetchUrl.search}`
        : prefetchUrl.toString();
    } catch {
      return '';
    }
  }

  private async prefetchRange(startByte: number, lengthBytes: number): Promise<void> {
    if (this.destroyed) return;
    if (this.totalSizeBytes !== null && startByte >= this.totalSizeBytes) return;

    const bucketKey = `${startByte}:${lengthBytes}`;
    if (this.prefetchedBuckets.has(bucketKey)) return;
    this.prefetchedBuckets.add(bucketKey);

    const ctrl = new AbortController();
    this.activeControllers.add(ctrl);

    try {
      if (this.isDriveProxy || this.isUniversalProxy) {
        const prefetchUrl = this.buildProxyPrefetchUrl(startByte, lengthBytes);
        if (!prefetchUrl) return;

        const resp = await fetch(prefetchUrl, {
          method: 'GET',
          signal: ctrl.signal,
          priority: 'low' as RequestPriority
        });
        if (!resp.ok) {
          this.prefetchedBuckets.delete(bucketKey);
          return;
        }
        const payload = (await resp.json().catch(() => null)) as PrefetchResponsePayload | null;
        if (payload?.totalSize && Number.isFinite(payload.totalSize) && payload.totalSize > 0) {
          this.totalSizeBytes = payload.totalSize;
        }
      } else {
        // Direct HTTP/same-origin MP4: discover totalSize once, then pre-warm browser HTTP range cache
        if (this.totalSizeBytes === null) {
          try {
            const headResp = await fetch(this.streamUrl, {
              method: 'HEAD',
              signal: ctrl.signal
            });
            const cl = Number(headResp.headers.get('content-length') || '0');
            if (Number.isFinite(cl) && cl > 0) {
              this.totalSizeBytes = cl;
            }
          } catch {}
        }

        if (this.totalSizeBytes !== null && startByte >= this.totalSizeBytes) {
          return;
        }

        const endByte =
          this.totalSizeBytes !== null
            ? Math.min(this.totalSizeBytes - 1, startByte + lengthBytes - 1)
            : startByte + lengthBytes - 1;

        const resp = await fetch(this.streamUrl, {
          method: 'GET',
          headers: { Range: `bytes=${startByte}-${endByte}` },
          cache: 'force-cache',
          signal: ctrl.signal
        });
        if (resp.ok || resp.status === 206) {
          // Consume stream so browser commits the 10 MB range into its HTTP cache
          await resp.arrayBuffer();
        } else {
          this.prefetchedBuckets.delete(bucketKey);
        }
      }
    } catch {
      if (!this.destroyed) {
        this.prefetchedBuckets.delete(bucketKey);
      }
    } finally {
      this.activeControllers.delete(ctrl);
    }
  }
}
