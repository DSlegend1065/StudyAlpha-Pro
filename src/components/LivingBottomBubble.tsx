import React, { useEffect, useRef } from 'react';
import { useStudy } from '../context/StudyContext';
import { triggerHaptic } from '../utils/soundAndHaptics';

export const LivingBottomBubble: React.FC = () => {
  const { hapticsEnabled } = useStudy();
  const touchStartY = useRef<number>(0);
  const touchStartTime = useRef<number>(0);
  const lastTouchY = useRef<number>(0);
  const lastTouchTime = useRef<number>(0);
  const velocityY = useRef<number>(0);
  const isDragging = useRef<boolean>(false);
  const hasFiredTick = useRef<boolean>(false);
  const animationFrameId = useRef<number | null>(null);

  useEffect(() => {
    const getMainElement = (): HTMLElement | null => {
      return document.getElementById('main-content-area') || document.querySelector('main');
    };

    const isAtTop = (): boolean => {
      const scrollPos = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
      return scrollPos <= 4;
    };

    const isAtBottom = (): boolean => {
      const scrollPos = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
      const windowHeight = window.innerHeight;
      const docHeight = Math.max(
        document.body.scrollHeight,
        document.documentElement.scrollHeight,
        document.body.offsetHeight,
        document.documentElement.offsetHeight,
        document.body.clientHeight,
        document.documentElement.clientHeight
      );
      return scrollPos + windowHeight >= docHeight - 16;
    };

    // Pure Spring Motion Parameters (No Blur Filters)
    let currentTranslate = 0;
    let currentVelocity = 0;
    const stiffness = 0.06; // Soft organic spring tension
    const damping = 0.88;   // Gentle fluid energy loss

    const runKineticLoop = () => {
      const mainEl = getMainElement();
      if (!mainEl) return;

      if (!isDragging.current) {
        // Apply organic spring force towards 0 resting position
        const force = -stiffness * currentTranslate;
        currentVelocity = (currentVelocity + force) * damping;
        currentTranslate += currentVelocity;

        // Smoothly settle near rest position
        if (Math.abs(currentTranslate) < 0.05 && Math.abs(currentVelocity) < 0.05) {
          currentTranslate = 0;
          currentVelocity = 0;
          mainEl.style.transform = 'translateY(0px)';
          animationFrameId.current = null;
          return;
        }

        mainEl.style.transition = 'none';
        mainEl.style.transform = `translateY(${currentTranslate}px)`;
      }

      animationFrameId.current = requestAnimationFrame(runKineticLoop);
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches && e.touches.length > 0) {
        const clientY = e.touches[0].clientY;
        touchStartY.current = clientY;
        touchStartTime.current = performance.now();
        lastTouchY.current = clientY;
        lastTouchTime.current = touchStartTime.current;
        velocityY.current = 0;
        isDragging.current = false;
        hasFiredTick.current = false;

        if (animationFrameId.current) {
          cancelAnimationFrame(animationFrameId.current);
          animationFrameId.current = null;
        }
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!e.touches || e.touches.length === 0) return;
      const currentY = e.touches[0].clientY;
      const now = performance.now();

      const timeDelta = now - lastTouchTime.current;
      if (timeDelta > 0) {
        const instantSpeed = (currentY - lastTouchY.current) / timeDelta;
        velocityY.current = velocityY.current * 0.4 + instantSpeed * 0.6;
      }

      lastTouchY.current = currentY;
      lastTouchTime.current = now;

      const diffY = currentY - touchStartY.current;
      const atTop = isAtTop();
      const atBottom = isAtBottom();

      if ((atTop && diffY > 5) || (atBottom && diffY < -5)) {
        isDragging.current = true;

        // Nuanced non-linear rubberband resistance formula
        const absDiff = Math.abs(diffY);
        const organicResistance = absDiff * 0.35 / (1 + absDiff * 0.007);
        currentTranslate = Math.sign(diffY) * organicResistance;

        const mainEl = getMainElement();
        if (mainEl) {
          // Pure physical translation without blur filter
          mainEl.style.transition = 'none';
          mainEl.style.transform = `translateY(${currentTranslate}px)`;
        }

        if (!hasFiredTick.current && Math.abs(currentTranslate) > 12) {
          triggerHaptic('tick', hapticsEnabled);
          hasFiredTick.current = true;
        }
      }
    };

    const handleTouchEnd = () => {
      if (!isDragging.current) return;
      isDragging.current = false;

      const now = performance.now();
      const timeSinceLastMove = now - lastTouchTime.current;

      if (timeSinceLastMove > 80) {
        currentVelocity = 0;
      } else {
        const initialVelocity = velocityY.current * 8;
        currentVelocity = Math.max(-18, Math.min(18, initialVelocity));
      }

      if (Math.abs(currentTranslate) > 8) {
        triggerHaptic('rubberband', hapticsEnabled);
      }

      if (!animationFrameId.current) {
        animationFrameId.current = requestAnimationFrame(runKineticLoop);
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current);
    };
  }, [hapticsEnabled]);

  return null;
};
