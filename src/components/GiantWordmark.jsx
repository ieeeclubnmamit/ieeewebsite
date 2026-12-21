import React, { useEffect, useRef } from 'react';
import { gsap } from '../lib/gsap';
import { prefersReducedMotion } from '../lib/motion';

/**
 * Oversized footer wordmark. Letters rise in smoothly as the footer enters the viewport
 * and highlight in IEEE blue on hover.
 */
export default function GiantWordmark({ text = 'IEEE NMAMIT' }) {
  const ref = useRef(null);
  const chars = Array.from(text);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return undefined;

    const nodes = el.querySelectorAll('.gw-char');
    let played = false;
    gsap.set(nodes, { yPercent: 105, opacity: 0 });

    const play = () => {
      if (played) return;
      played = true;
      gsap.to(nodes, {
        yPercent: 0,
        opacity: 1,
        duration: 1.1,
        ease: 'expo.out',
        stagger: 0.04,
      });
    };

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          play();
          io.disconnect();
        }
      },
      { threshold: 0.05 }
    );
    io.observe(el);

    return () => {
      io.disconnect();
      gsap.killTweensOf(nodes);
    };
  }, []);

  return (
    <div ref={ref} aria-hidden="true" className="select-none overflow-hidden px-4 pb-2 pt-12 text-center sm:pt-16">
      <div
        className="hero-display inline-block whitespace-nowrap overflow-hidden pb-[0.08em] pr-[0.08em]"
        style={{ fontSize: 'clamp(2.6rem, 13vw, 14rem)', lineHeight: 0.94 }}
      >
        {chars.map((c, i) => (
          <span
            key={i}
            className="gw-char inline-block transition-colors duration-300 hover:!text-sky"
            style={{ color: 'rgba(0,144,255,0.2)' }}
          >
            {c === ' ' ? '\u00A0' : c}
          </span>
        ))}
      </div>
    </div>
  );
}
