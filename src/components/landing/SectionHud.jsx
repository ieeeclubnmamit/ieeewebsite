import React, { useEffect, useState } from 'react';
import { ScrollTrigger } from '../../lib/gsap';
import { CHAPTERS } from '../../lib/chapters';

/** Fixed bottom-left readout: 03 / 08 — EVENTS, with a progress line. */
export default function SectionHud() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const trigs = CHAPTERS.map((c, idx) => {
      const el = document.getElementById(`chapter-${c.id}`);
      return el && ScrollTrigger.create({
        trigger: el,
        start: 'top 55%',
        end: 'bottom 55%',
        refreshPriority: -1,
        onToggle: (s) => s.isActive && setI(idx),
      });
    });
    const rafId = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => {
      cancelAnimationFrame(rafId);
      trigs.forEach((t) => t && t.kill());
    };
  }, []);
  const n = CHAPTERS.length;
  return (
    <div aria-hidden="true" className="keep-dark pointer-events-none fixed bottom-5 left-5 z-[60] hidden items-center gap-4 border border-white/15 bg-[#06090c]/75 px-4 py-2.5 font-mono text-[11px] font-normal tracking-[0.14em] text-white backdrop-blur-md md:flex md:left-8">
      <span className="tabular-nums">{String(i + 1).padStart(2, '0')} / {String(n).padStart(2, '0')}</span>
      <span className="relative block h-px w-20 bg-white/30"><span className="absolute inset-y-0 left-0 block bg-sky transition-all duration-700" style={{ width: `${((i + 1) / n) * 100}%` }} /></span>
      <span className="uppercase text-white/80">{CHAPTERS[i].label}</span>
    </div>
  );
}
