import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStudy } from '../context/StudyContext';
import { triggerHaptic } from '../utils/soundAndHaptics';
import { useModalScrollLock } from '../utils/useModalScrollLock';
import memeImg1 from '../assets/memes/study_meme_1.jpg';
import memeImg2 from '../assets/memes/study_meme_2.jpg';
import memeImg3 from '../assets/memes/study_meme_3.jpg';
import memeAudioAsset from '../assets/audio/kyu-nahi-ho-rahi-padhai.mp3';

interface MemeSlide {
  src: string;
  fallbackSrc: string;
  alt: string;
}

const STUDY_MATERIAL_MEMES: MemeSlide[] = [
  {
    src: memeImg1,
    fallbackSrc: '/memes/study_meme_1.jpg',
    alt: 'Kyu nahi ho rahi padhai'
  },
  {
    src: memeImg2,
    fallbackSrc: '/memes/study_meme_2.jpg',
    alt: 'Kyu Nahi Ho Rahi Padhai'
  },
  {
    src: memeImg3,
    fallbackSrc: '/memes/study_meme_3.jpg',
    alt: 'Padhle - Life set hojaegi'
  }
];

const FALLBACK_AUDIO_URL = '/audio/kyu-nahi-ho-rahi-padhai.mp3';
const OPEN_MEME_EVENT = 'sapro:open-study-material-meme';

let activeOpenMemeHandler: (() => void) | null = null;

/**
 * Synchronously opens the next Study Material meme slide (1 -> 2 -> 3 -> 1)
 * and plays the Alakh Pandey audio clip inside the active user click gesture.
 */
export function openStudyMaterialMeme(): void {
  if (activeOpenMemeHandler) {
    activeOpenMemeHandler();
    return;
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_MEME_EVENT));
  }
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext || win.webkitAudioContext || null;
}

