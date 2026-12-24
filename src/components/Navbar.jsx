import React, { useEffect, useRef, useState } from 'react';
import { Sun, Moon, Menu, X } from 'lucide-react';
import { gsap, useGSAP } from '../lib/gsap';
import { prefersReducedMotion } from '../lib/motion';

export default function Navbar({ activePage, onNavigate, theme, onToggleTheme, authUser, onOpenAuth, onLogout }) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isManuallyExpanded, setIsManuallyExpanded] = useState(false);
  const [open, setOpen] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );

  const rootRef = useRef(null);
  const innerBarRef = useRef(null);
  const rightWrapperRef = useRef(null);
  const rightContentRef = useRef(null);
  const collapseTl = useRef(null);
  const hasMountedCollapse = useRef(false);
  const isManuallyExpandedRef = useRef(isManuallyExpanded);
  const expandedScrollYRef = useRef(0);

  useEffect(() => {
    isManuallyExpandedRef.current = isManuallyExpanded;
  }, [isManuallyExpanded]);

  useEffect(() => {
    const onResize = () => setIsCompactViewport(window.innerWidth < 1024);
    onResize();
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const showCollapsedState = isCollapsed && !isCompactViewport && !isManuallyExpanded && !open;

  const items = [
    { id: 'home', label: 'Home' },
    { id: 'about', label: 'About' },
    { id: 'events', label: 'Events' },
    { id: 'team', label: 'Team' },
    ...(authUser ? [{ id: 'profile', label: 'Profile' }] : []),
  ];

  // Collapse pill past 80px scroll, expand back below 40px or if scrolled 100px after manual expand (rAF-throttled)
  useEffect(() => {
    let rafId = 0;
    const evaluate = () => {
      rafId = 0;
      const y = window.scrollY;
      if (y > 80) {
        setIsCollapsed((prev) => (prev ? prev : true));
      } else if (y < 40) {
        setIsCollapsed((prev) => (prev ? false : prev));
        setIsManuallyExpanded((prev) => (prev ? false : prev));
      }
      if (isManuallyExpandedRef.current && Math.abs(y - expandedScrollYRef.current) > 100) {
        setIsManuallyExpanded(false);
      }
    };
    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(evaluate);
    };
    evaluate();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  // Keep sticky page bars aligned below the floating navbar
  useEffect(() => {
    document.documentElement.style.setProperty('--nav-h', showCollapsedState ? '72px' : '84px');
  }, [showCollapsedState]);

  const go = (id) => {
    setOpen(false);
    setIsManuallyExpanded(false);
    onNavigate(id);
  };

  const handleBrandClick = () => {
    if (showCollapsedState) {
      expandedScrollYRef.current = window.scrollY;
      setIsManuallyExpanded(true);
    } else {
      go('home');
    }
  };

  // Entrance stagger on mount
  useGSAP(() => {
    if (prefersReducedMotion()) return;
    gsap.from('.nv-item', { y: -16, opacity: 0, duration: 0.85, stagger: 0.05, delay: 0.15, ease: 'power3.out' });
  }, { scope: rootRef });

  // Coordinated GSAP shrink / expand pill animation (from ieee2 reference)
  useGSAP(() => {
    const header = rootRef.current;
    const rightWrap = rightWrapperRef.current;
    const rightEl = rightContentRef.current;
    if (!header || !rightWrap || !rightEl) return;

    if (collapseTl.current) {
      collapseTl.current.kill();
      collapseTl.current = null;
    }

    if (isCompactViewport) {
      gsap.set([header, rightWrap, rightEl], { clearProps: 'all' });
      hasMountedCollapse.current = false;
      return;
    }

    if (prefersReducedMotion()) {
      if (showCollapsedState) {
        gsap.set(header, { paddingTop: '0.75rem', paddingBottom: '0.75rem' });
        gsap.set(rightWrap, { display: 'none', width: 0 });
        gsap.set(rightEl, { autoAlpha: 0 });
      } else {
        gsap.set(header, { paddingTop: '1.15rem', paddingBottom: '1.15rem' });
        gsap.set(rightWrap, { display: 'flex', width: 'auto' });
        gsap.set(rightEl, { autoAlpha: 1 });
      }
      return;
    }

    // Avoid width-0 expand flash on initial mount when already at top
    if (!hasMountedCollapse.current) {
      hasMountedCollapse.current = true;
      if (!showCollapsedState) return;
    }

    collapseTl.current = gsap.timeline();

    // Measure intrinsic width cleanly before animating
    gsap.set(rightWrap, { display: 'flex', width: 'auto' });
    const targetWidth = rightWrap.scrollWidth;

    if (showCollapsedState) {
      gsap.set(rightWrap, { width: targetWidth });
      gsap.set(rightEl, { opacity: 1 });

      collapseTl.current
        .to(rightEl, { opacity: 0, duration: 0.18, ease: 'power2.out' })
        .to(rightWrap, { width: 0, duration: 0.42, ease: 'power3.inOut' }, '<')
        .to(header, { paddingTop: '0.75rem', paddingBottom: '0.75rem', duration: 0.42, ease: 'power3.inOut' }, '<')
        .set(rightWrap, { display: 'none' });
    } else {
      gsap.set(rightWrap, { width: 0, display: 'flex' });
      gsap.set(rightEl, { opacity: 0 });

      collapseTl.current
        .to(rightWrap, { width: targetWidth, duration: 0.42, ease: 'power3.inOut' })
        .to(header, { paddingTop: '1.15rem', paddingBottom: '1.15rem', duration: 0.42, ease: 'power3.inOut' }, '<')
        .to(rightEl, { opacity: 1, duration: 0.28, ease: 'power2.out' }, '-=0.22')
        .set(rightWrap, { width: 'auto' });
    }
  }, [showCollapsedState, isCompactViewport]);

  const light = theme === 'light';
  const tx = light ? 'text-ink' : 'text-white';
  const tx2 = light ? 'text-ink/80 hover:text-ink' : 'text-white/85 hover:text-white';

  return (
    <>
      <header
        ref={rootRef}
        className="pointer-events-none fixed inset-x-0 top-0 z-[80] flex justify-center px-4 py-[1.15rem]"
      >
        <div
          ref={innerBarRef}
          className={`nv-item pointer-events-auto relative flex w-fit max-w-full items-center overflow-hidden rounded-full border p-1.5 backdrop-blur-xl transition-colors duration-300 ${
            light
              ? 'border-ink/10 bg-paper/85 shadow-[0_8px_30px_rgba(0,0,0,0.08)]'
              : 'border-white/10 bg-ink/80 shadow-[0_8px_30px_rgba(0,0,0,0.45)]'
          }`}
        >
          <div className="z-10 flex shrink-0 items-center px-1">
            <button
              type="button"
              onClick={handleBrandClick}
              aria-label={showCollapsedState ? 'Expand navigation' : 'IEEE NMAMIT Student Branch – home'}
              title={showCollapsedState ? 'Click to expand menu' : undefined}
              className="group flex h-[40px] w-[130px] cursor-pointer items-center justify-center rounded-full bg-white shadow-[0_2px_10px_rgba(0,0,0,0.08)] transition-transform duration-300 hover:scale-[1.02]"
            >
              <img
                src="/images/ieee-nmamit-logo-lockup.png"
                alt="IEEE NMAMIT Student Branch"
                width="74"
                height="24"
                decoding="async"
                fetchPriority="high"
                className="pointer-events-none h-[24px] w-auto object-contain"
              />
            </button>
          </div>

          <div ref={rightWrapperRef} className="flex overflow-hidden">
            <div ref={rightContentRef} className="flex shrink-0 items-center gap-6 pl-5 pr-1.5 lg:pl-7">
              <nav aria-label="Primary" className="hidden items-center gap-7 lg:flex">
                {items.map((it) => {
                  const active = activePage === it.id;
                  return (
                    <button
                      key={it.id}
                      type="button"
                      tabIndex={showCollapsedState ? -1 : undefined}
                      onClick={() => go(it.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`group relative py-2 font-sans text-[13px] font-medium transition-colors ${tx2}`}
                    >
                      {it.label}
                      <span
                        className={`absolute inset-x-0 -bottom-0.5 h-[2px] origin-left bg-sky transition-transform duration-500 ${
                          active ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
                        }`}
                      />
                    </button>
                  );
                })}
              </nav>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onToggleTheme}
                  tabIndex={showCollapsedState ? -1 : undefined}
                  aria-label="Toggle theme"
                  className={`grid h-9 w-9 place-items-center rounded-full transition-colors ${
                    light ? 'bg-ink/10 text-ink hover:bg-ink/20' : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                </button>

                {authUser ? (
                  <div className="hidden items-center gap-2 sm:flex">
                    <button
                      type="button"
                      tabIndex={showCollapsedState ? -1 : undefined}
                      onClick={() => go('profile')}
                      title={authUser.email || authUser.name || 'Profile'}
                      className="grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-electric font-sans text-xs font-semibold text-white transition-transform hover:scale-105"
                    >
                      {authUser.photoURL ? (
                        <img src={authUser.photoURL} alt={authUser.displayName || authUser.name || 'Profile'} className="h-full w-full object-cover" />
                      ) : (
                        (authUser.displayName || authUser.name || authUser.email || 'M').charAt(0).toUpperCase()
                      )}
                    </button>
                    <button
                      type="button"
                      tabIndex={showCollapsedState ? -1 : undefined}
                      onClick={onLogout}
                      className={`rounded-full border px-4 py-2 font-sans text-[12px] font-semibold transition-colors hover:border-sky hover:text-sky ${
                        light ? 'border-ink/50 text-ink' : 'border-white/45 text-white'
                      }`}
                    >
                      Sign out
                    </button>
                  </div>
                ) : (
                  onOpenAuth && (
                    <button
                      type="button"
                      tabIndex={showCollapsedState ? -1 : undefined}
                      onClick={() => onOpenAuth('login')}
                      className={`hidden rounded-full border px-5 py-2 font-sans text-[12px] font-semibold transition-colors hover:border-sky hover:bg-sky hover:text-ink sm:block ${
                        light ? 'border-ink/50 text-ink' : 'border-white/50 text-white'
                      }`}
                    >
                      Sign In
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => setOpen((o) => !o)}
                  aria-label={open ? 'Close menu' : 'Open menu'}
                  aria-expanded={open}
                  className={`grid h-9 w-9 place-items-center lg:hidden ${tx}`}
                >
                  {open ? <X size={20} /> : <Menu size={20} />}
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* full-screen slanted menu */}
      <div aria-hidden={!open} className={`fixed inset-0 z-[79] transition-[clip-path] duration-[800ms] ease-[cubic-bezier(.77,0,.18,1)] lg:hidden ${light ? 'bg-paper text-ink' : 'bg-ink text-white'} ${open ? 'pointer-events-auto' : 'pointer-events-none'}`} style={{ clipPath: open ? 'polygon(0 0, 100% 0, 100% 100%, 0 100%)' : 'polygon(0 0, 100% 0, 100% 0, 0 -12%)' }}>
        <div className="flex h-full flex-col justify-center gap-1 px-8 pt-16">
          {items.map((it, i) => (
            <button key={it.id} type="button" onClick={() => go(it.id)} tabIndex={open ? 0 : -1} className={`overflow-hidden text-left font-heading text-[3rem] font-bold uppercase leading-[1.08] tracking-[-0.02em] ${light ? 'text-ink' : 'text-white'}`} >
              <span className="block transition-transform duration-700 ease-[cubic-bezier(.16,1,.3,1)]" style={{ transform: open ? 'translateY(0)' : 'translateY(110%)', transitionDelay: open ? `${250 + i * 70}ms` : '0ms' }}>
                <span className={`mr-3 align-middle font-mono text-xs font-normal ${light ? 'text-electric' : 'text-sky'}`}>0{i + 1}</span>{it.label}
              </span>
            </button>
          ))}
          {authUser ? (
            <button type="button" onClick={() => { setOpen(false); onLogout?.(); }} tabIndex={open ? 0 : -1} className={`btn-outline mt-8 w-fit ${light ? '!border-ink/60 !text-ink hover:!border-electric hover:!text-electric' : '!border-white/60 !text-white hover:!border-sky hover:!text-sky'}`}>Sign out</button>
          ) : (
            onOpenAuth && <button type="button" onClick={() => { setOpen(false); onOpenAuth('login'); }} tabIndex={open ? 0 : -1} className={`btn-outline mt-8 w-fit ${light ? '!border-ink/60 !text-ink hover:!border-electric hover:!text-electric' : '!border-white/60 !text-white hover:!border-sky hover:!text-sky'}`}>Sign in</button>
          )}
        </div>
      </div>
    </>
  );
}
