'use client';

import { useCallback, useEffect, useRef } from 'react';

const SCROLL_DURATION_MS = 650;

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Smooth-scrolling anchor link that slides to a section on the same page.
 * Uses requestAnimationFrame so it glides smoothly even when native CSS
 * scroll-behavior is bypassed by browser/OS settings.
 *
 * @param {{
 *   targetId: string,
 *   fallbackId?: string,
 *   className?: string,
 *   children: React.ReactNode,
 * }} props
 */
export default function ProductCommentsLink({
  targetId,
  fallbackId,
  className,
  children,
}) {
  const rafRef = useRef(null);
  const cleanupRef = useRef(null);

  const stopAnimation = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (cleanupRef.current) {
      cleanupRef.current();
      cleanupRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopAnimation();
    };
  }, [stopAnimation]);

  const handleClick = useCallback(
    (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
        return;
      }

      const target =
        document.getElementById(targetId) ||
        (fallbackId ? document.getElementById(fallbackId) : null);

      if (!target) return;

      e.preventDefault();
      stopAnimation();

      const header = document.querySelector('header');
      const headerHeight = header ? header.offsetHeight : 100;
      const extraOffset = 20;
      const startY =
        window.pageYOffset ||
        document.documentElement.scrollTop ||
        window.scrollY ||
        0;
      const elementTop = target.getBoundingClientRect().top + startY;
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      const targetY = Math.min(
        maxScroll,
        Math.max(0, elementTop - headerHeight - extraOffset)
      );
      const distance = targetY - startY;

      if (typeof window.history?.replaceState === 'function') {
        window.history.replaceState(null, '', `#${targetId}`);
      }

      if (Math.abs(distance) < 2) return;

      const cancelOnUserInput = () => {
        stopAnimation();
      };

      const cleanupListeners = () => {
        window.removeEventListener('wheel', cancelOnUserInput);
        window.removeEventListener('touchstart', cancelOnUserInput);
        window.removeEventListener('keydown', cancelOnUserInput);
      };

      cleanupRef.current = cleanupListeners;
      window.addEventListener('wheel', cancelOnUserInput, { passive: true });
      window.addEventListener('touchstart', cancelOnUserInput, { passive: true });
      window.addEventListener('keydown', cancelOnUserInput, { passive: true });

      const startTime = performance.now();

      const step = (now) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / SCROLL_DURATION_MS);
        const eased = easeInOutCubic(progress);

        window.scrollTo({
          top: startY + distance * eased,
          behavior: 'instant',
        });

        if (progress < 1) {
          rafRef.current = requestAnimationFrame(step);
        } else {
          stopAnimation();
        }
      };

      rafRef.current = requestAnimationFrame(step);
    },
    [targetId, fallbackId, stopAnimation]
  );

  return (
    <a href={`#${targetId}`} className={className} onClick={handleClick}>
      {children}
    </a>
  );
}
