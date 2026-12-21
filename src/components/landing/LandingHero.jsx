import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { gsap, useGSAP } from '../../lib/gsap';
import { prefersReducedMotion } from '../../lib/motion';
import { getLenis } from '../../lib/smoothScroll';
import LogoArt from '../ds/LogoArt';
import WireCanvas from '../ds/WireCanvas';
import { BlueCut, Crosshair, MonoLabel, Sparkle, ArrowUR } from '../ds/Primitives';
import Magnetic from '../Magnetic';
import RollingCountdown from './RollingCountdown';

const LINES = ['Engineering', 'Ideas.', 'Creating'];

// Four core pillars showcased across the NITTE campus hero story
const BEATS = [
  { word: 'Innovate', cap: 'Hands-on workshops, labs and research mentorship that turn ideas into papers.' },
  { word: 'Build', cap: '36-hour national hackathons and student-led projects with real stakes.' },
  { word: 'Connect', cap: 'A worldwide network of technical chapters and affinity groups.' },
  { word: 'Lead', cap: 'The student engineers who run IEEE NMAMIT — and the next ones.' },
];

// Normalized ScrollTrigger progress targets aligning with each slide's full hold window
const BEAT_SCROLL_TARGETS = [0.39, 0.56, 0.72, 0.89];
const MOBILE_BEAT_TARGETS = [0.31, 0.51, 0.71, 0.92];

// Isolate periodic coordinate ticks so parent hero + heavy children never re-render every 2.4s
const LiveCoordinates = React.memo(function LiveCoordinates() {
  const [coords, setCoords] = useState({ lat: '13.1831', lon: '74.9347' });

  useEffect(() => {
    if (prefersReducedMotion()) return undefined;
    const id = setInterval(() => {
      const j = () => String(Math.floor(Math.random() * 90) + 10);
      setCoords({ lat: `13.18${j()}`, lon: `74.93${j()}` });
    }, 2400);
    return () => clearInterval(id);
  }, []);

  return (
    <>
      <div className="tabular-nums">{coords.lat}° N</div>
      <div className="tabular-nums">{coords.lon}° E</div>
    </>
  );
});

/**
 * Full-screen NITTE campus sketch layer with bright upper framing (preserving
 * the NITTE crest & NMAMIT facade) and cinematic dark-navy lower/edge gradient depth.
 */
function CampusBackdrop({ photoClassName = '', bgPositionClass = 'bg-[position:center_16%]' }) {
  return (
    <div aria-hidden="true" className="keep-dark pointer-events-none absolute inset-0 overflow-hidden bg-[#050912]">
      <div
        className={`lh-campus-photo absolute inset-0 bg-cover bg-no-repeat will-change-transform ${bgPositionClass} ${photoClassName}`}
        style={{
          backgroundImage: "url('/images/nitte-campus.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Cinematic navy-black depth: keeps top campus facade & NITTE logo crisp while darkening lower half */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(5,10,20,0.22) 0%, rgba(5,10,20,0.04) 24%, rgba(5,11,22,0.50) 50%, rgba(4,8,16,0.88) 76%, rgba(3,6,12,0.97) 100%)',
        }}
      />

      {/* Subtle edge vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 90% 78% at 50% 38%, transparent 38%, rgba(3,7,14,0.72) 100%)',
        }}
      />

      {/* Restrained architectural blue corner slivers matching the cinematic editorial aesthetic */}
      <div
        className="hidden sm:block absolute bottom-0 left-0 h-28 w-[34%] max-w-[420px] opacity-30"
        style={{
          background: 'linear-gradient(135deg, rgba(0,144,255,0.45) 0%, rgba(0,88,255,0.08) 65%, transparent 100%)',
          clipPath: 'polygon(0 28%, 100% 100%, 0 100%)',
        }}
      />
      <div
        className="hidden sm:block absolute bottom-0 right-0 h-28 w-[34%] max-w-[420px] opacity-30"
        style={{
          background: 'linear-gradient(225deg, rgba(0,176,247,0.42) 0%, rgba(0,88,255,0.08) 65%, transparent 100%)',
          clipPath: 'polygon(100% 28%, 100% 100%, 0 100%)',
        }}
      />
      <div
        className="hidden sm:block absolute bottom-[4.4rem] left-0 h-px w-[22%] opacity-45"
        style={{ background: 'linear-gradient(90deg, rgba(0,176,247,0.8), transparent)' }}
      />
      <div
        className="hidden sm:block absolute bottom-[4.4rem] right-0 h-px w-[22%] opacity-45"
        style={{ background: 'linear-gradient(270deg, rgba(0,176,247,0.8), transparent)' }}
      />
    </div>
  );
}

/** Crisp headline with signature blue trailing period — clean, uncluttered over campus backdrop */
function SlideHeadline({ word, wordClass = '', sizeStyle }) {
  return (
    <div className="relative inline-flex max-w-full items-center justify-center px-4 sm:px-8">
      <span
        className={`hero-display block select-none text-white drop-shadow-[0_12px_34px_rgba(0,0,0,0.65)] ${wordClass}`}
        style={sizeStyle}
      >
        {word}
        <span className="text-[#0090FF]">.</span>
      </span>
    </div>
  );
}

