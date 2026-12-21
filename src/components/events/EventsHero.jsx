import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { gsap, useGSAP } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/motion';
import WireCanvas from '../ds/WireCanvas';
import { BlueCut, Crosshair, MonoLabel, Sparkle, ArrowUR } from '../ds/Primitives';
import { formatEventDate, venueOf } from './eventUtils';
import { NOTCH_LG } from './EventParts';

function useCountdown(target) {
  const calc = () => {
    const diff = Math.max(0, target - Date.now());
    return { d: Math.floor(diff / 864e5), h: Math.floor((diff / 36e5) % 24), m: Math.floor((diff / 6e4) % 60), s: Math.floor((diff / 1e3) % 60) };
  };
  const [t, setT] = useState(calc);
  useEffect(() => {
    setT(calc());
    const id = setInterval(() => setT(calc()), 1000);
    return () => clearInterval(id);
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  return t;
}

function Digit({ value, label }) {
  const ref = useRef(null);
  const prev = useRef(value);
  useEffect(() => {
    if (prev.current !== value && ref.current && !prefersReducedMotion()) gsap.fromTo(ref.current, { y: -10, opacity: 0.2 }, { y: 0, opacity: 1, duration: 0.5, ease: 'power3.out' });
    prev.current = value;
  }, [value]);
  return (
    <div className="px-4 py-4 sm:px-6 sm:py-5">
      <div ref={ref} className="font-display font-extrabold leading-none tabular-nums text-white" style={{ fontSize: 'clamp(1.8rem, 3.1vw, 2.9rem)' }}>{String(value).padStart(2, '0')}</div>
      <div className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-white/55">{label}</div>
    </div>
  );
}

function CountdownPanel({ event, onOpen }) {
  const navigate = useNavigate();
  const [comingSoonShown, setComingSoonShown] = useState(false);
  const t = useCountdown(new Date(event.date).getTime());
  const d = formatEventDate(event.date);
  const [name, rest] = event.title.split(':');
  const cells = [[t.d, 'Days'], [t.h, 'Hours'], [t.m, 'Minutes'], [t.s, 'Seconds']];
  const isComingSoon = Boolean(event.registrationComingSoon);
  return (
    <div className="eh-panel relative w-full max-w-[620px] justify-self-end">
      {/* offset outline echo */}
      <div aria-hidden="true" className="absolute -right-4 -top-4 h-full w-full border border-sky/60" style={{ clipPath: NOTCH_LG }} />
      <div className="keep-dark hud-card relative border border-white/25 bg-[#080d13]" style={{ clipPath: NOTCH_LG }}>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.06]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.8) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.8) 1px, transparent 1px)', backgroundSize: '32px 32px' }} />
        <div className="relative p-7 sm:p-9">
          <div className="mb-7 flex items-center justify-between gap-4 font-mono text-[10px] uppercase tracking-[0.16em] text-white/65">
            <span className="flex items-center gap-2.5">
              <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-sky" /></span>
              Next up
            </span>
            <span className="border border-white/25 px-2.5 py-1">{d.displayDate}</span>
          </div>
          <p className="display text-white" style={{ fontSize: 'clamp(1.9rem, 3.1vw, 2.7rem)' }}>{name}</p>
          {rest && <p className="mt-2 text-[13px] leading-snug text-white/65">{rest.trim()}</p>}

          <div className="mt-7 grid grid-cols-4 border border-white/15">
            {cells.map(([v, l], i) => (
              <div key={l} className={i > 0 ? 'border-l border-white/15' : ''}><Digit value={v} label={l} /></div>
            ))}
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if (isComingSoon) setComingSoonShown(true);
                  else navigate(`/events/${event.id}/register`);
                }}
                className="btn-primary"
              >
                {comingSoonShown ? 'Coming Soon' : <>Register <ArrowUR /></>}
              </button>
              <button type="button" onClick={() => onOpen(event)} className="btn-outline !border-white/60 !text-white hover:!border-sky hover:!text-sky">Details</button>
            </div>
            <span className="max-w-[16rem] font-mono text-[10px] uppercase leading-relaxed tracking-[0.14em] text-white/50">{venueOf(event)}</span>
          </div>
          {comingSoonShown && (
            <div role="status" className="mt-4 border border-sky/40 bg-sky/10 px-3.5 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-sky">
              Coming Soon — Registrations open shortly
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function EventsHero({ nextEvent, onOpen, onExplore }) {
  const root = useRef(null);

  useGSAP(() => {
    if (prefersReducedMotion()) return;
    const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
    tl.fromTo('.eh-line', { yPercent: 115, rotate: 4, transformOrigin: '0% 100%' }, { yPercent: 0, rotate: 0, duration: 1.3, stagger: 0.11 }, 0.1)
      .fromTo('.eh-fade', { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: 1, stagger: 0.1, ease: 'power3.out' }, 0.55)
      .fromTo('.eh-panel', { clipPath: 'inset(0 0 100% 0)', y: 40 }, { clipPath: 'inset(0 0 0% 0)', y: 0, duration: 1.5 }, 0.4)
      .fromTo('.eh-cut', { xPercent: 110 }, { xPercent: 0, duration: 1.4 }, 0.2)
      .fromTo('.eh-torus', { scale: 0.7, opacity: 0, rotate: -18 }, { scale: 1, opacity: 1, rotate: 0, duration: 1.9 }, 0.1)
      .fromTo('.eh-sparkle', { scale: 0 }, { scale: 1, duration: 0.9, ease: 'back.out(2.4)' }, 1.4);
    gsap.to('.eh-sparkle', { rotate: 360, duration: 10, repeat: -1, ease: 'none' });
    gsap.to('.eh-torus-wrap', { y: 120, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom top', scrub: true } });
    gsap.to('.eh-copy', { y: -50, opacity: 0.2, ease: 'none', scrollTrigger: { trigger: root.current, start: '30% top', end: 'bottom 20%', scrub: true } });
  }, { scope: root });

  return (
    <section ref={root} className="relative isolate overflow-hidden pb-24 pt-28 md:pb-32 md:pt-32">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.7) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.7) 1px, transparent 1px)', backgroundSize: '90px 90px', maskImage: 'radial-gradient(ellipse at 70% 40%, #000 15%, transparent 75%)', WebkitMaskImage: 'radial-gradient(ellipse at 70% 40%, #000 15%, transparent 75%)' }} />
      <div className="eh-torus-wrap pointer-events-none absolute -right-[18%] top-[4%] h-[860px] w-[860px] opacity-50 md:-right-[8%] md:opacity-70">
        <div className="eh-torus h-full w-full"><WireCanvas shape="torus" scale={0.31} /></div>
      </div>
      <BlueCut className="eh-cut right-0 top-[14%] hidden h-[26%] w-[11%] md:block" clip="polygon(100% 0, 100% 100%, 0 100%)" />
      <div className="eh-fade pointer-events-none absolute right-6 top-[130px] hidden text-right font-mono text-[11px] leading-5 tracking-[0.12em] text-white/70 md:right-10 md:block">
        <div>13.1831° N</div><div>74.9347° E</div>
        <Crosshair className="ml-auto mt-3 text-white/70" size={34} />
      </div>

      <div className="relative z-10 mx-auto grid max-w-[1500px] items-end gap-16 px-6 md:px-10 lg:grid-cols-[1.08fr_0.92fr]">
        <div className="eh-copy">
          <div className="eh-fade mb-8 text-white/90"><MonoLabel>Events / NMAMIT</MonoLabel></div>
          <h1 className="hero-display lh-h1" style={{ fontSize: 'clamp(3.2rem, 7.4vw, 7rem)' }}>
            {['Where', 'Students'].map((l) => (
              <span key={l} className="block overflow-hidden pb-[0.04em] pr-[0.15em]"><span className="eh-line block">{l}</span></span>
            ))}
            <span className="relative block w-fit overflow-visible pb-[0.06em] pr-[0.14em]">
              <span className="block overflow-hidden"><span className="eh-line block bg-gradient-to-r from-sky to-electric bg-clip-text pr-[0.14em] italic text-transparent">Build</span></span>
              <Sparkle className="eh-sparkle absolute -right-[0.3em] top-[8%] text-white" size={24} />
            </span>
            <span className="block overflow-hidden pb-[0.06em] pr-[0.15em]"><span className="eh-line block">The future.</span></span>
          </h1>
          <p className="eh-fade mt-9 max-w-md text-[15px] leading-relaxed text-white/80">
            From 24-hour national hackathons to deep-dive workshops and competitions. Track, register and revisit the engineering journey.
          </p>
          <div className="eh-fade mt-9">
            <button type="button" onClick={onExplore} className="btn-outline">Browse all events <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M6 1v10M2 7l4 4 4-4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" /></svg></button>
          </div>
        </div>
        {nextEvent && <CountdownPanel event={nextEvent} onOpen={onOpen} />}
      </div>
    </section>
  );
}
