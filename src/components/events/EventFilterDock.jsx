import React, { useEffect, useRef, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { Chip } from './EventFilters';
import { ArrowUR } from '../ds/Primitives';

/**
 * Floating "FILTERS" button that appears once the inline filter bar scrolls away, so filters
 * are reachable from anywhere on the page. Opens a slide-in panel.
 */
export default function EventFilterDock({ visible, categories, years, category, year, onCategory, onYear, total, onApply }) {
  const [open, setOpen] = useState(false);
  const pillRef = useRef(null);
  const panelRef = useRef(null);
  const active = (category !== 'All' ? 1 : 0) + (year !== 'All' ? 1 : 0);

  const close = () => { setOpen(false); pillRef.current?.focus(); };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.querySelector('button')?.focus();
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prevOverflow; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <button
        ref={pillRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-cursor="Filter"
        className={`keep-dark fixed right-5 z-[70] flex items-center gap-3 border border-white/30 bg-[#080d13]/90 px-5 py-3 text-white backdrop-blur-xl transition-all duration-500 hover:border-sky md:right-8 ${visible && !open ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-3 opacity-0'}`}
        style={{ top: 'calc(var(--nav-h, 76px) + 16px)' }}
      >
        <SlidersHorizontal size={16} className="text-sky" />
        <span className="font-sans text-[12px] font-semibold uppercase tracking-[0.08em]">Filters</span>
        {active > 0 && <span className="grid h-5 min-w-5 place-items-center bg-electric px-1.5 text-[10px] font-semibold">{active}</span>}
      </button>

      <div className={`fixed inset-0 z-[90] ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
        <div onClick={close} className={`absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-500 ${open ? 'opacity-100' : 'opacity-0'}`} />
        <aside
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label="Filter events"
          className={`keep-dark absolute right-0 top-0 flex h-full w-[min(460px,94vw)] flex-col border-l border-white/20 bg-[#080d13] text-white transition-transform duration-[650ms] ease-[cubic-bezier(.77,0,.18,1)] ${open ? 'translate-x-0' : 'translate-x-full'}`}
          style={{ clipPath: 'polygon(6% 0, 100% 0, 100% 100%, 0 100%)' }}
        >
          <div className="flex items-center justify-between px-9 pb-6 pt-8 sm:px-12">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-sky">[&nbsp;Filter events&nbsp;]</span>
            <button type="button" onClick={close} aria-label="Close filters" className="grid h-10 w-10 place-items-center border border-white/30 transition-colors hover:border-sky hover:text-sky"><X size={18} /></button>
          </div>

          <div className="flex-1 space-y-10 overflow-y-auto px-9 pb-6 sm:px-12">
            <fieldset>
              <legend className="mb-4 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-white/55">Category</legend>
              <div className="flex flex-wrap gap-2.5">{categories.map((c) => <Chip key={c} label={c} active={c === category} onClick={() => onCategory(c)} />)}</div>
            </fieldset>
            <fieldset>
              <legend className="mb-4 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-white/55">Year</legend>
              <div className="flex flex-wrap gap-2.5">{years.map((y) => <Chip key={y} label={y} active={y === year} onClick={() => onYear(y)} />)}</div>
            </fieldset>
            <div className="border-t border-white/15 pt-8">
              <div className="font-display font-extrabold leading-none text-white" style={{ fontSize: '4.5rem' }}>{String(total).padStart(2, '0')}</div>
              <div className="mt-1 font-mono text-[11px] font-normal uppercase tracking-[0.14em] text-white/60">{total === 1 ? 'event matches' : 'events match'}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-white/15 px-9 py-6 sm:px-12">
            <button type="button" onClick={() => { setOpen(false); onApply?.(); }} className="btn-primary">Show results <ArrowUR /></button>
            <button type="button" disabled={active === 0} onClick={() => { onCategory('All'); onYear('All'); }} className="btn-outline !border-white/50 !text-white disabled:opacity-40">Reset</button>
          </div>
        </aside>
      </div>
    </>
  );
}
