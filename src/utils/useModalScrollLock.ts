import { useEffect } from 'react';

interface SavedRootStyles {
  htmlOverflow: string;
  htmlOverscrollBehavior: string;
  bodyOverflow: string;
  bodyOverscrollBehavior: string;
  bodyPaddingRight: string;
}

let activeLockCount = 0;
let savedScrollY = 0;
let savedStyles: SavedRootStyles | null = null;
let touchStartY = 0;
let touchStartX = 0;
let listenersAttached = false;

function isScrollableY(el: HTMLElement): boolean {
  if (el.scrollHeight <= el.clientHeight + 1) return false;
  const style = window.getComputedStyle(el);
  const oy = style.overflowY;
  return oy === 'auto' || oy === 'scroll' || oy === 'overlay';
}

function isScrollableX(el: HTMLElement): boolean {
  if (el.scrollWidth <= el.clientWidth + 1) return false;
  const style = window.getComputedStyle(el);
  const ox = style.overflowX;
  return ox === 'auto' || ox === 'scroll' || ox === 'overlay';
}

function findScrollableAncestor(
  start: HTMLElement | null,
  axis: 'x' | 'y'
): HTMLElement | null {
  let el: HTMLElement | null = start;
  while (el && el !== document.body && el !== document.documentElement) {
    // Never treat the outer full-screen modal backdrop overlay as a scroll container
    if (el.dataset.modalRoot === 'true') {
      return null;
    }
    if (axis === 'y' ? isScrollableY(el) : isScrollableX(el)) {
      return el;
    }
    el = el.parentElement;
  }
  return null;
}

function shouldBypassTouchGuard(target: HTMLElement | null): boolean {
  if (!target) return false;
  return Boolean(
    target.closest(
      '[data-video-modal="true"], [data-pdf-wrapper="true"], [data-photo-viewer="true"], [data-allow-touch-drag="true"], input[type="range"]'
    )
  );
}

function handleTouchStart(e: TouchEvent): void {
  if (e.touches.length === 1) {
    touchStartY = e.touches[0].clientY;
    touchStartX = e.touches[0].clientX;
  }
}

function handleTouchMove(e: TouchEvent): void {
  if (activeLockCount <= 0) return;
  if (e.touches.length !== 1) return;

  const target = e.target as HTMLElement | null;
  if (shouldBypassTouchGuard(target)) return;

  const currentY = e.touches[0].clientY;
  const currentX = e.touches[0].clientX;
  const dy = currentY - touchStartY;
  const dx = currentX - touchStartX;

  if (Math.abs(dx) > Math.abs(dy)) {
    const scrollerX = findScrollableAncestor(target, 'x');
    if (!scrollerX) {
      if (e.cancelable) e.preventDefault();
      return;
    }
    const atLeft = scrollerX.scrollLeft <= 0;
    const atRight = scrollerX.scrollLeft + scrollerX.clientWidth >= scrollerX.scrollWidth - 1;
    if ((dx > 0 && atLeft) || (dx < 0 && atRight)) {
      if (e.cancelable) e.preventDefault();
    }
    return;
  }

  const scrollerY = findScrollableAncestor(target, 'y');
  if (!scrollerY) {
    if (e.cancelable) e.preventDefault();
    return;
  }

  const atTop = scrollerY.scrollTop <= 0;
  const atBottom = scrollerY.scrollTop + scrollerY.clientHeight >= scrollerY.scrollHeight - 1;
  if ((dy > 0 && atTop) || (dy < 0 && atBottom)) {
    if (e.cancelable) e.preventDefault();
  }
}

function handleWheel(e: WheelEvent): void {
  if (activeLockCount <= 0) return;

  const target = e.target as HTMLElement | null;
  if (target?.closest('[data-video-modal="true"]')) return;

  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
    const scrollerX = findScrollableAncestor(target, 'x');
    if (!scrollerX) {
      if (e.cancelable) e.preventDefault();
      return;
    }
    const atLeft = scrollerX.scrollLeft <= 0;
    const atRight = scrollerX.scrollLeft + scrollerX.clientWidth >= scrollerX.scrollWidth - 1;
    if ((e.deltaX < 0 && atLeft) || (e.deltaX > 0 && atRight)) {
      if (e.cancelable) e.preventDefault();
    }
    return;
  }

  const scrollerY = findScrollableAncestor(target, 'y');
  if (!scrollerY) {
    if (e.cancelable) e.preventDefault();
    return;
  }

  const atTop = scrollerY.scrollTop <= 0;
  const atBottom = scrollerY.scrollTop + scrollerY.clientHeight >= scrollerY.scrollHeight - 1;
  if ((e.deltaY < 0 && atTop) || (e.deltaY > 0 && atBottom)) {
    if (e.cancelable) e.preventDefault();
  }
}

