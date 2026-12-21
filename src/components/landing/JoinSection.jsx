import React, { useRef } from 'react';
import { Link } from 'react-router-dom';
import { gsap, useGSAP } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/motion';
import WireCanvas from '../ds/WireCanvas';
import { BlueCut, Crosshair, Sparkle, ArrowUR } from '../ds/Primitives';
import Magnetic from '../Magnetic';

export default function JoinSection() {
  const root = useRef(null);

  useGSAP(() => {
    if (prefersReducedMotion()) return;
    const trigger = { trigger: root.current, start: 'top 80%', once: true };
    gsap.from('.jn-in', { yPercent: 115, rotate: 4, transformOrigin: '0% 100%', duration: 1.3, stagger: 0.12, ease: 'expo.out', scrollTrigger: trigger });
    gsap.from('.jn-fade', { y: 28, opacity: 0, duration: 0.9, stagger: 0.08, delay: 0.15, ease: 'power3.out', scrollTrigger: trigger });
    gsap.fromTo('.jn-orbit', { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 2.6, ease: 'power2.inOut', scrollTrigger: trigger });
    gsap.fromTo('.jn-sparkle', { opacity: 0, scale: 0 }, { opacity: 1, scale: 1, duration: 0.8, delay: 0.9, ease: 'back.out(2.4)', scrollTrigger: trigger });
    gsap.to('.jn-sparkle', { rotate: 360, duration: 9, ease: 'none', repeat: -1 });
    gsap.fromTo('.jn-mount', { yPercent: 25 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top bottom', end: 'bottom bottom', scrub: true } });
    gsap.fromTo('.jn-cut', { xPercent: 50, yPercent: -20 }, { xPercent: 0, yPercent: 0, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top bottom', end: 'center center', scrub: true } });
  }, { scope: root });

  return (
    <section ref={root} className="relative overflow-hidden border-t border-white/15 bg-ink pb-52 pt-24 text-white md:pb-64 md:pt-32">
      <BlueCut className="jn-cut right-0 top-24 hidden h-[200px] w-[22%] md:block" clip="polygon(100% 0, 100% 100%, 12% 100%)" />
      <svg aria-hidden="true" viewBox="0 0 1200 700" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full text-white">
        <path className="jn-orbit" d="M-20 560 C 80 300, 300 210, 520 205 C 700 200, 900 150, 1000 40" fill="none" stroke="currentColor" strokeOpacity="0.6" strokeWidth="1" vectorEffect="non-scaling-stroke" pathLength="1" />
      </svg>
      <Sparkle className="jn-sparkle absolute left-[43%] top-[24%] hidden text-white md:block" size={20} />

      <div className="relative z-10 mx-auto grid max-w-[1500px] items-end gap-12 px-6 md:grid-cols-[1.2fr_1fr] md:px-10">
        <h2 className="display" style={{ fontSize: 'clamp(3.6rem, 9.5vw, 9rem)' }}>
          <span className="block overflow-hidden pr-[0.2em]"><span className="jn-in block">Join</span></span>
          <span className="block overflow-hidden pr-[0.2em]"><span className="jn-in block">IEEE</span></span>
          <span className="block overflow-hidden pb-[0.06em] pr-[0.1em]"><span className="jn-in block text-sky">NMAMIT.</span></span>
        </h2>
        <div className="max-w-sm md:pb-6">
          <p className="jn-fade text-[15px] leading-relaxed text-white/85">Be part of a global community of innovators, engineers and change makers.</p>
          <div className="jn-fade relative z-20 mt-8"><Magnetic><Link to="/join" className="btn-primary shadow-[0_10px_30px_rgba(0,144,255,0.35)]">Join now <ArrowUR /></Link></Magnetic></div>
        </div>
      </div>

      <div className="jn-mount pointer-events-none absolute inset-x-0 bottom-0 h-[300px] md:h-[380px]"><WireCanvas shape="mountain" tint="blue" scale={0.64} offset={[0, 0.14]} lineWidth={1.1} fade /></div>
      <Crosshair className="absolute bottom-16 right-10 hidden text-white/70 md:block" size={60} />
    </section>
  );
}
