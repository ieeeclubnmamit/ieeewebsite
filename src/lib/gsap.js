import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, useGSAP);
gsap.config({ nullTargetWarn: false });
ScrollTrigger.config({ ignoreMobileResize: true });

let resizeTimer;
let orientationTimer;
if (typeof window !== 'undefined') {
  let lastWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    const nextWidth = window.innerWidth;
    if (nextWidth === lastWidth) return;
    lastWidth = nextWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      ScrollTrigger.refresh();
    }, 250);
  }, { passive: true });

  window.addEventListener('orientationchange', () => {
    clearTimeout(orientationTimer);
    orientationTimer = setTimeout(() => {
      lastWidth = window.innerWidth;
      ScrollTrigger.refresh();
    }, 320);
  }, { passive: true });
}

if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => ScrollTrigger.refresh());
}

export { gsap, ScrollTrigger, useGSAP };