function handleWindowScroll(): void {
  if (activeLockCount <= 0) return;
  const currentY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
  if (Math.abs(currentY - savedScrollY) > 0.5) {
    window.scrollTo(0, savedScrollY);
  }
}

function applyScrollLock(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const html = document.documentElement;
  const body = document.body;

  savedScrollY = window.scrollY || window.pageYOffset || html.scrollTop || 0;
  const scrollbarWidth = Math.max(0, window.innerWidth - html.clientWidth);

  savedStyles = {
    htmlOverflow: html.style.overflow,
    htmlOverscrollBehavior: html.style.overscrollBehavior,
    bodyOverflow: body.style.overflow,
    bodyOverscrollBehavior: body.style.overscrollBehavior,
    bodyPaddingRight: body.style.paddingRight
  };

  html.classList.add('modal-open');
  body.classList.add('modal-open');
  html.style.overflow = 'hidden';
  html.style.overscrollBehavior = 'none';
  body.style.overflow = 'hidden';
  body.style.overscrollBehavior = 'none';

  if (scrollbarWidth > 0 && scrollbarWidth <= 24) {
    const computedPr = parseFloat(window.getComputedStyle(body).paddingRight || '0') || 0;
    body.style.paddingRight = `${computedPr + scrollbarWidth}px`;
  }

  if (!listenersAttached) {
    listenersAttached = true;
    document.addEventListener('touchstart', handleTouchStart, { passive: true, capture: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: false, capture: true });
    document.addEventListener('wheel', handleWheel, { passive: false, capture: true });
    window.addEventListener('scroll', handleWindowScroll, { passive: true });
  }
}

function releaseScrollLock(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (listenersAttached) {
    listenersAttached = false;
    document.removeEventListener('touchstart', handleTouchStart, { capture: true });
    document.removeEventListener('touchmove', handleTouchMove, { capture: true });
    document.removeEventListener('wheel', handleWheel, { capture: true });
    window.removeEventListener('scroll', handleWindowScroll);
  }

  const html = document.documentElement;
  const body = document.body;
  html.classList.remove('modal-open');
  body.classList.remove('modal-open');

  if (savedStyles) {
    html.style.overflow = savedStyles.htmlOverflow;
    html.style.overscrollBehavior = savedStyles.htmlOverscrollBehavior;
    body.style.overflow = savedStyles.bodyOverflow;
    body.style.overscrollBehavior = savedStyles.bodyOverscrollBehavior;
    body.style.paddingRight = savedStyles.bodyPaddingRight;
    savedStyles = null;
  } else {
    html.style.overflow = '';
    html.style.overscrollBehavior = '';
    body.style.overflow = '';
    body.style.overscrollBehavior = '';
    body.style.paddingRight = '';
  }

  const maxScrollY = Math.max(
    0,
    (document.documentElement.scrollHeight || 0) - (window.innerHeight || 0)
  );
  const clampedScrollY = Math.min(Math.max(0, savedScrollY), maxScrollY);
  try {
    window.scrollTo({ top: clampedScrollY, left: 0, behavior: 'instant' as ScrollBehavior });
  } catch {
    window.scrollTo(0, clampedScrollY);
  }
}

export function isAnyModalScrollLocked(): boolean {
  return activeLockCount > 0;
}

export function resetModalSavedScrollPosition(): void {
  savedScrollY = 0;
}

/**
 * Reference-counted background freeze & scroll lock for all popups/modals.
 * Keeps the blurred background visually frozen in place while blocking touch/wheel
 * scroll-chaining across mobile and desktop browsers.
 */
export function useModalScrollLock(isLocked: boolean): void {
  useEffect(() => {
    if (!isLocked) return;
    activeLockCount += 1;
    if (activeLockCount === 1) {
      applyScrollLock();
    }
    return () => {
      activeLockCount = Math.max(0, activeLockCount - 1);
      if (activeLockCount === 0) {
        releaseScrollLock();
      }
    };
  }, [isLocked]);
}
