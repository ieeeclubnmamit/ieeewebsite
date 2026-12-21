import React, { useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { gsap, useGSAP } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/motion';
import { EVENTS_DATA } from '../../data/events';
import WireCanvas from '../ds/WireCanvas';
import { ArrowUR } from '../ds/Primitives';

export default function FeaturedEvent() {
  const root = useRef(null);
  const ev = useMemo(() => {
    const now = Date.now();
    const list = EVENTS_DATA || [];
    return list.filter((e) => e.isFlagship && new Date(e.date) > now).sort((a, b) => new Date(a.date) - new Date(b.date))[0]
      || list.filter((e) => new Date(e.date) > now).sort((a, b) => new Date(a.date) - new Date(b.date))[0]
      || list.find((e) => e.isFlagship) || list[0];
  }, []);
  if (!ev) return null;

  const [name, rest] = ev.title.split(':');
  const main = (ev.category || 'Event').toUpperCase();
  const year = new Date(ev.date).getFullYear();

  useGSAP(() => {
    if (prefersReducedMotion()) return;
    gsap.from('.fe-in', { yPercent: 110, rotate: 4, transformOrigin: '0% 100%', duration: 1.2, stagger: 0.1, ease: 'expo.out', scrollTrigger: { trigger: root.current, start: 'top 70%', once: true } });
    gsap.from('.fe-fade', { y: 24, opacity: 0, duration: 1, stagger: 0.1, delay: 0.4, ease: 'power3.out', scrollTrigger: { trigger: root.current, start: 'top 70%', once: true } });
    gsap.fromTo('.fe-moon', { y: 90, scale: 0.8 }, { y: -40, scale: 1, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top bottom', end: 'bottom top', scrub: true } });
    gsap.fromTo('.fe-mount', { xPercent: 8, yPercent: 10 }, { xPercent: -4, yPercent: 0, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top bottom', end: 'bottom top', scrub: true } });
    gsap.from('.fe-rule', { scaleX: 0, transformOrigin: 'left', duration: 1.4, ease: 'expo.out', scrollTrigger: { trigger: root.current, start: 'top 80%', once: true } });
  }, { scope: root });

  return (
    <section ref={root} className="relative overflow-hidden border-y border-white/15 bg-ink text-white">
      <div className="fe-moon pointer-events-none absolute right-[16%] top-[10%] h-[170px] w-[170px] overflow-hidden rounded-full bg-gradient-to-br from-sky to-[#0058ff] md:h-[230px] md:w-[230px]" aria-hidden="true">
        <div className="grain absolute inset-0 rounded-full" />
      </div>
      <div className="fe-mount pointer-events-none absolute -bottom-6 right-[-8%] h-[110%] w-[75%] md:w-[64%]"><WireCanvas shape="mountain" scale={0.58} offset={[0.06, 0.1]} lineWidth={1.1} fade /></div>

      <div className="relative z-10 mx-auto flex min-h-[420px] max-w-[1500px] flex-col justify-center px-6 py-20 md:min-h-[520px] md:px-10">
        <div className="fe-fade mb-14 flex items-center gap-5 font-mono text-[11px] font-medium uppercase tracking-[0.16em]">
          Featured event <span className="fe-rule block h-px w-20 bg-white/60" />
        </div>
        <div>
          <span className="block overflow-hidden"><span className="fe-in block font-heading text-lg font-bold uppercase tracking-[0.02em] md:text-2xl">{name.replace(String(year), `'${String(year).slice(2)}`)}</span></span>
          <span className="block overflow-hidden pb-[0.06em] pr-[0.1em]"><span className="fe-in display block" style={{ fontSize: 'clamp(3.6rem, 9.5vw, 9rem)' }}>{main}</span></span>
        </div>
        <p className="fe-fade mt-6 max-w-md text-[13px] text-white/75">{rest ? rest.trim() : 'Build / Innovate / Prototype'}</p>
        <p className="fe-fade mt-1 text-[13px] text-white/60">Build&nbsp;&nbsp;/&nbsp;&nbsp;Innovate&nbsp;&nbsp;/&nbsp;&nbsp;Prototype</p>
        <span aria-hidden="true" className="fe-fade mt-14 block h-px w-8 bg-white/60" />

        <Link to="/events" aria-label="View featured event" data-cursor="View" className="fe-fade group absolute bottom-10 right-6 grid h-14 w-14 place-items-center border border-white/60 bg-ink/40 backdrop-blur transition-colors hover:border-electric hover:bg-electric md:bottom-14 md:right-10">
          <ArrowUR size={18} className="transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </Link>
      </div>
    </section>
  );
}