export const StudyMaterialMemeWidget: React.FC = () => {
  const { hapticsEnabled } = useStudy();

  const [isOpen, setIsOpen] = useState(false);
  useModalScrollLock(isOpen);
  const [activeIndex, setActiveIndex] = useState(0);
  const [useFallbackImg, setUseFallbackImg] = useState<Record<number, boolean>>({});

  // Tracks which meme appears on the NEXT click: 0 -> 1 -> 2 -> 0 -> ...
  const nextIndexRef = useRef<number>(0);
  const openedAtRef = useRef<number>(0);
  const isOpenRef = useRef<boolean>(false);
  const audioTriggeredForOpenRef = useRef<boolean>(false);
  const htmlPlayPendingOrActiveRef = useRef<boolean>(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const decodedBufferRef = useRef<AudioBuffer | null>(null);
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const rawAudioBytesRef = useRef<ArrayBuffer | null>(null);
  const isFetchingAudioRef = useRef<boolean>(false);
  const renderRafRef = useRef<number | null>(null);

  // Preload all 3 meme images and pre-fetch the Alakh Pandey audio bytes once
  useEffect(() => {
    if (typeof window === 'undefined') return;

    STUDY_MATERIAL_MEMES.forEach((slide) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = slide.src;
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
    });

    let cancelled = false;
    const prefetchAudioBytes = async () => {
      if (isFetchingAudioRef.current || rawAudioBytesRef.current) return;
      isFetchingAudioRef.current = true;
      const urls = [memeAudioAsset, FALLBACK_AUDIO_URL];
      for (const url of urls) {
        if (!url || cancelled) continue;
        try {
          const resp = await fetch(url, { cache: 'force-cache' });
          if (resp.ok) {
            const buf = await resp.arrayBuffer();
            if (!cancelled && buf.byteLength > 1000) {
              rawAudioBytesRef.current = buf;
              break;
            }
          }
        } catch {
          // Try next URL
        }
      }
      isFetchingAudioRef.current = false;
    };

    prefetchAudioBytes();

    return () => {
      cancelled = true;
      isOpenRef.current = false;
      if (renderRafRef.current !== null) {
        cancelAnimationFrame(renderRafRef.current);
        renderRafRef.current = null;
      }
      try {
        activeSourceRef.current?.stop();
      } catch {}
      activeSourceRef.current = null;
      if (audioRef.current) {
        try {
          audioRef.current.pause();
        } catch {}
      }
    };
  }, []);

  const stopMemeAudio = useCallback(() => {
    htmlPlayPendingOrActiveRef.current = false;
    if (renderRafRef.current !== null) {
      cancelAnimationFrame(renderRafRef.current);
      renderRafRef.current = null;
    }
    if (activeSourceRef.current) {
      try {
        activeSourceRef.current.stop();
        activeSourceRef.current.disconnect();
      } catch {}
      activeSourceRef.current = null;
    }

    const audio = audioRef.current;
    if (audio) {
      try {
        audio.pause();
      } catch {}
      try {
        if (audio.readyState >= 1) {
          audio.currentTime = 0;
        }
      } catch {}
    }
  }, []);

  const handleDismiss = useCallback(
    (e?: React.MouseEvent | KeyboardEvent) => {
      if (e && 'stopPropagation' in e) {
        e.stopPropagation();
      }
      // Guard against accidental mobile touch-through dismissing immediately on open
      if (e && 'type' in e && e.type !== 'keydown' && Date.now() - openedAtRef.current < 220) {
        return;
      }
      isOpenRef.current = false;
      audioTriggeredForOpenRef.current = false;
      stopMemeAudio();
      setIsOpen(false);
      triggerHaptic('light', hapticsEnabled);
    },
    [hapticsEnabled, stopMemeAudio]
  );

  // Allow Escape key to dismiss cleanly
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleDismiss(e);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleDismiss]);

  const playHtmlAudioElement = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    try {
      htmlPlayPendingOrActiveRef.current = true;
      audio.muted = false;
      audio.volume = 1;
      try {
        if (audio.readyState >= 1) {
          audio.currentTime = 0;
        }
      } catch {}

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.catch(() => {
          try {
            if (!audio.src.includes(FALLBACK_AUDIO_URL)) {
              audio.src = FALLBACK_AUDIO_URL;
              audio.load();
            }
            const retry = audio.play();
            if (retry && typeof retry.then === 'function') {
              retry.catch(() => {
                htmlPlayPendingOrActiveRef.current = false;
              });
            }
          } catch {
            htmlPlayPendingOrActiveRef.current = false;
          }
        });
      }
    } catch {
      htmlPlayPendingOrActiveRef.current = false;
    }
  }, []);

  const playMemeAudioFromStart = useCallback(() => {
    if (!isOpenRef.current) return;
    stopMemeAudio();

    const AudioCtx = getAudioContextConstructor();
    if (AudioCtx) {
      try {
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;

        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }

        // Fast path: already decoded AudioBuffer -> 0ms instant single-source playback
        if (decodedBufferRef.current) {
          const source = ctx.createBufferSource();
          source.buffer = decodedBufferRef.current;
          source.connect(ctx.destination);
          source.onended = () => {
            if (activeSourceRef.current === source) {
              activeSourceRef.current = null;
            }
          };
          activeSourceRef.current = source;
          source.start(0);
          return;
        }

        // Decode pre-fetched bytes if ready
        if (rawAudioBytesRef.current) {
          const copy = rawAudioBytesRef.current.slice(0);
          ctx
            .decodeAudioData(copy)
            .then((decoded) => {
              decodedBufferRef.current = decoded;
              const htmlAudioEl = audioRef.current;
              const htmlIsPlaying =
                htmlPlayPendingOrActiveRef.current && Boolean(htmlAudioEl && !htmlAudioEl.paused);
              if (isOpenRef.current && !htmlIsPlaying && !activeSourceRef.current) {
                try {
                  if (ctx.state === 'suspended') {
                    ctx.resume().catch(() => {});
                  }
                  const source = ctx.createBufferSource();
                  source.buffer = decoded;
                  source.connect(ctx.destination);
                  source.onended = () => {
                    if (activeSourceRef.current === source) {
                      activeSourceRef.current = null;
                    }
                  };
                  activeSourceRef.current = source;
                  source.start(0);
                } catch {}
              }
            })
            .catch(() => {});
        }
      } catch {
        // Fall through to HTMLAudioElement
      }
    }

    playHtmlAudioElement();
  }, [playHtmlAudioElement, stopMemeAudio]);

  // Unlock AudioContext + HTMLAudioElement synchronously during user tap so audio can start
  // at the exact millisecond the fullscreen image paints/loads, even on mobile Safari/Chrome.
  const unlockAudioInUserGesture = useCallback(() => {
    const AudioCtx = getAudioContextConstructor();
    if (AudioCtx) {
      try {
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        if (rawAudioBytesRef.current && !decodedBufferRef.current) {
          const copy = rawAudioBytesRef.current.slice(0);
          ctx
            .decodeAudioData(copy)
            .then((decoded) => {
              decodedBufferRef.current = decoded;
            })
            .catch(() => {});
        }
      } catch {}
    }

    const audio = audioRef.current;
    if (audio && !decodedBufferRef.current) {
      try {
        audio.muted = true;
        const p = audio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (!audioTriggeredForOpenRef.current) {
              try {
                audio.pause();
                if (audio.readyState >= 1) {
                  audio.currentTime = 0;
                }
              } catch {}
            }
            audio.muted = false;
          }).catch(() => {
            audio.muted = false;
          });
        }
      } catch {
        audio.muted = false;
      }
    }
  }, []);

  const triggerSyncedAudioOnImageRender = useCallback(() => {
    if (!isOpenRef.current || audioTriggeredForOpenRef.current) return;
    audioTriggeredForOpenRef.current = true;
    playMemeAudioFromStart();
  }, [playMemeAudioFromStart]);

  const handleMemeImgRef = useCallback(
    (node: HTMLImageElement | null) => {
      if (!node || !isOpenRef.current || audioTriggeredForOpenRef.current) return;
      if (node.complete && node.naturalWidth > 0) {
        if (renderRafRef.current !== null) {
          cancelAnimationFrame(renderRafRef.current);
        }
        renderRafRef.current = requestAnimationFrame(() => {
          renderRafRef.current = null;
          triggerSyncedAudioOnImageRender();
        });
      }
    },
    [triggerSyncedAudioOnImageRender]
  );

  const handleOpenNextMeme = useCallback(() => {
    stopMemeAudio();
    const idxToShow = nextIndexRef.current;
    nextIndexRef.current = (idxToShow + 1) % STUDY_MATERIAL_MEMES.length;
    openedAtRef.current = Date.now();
    isOpenRef.current = true;
    audioTriggeredForOpenRef.current = false;

    // Unlock audio in user gesture; playback triggers the moment the fullscreen image renders
    unlockAudioInUserGesture();

    setActiveIndex(idxToShow);
    setIsOpen(true);
    triggerHaptic('medium', hapticsEnabled);
  }, [hapticsEnabled, stopMemeAudio, unlockAudioInUserGesture]);

  // Register imperative launcher + custom event fallback
  useEffect(() => {
    activeOpenMemeHandler = handleOpenNextMeme;
    const onOpenEvent = () => {
      handleOpenNextMeme();
    };
    window.addEventListener(OPEN_MEME_EVENT, onOpenEvent);
    return () => {
      if (activeOpenMemeHandler === handleOpenNextMeme) {
        activeOpenMemeHandler = null;
      }
      window.removeEventListener(OPEN_MEME_EVENT, onOpenEvent);
    };
  }, [handleOpenNextMeme]);

  if (typeof document === 'undefined') return null;

  const currentSlide = STUDY_MATERIAL_MEMES[activeIndex] || STUDY_MATERIAL_MEMES[0];
  const currentImgSrc = useFallbackImg[activeIndex] ? currentSlide.fallbackSrc : currentSlide.src;

  return createPortal(
    <>
      {/* Persistent mounted audio element for reliable cross-browser playback */}
      <audio
        ref={audioRef}
        src={memeAudioAsset || FALLBACK_AUDIO_URL}
        preload="auto"
        playsInline
        aria-hidden="true"
        className="hidden"
      />

      {/* True Full-Screen Meme Display (Tap Anywhere to Dismiss) */}
      {isOpen && (
        <div
          data-modal="true"
          data-modal-root="true"
          data-glass-dialog="true"
          data-meme-widget="true"
          role="dialog"
          aria-modal="true"
          aria-label={currentSlide.alt}
          onClick={handleDismiss}
          style={{
            position: 'fixed',
            inset: 0,
            width: '100vw',
            height: '100dvh',
            zIndex: 2147483647,
            backgroundColor: '#000000',
            touchAction: 'none',
            WebkitUserSelect: 'none',
            userSelect: 'none'
          }}
          className="fixed inset-0 w-screen h-[100dvh] bg-black overflow-hidden overscroll-none flex items-center justify-center cursor-pointer select-none"
        >
          <img
            ref={handleMemeImgRef}
            key={`${activeIndex}-${useFallbackImg[activeIndex] ? 'fb' : 'main'}`}
            src={currentImgSrc}
            alt={currentSlide.alt}
            draggable={false}
            loading="eager"
            decoding="sync"
            onLoad={() => {
              if (renderRafRef.current !== null) {
                cancelAnimationFrame(renderRafRef.current);
              }
              renderRafRef.current = requestAnimationFrame(() => {
                renderRafRef.current = null;
                triggerSyncedAudioOnImageRender();
              });
            }}
            onError={() => {
              setUseFallbackImg((prev) =>
                prev[activeIndex] ? prev : { ...prev, [activeIndex]: true }
              );
            }}
            style={{
              WebkitUserSelect: 'none',
              userSelect: 'none',
              WebkitTouchCallout: 'none',
              touchAction: 'manipulation'
            }}
            className="block w-full h-full object-contain bg-black select-none pointer-events-none"
          />
        </div>
      )}
    </>,
    document.body
  );
};
