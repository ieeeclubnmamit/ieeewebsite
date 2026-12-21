import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Clock, MapPin } from 'lucide-react';
import { gsap, useGSAP } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/motion';
import { ArrowUR, SectionTitle } from '../ds/Primitives';
import Rise from '../ds/Rise';
import { formatEventDate, isUpcomingNow, posterOf, venueOf } from './eventUtils';

/* notched corner (HUD style) — the poster itself is never cropped by these */
const notch = (px) => `polygon(0 0, 100% 0, 100% calc(100% - ${px}px), calc(100% - ${px}px) 100%, 0 100%)`;
export const NOTCH_XS = notch(18);
export const NOTCH_SM = notch(26);
export const NOTCH_LG = notch(40);

/* ───────── poster panel (blue gradient + label fallback when missing or failed) ───────── */
export function Poster({ event, big = false, forceFallback = false }) {
  const src = forceFallback ? null : posterOf(event);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const showImage = Boolean(src) && !failed;
  const altText = `${event.title || event.category || 'Event'} poster`;

  return (
    <div className="keep-dark relative h-full w-full overflow-hidden bg-gradient-to-br from-[#06306b] via-[#0070ff] to-[#00b0f7]">
      {showImage ? (
        <img
          src={src}
          alt={altText}
          loading="lazy"
          decoding="async"
          draggable="false"
          onError={() => setFailed(true)}
          className="relative z-10 block h-full w-full object-contain"
        />
      ) : (
        <>
          <div className="absolute inset-0 opacity-30" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)', backgroundSize: '28px 28px' }} />
          <span className="absolute left-[9%] top-[8%] font-mono text-[11px] font-bold tracking-[0.2em] text-white/85">[&nbsp;{new Date(event.date).getFullYear()}&nbsp;]</span>
          <span className={`display absolute bottom-[9%] left-[9%] leading-[0.9] text-white ${big ? 'text-[2.2rem] sm:text-[3.2rem]' : 'text-[1.5rem] sm:text-[1.9rem]'}`}>{(event.category || 'Event').toUpperCase()}</span>
        </>
      )}
    </div>
  );
}

/* poster shown whole (contain) over a soft blurred copy of itself — fixed ratio, for grids */
function PosterFill({ event, ratio = '4 / 5', gray = false }) {
  const src = posterOf(event);
  const hasExplicitPoster = !event.image && Boolean(event.poster);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (hasExplicitPoster) {
    return (
      <div className="relative overflow-hidden" style={{ aspectRatio: ratio }}>
        <Poster event={event} />
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden bg-ink-3" style={{ aspectRatio: ratio }}>
      {src && !failed ? (
        <>
          <img src={src} alt="" aria-hidden="true" loading="lazy" decoding="async" draggable="false" className={`absolute inset-0 h-full w-full scale-125 object-cover opacity-45 blur-xl ${gray ? 'grayscale' : ''}`} />
          <img src={src} alt={event.title} loading="lazy" decoding="async" draggable="false" onError={() => setFailed(true)} className={`relative z-10 h-full w-full object-contain ${gray ? 'grayscale transition-[filter] duration-700 group-hover:grayscale-0' : ''}`} />
        </>
      ) : <Poster event={event} forceFallback />}
    </div>
  );
}

/* poster at its natural proportions, in a notched frame with an offset blue shard behind it */
function PosterNatural({ event, flip = false, priority = false, className = '' }) {
  const src = posterOf(event);
  const hasExplicitPoster = !event.image && Boolean(event.poster);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div className={`relative mx-auto w-full max-w-[460px] ${className}`}>
      <div aria-hidden="true" className="fl-shard skew-frame absolute h-full w-full bg-gradient-to-br from-sky to-[#0058ff]" style={{ top: '1.5rem', [flip ? 'right' : 'left']: '-1.7rem' }} />
      <div className="hud-card relative border border-white/30 bg-ink-3" style={{ clipPath: NOTCH_LG }}>
        <div className="fl-poster">
          {src && !hasExplicitPoster && !failed
            ? <img src={src} alt={event.title} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} decoding="async" draggable="false" onError={() => setFailed(true)} className="block h-auto max-h-[78vh] w-full object-contain" />
            : <div className="aspect-[4/5]"><Poster event={event} big forceFallback={failed} /></div>}
        </div>
      </div>
    </div>
  );
}

