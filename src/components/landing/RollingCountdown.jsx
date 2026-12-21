import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { gsap } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/motion';
import { EVENTS_DATA } from '../../data/events';
import { ArrowUR } from '../ds/Primitives';

const KEYS = ['d', 'h', 'm', 's'];
const LABELS = { d: 'Days', h: 'Hrs', m: 'Min', s: 'Sec' };

/** Next-event countdown whose digits climb up from zero on load, then tick live. */
export default function RollingCountdown({ className = '' }) {
  const event = useMemo(() => {
    const now = Date.now();
    return (EVENTS_DATA || []).filter((e) => new Date(e.date).getTime() > now).sort((a, b) => new Date(a.date) - new Date(b.date))[0] || null;
  }, []);
  const els = useRef({});
  const [live, setLive] = useState(false);

  const calc = useCallback(() => {
    const diff = Math.max(0, new Date(event.date).getTime() - Date.now());
    return { d: Math.floor(diff / 864e5), h: Math.floor((diff / 36e5) % 24), m: Math.floor((diff / 6e4) % 60), s: Math.floor((diff / 1e3) % 60) };
  }, [event]);
  const write = useCallback((v) => KEYS.forEach((k) => { if (els.current[k]) els.current[k].textContent = String(Math.round(v[k])).padStart(2, '0'); }), []);

  useEffect(() => {
    if (!event) return undefined;
    write({ d: 0, h: 0, m: 0, s: 0 });
    if (prefersReducedMotion()) { write(calc()); setLive(true); return undefined; }
    let tween;
    const start = () => {
      const o = { d: 0, h: 0, m: 0, s: 0 };
      tween = gsap.to(o, { ...calc(), duration: 2.6, delay: 0.5, ease: 'power3.out', onUpdate: () => write(o), onComplete: () => setLive(true) });
    };
    if (window.ieeeIntroActive) window.addEventListener('ieee-intro-complete', start, { once: true }); else start();
    return () => { window.removeEventListener('ieee-intro-complete', start); if (tween) tween.kill(); };
  }, [event, calc, write]);

  useEffect(() => {
    if (!live || !event) return undefined;
    const id = setInterval(() => write(calc()), 1000);
    return () => clearInterval(id);
  }, [live, event, calc, write]);

  if (!event) return null;
  const [name] = event.title.split(':');
  return (
    <Link to="/events" data-cursor="Events" className={`keep-dark group block border border-white/25 bg-[#080d13]/95 px-5 py-4 text-white backdrop-blur-md transition-colors hover:border-sky ${className}`}
      style={{ clipPath: 'polygon(0 0, 100% 0, 100% calc(100% - 18px), calc(100% - 18px) 100%, 0 100%)' }}>
      <div className="mb-3 flex items-center justify-between gap-6 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-white/70">
        <span className="flex items-center gap-2"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-sky" /></span>Next up · {name}</span>
        <ArrowUR size={13} className="transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
      </div>
      <div className="flex items-end gap-1.5 sm:gap-2.5" aria-label={`${name} countdown`}>
        {KEYS.map((k, i) => (
          <React.Fragment key={k}>
            <div className="min-w-[3.1rem]">
              <div ref={(el) => { els.current[k] = el; }} className="font-display font-extrabold leading-none tabular-nums" style={{ fontSize: 'clamp(1.9rem, 2.8vw, 2.7rem)' }}>00</div>
              <div className="mt-1 font-mono text-[9px] font-normal uppercase tracking-[0.14em] text-white/55">{LABELS[k]}</div>
            </div>
            {i < 3 && <span className="mb-5 font-display text-xl font-extrabold text-sky/80">:</span>}
          </React.Fragment>
        ))}
      </div>
    </Link>
  );
}
