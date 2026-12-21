import React, { useRef } from 'react';
import { Link } from 'react-router-dom';
import { gsap, useGSAP } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/motion';

export const ArrowUR = ({ size = 14, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 14 14" fill="none" className={className} aria-hidden="true">
    <path d="M3 11L11 3M11 3H4.5M11 3V9.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
  </svg>
);

/** [ BRACKETED MONO LABEL ] */
export const MonoLabel = ({ children, className = '' }) => (
  <span className={`font-mono text-[11px] font-medium uppercase tracking-[0.14em] ${className}`}>[&nbsp;{children}&nbsp;]</span>
);

/** thin crosshair mark (+) */
export const Crosshair = ({ className = '', size = 44 }) => (
  <svg width={size} height={size} viewBox="0 0 44 44" className={`pointer-events-none ${className}`} aria-hidden="true">
    <path d="M22 0V44M0 22H44" stroke="currentColor" strokeWidth="1" opacity="0.55" />
  </svg>
);

/** L-shaped corner bracket */
export const Corner = ({ pos = 'tr', className = '', size = 22 }) => {
  const r = { tr: 'top-0 right-0 border-t border-r', tl: 'top-0 left-0 border-t border-l', br: 'bottom-0 right-0 border-b border-r', bl: 'bottom-0 left-0 border-b border-l' }[pos];
  return <span aria-hidden="true" className={`pointer-events-none absolute ${r} ${className}`} style={{ width: size, height: size }} />;
};

export const Sparkle = ({ className = '', size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M12 0C12.8 7.5 16.5 11.2 24 12C16.5 12.8 12.8 16.5 12 24C11.2 16.5 7.5 12.8 0 12C7.5 11.2 11.2 7.5 12 0Z" fill="currentColor" />
  </svg>
);

/** Blue geometric shard (diagonal cut) with subtle grain */
export const BlueCut = ({ className = '', clip, style }) => (
  <div aria-hidden="true" className={`grain pointer-events-none absolute bg-gradient-to-br from-[#00b0f7] via-[#0090ff] to-[#0058d6] ${className}`} style={{ clipPath: clip, ...style }} />
);

/** Underlined action link:  EXPLORE EVENTS ↗ */
export function ArrowLink({ to, href, children, className = '', onDark = true }) {
  const cls = `group inline-flex items-center gap-2 border-b border-electric pb-2 font-sans text-[12px] font-semibold uppercase tracking-[0.08em] ${onDark ? 'text-white' : 'text-ink'} transition-[padding,color] duration-300 hover:pr-3 hover:text-sky ${className}`;
  const inner = (<>{children}<ArrowUR className="transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" /></>);
  return href ? <a href={href} className={cls}>{inner}</a> : <Link to={to} className={cls}>{inner}</Link>;
}

/**
 * Editorial section title: small upright lead word over a bold Archivo display title.
 * Each line slides up out of a mask with a subtle lift once scrolled into view.
 */
export function SectionTitle({ pre, children, accent = false, size = 'clamp(3.2rem, 8vw, 7.5rem)', className = '', dark = true }) {
  const ref = useRef(null);
  useGSAP(() => {
    if (prefersReducedMotion()) return;
    const parts = ref.current.querySelectorAll('.st-in');
    gsap.fromTo(parts,
      { yPercent: 110, rotate: 5, transformOrigin: '0% 100%' },
      { yPercent: 0, rotate: 0, duration: 1.1, stagger: 0.1, ease: 'expo.out', scrollTrigger: { trigger: ref.current, start: 'top 85%', once: true } });
  }, { scope: ref });
  const tone = dark ? 'text-white' : 'text-ink';
  return (
    <h2 ref={ref} className={`display ${tone} ${className}`} style={{ fontSize: size }}>
      {pre && (
        <span className="block overflow-hidden pb-[0.06em]">
          <span className="st-in block text-[0.52em] font-bold leading-[1.05] tracking-[0.02em]">{pre}</span>
        </span>
      )}
      <span className="block overflow-hidden pb-[0.08em] pr-[0.1em]">
        <span className={`st-in block ${accent ? 'text-sky' : ''}`}>{children}</span>
      </span>
    </h2>
  );
}
