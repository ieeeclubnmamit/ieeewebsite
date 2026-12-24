import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { flushSync } from 'react-dom';
import {
  BrowserRouter,
  Routes,
  Route,
  useNavigate,
  useLocation,
} from 'react-router-dom';

import Preloader from './components/Preloader';
import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import ScrollToTop from './components/ScrollToTop.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import ScrollProgress from './components/ScrollProgress.jsx';
import PageTransition from './components/PageTransition.jsx';
import PageDecor from './components/ds/PageDecor.jsx';
import { initSmoothScroll, destroySmoothScroll } from './lib/smoothScroll.js';
import { prefersReducedMotion } from './lib/motion.js';
import {
  subscribeToAuthChanges,
  logoutUser,
  authorizedFetch,
  consumeGoogleRedirectResult,
  finalizeGoogleSignIn,
  friendlyFirebaseAuthError,
} from './lib/firebase.js';

const AuthModal = lazy(() => import('./components/AuthModal.jsx'));
const HomePage = lazy(() => import('./pages/HomePage.jsx'));
const AboutPage = lazy(() => import('./pages/AboutPage.jsx'));
const EventsPage = lazy(() => import('./pages/EventsPage.jsx'));
const TeamPage = lazy(() => import('./pages/TeamPage.jsx'));
const Join = lazy(() => import('./pages/Join.jsx'));
const NotFound = lazy(() => import('./pages/NotFound.jsx'));
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'));
const EventRegisterPage = lazy(() => import('./pages/EventRegisterPage.jsx'));

