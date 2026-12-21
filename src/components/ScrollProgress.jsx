import React, { useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { gsap, ScrollTrigger, useGSAP } from '../lib/gsap';
import { prefersReducedMotion } from '../lib/motion';

/** Thin IEEE-blue progress bar pinned to the top of the viewport. */
export default function ScrollProgress() {
  const barRef = useRef(null);
  const { pathname } = useLocation();

  useGSAP(
    () => {
      if (prefersReducedMotion() || !barRef.current) return;
      gsap.set(barRef.current, { scaleX: 0, transformOrigin: 'left center' });
      gsap.to(barRef.current, {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: {
          trigger: document.documentElement,
          start: 'top top',
          end: 'bottom bottom',
          scrub: true,
          invalidateOnRefresh: true,
        },
      });
      // Page height changes between routes (lazy pages), so re-measure once content settles.
      const t = setTimeout(() => ScrollTrigger.refresh(), 600);
      return () => clearTimeout(t);
    },
    { dependencies: [pathname], revertOnUpdate: true }
  );

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[3px]">
      <div
        ref={barRef}
        className="h-full w-full bg-gradient-to-r from-ieee-blue via-ieee-teal to-cyan-300 shadow-[0_0_12px_rgba(0,176,247,0.7)]"
        style={{ transform: 'scaleX(0)', transformOrigin: 'left center' }}
      />
    </div>
  );
}
