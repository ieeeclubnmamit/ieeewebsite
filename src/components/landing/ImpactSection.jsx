import React, { useRef } from 'react';
import { gsap, useGSAP } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/motion';
import { Corner } from '../ds/Primitives';

const STATS = [
  { n: 15, suffix: '+', label: 'Events hosted' },
  { n: 60, suffix: '+', label: 'Elite teams' },
  { n: 36, suffix: 'h', label: 'Flagship hackathon' },
];

export default function ImpactSection() {
  const root = useRef(null);

  useGSAP(() => {
    if (prefersReducedMotion()) return;
    const mm = gsap.matchMedia();

    // desktop: the section pins and the numbers are driven by your scroll
    mm.add('(min-width: 1024px)', () => {
      const tl = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: { trigger: root.current, start: 'top top', end: '+=150%', pin: true, scrub: true, anticipatePin: 1 },
      });
      tl.fromTo('.im-title .im-in', { yPercent: 110, rotate: 4, transformOrigin: '0% 100%' }, { yPercent: 0, rotate: 0, duration: 1, stagger: 0.1, ease: 'power3.out' }, 0)
        .fromTo('.im-slash', { scaleY: 0, transformOrigin: 'bottom' }, { scaleY: 1, duration: 0.8, ease: 'power3.out' }, 0.3)
        .fromTo('.im-sep', { scaleY: 0, transformOrigin: 'top' }, { scaleY: 1, duration: 1.2, stagger: 0.25, ease: 'power3.out' }, 0.4)
        .fromTo('.im-label', { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.7, stagger: 0.25 }, 1)
        .fromTo('.im-progress', { scaleX: 0 }, { scaleX: 1, duration: 4, transformOrigin: 'left' }, 0.6);
      root.current.querySelectorAll('.im-num').forEach((el, i) => {
        const o = { v: 0 };
        tl.to(o, { v: STATS[i].n, duration: 3.4, onUpdate: () => { el.textContent = Math.round(o.v); } }, 0.8 + i * 0.35);
      });
      tl.to({}, { duration: 0.9 });
    });

    // phones / tablets: play once when it scrolls in
    mm.add('(max-width: 1023px)', () => {
      const trigger = { trigger: root.current, start: 'top 75%', once: true };
      gsap.from('.im-title .im-in', { yPercent: 110, rotate: 4, transformOrigin: '0% 100%', duration: 1.1, stagger: 0.08, ease: 'expo.out', scrollTrigger: trigger });
      gsap.from('.im-slash', { scaleY: 0, transformOrigin: 'bottom', duration: 1, delay: 0.3, ease: 'expo.out', scrollTrigger: trigger });
      gsap.from('.im-sep', { scaleY: 0, transformOrigin: 'top', duration: 1.2, stagger: 0.15, ease: 'expo.out', scrollTrigger: trigger });
      root.current.querySelectorAll('.im-num').forEach((el, i) => {
        const o = { v: 0 };
        gsap.to(o, { v: STATS[i].n, duration: 2.2, delay: 0.2 + i * 0.15, ease: 'power3.out', onUpdate: () => { el.textContent = Math.round(o.v); }, scrollTrigger: trigger });
      });
      gsap.from('.im-label', { y: 16, opacity: 0, duration: 0.8, stagger: 0.12, delay: 0.5, scrollTrigger: trigger });
    });
    return () => mm.revert();
  }, { scope: root });

  return (
    <section ref={root} className="relative bg-ink py-24 text-white md:py-28 lg:flex lg:min-h-[100svh] lg:items-center lg:py-0">
      <Corner pos="tr" className="!right-8 !top-8 border-electric md:!right-14" size={22} />
      <div className="mx-auto w-full max-w-[1500px] px-6 md:px-10">
        <div className="im-title mb-14 flex items-end gap-6">
          <h2 className="display" style={{ fontSize: 'clamp(3rem, 6vw, 5.2rem)' }}>
            <span className="block overflow-hidden"><span className="im-in block text-[0.52em] font-bold leading-none">OUR</span></span>
            <span className="block overflow-hidden pb-[0.06em] pr-[0.1em]"><span className="im-in block">Impact</span></span>
          </h2>
          <span aria-hidden="true" className="im-slash mb-3 block h-12 w-1.5 -skew-x-[28deg] bg-electric md:h-14" />
        </div>

        <div className="grid grid-cols-1 gap-y-10 sm:grid-cols-3">
          {STATS.map((s, i) => (
            <div key={s.label} className="relative pl-7 md:pl-10">
              <span className="im-sep absolute left-0 top-0 h-full w-px bg-white/25" />
              <div className="font-display flex items-baseline font-extrabold uppercase leading-none" style={{ fontSize: 'clamp(4.4rem, 10vw, 10rem)' }}>
                <span className="im-num tabular-nums">{prefersReducedMotion() ? s.n : 0}</span><span className="text-sky">{s.suffix}</span>
              </div>
              <div className="im-label mt-4 text-sm text-white/80 md:text-base">{s.label}</div>
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="absolute inset-x-6 bottom-10 hidden h-px bg-white/15 md:inset-x-10 lg:block"><div className="im-progress h-full w-full origin-left bg-electric" style={{ transform: 'scaleX(0)' }} /></div>
    </section>
  );
}