function AppContent({ theme, toggleTheme, authUser, authLoading, onOpenAuth, onLogout }) {
  const navigate = useNavigate();
  const location = useLocation();

  // Determine active page from URL
  const activePage =
    location.pathname === '/'
      ? 'home'
      : location.pathname.startsWith('/events')
      ? 'events'
      : location.pathname.substring(1);

  // Navigation handler
  const navigateTo = useCallback(
    (pageId) => {
      if (pageId.startsWith('/')) {
        navigate(pageId);
      } else {
        navigate(pageId === 'home' ? '/' : `/${pageId}`);
      }
    },
    [navigate]
  );

  // If user accesses /login or /register directly, open the overlay on the current page
  useEffect(() => {
    if (location.pathname === '/login') {
      onOpenAuth('login');
      navigate('/', { replace: true });
    } else if (location.pathname === '/register') {
      onOpenAuth('register');
      navigate('/', { replace: true });
    }
  }, [location.pathname, onOpenAuth, navigate]);

  return (
    <div
      className={`relative min-h-screen font-sans
        selection:bg-[#0090FF]
        selection:text-white
        overflow-x-clip
        flex flex-col
        justify-between
        antialiased
        transition-colors
        duration-300
        text-slate-900 dark:text-zinc-100`}
    >

      {/* Skip to content */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:p-4 focus:bg-[#0090FF] focus:text-white focus:rounded-lg"
      >
        Skip to content
      </a>

      {/* Radial Blue Glow */}
      <div
        className={`fixed inset-0 pointer-events-none
          transition-opacity duration-300
          z-0
          bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))]
          ${
            theme === 'light'
              ? 'from-[#0090FF]/[0.08] via-transparent to-transparent'
              : 'from-[#0090FF]/[0.10] via-transparent to-transparent'
          }`}
      />

      {/* Preloader */}
      <Preloader />

      {/* Global motion layer: route curtain and scroll progress */}
      <PageTransition />
      <ScrollProgress />

      {/* Navbar */}
      <Navbar
        activePage={activePage}
        onNavigate={navigateTo}
        theme={theme}
        onToggleTheme={toggleTheme}
        authUser={authUser}
        onOpenAuth={onOpenAuth}
        onLogout={onLogout}
      />

      {/* Main Content */}
      <main
        id="main"
        key={location.pathname}
        className="animate-page-fade relative z-10 flex-1"
      >
        <PageDecor />
        <ErrorBoundary resetKey={location.pathname} onNavigateHome={() => navigateTo('home')}>
          <Suspense
            fallback={
              <div className="min-h-[100svh] flex items-center justify-center">
                <div
                  className="w-8 h-8 rounded-full border-2 border-[#0090FF] border-t-transparent animate-spin"
                  role="status"
                  aria-label="Loading content..."
                />
              </div>
            }
          >
            <Routes>
              {/* Home */}
              <Route
                path="/"
                element={<HomePage onNavigate={navigateTo} />}
              />

              {/* About */}
              <Route
                path="/about"
                element={<AboutPage onNavigate={navigateTo} />}
              />

              {/* Events */}
              <Route
                path="/events"
                element={<EventsPage onNavigate={navigateTo} />}
              />
              <Route
                path="/events/:eventId/register"
                element={<EventRegisterPage onNavigate={navigateTo} authUser={authUser} authLoading={authLoading} onOpenAuth={onOpenAuth} />}
              />
              <Route
                path="/events/register/:eventId"
                element={<EventRegisterPage onNavigate={navigateTo} authUser={authUser} authLoading={authLoading} onOpenAuth={onOpenAuth} />}
              />

              {/* Team */}
              <Route
                path="/team"
                element={<TeamPage onNavigate={navigateTo} />}
              />

              {/* Join */}
              <Route
                path="/join"
                element={<Join onNavigate={navigateTo} onOpenAuth={onOpenAuth} authUser={authUser} />}
              />

              {/* Profile */}
              <Route
                path="/profile"
                element={
                  <ProfilePage
                    onNavigate={navigateTo}
                    authUser={authUser}
                    authLoading={authLoading}
                    onOpenAuth={onOpenAuth}
                  />
                }
              />

              {/* 404 */}
              <Route
                path="*"
                element={<NotFound onNavigate={navigateTo} />}
              />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* Footer */}
      <Footer onNavigate={navigateTo} />
    </div>
  );
}

export default function App() {
  useEffect(() => {
    initSmoothScroll();
    return () => destroySmoothScroll();
  }, []);

  // Theme state
  const [theme, setTheme] = useState(() => {
    const savedTheme = localStorage.getItem('ieee_theme');
    if (savedTheme === 'light' || savedTheme === 'dark') {
      return savedTheme;
    }
    return 'dark';
  });

  // Authenticated user state: Validated strictly by Firebase or backend session (never unverified localStorage)
  const [authUser, setAuthUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authNotice, setAuthNotice] = useState('');

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');

  const handleOpenAuth = useCallback((mode = 'login', notice = '') => {
    setAuthModalMode(mode);
    setAuthNotice(notice || '');
    setAuthModalOpen(true);
  }, []);

  useEffect(() => {
    let active = true;

    const handleAuthExpired = (event) => {
      if (!active) return;
      const code = event?.detail?.code || '';
      const message =
        code === 'USER_DISABLED'
          ? 'Your account has been disabled. Contact an administrator for assistance.'
          : 'Your session expired or is no longer valid. Please sign in again to continue.';
      setAuthUser(null);
      setAuthLoading(false);
      setAuthNotice(message);
      setAuthModalMode('login');
      setAuthModalOpen(true);
    };
    window.addEventListener('ieee:auth-expired', handleAuthExpired);

    const handlePhotoUpdated = (event) => {
      if (!active) return;
      const { uid, photoURL } = event?.detail || {};
      if (!uid) return;
      setAuthUser((prev) => (prev && prev.uid === uid ? { ...prev, photoURL: photoURL || '' } : prev));
    };
    window.addEventListener('ieee:profile-photo-updated', handlePhotoUpdated);

    const handleProfileUpdated = (event) => {
      if (!active) return;
      const { uid, name, usn, branch, year, membershipId } = event?.detail || {};
      if (!uid) return;
      setAuthUser((prev) =>
        prev && prev.uid === uid
          ? {
              ...prev,
              displayName: name || prev.displayName || '',
              usn: usn ?? prev.usn ?? '',
              branch: branch ?? prev.branch ?? '',
              year: year ?? prev.year ?? '',
              membershipId: membershipId ?? prev.membershipId ?? '',
            }
          : prev
      );
    };
    window.addEventListener('ieee:profile-updated', handleProfileUpdated);

    // Complete any pending Google redirect sign-in (fallback when browser blocks popups)
    consumeGoogleRedirectResult()
      .then((redirectUser) => (redirectUser ? finalizeGoogleSignIn(redirectUser) : null))
      .catch((err) => {
        if (!active) return;
        const msg = err?.code
          ? friendlyFirebaseAuthError(err.code, err?.message)
          : (err?.message || friendlyFirebaseAuthError());
        handleOpenAuth('login', msg);
      });

    // Subscribe strictly to verified Firebase Auth state (no unverified localStorage/sessionStorage sessions)
    const unsubscribe = subscribeToAuthChanges(async (user) => {
      if (!active) return;

      if (!user) {
        localStorage.removeItem('ieee_registered_events');
        localStorage.removeItem('ieee_member_profile');
        sessionStorage.removeItem('ieee_qr_user');
        setAuthUser(null);
        setAuthLoading(false);
        return;
      }

      if (user.isAnonymous || !user.emailVerified) {
        if (user.isAnonymous) {
          await logoutUser().catch(() => {});
        }
        setAuthUser(null);
        setAuthLoading(false);
        return;
      }

      const email = (user.email || '').trim().toLowerCase();
      if (!email.endsWith('@nmamit.in')) {
        // Check if backend recognizes an explicit admin/coordinator outside domain; otherwise sign out
        try {
          const res = await authorizedFetch('/api/auth/session', { method: 'POST' });
          const data = await res.json().catch(() => null);
          if (!active) return;
          if (res.ok && data?.success && data.user) {
            setAuthUser({
              uid: user.uid,
              email: user.email,
              displayName: user.displayName || data.user.name,
              photoURL: user.photoURL || data.user.photoURL || '',
              emailVerified: true,
              role: data.user.role || 'student',
              usn: data.user.usn || '',
              branch: data.user.branch || '',
              year: data.user.year || '',
              membershipId: data.user.membershipId || '',
            });
            setAuthNotice('');
            setAuthModalOpen(false);
            setAuthLoading(false);
            return;
          }
        } catch {
          // Fall through to sign out
        }
        await logoutUser().catch(() => {});
        if (active) {
          setAuthUser(null);
          setAuthLoading(false);
        }
        return;
      }

      // Base verified Firebase user
      const baseUser = {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName || '',
        photoURL: user.photoURL || '',
        emailVerified: true,
        role: 'student',
      };

      setAuthUser(baseUser);
      setAuthNotice('');
      setAuthModalOpen(false);
      setAuthLoading(false);

      // Sync verified session & RBAC role with Express backend
      try {
        const res = await authorizedFetch('/api/auth/session', { method: 'POST' });
        const data = await res.json().catch(() => null);
        if (!active) return;
        if (res.status === 401 || res.status === 403) {
          await logoutUser().catch(() => {});
          if (active) {
            setAuthUser(null);
            setAuthNotice(data?.error || 'Your session expired. Please sign in again.');
          }
          return;
        }
        if (res.ok && data?.success && data.user) {
          setAuthUser((prev) =>
            prev && prev.uid === user.uid
              ? {
                  ...prev,
                  displayName: data.user.name || prev.displayName || '',
                  photoURL: data.user.photoURL || prev.photoURL || '',
                  role: data.user.role || 'student',
                  usn: data.user.usn || prev.usn || '',
                  branch: data.user.branch || prev.branch || '',
                  year: data.user.year || prev.year || '',
                  membershipId: data.user.membershipId || prev.membershipId || '',
                }
              : prev
          );
        }
      } catch {
        // Network issue on initial background sync; protected API calls will re-authenticate or surface error
      }
    });

    return () => {
      active = false;
      window.removeEventListener('ieee:auth-expired', handleAuthExpired);
      window.removeEventListener('ieee:profile-photo-updated', handlePhotoUpdated);
      window.removeEventListener('ieee:profile-updated', handleProfileUpdated);
      unsubscribe();
    };
  }, []);

  const handleLogout = useCallback(async () => {
    setAuthUser(null);
    setAuthNotice('');
    try {
      await authorizedFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    await logoutUser().catch(() => {});
  }, []);

  const themeRef = useRef(theme);
  const themeTransitionTimerRef = useRef(null);

  const applyThemeToRoot = useCallback((nextTheme) => {
    const root = document.documentElement;
    if (nextTheme === 'light') {
      root.classList.remove('dark');
      root.classList.add('light');
    } else {
      root.classList.remove('light');
      root.classList.add('dark');
    }
    localStorage.setItem('ieee_theme', nextTheme);
  }, []);

  // Apply theme synchronously before paint
  useLayoutEffect(() => {
    themeRef.current = theme;
    applyThemeToRoot(theme);
  }, [theme, applyThemeToRoot]);

  useEffect(() => () => {
    if (themeTransitionTimerRef.current) {
      clearTimeout(themeTransitionTimerRef.current);
    }
  }, []);

  // Toggle theme with smooth cross-fade (View Transitions API + CSS fallback)
  const toggleTheme = useCallback(() => {
    const nextTheme = themeRef.current === 'dark' ? 'light' : 'dark';
    const root = document.documentElement;

    if (prefersReducedMotion()) {
      setTheme(nextTheme);
      return;
    }

    if (typeof document.startViewTransition === 'function') {
      try {
        document.startViewTransition(() => {
          themeRef.current = nextTheme;
          applyThemeToRoot(nextTheme);
          flushSync(() => setTheme(nextTheme));
        });
        return;
      } catch {
        // Fall through to CSS class transition
      }
    }

    root.classList.add('theme-transition');
    if (themeTransitionTimerRef.current) {
      clearTimeout(themeTransitionTimerRef.current);
    }
    themeTransitionTimerRef.current = setTimeout(() => {
      root.classList.remove('theme-transition');
      themeTransitionTimerRef.current = null;
    }, 420);
    setTheme(nextTheme);
  }, [applyThemeToRoot]);

  const handleCloseAuth = useCallback(() => {
    setAuthModalOpen(false);
    setAuthNotice('');
  }, []);

  return (
    <BrowserRouter>
      {/* Scroll to top whenever route changes */}
      <ScrollToTop />

      {/* Application Content */}
      <AppContent
        theme={theme}
        toggleTheme={toggleTheme}
        authUser={authUser}
        authLoading={authLoading}
        onOpenAuth={handleOpenAuth}
        onLogout={handleLogout}
      />

      {/* Lazy-loaded Authentication Card Overlay (only fetched when opened) */}
      {authModalOpen && (
        <Suspense fallback={null}>
          <AuthModal
            isOpen={authModalOpen}
            onClose={handleCloseAuth}
            theme={theme}
            initialMode={authModalMode}
            initialError={authNotice}
          />
        </Suspense>
      )}
    </BrowserRouter>
  );
}
