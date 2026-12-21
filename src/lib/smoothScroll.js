import Lenis from 'lenis';
import { gsap, ScrollTrigger } from './gsap';
import { prefersReducedMotion } from './motion';

let lenisInstance = null;
let tickerCallback = null;

export const initSmoothScroll = () => {
  if (typeof window === 'undefined') return null;
  if (prefersReducedMotion()) return null; // Fallback to native scroll entirely

  if (lenisInstance) return lenisInstance;

  lenisInstance = new Lenis({
    autoRaf: false,
    lerp: 0.075,
    smoothWheel: true,
    wheelMultiplier: 1,
    syncTouch: false, // Preserve native touch momentum on mobile/tablets
    orientation: 'vertical',
    gestureOrientation: 'vertical',
  });

  // Sync GSAP ScrollTrigger with Lenis on every interpolated frame
  lenisInstance.on('scroll', ScrollTrigger.update);

  // Drive Lenis via GSAP's central ticker (prevents duplicate rAF loops)
  tickerCallback = (time) => {
    if (lenisInstance) {
      lenisInstance.raf(time * 1000);
    }
  };
  gsap.ticker.add(tickerCallback);
  gsap.ticker.lagSmoothing(0);

  return lenisInstance;
};

export const getLenis = () => lenisInstance;

export const destroySmoothScroll = () => {
  if (tickerCallback) {
    gsap.ticker.remove(tickerCallback);
    tickerCallback = null;
  }
  if (lenisInstance) {
    lenisInstance.destroy();
    lenisInstance = null;
  }
};