/* ───────── section heading ───────── */
export function SectionHead({ index, label, title, count }) {
  return (
    <div className="mb-12 flex flex-col gap-6 sm:mb-16 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <div className="mb-5 flex items-center gap-4 font-mono text-[11px] font-normal uppercase tracking-[0.16em] text-white/60">
          <span className="text-sky">{index}</span><span className="h-px w-12 bg-white/25" />{label}
        </div>
        <SectionTitle size="clamp(3.4rem, 8vw, 7rem)">{title}</SectionTitle>
      </div>
      {count != null && <span className="font-mono text-xs font-normal tracking-[0.16em] text-white/60">{String(count).padStart(2, '0')}&nbsp;{count === 1 ? 'EVENT' : 'EVENTS'}</span>}
    </div>
  );
}

const useAction = (event, onOpen) => {
  const navigate = useNavigate();
  const [comingSoonShown, setComingSoonShown] = useState(false);
  const upcoming = isUpcomingNow(event);
  const isComingSoon = Boolean(event?.registrationComingSoon);
  return {
    upcoming,
    isComingSoon,
    comingSoonShown,
    run: (e) => {
      e.stopPropagation();
      if (isComingSoon) {
        setComingSoonShown(true);
        return;
      }
      if (upcoming) navigate(`/events/${event.id}/register`);
      else onOpen(event);
    },
  };
};

const Meta = ({ icon: Icon, children }) => (
  <span className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.06em] text-white/70"><Icon size={13} className="text-sky" />{children}</span>
);

/* ───────── standard card ───────── */
export function EventCard({ event, onOpen, index = 0 }) {
  const d = formatEventDate(event.date);
  const { upcoming, comingSoonShown, run } = useAction(event, onOpen);
  return (
    <Rise delay={(index % 3) * 90}>
      <article
        onClick={() => onOpen(event)}
        onKeyDown={(e) => { if (e.key === 'Enter') onOpen(event); }}
        tabIndex={0}
        data-cursor="View"
        className="group relative cursor-pointer outline-offset-8"
      >
        <div className="hud-card relative border border-white/25 bg-gradient-to-br from-white/[0.07] to-white/[0.02] transition-all duration-500 group-hover:-translate-y-2 group-hover:border-electric group-focus-visible:border-electric" style={{ clipPath: NOTCH_SM }}>
          <div className="relative">
            <PosterFill event={event} ratio="4 / 4.7" />
            <div aria-hidden="true" className="skew-frame absolute left-5 top-5 z-20 bg-electric px-4 py-1.5 shadow-lg shadow-black/30">
              <div className="unskew text-center leading-none text-white">
                <div className="font-mono text-[10px] font-medium tracking-[0.14em]">{d.month}</div>
                <div className="font-display mt-0.5 text-[1.65rem] font-extrabold leading-none">{d.day}</div>
              </div>
            </div>
          </div>
          <div className="p-6 pb-8">
            <div className="mb-3 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-sky">[&nbsp;{event.category}&nbsp;]&nbsp;<span className="text-white/50">{d.year}</span></div>
            <h3 className="mb-3 line-clamp-2 text-xl font-bold leading-snug text-white">{event.title}</h3>
            <p className="mb-6 line-clamp-2 text-[13px] leading-relaxed text-white/65">{event.description || event.shortDescription}</p>
            <div className="flex items-center justify-between gap-3 border-t border-white/15 pt-4">
              <Meta icon={Clock}>{event.time || 'TBA'}</Meta>
              <button type="button" onClick={run} className={`inline-flex items-center gap-2 border-b pb-1 font-sans text-[11px] font-semibold uppercase tracking-[0.08em] transition-all hover:gap-3 ${comingSoonShown ? 'border-sky text-sky' : 'border-electric text-white hover:text-sky'}`}>
                {upcoming ? (comingSoonShown ? 'Coming Soon' : 'Register') : 'Details'}{!comingSoonShown && <ArrowUR />}
              </button>
            </div>
          </div>
        </div>
      </article>
    </Rise>
  );
}

/* ───────── big first-upcoming layout ───────── */
export function FeaturedUpcoming({ event, onOpen }) {
  const d = formatEventDate(event.date);
  const { upcoming, comingSoonShown, run } = useAction(event, onOpen);
  return (
    <Rise>
      <article className="relative grid items-center gap-12 border border-white/20 bg-gradient-to-br from-white/[0.06] to-transparent p-6 sm:p-10 md:grid-cols-[0.9fr_1.1fr] md:gap-16 hud-card">
        <PosterNatural event={event} priority className="md:ml-6" />
        <div>
          <div className="mb-5 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-sky">[&nbsp;Next up · {event.category}&nbsp;]</div>
          <h3 className="display mb-6 text-white" style={{ fontSize: 'clamp(2.2rem, 4.6vw, 4rem)' }}>{event.title}</h3>
          <p className="mb-8 line-clamp-5 max-w-xl text-[15px] leading-relaxed text-white/75">{event.description}</p>
          <div className="mb-9 flex flex-wrap gap-x-7 gap-y-3"><Meta icon={Calendar}>{d.displayDate}</Meta><Meta icon={Clock}>{event.time || 'TBA'}</Meta><Meta icon={MapPin}>{venueOf(event)}</Meta></div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={run} className="btn-primary">{upcoming ? (comingSoonShown ? 'Coming Soon' : 'Register now') : 'View details'} {!comingSoonShown && <ArrowUR />}</button>
            <button type="button" onClick={() => onOpen(event)} className="btn-outline">Details</button>
          </div>
          {comingSoonShown && (
            <div role="status" className="mt-4 inline-block border border-sky/40 bg-sky/10 px-4 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-sky">
              Coming Soon — Registrations open shortly
            </div>
          )}
        </div>
      </article>
    </Rise>
  );
}

