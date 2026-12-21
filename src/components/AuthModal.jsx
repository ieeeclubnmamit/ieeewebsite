import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  Mail,
  Lock,
  User,
  Hash,
  LogIn,
  UserPlus,
  Loader2,
  QrCode,
  UploadCloud,
  CheckCircle2,
  GraduationCap,
  Building2,
  ArrowLeft,
  AlertCircle,
  Check,
} from 'lucide-react';
import { gsap } from '../lib/gsap';
import { prefersReducedMotion } from '../lib/motion';
import { getLenis } from '../lib/smoothScroll.js';
import {
  ALLOWED_GOOGLE_DOMAIN,
  loginWithEmail,
  registerWithEmail,
  loginWithGoogle,
  finalizeGoogleSignIn,
  friendlyFirebaseAuthError,
  resetPassword,
  logoutUser,
  createUserProfile,
} from '../lib/firebase.js';
import { parseNmamitIdentity } from '../lib/nmamitId.js';
import { decodeQrFromImage, resolveMemberQrPayload, isUrlLike } from '../lib/qrHelper.js';
import FloatingLabelInput from './FloatingLabelInput.jsx';
import LogoArt from './ds/LogoArt.jsx';

const COMMON_BRANCHES = [
  'Computer Science and Engineering (CSE)',
  'Information Science and Engineering (ISE)',
  'Electronics and Communication Engineering (ECE)',
  'Artificial Intelligence and Data Science (AI&DS)',
  'Artificial Intelligence and Machine Learning (AI&ML)',
  'Computer and Communication Engineering (CCE)',
  'Electrical and Electronics Engineering (EEE)',
  'Mechanical Engineering (MECH)',
  'Civil Engineering (CIVIL)',
  'Biotechnology Engineering (BTY)',
  'Cyber Security (CYBER)',
  'VLSI Design and Technology (VLSI)',
];

const GRAD_YEARS = ['2025', '2026', '2027', '2028', '2029'];

