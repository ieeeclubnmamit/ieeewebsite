import React, { useRef } from 'react';
import { gsap, useGSAP } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/motion';
import WireCanvas from '../ds/WireCanvas';
import { SectionTitle, ArrowLink, BlueCut, Crosshair, Corner } from '../ds/Primitives';

const SHARDS = [
  { cls: 'left-0 top-10 z-10 h-[340px] w-[170px]', bg: 'linear-gradient(160deg,#58c8ff 0%,#0a8bff 45%,#0050c8 100%)' },
  { cls: 'left-[92px] top-0 z-0 h-[360px] w-[170px]', bg: 'linear-gradient(200deg,#7cd5ff 0%,#0a7cf0 50%,#003c9e 100%)' },
  { cls: 'left-[170px] top-24 z-20 h-[250px] w-[120px]', bg: 'linear-gradient(170deg,#0a8bff 0%,#003a9a 100%)' },
];

export default function EventsSection() {
  const root = useRef(null);

  useGSAP(() => {
    if (prefersReducedMotion()) return;
    const trig = { trigger: root.current, start: 'top 70%', once: true };
    gsap.from('.ev-fade', { y: 36, opacity: 0, duration: 1, stagger: 0.12, ease: 'power3.out', scrollTrigger: trig });
    gsap.from('.ev-torus', { scale: 0.7, opacity: 0, rotate: -20, duration: 1.8, ease: 'expo.out', scrollTrigger: trig });
    gsap.from('.ev-shard', { xPercent: 60, opacity: 0, duration: 1.4, stagger: 0.14, ease: 'expo.out', scrollTrigger: trig });
    gsap.fromTo('.ev-ring', { rotate: 0 }, { rotate: 360, duration: 120, ease: 'none', repeat: -1 });
    // parallax layers
    gsap.to('.ev-shard-wrap', { y: -70, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top bottom', end: 'bottom top', scrub: true } });
    gsap.to('.ev-num', { y: -120, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top bottom', end: 'bottom top', scrub: true } });
    gsap.fromTo('.ev-mount', { yPercent: 35 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top 80%', end: 'bottom bottom', scrub: true } });
    gsap.fromTo('.ev-cut', { xPercent: 40 }, { xPercent: 0, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top 70%', end: 'bottom bottom', scrub: true } });
  }, { scope: root });

  return (
    <section ref={root} className="relative overflow-hidden bg-ink pb-64 pt-40 text-white md:pb-72 md:pt-48">
      <div className="relative z-10 mx-auto grid max-w-[1500px] items-center gap-16 px-6 md:grid-cols-[1.05fr_1fr] md:px-10">
        {/* torus + HUD */}
        <div className="relative mx-auto aspect-square w-full max-w-[560px]">
          <svg aria-hidden="true" viewBox="0 0 100 100" className="ev-ring absolute inset-[-4%] h-[108%] w-[108%] text-white/66"><circle cx="50" cy="50" r="49" fill="none" stroke="currentColor" strokeWidth="0.25" strokeDasharray="0.4 1.6" /></svg>
          <div className="ev-torus h-full w-full"><WireCanvas shape="torus" scale={0.3} /></div>
          <Crosshair className="absolute -bottom-10 right-[18%] text-white/70" size={50} />
          <span aria-hidden="true" className="absolute -bottom-12 left-4 h-3.5 w-9 bg-gradient-to-r from-electric to-sky" />
          <Corner pos="bl" className="!-left-3 !bottom-[-2.5rem] border-white/40" size={20} />
          <Corner pos="tl" className="!-left-3 !top-2 border-white/40" size={20} />
        </div>

        {/* copy */}
        <div className="relative">
          <div className="relative z-10 max-w-md">
            <SectionTitle pre="OUR" size="clamp(3.6rem, 8vw, 7.4rem)">Events</SectionTitle>
            <p className="ev-fade mt-7 text-[15px] leading-relaxed text-white/85">Workshops, hackathons, tech talks and more — platforms to learn, build and collaborate.</p>
            <div className="ev-fade mt-9"><ArrowLink to="/events">Explore events</ArrowLink></div>
          </div>
          {/* slanted glass-tower shards */}
          <div className="ev-shard-wrap pointer-events-none absolute -right-36 -top-10 hidden h-[380px] w-[300px] xl:block">
            {SHARDS.map((s, i) => (
              <div key={i} className={`ev-shard skew-frame absolute overflow-hidden ${s.cls}`} style={{ background: s.bg }}>
                <div className="unskew absolute inset-0 opacity-50" style={{ backgroundImage: 'repeating-linear-gradient(90deg, rgba(255,255,255,.28) 0 1px, transparent 1px 16px), repeating-linear-gradient(0deg, rgba(255,255,255,.18) 0 1px, transparent 1px 22px)' }} />
              </div>
            ))}
          </div>
          <span className="ev-num ghost-num pointer-events-none absolute -bottom-40 right-0 hidden select-none font-display text-[7.5rem] font-extrabold leading-none text-white/[0.07] md:block">02</span>
        </div>
      </div>

      {/* mountains + blue cut */}
      <div className="ev-mount pointer-events-none absolute inset-x-0 bottom-0 h-[260px] md:h-[330px]"><WireCanvas shape="mountain" scale={0.6} offset={[0, 0.16]} fade /></div>
      <BlueCut className="ev-cut bottom-0 right-0 h-[130px] w-[55%] md:h-[170px]" clip="polygon(18% 100%, 100% 0, 100% 100%)" />
    </section>
  );
}
