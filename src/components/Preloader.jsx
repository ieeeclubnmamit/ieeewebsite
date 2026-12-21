import React, { useEffect, useRef, useState } from 'react';
import { gsap } from '../lib/gsap';
import { prefersReducedMotion } from '../lib/motion';

/**
 * Opening sequence (once per browser session).
 * 000→100 counter, the IEEE logo fills like liquid, the logo flies through the camera,
 * then a column curtain peels away to reveal the hero. Click / Esc skips.
 *
 * Contract with the rest of the app:
 *   window.ieeeIntroActive  – true until the curtain starts to lift
 *   'ieee-intro-complete'   – dispatched the moment the page behind should begin its entrance
 */
let isEligible = false;
try {
  isEligible = !prefersReducedMotion() && !sessionStorage.getItem('ieee-intro-seen');
} catch (e) { /* storage blocked: just skip */ }

window.ieeeIntroActive = isEligible;

const MASK = {
  maskImage: 'url(/ieee-logo.svg)', WebkitMaskImage: 'url(/ieee-logo.svg)',
  maskSize: 'contain', WebkitMaskSize: 'contain', maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat',
  maskPosition: 'center', WebkitMaskPosition: 'center',
};
const COLS = 6;

export default function Preloader() {
  const [visible, setVisible] = useState(isEligible);
  const root = useRef(null);
  const tlRef = useRef(null);

  useEffect(() => {
    if (!visible) return undefined;
    const el = root.current;
    document.body.style.overflow = 'hidden';
    try { sessionStorage.setItem('ieee-intro-seen', 'true'); } catch (e) { /* ignore */ }

    let finished = false;
    const announce = () => {
      if (!window.ieeeIntroActive) return;
      window.ieeeIntroActive = false;
      window.dispatchEvent(new CustomEvent('ieee-intro-complete'));
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      announce();
      document.body.style.overflow = '';
      setVisible(false);
    };
    const safety = setTimeout(finish, 9000);

    const num = el.querySelector('.pl-num');
    const fill = el.querySelector('.pl-fill');
    const scan = el.querySelector('.pl-scan');
    const bar = el.querySelector('.pl-bar');
    const count = { v: 0 };
    const paint = () => {
      const v = Math.round(count.v);
      num.textContent = String(v).padStart(3, '0');
      fill.style.clipPath = `inset(${100 - count.v}% 0 0 0)`;
      scan.style.top = `${100 - count.v}%`;
      bar.style.transform = `scaleX(${count.v / 100})`;
    };
    paint();

    const tl = gsap.timeline({ onComplete: () => { clearTimeout(safety); finish(); } });
    tlRef.current = tl;
    tl.fromTo('.pl-hud', { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.8, stagger: 0.07, ease: 'power3.out' }, 0)
      .fromTo('.pl-logo', { scale: 0.92, opacity: 0 }, { scale: 1, opacity: 1, duration: 1.1, ease: 'expo.out' }, 0.1)
      .to(count, { v: 100, duration: 2.7, ease: 'power2.inOut', onUpdate: paint }, 0.35)
      // the logo flies through the camera
      .to('.pl-logo', { scale: 2.6, opacity: 0, duration: 0.9, ease: 'power3.in' }, '>+0.1')
      .to('.pl-hud', { opacity: 0, duration: 0.5, stagger: 0.03 }, '<')
      .add(() => {}, '>-0.35')
      // curtain: blue columns trail the ink ones
      .to('.pl-ink', { yPercent: -101, duration: 1.15, ease: 'expo.inOut', stagger: 0.07 }, '>-0.15')
      .to('.pl-blue', { yPercent: -101, duration: 1.15, ease: 'expo.inOut', stagger: 0.07 }, '<+0.12')
      .add(announce, '<+0.45');

    const onKey = (e) => { if (e.key === 'Escape') tl.timeScale(8); };
    window.addEventListener('keydown', onKey);
    return () => { clearTimeout(safety); window.removeEventListener('keydown', onKey); tl.kill(); document.body.style.overflow = ''; };
  }, [visible]);

  if (!visible) return null;

  return (
    <div ref={root} role="status" aria-live="polite" aria-label="Loading IEEE NMAMIT" onClick={() => tlRef.current && tlRef.current.timeScale(8)} className="fixed inset-0 z-[100] cursor-pointer select-none overflow-hidden">
      {/* curtain columns */}
      <div className="absolute inset-0 flex">
        {Array.from({ length: COLS }).map((_, i) => (
          <div key={i} className="relative h-full flex-1">
            <div className="pl-blue absolute inset-0 bg-electric" />
            <div className="pl-ink absolute inset-0 bg-[#06090C]" />
          </div>
        ))}
      </div>

      {/* content */}
      <div className="pointer-events-none absolute inset-0 text-white">
        <div aria-hidden="true" className="absolute inset-0 opacity-[0.06]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.8) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.8) 1px, transparent 1px)', backgroundSize: '80px 80px', maskImage: 'radial-gradient(ellipse at center, #000 10%, transparent 70%)', WebkitMaskImage: 'radial-gradient(ellipse at center, #000 10%, transparent 70%)' }} />

        <div className="pl-hud absolute left-6 top-6 font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-white/80 md:left-10 md:top-8">[&nbsp;IEEE Student Branch / NMAMIT&nbsp;]</div>
        <div className="pl-hud absolute right-6 top-6 text-right font-mono text-[11px] font-normal leading-5 tracking-[0.12em] text-white/70 md:right-10 md:top-8">13.1831° N<br />74.9347° E</div>

        {/* logo: ghost outline + liquid fill */}
        <div className="absolute left-1/2 top-1/2 w-[min(70vw,660px)] -translate-x-1/2 -translate-y-1/2" style={{ aspectRatio: '61.6 / 34.68' }}>
          <div className="pl-logo relative h-full w-full">
            <div aria-hidden="true" className="absolute inset-0 bg-white/[0.12]" style={MASK} />
            <div aria-hidden="true" className="pl-fill absolute inset-0 bg-gradient-to-t from-[#0058ff] via-[#00b0f7] to-white" style={{ ...MASK, clipPath: 'inset(100% 0 0 0)' }} />
            <div aria-hidden="true" className="pl-scan absolute -inset-x-4 h-px bg-sky shadow-[0_0_18px_3px_rgba(0,176,247,0.9)]" style={{ top: '100%' }} />
          </div>
        </div>

        <div className="pl-hud absolute bottom-6 left-6 w-[min(46vw,320px)] md:bottom-8 md:left-10">
          <div className="mb-3 font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-white/80">Initialising<span className="animate-pulse">…</span></div>
          <div className="h-px w-full bg-white/25"><div className="pl-bar h-full origin-left bg-sky" style={{ transform: 'scaleX(0)' }} /></div>
        </div>
        <div className="pl-hud absolute bottom-3 right-6 flex items-end md:bottom-5 md:right-10">
          <span className="pl-num hero-display tabular-nums text-white" style={{ fontSize: 'clamp(4.5rem, 13vw, 11rem)' }}>000</span>
          <span className="hero-display mb-[0.9em] ml-1 text-sky" style={{ fontSize: 'clamp(1.2rem, 3vw, 2.4rem)' }}>%</span>
        </div>
        <div className="pl-hud absolute bottom-6 left-1/2 hidden -translate-x-1/2 font-mono text-[10px] font-normal uppercase tracking-[0.18em] text-white/45 md:block">Click to skip</div>
      </div>
    </div>
  );
}
