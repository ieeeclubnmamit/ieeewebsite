import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import BgScrubWrapper from '../components/BgScrubWrapper';
import Ticker from '../components/ds/Ticker';
import LandingHero from '../components/landing/LandingHero';
import WhoWeAre from '../components/landing/WhoWeAre';
import EventsSection from '../components/landing/EventsSection';
import SocietiesSection from '../components/landing/SocietiesSection';
import FeaturedEvent from '../components/landing/FeaturedEvent';
import ImpactSection from '../components/landing/ImpactSection';
import JoinSection from '../components/landing/JoinSection';
import SectionHud from '../components/landing/SectionHud';
import { getLenis } from '../lib/smoothScroll';

// Each chapter wrapper gets id="chapter-<id>" (used by the HUD counter).
const Chapter = ({ id, children }) => <div id={`chapter-${id}`} data-chapter={id}>{children}</div>;

export default function HomePage() {
  const { hash } = useLocation();

  useEffect(() => {
    if (!hash) return;
    const targetId = hash.replace(/^#/, '');
    const timer = setTimeout(() => {
      const el = document.getElementById(targetId);
      if (!el) return;
      const lenis = getLenis();
      if (lenis) lenis.scrollTo(el, { duration: 1.4, offset: -40 });
      else el.scrollIntoView({ behavior: 'smooth' });
    }, 120);
    return () => clearTimeout(timer);
  }, [hash]);

  return (
    <BgScrubWrapper>
      {/* Dark by default; the toggle switches it to a paper-white version (see .ds-surface in index.css). */}
      <div className="ds-surface relative bg-ink text-white">
        <Chapter id="hero"><LandingHero /></Chapter>

        {/* paper section + the slanted ticker straddling its bottom edge */}
        <div className="relative">
          <Chapter id="about"><WhoWeAre /></Chapter>
          <div className="absolute inset-x-0 bottom-0 z-20 translate-y-[48%]"><Ticker /></div>
        </div>

        <Chapter id="events"><EventsSection /></Chapter>
        <Chapter id="societies"><SocietiesSection /></Chapter>
        <Chapter id="featured"><FeaturedEvent /></Chapter>
        <Chapter id="impact"><ImpactSection /></Chapter>
        <Chapter id="join"><JoinSection /></Chapter>

        <SectionHud />
      </div>
    </BgScrubWrapper>
  );
}