export default function AuthModal({ isOpen, onClose, theme = 'dark', initialMode = 'login', initialError = '' }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState(initialMode || 'login'); // 'login' | 'register' | 'reset'

  // Sub-view: Sign In with Member QR mode
  const [signInWithQr, setSignInWithQr] = useState(false);

  // Form Fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [branch, setBranch] = useState('');
  const [year, setYear] = useState('');
  const [usn, setUsn] = useState('');
  const [scannedMembershipId, setScannedMembershipId] = useState('');

  // Inline Validation Errors
  const [fieldErrors, setFieldErrors] = useState({});

  // Status & Feedback
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [qrScanning, setQrScanning] = useState(false);
  const [qrSuccessMessage, setQrSuccessMessage] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  // Scroll Indicators
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);

  // References
  const qrFileInputRef = useRef(null);
  const backdropRef = useRef(null);
  const modalCardRef = useRef(null);
  const scrollBodyRef = useRef(null);
  const errorAlertRef = useRef(null);

  // Scroll error alert into view so errors triggered from below-the-fold buttons (e.g. Google sign-in) are always visible
  useEffect(() => {
    if (isOpen && error) {
      errorAlertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isOpen, error]);

  const isLight = theme === 'light';
  const isReduced = prefersReducedMotion();

  // Reset errors and sync initial mode on open
  useEffect(() => {
    if (isOpen) {
      setLoading(false);
      setError(initialError || '');
      setFieldErrors({});
      setResetSent(false);
      setSignInWithQr(false);
      setQrSuccessMessage('');
      if (initialMode) setMode(initialMode);
    }
  }, [isOpen, initialMode, initialError]);

  // Clean form state and smooth scroll to top when switching tabs
  const handleTabSwitch = (newMode) => {
    setMode(newMode);
    setError('');
    setFieldErrors({});
    setResetSent(false);
    setSignInWithQr(false);
    setQrSuccessMessage('');
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // ─── Modal Entrance Animation, Body Lock, & Lenis Pause ────────────
  useEffect(() => {
    if (!isOpen) return;

    // 1. Lock standard body scroll
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // 2. Pause Lenis smooth scrolling so it does NOT hijack modal wheel events!
    const lenis = getLenis();
    lenis?.stop();

    // 3. Entrance animation
    const card = modalCardRef.current;
    if (isReduced) {
      if (backdropRef.current) gsap.set(backdropRef.current, { opacity: 1 });
      if (card) gsap.set(card, { opacity: 1 });
    } else {
      if (backdropRef.current) gsap.fromTo(backdropRef.current, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power2.out' });
      if (card) {
        gsap.fromTo(card, { opacity: 0, y: 44, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.75, ease: 'expo.out', clearProps: 'transform' });
        gsap.fromTo(card.querySelectorAll('.au-in'), { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.07, delay: 0.25, ease: 'power3.out' });
        gsap.fromTo(card.querySelectorAll('.au-art'), { opacity: 0, scale: 0.82 }, { opacity: 1, scale: 1, duration: 1.2, delay: 0.2, ease: 'expo.out' });
      }
    }

    return () => {
      document.body.style.overflow = originalOverflow;
      lenis?.start();
    };
  }, [isOpen, isReduced]);

  // Check scroll state for indicators
  const checkScrollState = () => {
    const el = scrollBodyRef.current;
    if (!el) return;
    const hasMoreDown = el.scrollHeight - el.scrollTop - el.clientHeight > 12;
    const hasMoreUp = el.scrollTop > 8;
    setCanScrollUp(hasMoreUp);
    setCanScrollDown(hasMoreDown);
  };

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(checkScrollState, 50);
    const el = scrollBodyRef.current;
    if (!el) return () => clearTimeout(timer);

    el.addEventListener('scroll', checkScrollState, { passive: true });
    window.addEventListener('resize', checkScrollState, { passive: true });

    return () => {
      clearTimeout(timer);
      el.removeEventListener('scroll', checkScrollState);
      window.removeEventListener('resize', checkScrollState);
    };
  }, [isOpen, mode, signInWithQr, qrSuccessMessage, error]);

  // Forward backdrop wheel events directly into the scroll body
  const handleBackdropWheel = (e) => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop += e.deltaY;
    }
  };

  // Close on Escape key
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    if (isOpen) window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const friendlyError = (code, message = '') => friendlyFirebaseAuthError(code, message);

  // ─── Real-time Inline Field Validation ─────────────────────────────
  const validateField = (field, val) => {
    const nextErrors = { ...fieldErrors };

    if (field === 'email') {
      const cleanVal = val.trim();
      if (!cleanVal) {
        nextErrors.email = 'Email address is required';
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanVal)) {
        nextErrors.email = 'Please enter a valid email address';
      } else if (mode === 'register' && !cleanVal.toLowerCase().endsWith(`@${ALLOWED_GOOGLE_DOMAIN}`)) {
        nextErrors.email = `Must be your official @${ALLOWED_GOOGLE_DOMAIN} address`;
      } else {
        delete nextErrors.email;
      }
    }

    if (field === 'password') {
      if (!val) {
        nextErrors.password = 'Password is required';
      } else if (mode === 'register' && val.length < 8) {
        nextErrors.password = 'Password must be at least 8 characters';
      } else if (val.length < 6) {
        nextErrors.password = 'Password must be at least 6 characters';
      } else {
        delete nextErrors.password;
      }
    }

    if (field === 'name') {
      if (!val.trim()) {
        nextErrors.name = 'Full name is required';
      } else {
        delete nextErrors.name;
      }
    }

    if (field === 'branch') {
      if (!val.trim()) {
        nextErrors.branch = 'Branch is required';
      } else {
        delete nextErrors.branch;
      }
    }

    if (field === 'year') {
      if (!val.trim()) {
        nextErrors.year = 'Graduation year is required';
      } else {
        delete nextErrors.year;
      }
    }

    if (field === 'usn') {
      const cleanUsn = val.trim();
      if (!cleanUsn) {
        nextErrors.usn = 'College USN is required';
      } else if (cleanUsn.length < 6) {
        nextErrors.usn = 'Please enter a valid USN (e.g. NN25CSE021)';
      } else {
        delete nextErrors.usn;
      }
    }

    setFieldErrors(nextErrors);
    return nextErrors;
  };

  // ─── Standard Form Submission ──────────────────────────────────────
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');

    // Sign Up Field Validation
    if (mode === 'register') {
      const cleanEmail = email.trim();
      const errs = {};
      if (!name.trim()) errs.name = 'Full name is required';
      if (!branch.trim()) errs.branch = 'Branch is required';
      if (!year.trim()) errs.year = 'Graduation year is required';
      if (!usn.trim()) errs.usn = 'College USN is required';
      if (!cleanEmail) errs.email = 'College email is required';
      else if (!cleanEmail.toLowerCase().endsWith(`@${ALLOWED_GOOGLE_DOMAIN}`)) {
        errs.email = `Must be your official @${ALLOWED_GOOGLE_DOMAIN} address`;
      }
      if (!password) errs.password = 'Password is required';
      else if (password.length < 8) errs.password = 'Password must be at least 8 characters';

      if (Object.keys(errs).length > 0) {
        setFieldErrors(errs);
        return;
      }
    }

    // Sign In Validation
    if (mode === 'login') {
      if (!email.trim() || !password) {
        setError('Please enter both your email address and password.');
        return;
      }
    }

    setLoading(true);

    try {
      if (mode === 'login') {
        const user = await loginWithEmail(email.trim(), password);
        if (!user.emailVerified) {
          await logoutUser();
          setError('Please verify your @nmamit.in email address before signing in. Check your inbox for the verification link.');
          return;
        }
        onClose?.();
      } else if (mode === 'register') {
        const user = await registerWithEmail(email.trim(), password, name.trim());
        await createUserProfile(user.uid, {
          name: name.trim(),
          email: user.email,
          collegeEmail: user.email,
          branch: branch.trim(),
          year: year.trim(),
          usn: usn.trim().toUpperCase(),
          membershipId: scannedMembershipId || usn.trim().toUpperCase(),
          role: 'student',
          photoURL: '',
          bio: scannedMembershipId ? `IEEE Member (ID: ${scannedMembershipId})` : '',
          skills: [],
          socials: {
            linkedin: '',
            github: '',
            instagram: '',
            website: '',
          },
          achievements: [],
        }).catch(() => {});
        await logoutUser();
        setMode('login');
        setPassword('');
        setQrSuccessMessage(`Account created! A verification link has been sent to ${user.email}. Please verify your email before signing in.`);
      } else if (mode === 'reset') {
        if (!email.trim()) {
          setError('Please enter your college email to receive a reset link.');
          setLoading(false);
          return;
        }
        await resetPassword(email.trim());
        setResetSent(true);
      }
    } catch (err) {
      setError(err?.code ? friendlyError(err.code) : (err?.message || friendlyError()));
    } finally {
      setLoading(false);
    }
  };

  // ─── Google Authentication ─────────────────────────────────────────
  const handleGoogle = async () => {
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      const user = await loginWithGoogle();
      if (!user) {
        // Redirect fallback started; browser will navigate to Google
        return;
      }
      await finalizeGoogleSignIn(user);
      onClose?.();
    } catch (err) {
      setError(err?.code ? friendlyError(err.code, err?.message) : (err?.message || friendlyError()));
    } finally {
      setLoading(false);
    }
  };

  // ─── QR Code Processing for Sign In & Sign Up ──────────────────────
  const processQrFile = async (file) => {
    if (!file) return;

    setError('');
    setQrSuccessMessage('');
    setQrScanning(true);

    try {
      const rawPayload = await decodeQrFromImage(file);
      const member = await resolveMemberQrPayload(rawPayload);

      // Security: QR cards cannot bypass college authentication.
      // Populate registration details so the student can complete verified @nmamit.in signup,
      // or sign in with Google/email and link their pass from the Profile page.
      if (member.name && !isUrlLike(member.name)) setName(member.name);
      if (member.usn) setUsn(member.usn);
      if (member.branch) setBranch(member.branch);
      if (member.year) setYear(member.year);
      if (member.email) setEmail(member.email);
      if (member.membershipId) setScannedMembershipId(member.membershipId);

      if (member.usn && (!member.branch || !member.year)) {
        const parsed = parseNmamitIdentity(`${member.usn} ${member.name || ''}`);
        if (parsed) {
          if (!member.branch && parsed.branchName) setBranch(parsed.branchName);
          if (!member.year && parsed.yearLabel) setYear(parsed.yearLabel);
        }
      }

      setFieldErrors({});
      if (mode === 'login' || signInWithQr) {
        setSignInWithQr(false);
        setMode('register');
        setQrSuccessMessage(
          `Pass details loaded (${member.name || member.usn}${member.membershipId ? ` · Member #${member.membershipId}` : ''}). Create or sign into your verified @nmamit.in account to access your profile.`
        );
      } else {
        setQrSuccessMessage(
          `Autofilled details for ${member.name || member.usn} (Member #${member.membershipId}). Verify your USN and create a password to finish.`
        );
      }
    } catch (err) {
      setError(err.message || 'Could not read a valid IEEE QR code from this image. Please ensure the QR is clear and well-lit.');
    } finally {
      setQrScanning(false);
      if (qrFileInputRef.current) qrFileInputRef.current.value = '';
    }
  };

  const handleQrFileInput = (e) => {
    const file = e.target.files?.[0];
    if (file) processQrFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processQrFile(file);
  };

  const NOTCH = 'polygon(0 0, 100% 0, 100% calc(100% - 34px), calc(100% - 34px) 100%, 0 100%)';
  const muted = 'text-slate-600 dark:text-white/65';
  const headline = {
    login: signInWithQr ? ['Scan', 'in.'] : ['Welcome', 'back.'],
    register: ['Join the', 'circuit.'],
    reset: ['Regain', 'access.'],
  }[mode];
  const PERKS = ['Register for events in one tap', 'Member-only resources & passes', 'Your branch profile & certificates'];
  const actionBtn = 'flex h-12 w-full items-center justify-center gap-3 border font-sans text-[12px] font-semibold uppercase tracking-[0.08em] transition-colors disabled:opacity-50 border-slate-300 text-slate-800 hover:border-[#0090FF] hover:text-[#0090FF] dark:border-white/25 dark:text-white dark:hover:border-[#00B0F7] dark:hover:text-[#00B0F7]';

  return (
    <div
      ref={backdropRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      data-lenis-prevent="true"
      onWheel={handleBackdropWheel}
      className="fixed inset-0 z-[100] flex cursor-pointer items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        ref={modalCardRef}
        data-lenis-prevent="true"
        onClick={(e) => e.stopPropagation()}
        className={`relative grid h-[min(94vh,820px)] w-full max-w-[1020px] grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] cursor-default overflow-hidden border shadow-[0_40px_90px_-20px_rgba(0,0,0,0.85)] md:grid-cols-[0.86fr_1fr] ${isLight ? 'border-slate-300 bg-[#f7f6f3] text-slate-900' : 'border-white/20 bg-[#0a0f14] text-white'}`}
        style={{ clipPath: NOTCH }}
      >
        {/* Datalists for quick & accurate branch/year selection */}
        <datalist id="auth-branch-list">{COMMON_BRANCHES.map((b) => <option key={b} value={b} />)}</datalist>
        <datalist id="auth-year-list">{GRAD_YEARS.map((y) => <option key={y} value={y} />)}</datalist>

        {/* Hidden file input for QR code scanning */}
        <input ref={qrFileInputRef} type="file" accept="image/png,image/jpeg,image/jpg,image/webp" className="hidden" onChange={handleQrFileInput} />

        {/* ───────── LEFT: brand artwork (md+) ───────── */}
        <aside className="keep-dark relative hidden min-h-0 overflow-hidden bg-[#06090c] text-white md:flex md:flex-col md:justify-between">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.8) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.8) 1px, transparent 1px)', backgroundSize: '56px 56px' }} />
          <div aria-hidden="true" className="pointer-events-none absolute -right-px top-0 h-[13%] w-[17%] bg-gradient-to-br from-[#00b0f7] via-[#0090ff] to-[#0058d6]" style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 0)' }} />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-px -left-px h-[7%] w-[14%] bg-gradient-to-br from-[#0090ff] to-[#0058d6]" style={{ clipPath: 'polygon(0 0, 100% 100%, 0 100%)' }} />

          <div className="relative flex items-start justify-between px-8 pt-8 font-mono text-[10px] font-normal uppercase tracking-[0.14em] text-white/70">
            <span>[&nbsp;Member portal&nbsp;]</span>
            <span className="mr-9 text-right leading-5">13.1831° N<br />74.9347° E</span>
          </div>

          <div className="au-art relative mx-auto my-1 aspect-square w-[min(70%,310px)] shrink"><LogoArt className="h-full w-full" parallax={false} /></div>

          <div className="relative px-8 pb-10">
            <h3 key={`${mode}-${signInWithQr}`} className="display au-swap text-white" style={{ fontSize: 'clamp(2.3rem, 3.6vw, 3.4rem)' }}>
              {headline[0]}<br /><span className="bg-gradient-to-r from-[#00b0f7] to-[#0090ff] bg-clip-text pr-[0.08em] text-transparent">{headline[1]}</span>
            </h3>
            <ul className="mt-6 space-y-2.5">
              {PERKS.map((p) => (
                <li key={p} className="flex items-center gap-3 text-[13px] text-white/80"><Check size={14} className="shrink-0 text-[#00b0f7]" />{p}</li>
              ))}
            </ul>
          </div>
        </aside>

        {/* ───────── RIGHT: the form ───────── */}
        <div className="relative flex min-h-0 min-w-0 flex-col">
          <div className="shrink-0 px-6 pt-6 sm:px-10 sm:pt-8">
            <div className="au-in flex items-start justify-between gap-4">
              <div>
                <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#0090FF]">[&nbsp;STB 60002&nbsp;]</div>
                <div className={`mt-1.5 text-[13px] font-semibold ${isLight ? 'text-slate-800' : 'text-white/90'}`}>IEEE NMAMIT · Student Branch Portal</div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className={`grid h-10 w-10 shrink-0 place-items-center border transition-colors ${isLight ? 'border-slate-300 text-slate-500 hover:border-[#0090FF] hover:text-[#0090FF]' : 'border-white/25 text-white/70 hover:border-[#00B0F7] hover:text-[#00B0F7]'}`}
              >
                <X size={18} />
              </button>
            </div>

            {mode !== 'reset' && !signInWithQr && (
              <div role="tablist" aria-label="Authentication mode" className="au-in mt-6 flex gap-2.5">
                {[['login', 'Sign in'], ['register', 'Create account']].map(([m, l]) => (
                  <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => handleTabSwitch(m)} className="flex-1">
                    <span className={`skew-frame block border py-3 text-center transition-colors duration-300 ${mode === m ? 'border-[#0090FF] bg-[#0090FF] text-white' : isLight ? 'border-slate-300 text-slate-600 hover:border-[#0090FF] hover:text-slate-900' : 'border-white/25 text-white/70 hover:border-[#00B0F7] hover:text-white'}`}>
                      <span className="unskew block font-sans text-[11px] font-semibold uppercase tracking-[0.08em]">{l}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* scroll area */}
          <div
            ref={scrollBodyRef}
            tabIndex={0}
            data-lenis-prevent="true"
            className="auth-card-scroll relative min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-6 pb-8 pt-6 focus:outline-none sm:px-10"
          >
            <div key={`${mode}-${signInWithQr}`} className="au-swap">
              <h2 id="auth-modal-title" className={`display ${isLight ? 'text-slate-900' : 'text-white'}`} style={{ fontSize: 'clamp(2.1rem, 3.6vw, 3rem)' }}>
                {mode === 'login' && (signInWithQr ? 'Member pass' : 'Sign in')}
                {mode === 'register' && 'Create account'}
                {mode === 'reset' && 'Reset password'}
              </h2>
              <p className={`mt-3 max-w-md text-[13px] leading-relaxed ${muted}`}>
                {mode === 'login' && !signInWithQr && 'Access registered events, member resources, and your branch profile.'}
                {mode === 'login' && signInWithQr && 'Upload or drop your IEEE digital pass to authenticate immediately.'}
                {mode === 'register' && 'Register with your NMAMIT credentials to activate membership access.'}
                {mode === 'reset' && 'Enter your registered college email and we will send a password reset link.'}
              </p>
            </div>

            {qrSuccessMessage && (
              <div role="status" className="flex items-center gap-3 border-l-[3px] border-emerald-500 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 size={16} className="shrink-0" />
                <span className="font-medium leading-snug">{qrSuccessMessage}</span>
              </div>
            )}

            {error && (
              <div ref={errorAlertRef} role="alert" className="flex items-start gap-3 border-l-[3px] border-rose-500 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                <span className="leading-snug">{error}</span>
              </div>
            )}

            {mode === 'reset' && resetSent ? (
              <div className="space-y-5">
                <div className="border-l-[3px] border-emerald-500 bg-emerald-500/10 p-5 text-xs leading-relaxed text-emerald-800 dark:text-emerald-300">
                  <p className="mb-1.5 flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em]"><CheckCircle2 size={15} />Reset link sent</p>
                  <p>We have dispatched a reset link to <span className="font-semibold underline">{email}</span>. Please check your inbox and spam folder.</p>
                </div>
                <button type="button" onClick={() => handleTabSwitch('login')} className={actionBtn}><ArrowLeft size={14} /><span>Return to sign in</span></button>
              </div>
            ) : mode === 'login' && signInWithQr ? (
              /* ───── SIGN IN WITH MEMBER QR (drag & drop / browse) ───── */
              <div className="space-y-4">
                <div
                  onClick={() => qrFileInputRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={handleDrop}
                  className={`hud-card relative cursor-pointer border border-dashed px-6 py-9 text-center transition-colors ${isDragOver ? 'border-[#0090FF] bg-[#0090FF]/10' : isLight ? 'border-slate-400 bg-white hover:border-[#0090FF]' : 'border-white/30 bg-white/[0.04] hover:border-[#00B0F7]'}`}
                >
                  <div className="mx-auto mb-4 grid h-14 w-14 place-items-center border border-[#0090FF]/50 bg-[#0090FF]/10 text-[#0090FF]">
                    {qrScanning ? <Loader2 size={24} className="animate-spin" /> : <QrCode size={24} />}
                  </div>
                  <p className={`font-mono text-[11px] font-bold uppercase tracking-[0.18em] ${isLight ? 'text-slate-900' : 'text-white'}`}>{qrScanning ? 'Verifying member pass…' : 'Upload IEEE member pass'}</p>
                  <p className={`mx-auto mt-2 max-w-xs text-xs leading-relaxed ${muted}`}>Drag and drop your badge image here, or browse from your device (PNG, JPG, WebP up to 10 MB).</p>
                  <span className="btn-outline mt-5 !py-2.5">
                    <UploadCloud size={14} /> Browse image
                  </span>
                </div>
                <button type="button" onClick={() => setSignInWithQr(false)} className={`flex w-full items-center justify-center gap-2 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] transition-colors ${isLight ? 'text-slate-500 hover:text-slate-900' : 'text-white/60 hover:text-white'}`}>
                  <ArrowLeft size={13} /><span>Back to email &amp; password</span>
                </button>
              </div>
            ) : (
              /* ───── STANDARD CREDENTIAL FORMS (sign in / sign up / reset) ───── */
              <form onSubmit={handleSubmit} className="space-y-4" noValidate={false}>
                {mode === 'register' && (
                  <div className={`flex items-center justify-between gap-3 border-l-[3px] border-[#0090FF] px-4 py-3 text-xs ${isLight ? 'bg-white' : 'bg-white/[0.05]'}`}>
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="grid h-9 w-9 shrink-0 place-items-center bg-[#0090FF]/15 text-[#0090FF]">{qrScanning ? <Loader2 size={16} className="animate-spin" /> : <QrCode size={16} />}</div>
                      <div className="min-w-0">
                        <p className={`truncate font-semibold ${isLight ? 'text-slate-800' : 'text-white'}`}>Have an IEEE QR pass?</p>
                        <p className={`truncate text-[11px] ${muted}`}>Autofill your student profile in one click</p>
                      </div>
                    </div>
                    <button type="button" onClick={() => qrFileInputRef.current?.click()} disabled={qrScanning} className="shrink-0 border-b border-[#0090FF] pb-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#0090FF] transition-colors hover:text-[#00B0F7]">
                      {qrScanning ? 'Reading…' : 'Upload'}
                    </button>
                  </div>
                )}

                {mode === 'register' && (
                  <>
                    <FloatingLabelInput
                      id="reg-name" label="Full Name" icon={User} placeholder="e.g., Alan Turing" value={name}
                      onChange={(e) => { setName(e.target.value); if (fieldErrors.name) validateField('name', e.target.value); }}
                      onBlur={(e) => validateField('name', e.target.value)} error={fieldErrors.name} required theme={theme}
                    />
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <FloatingLabelInput
                        id="reg-branch" label="Branch" icon={Building2} placeholder="e.g., CSE" list="auth-branch-list" value={branch}
                        onChange={(e) => { setBranch(e.target.value); if (fieldErrors.branch) validateField('branch', e.target.value); }}
                        onBlur={(e) => validateField('branch', e.target.value)} error={fieldErrors.branch} required theme={theme}
                      />
                      <FloatingLabelInput
                        id="reg-year" label="Grad Year" icon={GraduationCap} placeholder="e.g., 2027" list="auth-year-list" value={year}
                        onChange={(e) => { setYear(e.target.value); if (fieldErrors.year) validateField('year', e.target.value); }}
                        onBlur={(e) => validateField('year', e.target.value)} error={fieldErrors.year} required theme={theme}
                      />
                    </div>
                    <FloatingLabelInput
                      id="reg-usn" label="College USN" icon={Hash} placeholder="e.g., NN25CSE021" value={usn}
                      onChange={(e) => { const val = e.target.value.toUpperCase(); setUsn(val); if (fieldErrors.usn) validateField('usn', val); }}
                      onBlur={(e) => validateField('usn', e.target.value)} error={fieldErrors.usn} required theme={theme}
                    />
                  </>
                )}

                <FloatingLabelInput
                  id="auth-email" type="email" label={mode === 'register' ? 'College Email (@nmamit.in)' : 'College Email'} icon={Mail} placeholder="you@nmamit.in" value={email}
                  onChange={(e) => { setEmail(e.target.value); if (fieldErrors.email) validateField('email', e.target.value); }}
                  onBlur={(e) => validateField('email', e.target.value)} error={fieldErrors.email}
                  helperText={mode === 'register' ? 'Must be your official @nmamit.in address' : ''} required theme={theme}
                />

                {mode !== 'reset' && (
                  <FloatingLabelInput
                    id="auth-password" type="password" label="Password" icon={Lock} placeholder={mode === 'register' ? 'Create a secure password' : '••••••••'} value={password}
                    onChange={(e) => { setPassword(e.target.value); if (fieldErrors.password) validateField('password', e.target.value); }}
                    onBlur={(e) => { if (mode === 'register') validateField('password', e.target.value); }}
                    error={fieldErrors.password} helperText={mode === 'register' ? 'Minimum 8 characters' : ''} required theme={theme}
                  />
                )}

                {mode === 'login' && (
                  <div className="flex justify-end">
                    <button type="button" onClick={() => { setMode('reset'); setError(''); }} className="border-b border-transparent pb-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#0090FF] transition-colors hover:border-[#0090FF]">
                      Forgot password?
                    </button>
                  </div>
                )}

                <button type="submit" disabled={loading} className="btn-primary w-full !py-4 disabled:pointer-events-none disabled:opacity-50">
                  {loading ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>{mode === 'login' && 'Signing in…'}{mode === 'register' && 'Creating account…'}{mode === 'reset' && 'Sending link…'}</span>
                    </>
                  ) : (
                    <>
                      {mode === 'login' && <LogIn size={15} />}
                      {mode === 'register' && <UserPlus size={15} />}
                      <span>{mode === 'login' && 'Sign in'}{mode === 'register' && 'Create branch account'}{mode === 'reset' && 'Send reset link'}</span>
                    </>
                  )}
                </button>
              </form>
            )}

            {/* secondary actions */}
            {mode !== 'reset' && !signInWithQr && (
              <div>
                <div className="my-6 flex items-center gap-4">
                  <span className={`h-px flex-1 ${isLight ? 'bg-slate-300' : 'bg-white/15'}`} />
                  <span className={`font-mono text-[10px] font-bold uppercase tracking-[0.22em] ${isLight ? 'text-slate-500' : 'text-white/50'}`}>or continue with</span>
                  <span className={`h-px flex-1 ${isLight ? 'bg-slate-300' : 'bg-white/15'}`} />
                </div>

                <div className="space-y-3">
                  {mode === 'login' && (
                    <button type="button" onClick={() => setSignInWithQr(true)} className={actionBtn}>
                      <QrCode size={16} className="text-[#0090FF]" /><span>Sign in with member QR</span>
                    </button>
                  )}
                  <button type="button" onClick={handleGoogle} disabled={loading} className={actionBtn}>
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                    </svg>
                    <span>Continue with Google</span>
                  </button>
                </div>

                <p className={`mt-4 text-center font-mono text-[10px] uppercase tracking-[0.16em] ${isLight ? 'text-slate-500' : 'text-white/45'}`}>
                  Restricted to @{ALLOWED_GOOGLE_DOMAIN} college accounts
                </p>
              </div>
            )}

            {mode === 'reset' && !resetSent && (
              <div className="text-center">
                <button type="button" onClick={() => handleTabSwitch('login')} className={`inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] transition-colors ${isLight ? 'text-slate-500 hover:text-slate-900' : 'text-white/60 hover:text-white'}`}>
                  <ArrowLeft size={13} /><span>Back to sign in</span>
                </button>
              </div>
            )}

            <div className="h-6 shrink-0" />
          </div>

          {/* scroll fade (when more content is below) */}
          {canScrollDown && (
            <div className={`pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t transition-opacity duration-200 ${isLight ? 'from-[#f7f6f3] via-[#f7f6f3]/80 to-transparent' : 'from-[#0a0f14] via-[#0a0f14]/80 to-transparent'}`} />
          )}
        </div>
      </div>
    </div>
  );
}
