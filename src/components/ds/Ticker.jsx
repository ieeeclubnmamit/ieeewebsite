import React, { useRef } from 'react';
import { gsap, ScrollTrigger, useGSAP } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/motion';

const WORDS = ['Innovation', 'Technology', 'Community', 'Leadership', 'Impact'];

/**
 * Slanted black ticker band. Loops forever, speeds up (and flips direction) with scroll
 * velocity, and its tilt eases with scroll position.
 */
export default function Ticker({ words = WORDS, className = '' }) {
  const root = useRef(null);
  const track = useRef(null);

  useGSAP(() => {
    if (prefersReducedMotion()) return;
    const tween = gsap.to(track.current, { xPercent: -50, repeat: -1, ease: 'none', duration: 38 });
    let dir = 1;
    const st = ScrollTrigger.create({
      trigger: root.current, start: 'top bottom', end: 'bottom top',
      onUpdate: (self) => {
        const v = self.getVelocity();
        if (Math.abs(v) > 40) dir = v > 0 ? 1 : -1;
        gsap.to(tween, { timeScale: dir * (1 + Math.min(7, Math.abs(v) / 260)), duration: 0.3, overwrite: true });
        gsap.delayedCall(0.25, () => gsap.to(tween, { timeScale: dir, duration: 1.4, overwrite: true }));
      },
    });
    gsap.fromTo(root.current, { rotate: -1 }, { rotate: -4, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top bottom', end: 'bottom top', scrub: true } });
    return () => { st.kill(); tween.kill(); };
  }, { scope: root });

  const row = words.map((w) => (
    <React.Fragment key={w}>
      <span className="px-8 text-electric md:px-12">/</span>
      <span className="font-display text-[1.25rem] font-extrabold uppercase tracking-[0.02em] text-white md:text-[1.7rem]">{w}</span>
    </React.Fragment>
  ));

  return (
    <div ref={root} aria-hidden="true" className={`keep-dark relative z-20 -mx-8 origin-center border-y-2 border-white/90 bg-[#04080a] py-4 md:py-5 ${className}`} style={{ transform: 'rotate(-3deg)' }}>
      <div ref={track} className="flex w-max items-center whitespace-nowrap">
        <div className="flex items-center">{row}{row}{row}</div>
        <div className="flex items-center">{row}{row}{row}</div>
      </div>
    </div>
  );
}
