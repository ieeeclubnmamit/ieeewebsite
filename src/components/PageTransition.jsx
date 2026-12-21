import React, { useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { gsap } from '../lib/gsap';
import { prefersReducedMotion } from '../lib/motion';

const COLS = 6;

/**
 * Route-change curtain: staggered columns peel away to reveal the new page
 * (KAGADA / Lando-style). The overlay never blocks input (pointer-events: none).
 */
export default function PageTransition() {
  const { pathname } = useLocation();
  const rootRef = useRef(null);
  const prevPath = useRef(pathname);

  useLayoutEffect(() => {
    if (prevPath.current === pathname) return;
    prevPath.current = pathname;

    const root = rootRef.current;
    if (!root || prefersReducedMotion() || window.ieeeIntroActive) return;

    const dark = root.querySelectorAll('.pt-dark');
    const blue = root.querySelectorAll('.pt-blue');
    const mark = root.querySelector('.pt-mark');

    const tl = gsap.timeline({
      onComplete: () => gsap.set(root, { autoAlpha: 0 }),
    });

    tl.set(root, { autoAlpha: 1 })
      .set([dark, blue], { scaleY: 1, transformOrigin: 'top center' })
      .set(mark, { autoAlpha: 1, scale: 1 })
      .to(mark, { autoAlpha: 0, scale: 1.15, duration: 0.45, ease: 'power2.in' }, 0.12)
      .to(blue, { scaleY: 0, duration: 0.7, ease: 'power4.inOut', stagger: { each: 0.05, from: 'start' } }, 0.1)
      .to(dark, { scaleY: 0, duration: 0.7, ease: 'power4.inOut', stagger: { each: 0.05, from: 'start' } }, 0.2);

    return () => tl.kill();
  }, [pathname]);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[90] flex"
      style={{ visibility: 'hidden' }}
    >
      {Array.from({ length: COLS }).map((_, i) => (
        <div key={i} className="relative h-full flex-1">
          <div className="pt-blue absolute inset-0 bg-ieee-blue" />
          <div className="pt-dark absolute inset-0 bg-[#05060A]" />
        </div>
      ))}
      <div
        className="pt-mark absolute left-1/2 top-1/2 aspect-[2/1] w-48 -translate-x-1/2 -translate-y-1/2 bg-[#00B0F7] sm:w-64"
        style={{
          maskImage: 'url(/ieee-logo.svg)',
          WebkitMaskImage: 'url(/ieee-logo.svg)',
          maskSize: 'contain',
          WebkitMaskSize: 'contain',
          maskRepeat: 'no-repeat',
          WebkitMaskRepeat: 'no-repeat',
          maskPosition: 'center',
          WebkitMaskPosition: 'center',
        }}
      />
    </div>
  );
}