export default function LandingHero() {
  const root = useRef(null);
  const desktopStRef = useRef(null);
  const mobileTrackRef = useRef(null);
  const mobileStRef = useRef(null);
  const reduced = prefersReducedMotion();

  const [activeBeat, setActiveBeat] = useState(0);
  const [mobileBeat, setMobileBeat] = useState(0);

  const jumpToBeat = useCallback((stRef, targets, setFallback, idx) => {
    const clamped = Math.max(0, Math.min(BEATS.length - 1, idx));
    const st = stRef.current;
    if (!st) {
      setFallback(clamped);
      return;
    }
    const targetY = st.start + (st.end - st.start) * targets[clamped];
    const lenis = getLenis();
    if (lenis && !prefersReducedMotion()) {
      lenis.scrollTo(targetY, { duration: 0.95 });
    } else {
      window.scrollTo({ top: targetY, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
  }, []);

  const jumpToDesktopBeat = useCallback(
    (idx) => jumpToBeat(desktopStRef, BEAT_SCROLL_TARGETS, setActiveBeat, idx),
    [jumpToBeat]
  );

  const jumpToMobileBeat = useCallback(
    (idx) => jumpToBeat(mobileStRef, MOBILE_BEAT_TARGETS, setMobileBeat, idx),
    [jumpToBeat]
  );

  useGSAP(() => {
    if (prefersReducedMotion()) return;
    const hero = root.current;

    /* ───────── opening entrance (waits for the loader) ───────── */
    gsap.set('.lh-line', { yPercent: 115, rotate: 4, transformOrigin: '0% 100%' });
    gsap.set('.lh-fade', { autoAlpha: 0, y: 26 });
    gsap.set('.lh-art', { clipPath: 'inset(100% 0% 0% 0%)' });
    gsap.set('.lh-cut', { xPercent: 110 });
    gsap.set('.lh-orbit', { strokeDasharray: 1, strokeDashoffset: 1 });
    gsap.set('.lh-sparkle', { scale: 0 });

    const play = () => {
      const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
      tl.to('.lh-line', { yPercent: 0, rotate: 0, duration: 1.4, stagger: 0.12 }, 0)
        .to('.lh-art', { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.8, onComplete: () => gsap.set('.lh-art', { clearProps: 'clipPath' }) }, 0.1)
        .to('.lh-cut', { xPercent: 0, duration: 1.5, stagger: 0.15 }, 0.25)
        .to('.lh-fade', { autoAlpha: 1, y: 0, duration: 1, stagger: 0.09, ease: 'power3.out' }, 0.7)
        .to('.lh-orbit', { strokeDashoffset: 0, duration: 2.2, ease: 'power2.inOut' }, 1)
        .to('.lh-sparkle', { scale: 1, duration: 0.9, ease: 'back.out(2.4)' }, 1.7);
      gsap.to('.lh-sparkle', { rotate: 360, duration: 10, repeat: -1, ease: 'none' });
    };
    if (window.ieeeIntroActive) window.addEventListener('ieee-intro-complete', play, { once: true });
    else play();

    const mm = gsap.matchMedia();

    /* ───────── desktop: pinned scroll story with IEEE iris fly-through revealing NITTE campus ───────── */
    mm.add('(min-width: 1024px)', () => {
      const campusStage = hero.querySelector('.lh-campus-stage');
      const campusPhoto = campusStage?.querySelector('.lh-campus-photo');
      const iris = hero.querySelector('.la-iris');
      const art = hero.querySelector('.lh-art');
      const beats = gsap.utils.toArray('.lh-beat');

      const irisScale = () => {
        if (!iris || !art) return 6;
        const hr = hero.getBoundingClientRect();
        const ar = art.getBoundingClientRect();
        const cx = ar.left + ar.width / 2 - hr.left;
        const cy = ar.top + ar.height / 2 - hr.top;
        const dx = Math.max(cx, hr.width - cx);
        const dy = Math.max(cy, hr.height - cy);
        return (2 * Math.hypot(dx, dy) * 1.08) / Math.max(1, iris.offsetWidth);
      };

      const irisCenter = () => {
        if (!art) return '71% 50%';
        const hr = hero.getBoundingClientRect();
        const ar = art.getBoundingClientRect();
        const px = Math.round(((ar.left + ar.width / 2 - hr.left) / Math.max(1, hr.width)) * 100);
        const py = Math.round(((ar.top + ar.height / 2 - hr.top) / Math.max(1, hr.height)) * 100);
        return `${px}% ${py}%`;
      };

      const tl = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: hero,
          start: 'top top',
          end: '+=340%',
          pin: true,
          scrub: true,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            const p = self.progress;
            let idx = 0;
            if (p >= 0.79) idx = 3;
            else if (p >= 0.62) idx = 2;
            else if (p >= 0.45) idx = 1;
            setActiveBeat((prev) => (prev === idx ? prev : idx));
          },
        },
      });
      desktopStRef.current = tl.scrollTrigger;

      // A — opening copy, countdown, and blue cuts clear smoothly at scroll start
      tl.fromTo('.lh-copy', { opacity: 1, xPercent: 0 }, { opacity: 0, xPercent: -8, duration: 2.1, ease: 'power2.inOut', immediateRender: false }, 0.15)
        .fromTo('.lh-countdown', { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: 24, duration: 1.5, ease: 'power2.out', immediateRender: false }, 0.15)
        .fromTo('.lh-hud', { opacity: 1 }, { opacity: 0, duration: 1.5, ease: 'power2.out', immediateRender: false }, 0.15)
        .fromTo('.lh-cut', { xPercent: 0 }, { xPercent: 130, duration: 2.0, ease: 'power2.in', immediateRender: false }, 0.2)
        // B — IEEE blue iris blooms outward and yields smoothly to the expanding NITTE campus iris while IEEE logo flies through camera
        .fromTo('.lh-art svg', { opacity: 1 }, { opacity: 0, duration: 1.1, ease: 'power2.out', immediateRender: false }, 0.7)
        .fromTo('.la-iris', { opacity: 0 }, { opacity: 0.9, duration: 0.45, ease: 'power2.out', immediateRender: false }, 0.45)
        .fromTo('.la-iris', { scale: 1 }, { scale: irisScale, duration: 3.4, ease: 'power2.inOut', immediateRender: false }, 0.45)
        .fromTo('.la-iris', { opacity: 0.9 }, { opacity: 0, duration: 1.6, ease: 'power2.out', immediateRender: false }, 2.2)
        .fromTo('.la-tilt', { scale: 1, opacity: 1 }, { scale: 3.4, opacity: 0, duration: 2.6, ease: 'power2.in', immediateRender: false }, 1.65)
        .fromTo('.lh-art', { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.6, ease: 'power2.out', immediateRender: false }, 3.7);

      if (campusStage) {
        const center = irisCenter();
        tl.fromTo(
          campusStage,
          { opacity: 0, clipPath: `circle(14% at ${center})` },
          { opacity: 1, clipPath: `circle(150% at ${center})`, duration: 3.3, ease: 'power2.inOut', immediateRender: false },
          1.0
        );
      }
      if (campusPhoto) {
        tl.fromTo(campusPhoto, { scale: 1 }, { scale: 1.065, duration: 12.0, ease: 'none', immediateRender: false }, 1.0);
      }

      // C — four story beats revealed over the cinematic NITTE campus backdrop
      beats.forEach((beat, i) => {
        const at = 4.35 + i * 2.1;
        const parts = beat.querySelectorAll('.lh-beat-in');
        const accent = beat.querySelectorAll('.lh-beat-accent');
        tl.fromTo(parts, { yPercent: 90, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.9, stagger: 0.12, ease: 'power3.out' }, at);
        if (accent.length) {
          tl.fromTo(accent, { scaleX: 0, opacity: 0 }, { scaleX: 1, opacity: 1, duration: 0.7, ease: 'power2.out' }, at + 0.22);
        }
        if (i < beats.length - 1) {
          tl.to(parts, { yPercent: -85, opacity: 0, duration: 0.55, stagger: 0.05, ease: 'power3.in', immediateRender: false }, at + 1.6);
          if (accent.length) {
            tl.to(accent, { opacity: 0, duration: 0.4, ease: 'power2.in', immediateRender: false }, at + 1.6);
          }
        }
      });

      tl.fromTo('.lh-beats-ui', { opacity: 0 }, { opacity: 1, duration: 0.7 }, 4.35)
        .fromTo('.lh-rail-fill', { scaleY: 0 }, { scaleY: 1, duration: 8.2, ease: 'none' }, 4.35)
        .to({}, { duration: 0.95 });

      return () => {
        desktopStRef.current = null;
      };
    });

    /* ───────── phones / tablets (<1024px): full sticky ScrollTrigger scrollytelling + IEEE-to-campus iris ───────── */
    mm.add('(max-width: 1023px)', () => {
      const track = mobileTrackRef.current;
      const stage = track?.querySelector('.mh-stage');
      const campusStage = stage?.querySelector('.mh-campus-stage');
      const photo = stage?.querySelector('.lh-campus-photo');
      const artWrap = stage?.querySelector('.mh-art');
      const artSvg = artWrap?.querySelector('svg');
      const artIris = artWrap?.querySelector('.la-iris');
      const artTilt = artWrap?.querySelector('.la-tilt');
      const mobileCountdown = stage?.querySelector('.mh-countdown');
      const tabletIris = stage?.querySelector('.mh-iris');
      const tabletOpeningArt = hero?.querySelector('.lh-art');
      const tabletOpeningCountdown = hero?.querySelector('.lh-countdown');
      const beats = gsap.utils.toArray('.mh-beat', track);
      if (!track || !stage || !beats.length) return undefined;

      const mobileIrisScale = () => {
        const w = artIris?.offsetWidth || 215;
        return (Math.hypot(window.innerWidth, window.innerHeight) * 2.15) / w;
      };

      const mobileIrisCenter = () => {
        if (!artWrap || artWrap.offsetWidth === 0) return '50% 44%';
        const sr = stage.getBoundingClientRect();
        const ar = artWrap.getBoundingClientRect();
        const px = Math.round(((ar.left + ar.width / 2 - sr.left) / Math.max(1, sr.width)) * 100);
        const py = Math.round(((ar.top + ar.height / 2 - sr.top) / Math.max(1, sr.height)) * 100);
        return `${px}% ${py}%`;
      };

      // Subtle opening hero scroll parallax as the mobile/tablet stage enters
      gsap.to('.lh-copy', {
        y: -28,
        opacity: 0.15,
        ease: 'none',
        scrollTrigger: { trigger: track, start: 'top 80%', end: 'top 10%', scrub: true },
      });

      if (tabletOpeningArt) {
        gsap.to(tabletOpeningArt, {
          scale: 1.18,
          opacity: 0.2,
          ease: 'none',
          scrollTrigger: { trigger: track, start: 'top 85%', end: 'top 15%', scrub: true },
        });
      }
      if (tabletOpeningCountdown) {
        gsap.to(tabletOpeningCountdown, {
          autoAlpha: 0,
          y: 16,
          ease: 'none',
          scrollTrigger: { trigger: track, start: 'top 90%', end: 'top 45%', scrub: true },
        });
      }

      // Continuous campus photo parallax & gentle scale across the reveal + all 4 slides
      if (photo) {
        gsap.fromTo(
          photo,
          { scale: 1, yPercent: -2 },
          {
            scale: 1.075,
            yPercent: 2,
            ease: 'none',
            scrollTrigger: { trigger: track, start: 'top bottom', end: 'bottom bottom', scrub: true },
          }
        );
      }

      // Main 500svh sticky scrollytelling timeline:
      // 0..2.75 = desktop-matched IEEE -> Iris -> Fly-through -> NITTE campus cutout
      // 2.55..12.5 = 4 sticky cinematic scrollytelling slides (~1 viewport each)
      const tl = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: track,
          start: 'top top',
          end: 'bottom bottom',
          scrub: true,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            const p = self.progress;
            let idx = 0;
            if (p >= 0.81) idx = 3;
            else if (p >= 0.61) idx = 2;
            else if (p >= 0.41) idx = 1;
            setMobileBeat((prev) => (prev === idx ? prev : idx));
          },
        },
      });
      mobileStRef.current = tl.scrollTrigger;

      // Phase 0: Phone IEEE logo -> Iris -> Fly-through transition (mirrors desktop lines 244-249)
      if (mobileCountdown) {
        tl.fromTo(mobileCountdown, { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: 20, duration: 1.0, ease: 'power2.out', immediateRender: false }, 0.1);
      }
      if (artSvg) {
        tl.fromTo(artSvg, { opacity: 1 }, { opacity: 0, duration: 0.8, ease: 'power2.out', immediateRender: false }, 0.35);
      }
      if (artIris) {
        tl.fromTo(artIris, { opacity: 0 }, { opacity: 0.9, duration: 0.35, ease: 'power2.out', immediateRender: false }, 0.2)
          .fromTo(artIris, { scale: 1 }, { scale: mobileIrisScale, duration: 2.2, ease: 'power2.inOut', immediateRender: false }, 0.2)
          .fromTo(artIris, { opacity: 0.9 }, { opacity: 0, duration: 1.1, ease: 'power2.out', immediateRender: false }, 1.4);
      }
      if (artTilt) {
        tl.fromTo(artTilt, { scale: 1, opacity: 1 }, { scale: 3.4, opacity: 0, duration: 1.65, ease: 'power2.in', immediateRender: false }, 1.0);
      }
      if (artWrap) {
        tl.fromTo(artWrap, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.4, ease: 'power2.out', immediateRender: false }, 2.3);
      }
      if (tabletIris) {
        tl.fromTo(tabletIris, { scale: 0.4, opacity: 0 }, { scale: 1.5, opacity: 0.92, duration: 0.7, ease: 'power2.out', immediateRender: false }, 0.15)
          .fromTo(tabletIris, { scale: 1.5, opacity: 0.92 }, { scale: 4.5, opacity: 0, duration: 1.5, ease: 'power2.inOut', immediateRender: false }, 0.85);
      }
      if (campusStage) {
        tl.fromTo(
          campusStage,
          { opacity: 0, clipPath: () => `circle(10% at ${mobileIrisCenter()})` },
          { opacity: 1, clipPath: () => `circle(150% at ${mobileIrisCenter()})`, duration: 2.0, ease: 'power2.inOut', immediateRender: false },
          0.65
        );
      }

      // Phases 1-4: Four scrollytelling beats with reduced travel distances + tagline + blue orbital SVG curve
      const beatStarts = [2.55, 5.1, 7.6, 10.1];
      beats.forEach((beat, i) => {
        const at = beatStarts[i];
        const heads = beat.querySelectorAll('.mh-beat-in');
        const tags = beat.querySelectorAll('.mh-beat-tag');
        const accent = beat.querySelectorAll('.mh-beat-accent');
        const orbit = beat.querySelectorAll('.mh-beat-orbit');

        tl.fromTo(heads, { yPercent: 55, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.65, stagger: 0.08, ease: 'power3.out' }, at);
        if (tags.length) {
          tl.fromTo(tags, { yPercent: 45, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.55, ease: 'power2.out' }, at + 0.17);
        }
        if (accent.length) {
          tl.fromTo(accent, { scaleX: 0, opacity: 0 }, { scaleX: 1, opacity: 1, duration: 0.5, ease: 'power2.out' }, at + 0.15);
        }
        if (orbit.length) {
          tl.fromTo(orbit, { strokeDashoffset: 1, opacity: 0 }, { strokeDashoffset: 0, opacity: 0.65, duration: 0.85, ease: 'power2.inOut' }, at + 0.1);
        }
        if (i < beats.length - 1) {
          tl.to([...heads, ...tags, ...accent, ...orbit], { yPercent: -45, opacity: 0, duration: 0.5, stagger: 0.04, ease: 'power2.in', immediateRender: false }, at + 2.0);
        }
      });

      tl.fromTo('.mh-beats-ui', { opacity: 0 }, { opacity: 1, duration: 0.45 }, 2.45)
        .fromTo('.mh-rail-fill', { scaleY: 0 }, { scaleY: 1, duration: 9.15, ease: 'none' }, 2.55)
        .to({}, { duration: 0.8 }, 11.7);

      return () => {
        mobileStRef.current = null;
      };
    });

    return () => {
      window.removeEventListener('ieee-intro-complete', play);
      mm.revert();
    };
  }, { scope: root });

  return (
    <section ref={root} className="relative isolate min-h-[100svh] overflow-x-clip bg-ink text-white lg:overflow-hidden">
      {/* Opening Hero Screen */}
      <div className="relative overflow-hidden pb-2 pt-24 md:min-h-[100svh] md:pb-0 md:pt-28">
        {/* faint engineering grid */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.7) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.7) 1px, transparent 1px)', backgroundSize: '90px 90px', maskImage: 'radial-gradient(ellipse at 60% 50%, #000 20%, transparent 75%)', WebkitMaskImage: 'radial-gradient(ellipse at 60% 50%, #000 20%, transparent 75%)' }} />

        {/* dark moon, cropped at the left edge */}
        <div aria-hidden="true" className="pointer-events-none absolute -left-[22rem] top-[6%] hidden h-[640px] w-[640px] opacity-25 md:block"><WireCanvas shape="globe" scale={0.42} spin={0.05} pointer={false} /></div>

        {/* blue diagonal cuts */}
        <BlueCut className="lh-cut right-0 top-[20%] hidden h-[30%] w-[13%] md:block" clip="polygon(100% 0, 100% 100%, 0 100%)" />
        <BlueCut className="lh-cut bottom-0 right-0 hidden h-[17%] w-[32%] md:block" clip="polygon(0 100%, 100% 0, 100% 100%)" />

        {/* art (tablet & desktop) — z-[13] keeps the iris ring and flying IEEE emblem crisp above the expanding campus stage */}
        <div className="lh-art pointer-events-none absolute inset-y-0 right-[-1%] z-[13] hidden w-[58%] items-center justify-center md:flex">
          <div className="lh-art-inner aspect-square h-[84%] max-h-[820px]"><LogoArt className="h-full w-full" /></div>
        </div>

        {/* HUD: coordinates + crosshair */}
        <div className="lh-hud pointer-events-none absolute right-6 top-[132px] hidden md:right-10 md:block">
          <div className="lh-fade text-right font-mono text-[11px] leading-5 tracking-[0.12em] text-white/80">
            <LiveCoordinates />
            <Crosshair className="ml-auto mt-3 text-white/70" size={34} />
          </div>
        </div>

        <div className="lh-copy relative z-10 mx-auto flex max-w-[1500px] flex-col justify-center px-6 pb-4 md:min-h-[calc(100svh-7rem)] md:px-10 md:pb-24">
          <div className="lh-fade mb-5 text-white/90 md:mb-8"><MonoLabel>IEEE Student Branch / NMAMIT</MonoLabel></div>

          <h1 className="hero-display lh-h1" style={{ fontSize: 'clamp(3.35rem, 7.6vw, 7.5rem)' }}>
            {LINES.map((l) => (
              <span key={l} className="block overflow-hidden pb-[0.04em] pr-[0.15em]"><span className="lh-line block origin-left">{l}</span></span>
            ))}
            <span className="relative block w-fit overflow-visible pb-[0.06em] pr-[0.14em]">
              <span className="block overflow-hidden"><span className="lh-line block origin-left bg-gradient-to-r from-sky to-electric bg-clip-text pr-[0.14em] italic text-transparent">Impact.</span></span>
              <svg aria-hidden="true" viewBox="0 0 400 110" preserveAspectRatio="none" className="pointer-events-none absolute -left-[6%] -top-[8%] h-[118%] w-[112%] overflow-visible text-white">
                <ellipse className="lh-orbit" cx="200" cy="55" rx="206" ry="40" transform="rotate(-8 200 55)" fill="none" stroke="currentColor" strokeOpacity="0.8" strokeWidth="1" vectorEffect="non-scaling-stroke" pathLength="1" />
              </svg>
              <Sparkle className="lh-sparkle absolute -left-[7%] top-[62%] text-white" size={22} />
            </span>
          </h1>

          <p className="lh-fade mt-5 max-w-[22rem] text-[15px] leading-relaxed text-white/85 md:mt-9 md:max-w-sm">
            A student-led community driving innovation, collaboration and real-world impact through technology.
          </p>

          <div className="lh-fade mt-6 flex flex-wrap items-center gap-3 md:mt-9">
            <Magnetic><Link to="/events" className="btn-primary">Explore events <ArrowUR /></Link></Magnetic>
            <Magnetic><Link to="/about" className="btn-outline">Discover IEEE</Link></Magnetic>
          </div>
        </div>

        {/* Reduced-motion mobile fallback art + countdown stays accessible in normal flow */}
        {reduced && (
          <>
            <div className="relative mt-2 h-[320px] md:hidden"><LogoArt className="mx-auto aspect-square h-full" parallax={false} /></div>
            <div className="lh-countdown relative z-[14] mx-6 mt-6 md:hidden">
              <div className="lh-fade"><RollingCountdown /></div>
            </div>
          </>
        )}

        {/* countdown (tablet & desktop) */}
        <div className="lh-countdown relative z-[14] hidden md:absolute md:bottom-8 md:right-10 md:block">
          <div className="lh-fade"><RollingCountdown /></div>
        </div>
      </div>

      {/* ───────── DESKTOP (>=1024px): 4-SLIDE CINEMATIC NITTE CAMPUS OVERLAY ───────── */}
      <div
        className="lh-campus-stage keep-dark pointer-events-none absolute inset-0 z-[12] hidden text-white lg:block"
        style={{ opacity: 0 }}
      >
        <CampusBackdrop bgPositionClass="bg-[position:center_top]" />

        {/* Slide beats */}
        <div className="relative z-10 h-[100svh] w-full">
          {BEATS.map((b, i) => (
            <div
              key={b.word}
              aria-hidden={activeBeat !== i}
              className="lh-beat absolute inset-0 flex flex-col items-center justify-end px-12 pb-[14vh] text-center xl:pb-[15vh]"
            >
              <div className="mb-4 overflow-hidden">
                <span className="lh-beat-in block font-mono text-xs font-medium tracking-[0.18em] text-white/85" style={{ opacity: 0 }}>
                  <span className="text-[#00B0F7]">[</span>&nbsp;&nbsp;{String(i + 1).padStart(2, '0')}&nbsp;/&nbsp;04&nbsp;&nbsp;<span className="text-[#00B0F7]">]</span>
                </span>
              </div>

              <div className="overflow-visible pb-2">
                <SlideHeadline
                  word={b.word}
                  wordClass="lh-beat-in"
                  sizeStyle={{ fontSize: 'clamp(4.8rem, 11.2vw, 10.8rem)', opacity: 0 }}
                />
              </div>

              <div className="lh-beat-accent my-4 h-[2px] w-10 origin-center bg-[#0090FF]" style={{ opacity: 0 }} />

              <div className="max-w-xl overflow-hidden">
                <p className="lh-beat-in text-[15px] font-normal leading-relaxed tracking-[0.01em] text-white/90 xl:text-[17px]" style={{ opacity: 0 }}>
                  {b.cap}
                </p>
              </div>
            </div>
          ))}

          {/* Interactive slide controls, vertical right-side progress line, dots & keep scrolling */}
          <div className="lh-beats-ui" style={{ opacity: 0 }}>
          {/* Prev / Next arrows */}
          <button
            type="button"
            onClick={() => jumpToDesktopBeat(activeBeat - 1)}
            disabled={activeBeat === 0}
            aria-label="Previous slide"
            className={`pointer-events-auto absolute left-8 top-1/2 z-20 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg border transition-colors xl:left-10 ${
              activeBeat === 0
                ? 'cursor-not-allowed border-white/10 bg-black/25 text-white/25'
                : 'border-white/25 bg-[#050a14]/55 text-white/85 hover:border-[#0090FF] hover:text-white'
            }`}
          >
            <ChevronLeft size={18} />
          </button>

          <button
            type="button"
            onClick={() => jumpToDesktopBeat(activeBeat + 1)}
            disabled={activeBeat === BEATS.length - 1}
            aria-label="Next slide"
            className={`pointer-events-auto absolute right-16 top-1/2 z-20 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg border transition-colors xl:right-20 ${
              activeBeat === BEATS.length - 1
                ? 'cursor-not-allowed border-white/10 bg-black/25 text-white/25'
                : 'border-white/25 bg-[#050a14]/55 text-white/85 hover:border-[#0090FF] hover:text-white'
            }`}
          >
            <ChevronRight size={18} />
          </button>

          {/* Refined vertical decorative rail on the right side */}
          <div className="pointer-events-auto absolute right-8 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-2 xl:right-10">
            <div className="relative h-44 w-[1.5px] bg-white/20">
              <div
                className="lh-rail-fill absolute inset-x-0 top-0 h-full origin-top bg-gradient-to-b from-[#00B0F7] via-[#0090FF] to-white shadow-[0_0_8px_rgba(0,144,255,0.6)]"
                style={{ transform: 'scaleY(0)' }}
              />
              {BEATS.map((b, i) => (
                <button
                  key={b.word}
                  type="button"
                  onClick={() => jumpToDesktopBeat(i)}
                  aria-label={`Jump to slide ${i + 1}: ${b.word}`}
                  className={`absolute -left-[4px] h-[9px] w-[9px] rounded-full border transition-all ${
                    activeBeat === i
                      ? 'scale-110 border-[#00B0F7] bg-[#0090FF]'
                      : 'border-white/30 bg-[#050a14] hover:border-white/75'
                  }`}
                  style={{ top: `calc(${(i / (BEATS.length - 1)) * 100}% - 4px)` }}
                />
              ))}
            </div>
          </div>

          {/* Slide dot switcher + KEEP SCROLLING bottom center */}
          <div className="absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-3">
            <div className="pointer-events-auto flex items-center gap-2.5" role="tablist" aria-label="Hero slides">
              {BEATS.map((b, i) => (
                <button
                  key={b.word}
                  type="button"
                  role="tab"
                  aria-selected={activeBeat === i}
                  aria-label={`Slide ${i + 1}: ${b.word}`}
                  onClick={() => jumpToDesktopBeat(i)}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    activeBeat === i
                      ? 'w-6 bg-[#0090FF] shadow-[0_0_10px_rgba(0,144,255,0.7)]'
                      : 'w-2 bg-white/35 hover:bg-white/65'
                  }`}
                />
              ))}
            </div>
            <div className="pointer-events-none font-mono text-[10px] uppercase tracking-[0.18em] text-white/70">
              Keep scrolling
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* ───────── TABLET & MOBILE (<1024px): FULL STICKY SCROLLYTELLING + IEEE-TO-CAMPUS IRIS ───────── */}
      <div
        ref={mobileTrackRef}
        className={`keep-dark relative z-10 w-full text-white lg:hidden ${reduced ? 'h-[82svh] min-h-[520px]' : 'h-[500svh]'}`}
      >
        <div className={`mh-stage w-full overflow-hidden bg-ink ${reduced ? 'relative h-full' : 'sticky top-0 h-[100svh]'}`}>
          {/* Seamless dark engineering grid matching the opening hero behind the mobile IEEE art before iris opens */}
          {!reduced && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-[0.07]"
              style={{
                backgroundImage: 'linear-gradient(rgba(255,255,255,.7) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.7) 1px, transparent 1px)',
                backgroundSize: '90px 90px',
                maskImage: 'radial-gradient(ellipse at 50% 42%, #000 20%, transparent 75%)',
                WebkitMaskImage: 'radial-gradient(ellipse at 50% 42%, #000 20%, transparent 75%)',
              }}
            />
          )}

          {/* Phone (<768px): Sticky IEEE Emblem & Countdown driving the concentric Iris -> Fly-through reveal */}
          {!reduced && (
            <div className="absolute inset-0 z-[13] flex flex-col items-center justify-start px-6 pt-[5.5rem] md:hidden">
              <div className="mh-art pointer-events-none relative aspect-square w-[min(74vw,300px)]">
                <LogoArt className="h-full w-full" parallax={false} />
              </div>
              <div className="mh-countdown relative z-[14] mt-5 w-full max-w-[360px]">
                <RollingCountdown />
              </div>
            </div>
          )}

          {/* Tablet (768px-1023px): Blue IEEE iris bloom before concentric campus reveal */}
          {!reduced && (
            <div
              aria-hidden="true"
              className="mh-iris pointer-events-none absolute left-1/2 top-[44%] z-[13] hidden aspect-square w-[55vw] max-w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-br from-[#00b0f7] to-[#0058ff] md:block"
              style={{ opacity: 0, willChange: 'transform, opacity' }}
            />
          )}

          {/* Concentrically iris-wiped NITTE Campus Stage + 4 Scrollytelling Beats + UI */}
          <div
            className="mh-campus-stage absolute inset-0 z-[12] text-white"
            style={{ opacity: reduced ? 1 : 0 }}
          >
            <CampusBackdrop bgPositionClass="bg-[position:center_top]" />

            <div className="mh-beats-ui relative z-10 h-full w-full" style={{ opacity: reduced ? 1 : 0 }}>
              {/* Right-side vertical progress rail (mobile & tablet) */}
              <div aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 z-20 h-28 w-[1.5px] -translate-y-1/2 bg-white/20 sm:right-6 sm:h-36">
                <div
                  className="mh-rail-fill absolute inset-x-0 top-0 h-full origin-top bg-gradient-to-b from-[#00B0F7] via-[#0090FF] to-white"
                  style={{ transform: reduced ? `scaleY(${(mobileBeat + 1) / BEATS.length})` : 'scaleY(0)' }}
                />
              </div>

              {/* All 4 Scrollytelling Beats rendered smoothly on scroll progress */}
              <div className="relative z-10 h-full w-full">
                {BEATS.map((b, i) => {
                  const hiddenInitial = !reduced;
                  const isVisibleReduced = !reduced || mobileBeat === i;
                  return (
                    <div
                      key={b.word}
                      aria-hidden={mobileBeat !== i}
                      className="mh-beat absolute inset-0 flex flex-col items-center justify-end px-6 pb-24 text-center sm:px-10 sm:pb-28"
                      style={{ opacity: isVisibleReduced ? undefined : 0 }}
                    >
                      <div className="mb-3 overflow-hidden">
                        <span
                          className="mh-beat-in block font-mono text-[11px] font-medium tracking-[0.18em] text-white/85"
                          style={{ opacity: hiddenInitial ? 0 : 1, willChange: 'transform, opacity' }}
                        >
                          <span className="text-[#00B0F7]">[</span>&nbsp;&nbsp;{String(i + 1).padStart(2, '0')}&nbsp;/&nbsp;04&nbsp;&nbsp;<span className="text-[#00B0F7]">]</span>
                        </span>
                      </div>

                      <div className="relative flex max-w-full flex-col items-center overflow-visible pb-2">
                        <SlideHeadline
                          word={b.word}
                          wordClass="mh-beat-in"
                          sizeStyle={{
                            fontSize: 'clamp(2.9rem, 12.8vw, 5.8rem)',
                            opacity: hiddenInitial ? 0 : 1,
                            willChange: 'transform, opacity',
                          }}
                        />
                        {/* Restrained compact blue orbital SVG arc scaled for mobile */}
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 320 42"
                          fill="none"
                          className="pointer-events-none -mt-1.5 h-6 w-[min(74vw,290px)] overflow-visible"
                        >
                          <path
                            className="mh-beat-orbit"
                            d="M 14 26 Q 160 2 306 20"
                            stroke="#0090FF"
                            strokeOpacity="0.65"
                            strokeWidth="1.25"
                            strokeLinecap="round"
                            pathLength="1"
                            strokeDasharray="1"
                            strokeDashoffset={reduced ? 0 : 1}
                            style={{ opacity: reduced ? 0.65 : 0 }}
                          />
                        </svg>
                      </div>

                      <div
                        className="mh-beat-accent my-2.5 h-[2px] w-8 origin-center bg-[#0090FF]"
                        style={{ opacity: reduced ? 1 : 0 }}
                      />

                      <div className="max-w-md overflow-hidden">
                        <p
                          className="mh-beat-tag text-sm leading-relaxed text-white/90 sm:text-base"
                          style={{ opacity: hiddenInitial ? 0 : 1, willChange: 'transform, opacity' }}
                        >
                          {b.cap}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Scroll-synced Mobile/Tablet Pagination & Scroll Hint */}
              <div className="absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2.5">
                <div className="flex items-center gap-3.5">
                  <button
                    type="button"
                    onClick={() => jumpToMobileBeat(mobileBeat - 1)}
                    disabled={mobileBeat === 0}
                    aria-label="Previous slide"
                    className={`grid h-8 w-8 place-items-center rounded-md border transition-colors ${
                      mobileBeat === 0
                        ? 'border-white/15 bg-[#050a14]/40 text-white/30'
                        : 'border-white/25 bg-[#050a14]/65 text-white/85 hover:border-[#0090FF]'
                    }`}
                  >
                    <ChevronLeft size={16} />
                  </button>

                  <div className="flex items-center gap-2" role="tablist" aria-label="Mobile hero slides">
                    {BEATS.map((b, i) => (
                      <button
                        key={b.word}
                        type="button"
                        role="tab"
                        aria-selected={mobileBeat === i}
                        aria-label={`Slide ${i + 1}: ${b.word}`}
                        onClick={() => jumpToMobileBeat(i)}
                        className={`h-2 rounded-full transition-all duration-300 ${
                          mobileBeat === i
                            ? 'w-5 bg-[#0090FF] shadow-[0_0_8px_rgba(0,144,255,0.7)]'
                            : 'w-2 bg-white/35'
                        }`}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => jumpToMobileBeat(mobileBeat + 1)}
                    disabled={mobileBeat === BEATS.length - 1}
                    aria-label="Next slide"
                    className={`grid h-8 w-8 place-items-center rounded-md border transition-colors ${
                      mobileBeat === BEATS.length - 1
                        ? 'border-white/15 bg-[#050a14]/40 text-white/30'
                        : 'border-white/25 bg-[#050a14]/65 text-white/85 hover:border-[#0090FF]'
                    }`}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
                <div className="pointer-events-none font-mono text-[9px] uppercase tracking-[0.16em] text-white/65">
                  Keep scrolling
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
