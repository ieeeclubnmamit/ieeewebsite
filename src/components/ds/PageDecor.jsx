import React from 'react';
import { useLocation } from 'react-router-dom';
import WireCanvas from './WireCanvas';
import { BlueCut, Crosshair, Corner } from './Primitives';

const ART = [
  ['/about', 'globe', 'white'],
  ['/events', 'torus', 'white'],
  ['/team', 'mountain', 'white'],
  ['/join', 'mountain', 'blue'],
];

/**
 * Signature backdrop for every inner page: faint grid, blue diagonal cut, crosshair,
 * corner brackets and a slowly turning wireframe (globe / torus / mountains).
 * Sits behind page content; never intercepts input.
 */
export default function PageDecor() {
  const { pathname } = useLocation();
  if (pathname === '/' || pathname === '/events') return null;
  const hit = ART.find(([p]) => pathname.startsWith(p));
  const mountain = hit && hit[1] === 'mountain';

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[820px] overflow-hidden text-white/60 dark:block" style={{ zIndex: -1 }}>
      <div className="absolute inset-0 opacity-[0.06]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.8) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.8) 1px, transparent 1px)', backgroundSize: '90px 90px', maskImage: 'linear-gradient(to bottom, #000, transparent 85%)', WebkitMaskImage: 'linear-gradient(to bottom, #000, transparent 85%)' }} />
      {hit && (
        <div className={`absolute ${mountain ? 'inset-x-0 top-[180px] h-[480px] opacity-70' : '-right-24 top-16 h-[640px] w-[640px] opacity-45'}`}>
          <WireCanvas shape={hit[1]} tint={hit[2]} scale={mountain ? 0.6 : 0.4} fade={mountain} offset={mountain ? [0, 0.1] : [0, 0]} />
        </div>
      )}
      <BlueCut className="right-0 top-[88px] h-[150px] w-[10%]" clip="polygon(100% 0, 100% 100%, 0 100%)" style={{ opacity: 0.9 }} />
      <Crosshair className="absolute right-[12%] top-[132px] hidden md:block" size={36} />
      <Corner pos="tl" className="!left-6 !top-24 hidden border-white/30 md:block" size={20} />
      <div className="absolute bottom-0 inset-x-0 h-40 bg-gradient-to-b from-transparent to-[var(--bg-primary)]" />
    </div>
  );
}
