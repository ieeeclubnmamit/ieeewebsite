import React, { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../../lib/motion';

/** Fades/lifts its children in once when scrolled into view (re-runs naturally when it remounts, e.g. after a filter change). */
export default function Rise({ children, delay = 0, y = 40, className = '', as: Tag = 'div' }) {
  const ref = useRef(null);
  const reduce = prefersReducedMotion();
  const [seen, setSeen] = useState(reduce);

  useEffect(() => {
    if (reduce || !ref.current) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [reduce]);

  return (
    <Tag
      ref={ref}
      className={className}
      style={{
        opacity: seen ? 1 : 0,
        transform: seen ? 'none' : `translateY(${y}px)`,
        transition: reduce ? 'none' : `opacity 0.9s cubic-bezier(.16,1,.3,1) ${delay}ms, transform 0.9s cubic-bezier(.16,1,.3,1) ${delay}ms`,
      }}
    >
      {children}
    </Tag>
  );
}