/* ───────── flagship row (alternating) ───────── */
export function FlagshipRow({ event, index, onOpen }) {
  const root = useRef(null);
  const d = formatEventDate(event.date);
  const { upcoming, comingSoonShown, run } = useAction(event, onOpen);
  const flip = index % 2 === 1;

  useGSAP(() => {
    if (prefersReducedMotion()) return;
    const trigger = { trigger: root.current, start: 'top 72%', once: true };
    gsap.fromTo('.fl-poster', { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 1.5, ease: 'expo.out', scrollTrigger: trigger });
    gsap.fromTo('.fl-shard', { xPercent: flip ? 30 : -30, opacity: 0 }, { xPercent: 0, opacity: 0.95, duration: 1.4, ease: 'expo.out', scrollTrigger: trigger });
    gsap.fromTo('.fl-copy > *', { y: 36, opacity: 0 }, { y: 0, opacity: 1, duration: 1, stagger: 0.09, delay: 0.25, ease: 'power3.out', scrollTrigger: trigger });
  }, { scope: root });

  return (
    <article ref={root} className="relative grid items-center gap-12 md:grid-cols-2 md:gap-20">
      <span aria-hidden="true" className="ghost-num pointer-events-none absolute -top-10 select-none font-display text-[9.5rem] font-extrabold leading-none text-white/[0.06] md:-top-16 md:text-[13.5rem]" style={flip ? { left: 0 } : { right: 0 }}>{String(index + 1).padStart(2, '0')}</span>
      <PosterNatural event={event} flip={flip} className={flip ? 'md:order-2' : ''} />
      <div className={`fl-copy relative ${flip ? 'md:order-1' : ''}`}>
        <div className="mb-5 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-sky">[&nbsp;Flagship {String(index + 1).padStart(2, '0')}&nbsp;·&nbsp;{d.year}&nbsp;]</div>
        <h3 className="display mb-6 text-white" style={{ fontSize: 'clamp(1.9rem, 3.5vw, 3.1rem)' }}>{event.title}</h3>
        <p className="mb-8 line-clamp-5 max-w-xl text-[15px] leading-relaxed text-white/75">{event.description}</p>
        <div className="mb-9 flex flex-wrap gap-x-7 gap-y-3"><Meta icon={Calendar}>{d.displayDate}</Meta><Meta icon={MapPin}>{venueOf(event)}</Meta></div>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={run} className="btn-primary">{upcoming ? (comingSoonShown ? 'Coming Soon' : 'Register now') : 'View details'} {!comingSoonShown && <ArrowUR />}</button>
          {upcoming && <button type="button" onClick={() => onOpen(event)} className="btn-outline">Details</button>}
        </div>
        {comingSoonShown && (
          <div role="status" className="mt-4 inline-block border border-sky/40 bg-sky/10 px-4 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-sky">
            Coming Soon — Registrations open shortly
          </div>
        )}
      </div>
    </article>
  );
}

/* ───────── archive tile ───────── */
export function ArchiveCard({ event, onOpen, index = 0 }) {
  const d = formatEventDate(event.date);
  return (
    <Rise delay={(index % 5) * 70} y={28}>
      <button type="button" onClick={() => onOpen(event)} data-cursor="View" className="group block w-full text-left">
        <div className="relative border border-white/20 transition-all duration-500 group-hover:-translate-y-2 group-hover:border-electric" style={{ clipPath: NOTCH_XS }}>
          <PosterFill event={event} ratio="3 / 4" gray />
        </div>
        <div className="mt-4">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-sky">{d.month}&nbsp;{d.year}&nbsp;·&nbsp;{event.category}</div>
          <div className="mt-1.5 line-clamp-2 text-sm font-semibold leading-snug text-white transition-colors group-hover:text-sky">{event.title}</div>
        </div>
      </button>
    </Rise>
  );
}
