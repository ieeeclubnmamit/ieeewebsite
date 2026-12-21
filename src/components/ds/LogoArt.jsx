import React, { useId, useRef } from 'react';
import { gsap, useGSAP } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/motion';

/**
 * Hero artwork: the IEEE logo, large and white with a layered depth shadow, floating in front of the
 * blue circle (cloud texture + rotating tick ring) with two orbiting rings. Reacts to the pointer.
 */
const MASK = {
  maskImage: 'url(/ieee-logo.svg)', WebkitMaskImage: 'url(/ieee-logo.svg)',
  maskSize: 'contain', WebkitMaskSize: 'contain', maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat',
  maskPosition: 'center', WebkitMaskPosition: 'center',
};
// the logo box, as a % of the 640×640 art (width 372, centred, aspect 61.6 : 34.68)
const LOGO_BOX = { left: '20.9%', top: '33.6%', width: '58.1%', aspectRatio: '61.6 / 34.68' };

export default function LogoArt({ className = '', parallax = true }) {
  const root = useRef(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');

  useGSAP(() => {
    if (prefersReducedMotion()) return;
    const O = { svgOrigin: '320 320', ease: 'none', repeat: -1 };
    gsap.to('.la-ticks', { rotation: 360, duration: 100, ...O });
    gsap.to('.la-orbit-a', { rotation: 360, duration: 55, ...O });
    gsap.to('.la-orbit-b', { rotation: -360, duration: 75, ...O });
    gsap.to('.la-float', { y: -12, duration: 3.6, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    gsap.fromTo('.la-logo', { opacity: 0, scale: 0.86 }, { opacity: 1, scale: 1, duration: 1.6, ease: 'expo.out', delay: 0.5 });

    if (!parallax || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    gsap.set('.la-tilt', { transformPerspective: 900 });
    const rx = gsap.quickTo('.la-tilt', 'rotationX', { duration: 0.9, ease: 'power3.out' });
    const ry = gsap.quickTo('.la-tilt', 'rotationY', { duration: 0.9, ease: 'power3.out' });
    const cx = gsap.quickTo('.la-circle', 'x', { duration: 1.4, ease: 'power3.out' });
    const cy = gsap.quickTo('.la-circle', 'y', { duration: 1.4, ease: 'power3.out' });
    const onMove = (e) => {
      const nx = e.clientX / window.innerWidth - 0.5, ny = e.clientY / window.innerHeight - 0.5;
      ry(nx * 24); rx(-ny * 18); cx(nx * -22); cy(ny * -14);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, { scope: root });

  const ticks = Array.from({ length: 108 }, (_, i) => {
    const a = (i / 108) * Math.PI * 2, long = i % 9 === 0;
    const r1 = 254, r2 = long ? 276 : 265;
    return <line key={i} x1={320 + Math.cos(a) * r1} y1={320 + Math.sin(a) * r1} x2={320 + Math.cos(a) * r2} y2={320 + Math.sin(a) * r2} stroke="currentColor" strokeOpacity={long ? 0.8 : 0.35} strokeWidth="1" />;
  });

  return (
    <div ref={root} className={`relative ${className}`}>
      <svg viewBox="0 0 640 640" className="h-full w-full overflow-visible" role="presentation" aria-hidden="true">
        <defs>
          <linearGradient id={`gCircle${uid}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#00b0f7" /><stop offset="1" stopColor="#0058ff" /></linearGradient>
          <filter id={`clouds${uid}`} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.011 0.02" numOctaves="4" seed="7" result="n" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.6 -0.55" />
          </filter>
          <clipPath id={`cCircle${uid}`}><circle cx="320" cy="320" r="232" /></clipPath>
        </defs>

        <g className="la-circle">
          <circle cx="320" cy="320" r="232" fill={`url(#gCircle${uid})`} />
          <rect x="88" y="88" width="464" height="464" filter={`url(#clouds${uid})`} clipPath={`url(#cCircle${uid})`} opacity="0.5" />
          <g className="la-ticks text-white">{ticks}</g>
        </g>

        <g className="la-orbit-a text-white">
          <ellipse cx="320" cy="320" rx="300" ry="92" transform="rotate(-24 320 320)" fill="none" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1" />
          <g transform="rotate(-24 320 320)"><circle cx="620" cy="320" r="5" fill="currentColor" /><circle cx="620" cy="320" r="11" fill="none" stroke="currentColor" strokeOpacity="0.5" /></g>
        </g>
        <g className="la-orbit-b text-white">
          <ellipse cx="320" cy="320" rx="282" ry="74" transform="rotate(38 320 320)" fill="none" stroke="currentColor" strokeOpacity="0.32" strokeWidth="1" strokeDasharray="3 6" />
          <g transform="rotate(38 320 320)"><circle cx="38" cy="320" r="4" fill="currentColor" /></g>
        </g>
        <path d="M584 118c1.2 11 6.6 16.4 17.6 17.6-11 1.2-16.4 6.6-17.6 17.6-1.2-11-6.6-16.4-17.6-17.6 11-1.2 16.4-6.6 17.6-17.6z" className="text-white" fill="currentColor" />
      </svg>

      {/* iris: starts exactly on the blue circle; the home page scroll story expands it to fill the screen */}
      <div aria-hidden="true" className="la-iris pointer-events-none absolute rounded-full bg-gradient-to-br from-[#00b0f7] to-[#0058ff]" style={{ left: '13.75%', top: '13.75%', width: '72.5%', aspectRatio: '1', opacity: 0 }} />

      {/* the logo: shadow → extrusion → white face */}
      <div className="la-logo pointer-events-none absolute" style={{ ...LOGO_BOX, opacity: 0 }}>
        <div className="la-float h-full w-full">
          <div className="la-tilt relative h-full w-full">
            <div aria-hidden="true" className="absolute inset-0 bg-[#00153a]/45 blur-[4px]" style={{ ...MASK, transform: 'translate(1.5%, 3.4%)' }} />
            <div aria-hidden="true" className="absolute inset-0 bg-[#6cbcff]" style={{ ...MASK, transform: 'translate(0.5%, 1.1%)' }} />
            <div role="img" aria-label="IEEE — Advancing Technology for Humanity" className="absolute inset-0 bg-white" style={MASK} />
          </div>
        </div>
      </div>
    </div>
  );
}
