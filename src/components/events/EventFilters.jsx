import React from 'react';

export function Chip({ label, active, onClick }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className="shrink-0">
      <span className={`skew-frame block border px-5 py-2 transition-colors duration-300 ${active ? 'border-electric bg-electric text-white' : 'border-white/25 text-white/75 hover:border-sky hover:text-white'}`}>
        <span className="unskew block font-sans text-[11px] font-semibold uppercase tracking-[0.08em]">{label}</span>
      </span>
    </button>
  );
}

function Group({ label, options, value, onChange, ariaLabel }) {
  return (
    <div className="flex items-center gap-4 overflow-x-auto no-scrollbar" role="group" aria-label={ariaLabel}>
      <span className="shrink-0 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-white/55">{label}</span>
      <div className="flex gap-2 pr-2">
        {options.map((opt) => <Chip key={opt} label={opt} active={opt === value} onClick={() => onChange(opt)} />)}
      </div>
    </div>
  );
}

/** Inline filter bar. Once it scrolls away, <EventFilterDock> takes over. */
export default function EventFilters({ barRef, categories, years, category, year, onCategory, onYear, total }) {
  return (
    <div ref={barRef} className="relative z-30 border-y border-white/15 bg-ink/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1500px] flex-col gap-3 px-6 py-3.5 md:px-10 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
        <Group label="Category" options={categories} value={category} onChange={onCategory} ariaLabel="Filter by category" />
        <Group label="Year" options={years} value={year} onChange={onYear} ariaLabel="Filter by year" />
        <span className="hidden shrink-0 font-mono text-[11px] font-normal tracking-[0.14em] text-white/55 xl:block">{String(total).padStart(2, '0')}&nbsp;RESULTS</span>
      </div>
    </div>
  );
}
