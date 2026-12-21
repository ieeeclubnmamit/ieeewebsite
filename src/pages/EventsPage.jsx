import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';
import { EVENTS_DATA } from '../data/events.js';
import { getLenis } from '../lib/smoothScroll';
import { prefersReducedMotion } from '../lib/motion';
import Ticker from '../components/ds/Ticker';
import WireCanvas from '../components/ds/WireCanvas';
import Rise from '../components/ds/Rise';
import { BlueCut } from '../components/ds/Primitives';
import EventsHero from '../components/events/EventsHero';
import EventFilters from '../components/events/EventFilters';
import EventFilterDock from '../components/events/EventFilterDock';
import { EventCard, FeaturedUpcoming, FlagshipRow, ArchiveCard, SectionHead } from '../components/events/EventParts';

const EventModal = lazy(() => import('../components/EventModal'));

const CATEGORIES = ['All', 'Workshops', 'Hackathons', 'Flagship', 'Competitions'];
const TICKER = ['Workshops', 'Hackathons', 'Flagship', 'Competitions', 'Talks'];

export default function EventsPage() {
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedYear, setSelectedYear] = useState('All');
  const filterBarRef = useRef(null);
  const [dockVisible, setDockVisible] = useState(false);
  const isReduced = prefersReducedMotion();

  const scrollToEvents = () => {
    const el = filterBarRef.current;
    if (!el) return;
    const navOffset = 76;
    const lenis = getLenis();
    if (lenis && !isReduced) {
      lenis.scrollTo(el, { offset: -navOffset, duration: 1.3, easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), lock: false });
    } else {
      const top = el.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: Math.max(0, top - navOffset), behavior: isReduced ? 'auto' : 'smooth' });
    }
  };

  // the floating Filters button shows once the inline bar has scrolled up out of view
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const el = filterBarRef.current;
      if (el) setDockVisible(el.getBoundingClientRect().bottom < 0);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(check); };
    check();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (raf) cancelAnimationFrame(raf); };
  }, []);

  const handleYearChange = (year) => {
    setSelectedYear(year);
    requestAnimationFrame(scrollToEvents);
  };

  const allEvents = useMemo(() => EVENTS_DATA.map((e) => ({ ...e, parsedDate: new Date(e.date), year: String(new Date(e.date).getFullYear()) })), []);

  const availableYears = useMemo(() => {
    const years = new Set(allEvents.map((e) => e.year).filter((y) => y && y !== 'NaN'));
    return ['All', ...Array.from(years).sort((a, b) => Number(b) - Number(a))];
  }, [allEvents]);

  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const nextUpcomingEvent = useMemo(
    () => allEvents.filter((e) => e.parsedDate >= today).sort((a, b) => a.parsedDate - b.parsedDate)[0],
    [allEvents, today]
  );

  const { filtered, yearFilteredEvents, upcomingEvents, pastEvents, flagshipEvents } = useMemo(() => {
    const matches = (event) => {
      const catMatch =
        selectedCategory === 'All' ||
        (event.category && event.category.toLowerCase().replace(/s$/, '') === selectedCategory.toLowerCase().replace(/s$/, '')) ||
        (selectedCategory === 'Flagship' && event.isFlagship);
      const yearMatch = selectedYear === 'All' || event.year === selectedYear;
      return catMatch && yearMatch;
    };

    const nextFiltered = allEvents.filter(matches);
    return {
      filtered: nextFiltered,
      yearFilteredEvents: [...nextFiltered].sort((a, b) => b.parsedDate - a.parsedDate),
      upcomingEvents: nextFiltered.filter((e) => e.parsedDate >= today).sort((a, b) => a.parsedDate - b.parsedDate),
      pastEvents: nextFiltered.filter((e) => e.parsedDate < today).sort((a, b) => b.parsedDate - a.parsedDate),
      flagshipEvents: allEvents.filter((e) => e.isFlagship && matches(e)),
    };
  }, [allEvents, selectedCategory, selectedYear, today]);

  const empty = (selectedYear === 'All' && !upcomingEvents.length && !flagshipEvents.length && !pastEvents.length) || (selectedYear !== 'All' && !yearFilteredEvents.length);
  const wrap = 'mx-auto max-w-[1500px] px-6 md:px-10';

  return (
    <div className="ds-surface relative overflow-x-clip bg-ink text-white">
      <EventsHero nextEvent={nextUpcomingEvent} onOpen={setSelectedEvent} onExplore={scrollToEvents} />

      <div className="relative z-20 pb-14 pt-4 md:pb-20"><Ticker words={TICKER} /></div>

      <EventFilters
        barRef={filterBarRef}
        categories={CATEGORIES}
        years={availableYears}
        category={selectedCategory}
        year={selectedYear}
        onCategory={setSelectedCategory}
        onYear={handleYearChange}
        total={filtered.length}
      />

      <EventFilterDock
        visible={dockVisible}
        categories={CATEGORIES}
        years={availableYears}
        category={selectedCategory}
        year={selectedYear}
        onCategory={setSelectedCategory}
        onYear={setSelectedYear}
        total={filtered.length}
        onApply={scrollToEvents}
      />

      <div className="min-h-[60vh]">
        {selectedYear !== 'All' ? (
          yearFilteredEvents.length > 0 && (
            <section key={`${selectedYear}-${selectedCategory}`} className={`${wrap} py-20 md:py-28`}>
              <SectionHead index="01" label={`${selectedCategory === 'All' ? 'Timeline' : selectedCategory} · ${selectedYear}`} title={`${selectedYear} events`} count={yearFilteredEvents.length} />
              <div className="grid grid-cols-1 gap-x-10 gap-y-14 md:grid-cols-2 lg:grid-cols-3">
                {yearFilteredEvents.map((ev, i) => <EventCard key={ev.id} event={ev} index={i} onOpen={setSelectedEvent} />)}
              </div>
            </section>
          )
        ) : (
          <>
            {upcomingEvents.length > 0 && (
              <section key={`up-${selectedCategory}`} className={`${wrap} py-20 md:py-28`}>
                <SectionHead index="01" label="Happening soon" title="Upcoming" count={upcomingEvents.length} />
                <FeaturedUpcoming event={upcomingEvents[0]} onOpen={setSelectedEvent} />
                {upcomingEvents.length > 1 && (
                  <div className="mt-16 grid grid-cols-1 gap-x-10 gap-y-14 md:grid-cols-2 lg:grid-cols-3">
                    {upcomingEvents.slice(1).map((ev, i) => <EventCard key={ev.id} event={ev} index={i} onOpen={setSelectedEvent} />)}
                  </div>
                )}
              </section>
            )}

            {flagshipEvents.length > 0 && (
              <section key={`fl-${selectedCategory}`} className="relative border-t border-white/10">
                <div className={`${wrap} py-24 md:py-32`}>
                  <SectionHead index="02" label="Signature experiences" title="Flagship" count={flagshipEvents.length} />
                  <div className="flex flex-col gap-28 md:gap-36">
                    {flagshipEvents.map((ev, i) => <FlagshipRow key={ev.id} event={ev} index={i} onOpen={setSelectedEvent} />)}
                  </div>
                </div>
              </section>
            )}

            {pastEvents.length > 0 && (
              <section key={`pa-${selectedCategory}`} className="relative border-t border-white/10">
                <div className={`${wrap} py-24 md:py-32`}>
                  <SectionHead index="03" label="Past events" title="Archive" count={pastEvents.length} />
                  <div className="grid grid-cols-2 gap-x-6 gap-y-12 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {pastEvents.map((ev, i) => <ArchiveCard key={ev.id} event={ev} index={i} onOpen={setSelectedEvent} />)}
                  </div>
                </div>
              </section>
            )}
          </>
        )}

        {empty && (
          <Rise className={`${wrap} flex flex-col items-center py-32 text-center`}>
            <div className="mb-8 grid h-24 w-24 place-items-center border border-white/25 text-sky"><Calendar size={38} strokeWidth={1.2} /></div>
            <h3 className="display mb-4 text-4xl text-white">No events found</h3>
            <p className="mb-8 max-w-md text-sm leading-relaxed text-white/70">
              {selectedYear !== 'All'
                ? `There are no ${selectedCategory === 'All' ? 'events' : selectedCategory === 'Flagship' ? 'flagship events' : selectedCategory.toLowerCase()} for ${selectedYear}.`
                : 'Adjust your category or year filters to see more results.'}
            </p>
            <button type="button" onClick={() => { setSelectedCategory('All'); setSelectedYear('All'); }} className="btn-outline">Clear filters</button>
          </Rise>
        )}
      </div>

      {/* closing terrain */}
      <div aria-hidden="true" className="pointer-events-none relative h-[240px] md:h-[300px]">
        <WireCanvas shape="mountain" tint="blue" scale={0.6} offset={[0, 0.18]} fade />
        <BlueCut className="bottom-0 right-0 h-[110px] w-[40%]" clip="polygon(20% 100%, 100% 0, 100% 100%)" />
      </div>

      {selectedEvent && (
        <Suspense fallback={null}>
          <EventModal event={selectedEvent} onClose={() => setSelectedEvent(null)} />
        </Suspense>
      )}
    </div>
  );
}
