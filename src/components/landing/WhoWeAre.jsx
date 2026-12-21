import React, { useRef } from 'react';
import { gsap, useGSAP } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/motion';
import WireCanvas from '../ds/WireCanvas';
import { SectionTitle, ArrowLink } from '../ds/Primitives';

/** Paper-textured light section. */
export default function WhoWeAre() {
  const root = useRef(null);

  useGSAP(() => {
    if (prefersReducedMotion()) return;
    gsap.from('.ww-fade', { y: 40, opacity: 0, duration: 1, stagger: 0.12, ease: 'power3.out', scrollTrigger: { trigger: root.current, start: 'top 60%', once: true } });
    gsap.fromTo('.ww-line', { scaleY: 0 }, { scaleY: 1, duration: 1.2, ease: 'expo.out', transformOrigin: 'top', scrollTrigger: { trigger: root.current, start: 'top 60%', once: true } });
    gsap.from('.ww-globe', { yPercent: 20, opacity: 0, duration: 1.6, ease: 'expo.out', scrollTrigger: { trigger: root.current, start: 'top 60%', once: true } });
  }, { scope: root });

  return (
    <section ref={root} className="relative text-ink">
      <div className="ww-paper paper-bg relative overflow-hidden pb-44 pt-24 md:pb-52 md:pt-32">
        <div className="relative z-10 mx-auto max-w-[1500px] px-6 md:px-10">
          <div className="ww-fade mb-8 flex items-center gap-4 font-mono text-[11px] font-medium uppercase tracking-[0.16em]">
            About the branch <span className="block h-px w-14 bg-electric" />
          </div>
          <div className="grid items-center gap-10 md:grid-cols-[auto_1fr] md:gap-16">
            <SectionTitle dark={false} size="clamp(4rem, 10.5vw, 10rem)">Who<br />we are</SectionTitle>
            <div className="flex items-center gap-8 md:gap-12">
              <span className="ww-line hidden h-44 w-px rotate-[22deg] bg-ink/70 md:block" />
              <div className="max-w-md">
                <p className="ww-fade text-[15px] leading-relaxed text-ink/85 md:text-base">
                  The IEEE Student Branch at NMAMIT is a vibrant community that brings together learners, creators and problem solvers to explore technology, share knowledge and build impact.
                </p>
                <div className="ww-fade mt-8"><ArrowLink to="/about" onDark={false}>Learn more</ArrowLink></div>
              </div>
            </div>
          </div>
        </div>
        <div className="ww-globe pointer-events-none absolute -bottom-52 -right-40 h-[620px] w-[620px] md:-bottom-60 md:-right-24"><WireCanvas shape="globe" tint="contrast" scale={0.4} spin={0.06} /></div>
      </div>
    </section>
  );
}
