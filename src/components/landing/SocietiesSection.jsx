import React, { useRef } from 'react';
import { gsap, useGSAP } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/motion';
import { SOCIETIES } from '../../data/societies';

export default function SocietiesSection() {
  const containerRef = useRef(null);

  useGSAP(() => {
    if (prefersReducedMotion()) return;

    gsap.from(containerRef.current, {
      y: 30,
      opacity: 0,
      duration: 1,
      ease: 'power3.out',
      scrollTrigger: {
        trigger: containerRef.current,
        start: 'top 85%',
        once: true,
      },
    });
  }, { scope: containerRef });

  return (
    <section
      ref={containerRef}
      id="societies"
      className="relative border-t border-slate-200 bg-[#f7f6f3] py-16 text-slate-900 dark:border-ieee-border dark:bg-ink dark:text-white md:py-24 overflow-hidden"
    >
      <style>{`
        @keyframes society-marquee {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        .animate-society-marquee {
          animation: society-marquee 40s linear infinite;
        }
        .animate-society-marquee:hover {
          animation-play-state: paused;
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-society-marquee {
            animation: none;
            flex-wrap: wrap;
            justify-content: center;
          }
        }
      `}</style>

      <div className="section-container flex flex-col items-center text-center mb-12 md:mb-16">
        <span className="text-xs font-mono uppercase tracking-[0.14em] text-ieee-blue dark:text-ieee-teal font-medium mb-2">
          Our Chapters
        </span>
        <h2 className="section-title mb-3">Societies &amp; Affinity Groups</h2>
        <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-xl">
          Explore our specialized technical chapters and affinity groups dedicated to advancing specific fields of engineering and technology.
        </p>
      </div>

      {/* Marquee Container */}
      <div className="relative w-full overflow-hidden flex select-none">
        {/* Gradient Masks for smooth fading edges */}
        <div className="absolute left-0 top-0 bottom-0 w-16 md:w-32 bg-gradient-to-r from-[#f7f6f3] dark:from-[#06090c] to-transparent z-10 pointer-events-none" />
        <div className="absolute right-0 top-0 bottom-0 w-16 md:w-32 bg-gradient-to-l from-[#f7f6f3] dark:from-[#06090c] to-transparent z-10 pointer-events-none" />

        <div className="flex animate-society-marquee min-w-max gap-8 md:gap-12 px-4 md:px-6">
          {[...SOCIETIES, ...SOCIETIES].map((soc, index) => (
            <a
              key={`${soc.id}-${index}`}
              href={soc.url}
              target="_blank"
              rel="noopener noreferrer"
              data-cursor="Visit"
              className={`relative group flex-shrink-0 flex items-center justify-center p-6 w-40 h-40 md:w-48 md:h-48 rounded-[16px] border border-slate-200 dark:border-ieee-border hover:border-ieee-blue dark:hover:border-ieee-teal transition-all duration-300 shadow-sm hover:shadow-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ieee-blue ${
                soc.dark ? 'keep-dark bg-[#0d1830] dark:bg-[#0a0d14]' : 'bg-white dark:bg-[#0a0d14]'
              }`}
            >
              <img
                src={soc.logo}
                alt={soc.name}
                title={soc.name}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-contain filter dark:brightness-110 transition-transform duration-300 group-hover:scale-105"
              />
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
