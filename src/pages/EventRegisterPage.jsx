import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Clock,
  MapPin,
  User,
  CreditCard,
  GraduationCap,
  Building2,
  Mail,
  Phone,
  CheckCircle2,
  Sparkles,
  Ticket,
  Printer,
  Share2,
  ExternalLink,
  AlertCircle
} from 'lucide-react';
import { EVENTS_DATA } from '../data/events.js';
import { parseNmamitUsn } from '../lib/nmamitId.js';
import { authorizedFetch } from '../lib/firebase.js';
import { isUpcomingNow } from '../components/events/eventUtils.js';
import Reveal from '../components/Reveal';

const BRANCH_OPTIONS = [
  'Computer Science and Engineering (CSE)',
  'Information Science and Engineering (ISE)',
  'Artificial Intelligence and Machine Learning (AIML)',
  'Artificial Intelligence and Data Science (AIDS)',
  'Electronics and Communication Engineering (ECE)',
  'Advanced Communication Technology (ACT)',
  'VLSI Design and Technology (VLSI)',
  'Electrical and Electronics Engineering (EEE)',
  'Mechanical Engineering (ME)',
  'Civil Engineering (CIVIL)',
  'Biotechnology Engineering (BT)',
  'Robotics and Artificial Intelligence (RAI)',
  'Computer and Communication Engineering (CCE)',
  'Cyber Security (CY)',
  'Master of Computer Applications (MCA)',
  'Other Engineering / Science'
];

const YEAR_OPTIONS = [
  '1st Year (First Year / BE)',
  '2nd Year (Sophomore / BE)',
  '3rd Year (Pre-Final / BE)',
  '4th Year (Final Year / BE)',
  'Post-Graduate (M.Tech / MCA / PhD)'
];

function formatDisplayDate(dateString) {
  if (!dateString) return 'Date TBA';
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return dateString;
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

export default function EventRegisterPage({ onNavigate, authUser, authLoading = false, onOpenAuth }) {
  const { eventId } = useParams();
  const navigate = useNavigate();

  // Find the event by id (also allow isolated QA E2E fixture when built under VITE_QA_TEST_EVENT)
  const event = useMemo(() => {
    const idLower = String(eventId).toLowerCase();
    if (import.meta.env.VITE_QA_TEST_EVENT === 'true' && idLower === 'qa-hackathon-2027') {
      return {
        id: 'qa-hackathon-2027',
        title: 'QA Hackathon 2027',
        category: 'Hackathon',
        date: '2027-06-15T09:00:00Z',
        venue: 'NMAMIT Campus',
        time: '09:00 AM IST',
        description: 'Automated QA E2E test event.',
        isFlagship: true,
      };
    }
    return EVENTS_DATA.find((e) => String(e.id).toLowerCase() === idLower);
  }, [eventId]);

  // Form State
  const [formData, setFormData] = useState({
    name: authUser?.displayName || authUser?.name || '',
    usn: authUser?.usn || '',
    year: authUser?.year || '',
    branch: authUser?.branch || '',
    email: authUser?.email || '',
    phone: '',
    isIeeeMember: Boolean(authUser?.membershipId),
    membershipId: authUser?.membershipId || ''
  });

  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [checkingExisting, setCheckingExisting] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [ticketDetails, setTicketDetails] = useState(null);
  const [ticketValidation, setTicketValidation] = useState({ loading: false, valid: null, status: '', error: '' });
  const [posterFailed, setPosterFailed] = useState(false);

  useEffect(() => {
    setPosterFailed(false);
  }, [event?.id]);

  // Sync authUser into empty form fields if auth hydrates after mount
  useEffect(() => {
    if (!authUser) return;
    setFormData((prev) => ({
      ...prev,
      name: prev.name || authUser.displayName || authUser.name || '',
      usn: prev.usn || authUser.usn || '',
      year: prev.year || authUser.year || '',
      branch: prev.branch || authUser.branch || '',
      email: authUser.role !== 'admin' && authUser.email ? authUser.email : (prev.email || authUser.email || ''),
      isIeeeMember: prev.isIeeeMember || Boolean(authUser.membershipId),
      membershipId: prev.membershipId || authUser.membershipId || '',
    }));
  }, [authUser]);

  const verifyGeneratedTicket = useCallback(async (ticketId) => {
    if (!ticketId) return;
    setTicketValidation((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const res = await authorizedFetch(`/api/events/tickets/${encodeURIComponent(ticketId)}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || `Ticket validation failed (HTTP ${res.status}).`);
      }
      if (data?.registration) {
        setTicketDetails((prev) => ({ ...(prev || {}), ...data.registration }));
      }
      setTicketValidation({
        loading: false,
        valid: Boolean(data?.valid),
        status: data?.status || data?.registration?.status || 'CONFIRMED',
        error: '',
      });
    } catch (err) {
      setTicketValidation({
        loading: false,
        valid: null,
        status: '',
        error: err instanceof TypeError ? 'Unable to reach ticket validation server.' : (err?.message || 'Ticket validation failed.'),
      });
    }
  }, []);

  // Check if the currently authenticated user has already registered for this event
  useEffect(() => {
    let active = true;
    if (authLoading) return () => { active = false; };

    if (!eventId || !authUser?.uid) {
      setTicketDetails(null);
      setIsSuccess(false);
      setCheckingExisting(false);
      setLookupError('');
      setTicketValidation({ loading: false, valid: null, status: '', error: '' });
      return () => {
        active = false;
      };
    }

    setCheckingExisting(true);
    setLookupError('');

    authorizedFetch(`/api/events/registrations?eventId=${encodeURIComponent(eventId)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(json?.error || `Failed to verify registration status (HTTP ${res.status}).`);
        }
        return json;
      })
      .then((data) => {
        if (!active) return;
        const found = Array.isArray(data?.data) && data.data.length > 0 ? data.data[0] : null;
        if (found) {
          setTicketDetails(found);
          setIsSuccess(true);
          setTicketValidation({ loading: false, valid: found.status !== 'CANCELLED', status: found.status || 'CONFIRMED', error: '' });
        }
      })
      .catch((err) => {
        if (!active) return;
        setLookupError(
          err instanceof TypeError
            ? 'Unable to reach server to check existing registration.'
            : err?.message || 'Could not check your registration status.'
        );
      })
      .finally(() => {
        if (active) setCheckingExisting(false);
      });

    return () => {
      active = false;
    };
  }, [authLoading, eventId, authUser?.uid]);

  // Auto-detect branch and year from USN when typed
  const handleUsnChange = (val) => {
    const uppercaseVal = val.toUpperCase().trim();
    setFormData((prev) => {
      const next = { ...prev, usn: uppercaseVal };
      const parsed = parseNmamitUsn(uppercaseVal);
      if (parsed) {
        if (!prev.year && parsed.yearLabel) {
          const yearNeedle = parsed.yearLabel.toLowerCase();
          const matchedYear = YEAR_OPTIONS.find((y) =>
            y.toLowerCase().startsWith(yearNeedle)
          );
          if (matchedYear) next.year = matchedYear;
        }
        if (!prev.branch && parsed.branchName) {
          const matchedBranch = BRANCH_OPTIONS.find((b) =>
            b.toLowerCase().includes(parsed.branchName.toLowerCase()) ||
            b.toLowerCase().includes(`(${parsed.branchCode.toLowerCase()})`)
          );
          if (matchedBranch) next.branch = matchedBranch;
        }
      }
      return next;
    });

    if (errors.usn) {
      validateField('usn', uppercaseVal);
    }
  };

  // Field validation logic
  const validateField = (field, value) => {
    let err = '';
    const trimmed = typeof value === 'string' ? value.trim() : value;

    switch (field) {
      case 'name':
        if (!trimmed) {
          err = 'Full name is required';
        } else if (trimmed.length < 2) {
          err = 'Name must be at least 2 characters';
        } else if (!/^[a-zA-Z\s.'-]+$/.test(trimmed)) {
          err = 'Name should only contain letters and standard characters';
        }
        break;

      case 'usn':
        if (!trimmed) {
          err = 'USN (University Seat Number) is required';
        } else {
          const usnClean = trimmed.replace(/\s+/g, '').toUpperCase();
          // College format check: 4NM, NN, NNM or standard 10-char USN
          const isValidCollegeUsn = /^(?:4NM|NNM|NN)\d{2}[A-Z]{2,5}\d{2,4}$/i.test(usnClean);
          const isGenericUsn = /^[0-9A-Z]{8,12}$/i.test(usnClean);
          if (!isValidCollegeUsn && !isGenericUsn) {
            err = 'Enter a valid USN (e.g., 4NM22CS001, NN25CSE021)';
          }
        }
        break;

      case 'year':
        if (!trimmed) {
          err = 'Please select your current year of study';
        }
        break;

      case 'branch':
        if (!trimmed) {
          err = 'Please select your branch / department';
        }
        break;

      case 'email':
        if (!trimmed) {
          err = 'College or primary email is required';
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
          err = 'Please enter a valid email address';
        } else if (
          authUser?.email &&
          authUser.role !== 'admin' &&
          trimmed.toLowerCase() !== authUser.email.toLowerCase()
        ) {
          err = `Email must match your signed-in account (${authUser.email})`;
        }
        break;

      case 'phone':
        if (trimmed && !/^\d{10}$/.test(trimmed.replace(/\D/g, ''))) {
          err = 'Phone number must be 10 digits';
        }
        break;

      default:
        break;
    }

    setErrors((prev) => ({ ...prev, [field]: err }));
    return err;
  };

  const handleBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    validateField(field, formData[field]);
  };

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      validateField(field, value);
    }
  };

  // Validate entire form
  const validateForm = () => {
    const fieldsToValidate = ['name', 'usn', 'year', 'branch', 'email'];
    const newErrors = {};
    fieldsToValidate.forEach((f) => {
      const err = validateField(f, formData[f]);
      if (err) newErrors[f] = err;
    });

    if (formData.phone) {
      const phoneErr = validateField('phone', formData.phone);
      if (phoneErr) newErrors.phone = phoneErr;
    }

    setTouched({
      name: true,
      usn: true,
      year: true,
      branch: true,
      email: true,
      phone: true
    });

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Submit Handler
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting || submitLockRef.current) {
      return;
    }

    if (!authUser?.uid) {
      setErrors((prev) => ({
        ...prev,
        submit: 'Please sign in with your verified @nmamit.in college account to complete registration.',
      }));
      onOpenAuth?.('login');
      return;
    }

    if (!validateForm()) {
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setErrors((prev) => ({ ...prev, submit: '' }));

    const requestPayload = {
      name: formData.name.trim(),
      usn: formData.usn.trim().toUpperCase(),
      year: formData.year,
      branch: formData.branch,
      email: formData.email.trim(),
      phone: formData.phone.trim(),
      isIeeeMember: formData.isIeeeMember,
      membershipId: formData.membershipId.trim(),
    };

    try {
      const response = await authorizedFetch(
        `/api/events/${encodeURIComponent(event?.id || eventId)}/register`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestPayload),
        }
      );

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 401) {
          onOpenAuth?.('login');
        } else if (response.status === 409) {
          // Retrieve existing persisted ticket instead of showing stale error
          const existingRes = await authorizedFetch(
            `/api/events/registrations?eventId=${encodeURIComponent(event?.id || eventId)}`
          ).catch(() => null);
          const existingJson = existingRes?.ok ? await existingRes.json().catch(() => null) : null;
          if (Array.isArray(existingJson?.data) && existingJson.data.length > 0) {
            const recovered = existingJson.data[0];
            setTicketDetails(recovered);
            setIsSuccess(true);
            setTicketValidation({ loading: false, valid: recovered.status !== 'CANCELLED', status: recovered.status || 'CONFIRMED', error: '' });
            return;
          }
        }
        throw new Error(payload?.error || `Registration failed (HTTP ${response.status}).`);
      }

      const registrationRecord = {
        ...payload.registration,
        eventTime: event?.time || 'TBA',
        eventCategory: event?.category || 'Workshop',
      };

      try {
        const stored = localStorage.getItem('ieee_registered_events');
        const existingList = stored ? JSON.parse(stored) : [];
        const targetEventId = String(registrationRecord.eventId).toLowerCase();
        const updated = [
          registrationRecord,
          ...(Array.isArray(existingList) ? existingList : []).filter(
            (r) =>
              !(
                String(r.eventId).toLowerCase() === targetEventId &&
                (r.userUid === authUser.uid || r.email?.toLowerCase() === registrationRecord.email?.toLowerCase())
              )
          ),
        ];
        localStorage.setItem('ieee_registered_events', JSON.stringify(updated));
      } catch {
        // ignore storage errors
      }

      setTicketDetails(registrationRecord);
      setIsSuccess(true);
      setTicketValidation({ loading: false, valid: true, status: registrationRecord.status || 'CONFIRMED', error: '' });
      verifyGeneratedTicket(registrationRecord.ticketId);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        submit:
          err instanceof TypeError
            ? 'Unable to reach the registration server. Please check your connection and try again.'
            : err?.message || 'Failed to complete registration. Please try again.',
      }));
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  // If event not found
  if (!event) {
    return (
      <div className="min-h-screen pt-36 pb-20 px-6 max-w-4xl mx-auto flex flex-col items-center justify-center text-center">
        <div className="w-16 h-16 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-500 flex items-center justify-center mb-6">
          <AlertCircle size={32} />
        </div>
        <h1 className="font-heading font-extrabold text-3xl sm:text-4xl text-slate-900 dark:text-white mb-3">
          Event Not Found
        </h1>
        <p className="text-slate-600 dark:text-zinc-400 max-w-md mb-8">
          The event requested could not be identified or might have been relocated in the active catalog.
        </p>
        <Link
          to="/events"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-[2px] bg-ieee-blue dark:bg-ieee-teal text-white dark:text-black font-bold text-xs uppercase tracking-widest hover:opacity-90 transition-opacity"
        >
          <ArrowLeft size={16} />
          <span>Return to Events Directory</span>
        </Link>
      </div>
    );
  }

  const imageUrl = event.image || event.poster || event.posterImage;
  const isComingSoon = Boolean(event?.registrationComingSoon);
  const registrationOpen = isUpcomingNow(event) && !isComingSoon;

  return (
    <div className="relative min-h-screen pt-28 sm:pt-36 pb-24 overflow-hidden selection:bg-ieee-blue/20 isolate z-10">
      {/* Background glow effects */}
      <div className="absolute top-20 left-1/4 -translate-x-1/2 w-[500px] h-[500px] bg-gradient-to-tr from-ieee-blue/15 via-[#00B0F7]/10 to-transparent blur-[140px] pointer-events-none -z-10 rounded-full" />
      <div className="absolute bottom-20 right-1/4 translate-x-1/2 w-[450px] h-[450px] bg-gradient-to-br from-ieee-teal/15 via-transparent to-transparent blur-[130px] pointer-events-none -z-10 rounded-full" />

      <div className="max-w-6xl mx-auto px-5 sm:px-8">
        {/* Navigation Breadcrumb */}
        <div className="mb-8">
          <Link
            to="/events"
            className="inline-flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 hover:text-ieee-blue dark:hover:text-ieee-teal transition-colors group"
          >
            <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
            <span>Back to All Events</span>
          </Link>
        </div>

        {/* =========================================================================
            SUCCESS SCREEN (Successfully Registered)
           ========================================================================= */}
        {isSuccess && ticketDetails ? (
          <Reveal>
            <div className="max-w-3xl mx-auto">
              {/* Confirmed Banner */}
              <div className="relative rounded-3xl bg-white/80 dark:bg-zinc-900/90 backdrop-blur-2xl border border-emerald-500/30 dark:border-emerald-500/20 shadow-2xl overflow-hidden p-6 sm:p-10 text-center">
                <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 mb-6 mx-auto">
                  <CheckCircle2 size={36} className="animate-pulse" />
                </div>

                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[2px] text-[10px] font-mono font-medium uppercase tracking-[0.14em] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 mb-3">
                  <Sparkles size={12} />
                  <span>Registration Confirmed</span>
                </div>

                <h1 className="font-heading font-extrabold text-3xl sm:text-4xl text-slate-900 dark:text-white tracking-tight mb-3">
                  Successfully Registered!
                </h1>
                <p className="text-slate-600 dark:text-zinc-300 text-sm sm:text-base max-w-lg mx-auto mb-8 leading-relaxed">
                  Your seat for <strong className="text-slate-900 dark:text-white font-semibold">{ticketDetails.eventTitle}</strong> has been secured. Your digital entry pass is generated below.
                </p>

                {/* Digital Ticket Pass Card */}
                <div className="hud-card relative bg-gradient-to-br from-slate-900 via-slate-950 to-black text-white rounded-2xl border border-electric/30 p-6 sm:p-8 text-left shadow-2xl overflow-hidden mb-8">
                  {/* Decorative circuit pattern overlay */}
                  <div className="absolute inset-0 bg-[radial-gradient(#0090FF_1px,transparent_1px)] [background-size:16px_16px] opacity-20 pointer-events-none" />
                  
                  {/* Ticket Header */}
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-white/10">
                    <div>
                      <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-ieee-teal block mb-1">
                        IEEE Student Branch NMAMIT · Pass #{ticketDetails.ticketId}
                      </span>
                      <h3 className="font-heading font-bold text-xl sm:text-2xl text-white">
                        {ticketDetails.eventTitle}
                      </h3>
                    </div>
                    <div className="shrink-0 flex items-center gap-2">
                      <span className={`px-3 py-1.5 rounded-[2px] border text-[10px] font-mono font-bold uppercase tracking-widest ${
                        ticketValidation.status === 'CANCELLED'
                          ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                          : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                      }`}>
                        {ticketValidation.status || ticketDetails.status || 'CONFIRMED'}
                      </span>
                      <button
                        type="button"
                        onClick={() => verifyGeneratedTicket(ticketDetails.ticketId)}
                        disabled={ticketValidation.loading}
                        className="px-2.5 py-1.5 rounded-[2px] border border-white/20 text-[10px] font-mono uppercase tracking-wider text-slate-200 hover:border-ieee-teal hover:text-ieee-teal transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {ticketValidation.loading ? 'Validating...' : 'Validate'}
                      </button>
                    </div>
                  </div>
                  {ticketValidation.error && (
                    <div className="relative z-10 mt-3 text-xs font-mono text-rose-400">
                      {ticketValidation.error}
                    </div>
                  )}

                  {/* Ticket Body / Student Credentials */}
                  <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-5 py-6 border-b border-white/10 text-xs font-mono">
                    <div>
                      <span className="text-slate-400 uppercase tracking-wider block text-[10px] mb-1">Participant Name</span>
                      <span className="text-white font-bold text-sm">{ticketDetails.name}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 uppercase tracking-wider block text-[10px] mb-1">University Seat Number (USN)</span>
                      <span className="text-ieee-teal font-bold text-sm">{ticketDetails.usn}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 uppercase tracking-wider block text-[10px] mb-1">Department / Branch</span>
                      <span className="text-slate-200">{ticketDetails.branch}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 uppercase tracking-wider block text-[10px] mb-1">Academic Year</span>
                      <span className="text-slate-200">{ticketDetails.year}</span>
                    </div>
                  </div>

                  {/* Ticket Event Schedule */}
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pt-6 text-xs text-slate-300 font-medium">
                    <div className="flex items-center gap-2">
                      <Calendar size={14} className="text-ieee-teal" />
                      <span>{formatDisplayDate(ticketDetails.eventDate)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock size={14} className="text-ieee-teal" />
                      <span>{ticketDetails.eventTime}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin size={14} className="text-ieee-teal" />
                      <span>{ticketDetails.eventVenue}</span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-center gap-4">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-[2px] bg-slate-900 dark:bg-white text-white dark:text-black font-bold text-xs uppercase tracking-widest hover:bg-ieee-blue dark:hover:bg-ieee-teal transition-colors shadow-md"
                  >
                    <Printer size={14} />
                    <span>Print / Save Pass</span>
                  </button>

                  <Link
                    to="/events"
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-[2px] bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-bold text-xs uppercase tracking-widest hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors border border-slate-200 dark:border-zinc-700"
                  >
                    <span>Browse More Events</span>
                  </Link>

                  <Link
                    to="/profile"
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-[2px] bg-transparent text-ieee-blue dark:text-ieee-teal font-bold text-xs uppercase tracking-widest hover:underline"
                  >
                    <span>Go to Profile</span>
                  </Link>
                </div>
              </div>
            </div>
          </Reveal>
        ) : (
          /* =========================================================================
              EVENT DETAILS & REGISTRATION FORM TWO-COLUMN LAYOUT
             ========================================================================= */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            
            {/* LEFT COLUMN: Detailed Event Info */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              <Reveal>
                <div className="hud-card relative rounded-3xl bg-white/70 dark:bg-zinc-900/70 backdrop-blur-xl border border-slate-200 dark:border-white/10 overflow-hidden shadow-xl" style={{ clipPath: 'polygon(0 0, 100% 0, 100% calc(100% - 30px), calc(100% - 30px) 100%, 0 100%)' }}>
                  {/* Event Visual / Poster */}
                  <div className={`relative w-full aspect-[16/10] overflow-hidden ${!event.image && event.poster ? 'bg-gradient-to-br from-[#06306b] via-[#0070ff] to-[#00b0f7]' : 'bg-slate-900'}`}>
                    {imageUrl && imageUrl !== 'null' && !posterFailed ? (
                      <img
                        src={imageUrl}
                        alt={!event.image && event.poster ? `${event.title} poster` : event.title}
                        loading="lazy"
                        onError={() => setPosterFailed(true)}
                        className={!event.image && event.poster ? 'w-full h-full object-contain' : 'w-full h-full object-cover'}
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-ieee-blue/40 via-slate-900 to-[#0A1224] flex items-center justify-center p-6 text-center">
                        <Calendar size={48} className="text-ieee-teal/60 mb-2" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />
                    
                    {/* Category Badge */}
                    <div className="absolute bottom-4 left-4">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[2px] text-[10px] font-mono font-bold uppercase tracking-widest bg-black/60 backdrop-blur-md text-white border border-white/20">
                        {event.category || 'Workshop'}
                      </span>
                    </div>
                  </div>

                  {/* Event Details Content */}
                  <div className="p-6 sm:p-8">
                    <span className="text-[11px] font-mono uppercase tracking-[0.14em] font-medium text-ieee-blue dark:text-ieee-teal block mb-2">
                      Event Overview
                    </span>
                    <h2 className="font-heading font-extrabold text-2xl sm:text-3xl text-slate-900 dark:text-white leading-tight mb-4">
                      {event.title}
                    </h2>

                    {/* Meta list */}
                    <div className="flex flex-col gap-3 py-4 border-y border-slate-100 dark:border-white/5 text-xs text-slate-600 dark:text-zinc-300 font-medium">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center shrink-0 text-ieee-blue dark:text-ieee-teal">
                          <Calendar size={14} />
                        </div>
                        <div>
                          <span className="text-[10px] font-mono uppercase text-slate-400 block">Date</span>
                          <span className="font-semibold text-slate-900 dark:text-white">{formatDisplayDate(event.date)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center shrink-0 text-ieee-blue dark:text-ieee-teal">
                          <Clock size={14} />
                        </div>
                        <div>
                          <span className="text-[10px] font-mono uppercase text-slate-400 block">Time</span>
                          <span className="font-semibold text-slate-900 dark:text-white">{event.time || '10:00 AM IST'}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center shrink-0 text-ieee-blue dark:text-ieee-teal">
                          <MapPin size={14} />
                        </div>
                        <div>
                          <span className="text-[10px] font-mono uppercase text-slate-400 block">Venue</span>
                          <span className="font-semibold text-slate-900 dark:text-white">{event.venue || 'NMAMIT Campus'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Description */}
                    <div className="mt-5">
                      <h4 className="text-xs font-mono uppercase tracking-widest text-slate-400 font-bold mb-2">
                        About This Event
                      </h4>
                      <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                        {event.description || event.shortDescription || 'Join us for this IEEE NMAMIT technical session and hands-on experience.'}
                      </p>
                    </div>

                    {/* Benefits Checklist */}
                    <div className="mt-6 pt-5 border-t border-slate-100 dark:border-white/5">
                      <span className="text-[10px] font-mono uppercase tracking-widest text-slate-400 font-bold block mb-3">
                        What Attendees Receive
                      </span>
                      <ul className="space-y-2 text-xs text-slate-600 dark:text-zinc-300">
                        <li className="flex items-center gap-2">
                          <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                          <span>Official IEEE Student Branch Participation Certificate</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                          <span>Interactive practical hands-on session & mentoring</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                          <span>Activity points eligible for college accreditation</span>
                        </li>
                      </ul>
                    </div>
                  </div>
                </div>
              </Reveal>
            </div>

            {/* RIGHT COLUMN: Registration Form */}
            <div className="lg:col-span-7">
              <Reveal delay={150}>
                <div className="hud-card relative rounded-3xl bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-slate-200 dark:border-white/10 p-6 sm:p-10 shadow-2xl" style={{ clipPath: 'polygon(0 0, 100% 0, 100% calc(100% - 30px), calc(100% - 30px) 100%, 0 100%)' }}>
                  <div className="mb-8">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[2px] text-[10px] font-mono font-medium uppercase tracking-[0.14em] bg-ieee-blue/10 dark:bg-ieee-teal/10 text-ieee-blue dark:text-ieee-teal border border-ieee-blue/20 dark:border-ieee-teal/20 mb-3">
                      <Ticket size={12} />
                      <span>Registration Portal</span>
                    </div>
                    <h2 className="font-heading font-extrabold text-2xl sm:text-3xl text-slate-900 dark:text-white tracking-tight">
                      Attendee Registration
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-zinc-400 mt-1">
                      Please enter your student details accurately to reserve your seat and generate your entry slip.
                    </p>
                  </div>

                  {!registrationOpen ? (
                    <div className="p-6 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 text-center space-y-4">
                      <AlertCircle size={32} className="mx-auto text-ieee-blue dark:text-ieee-teal" />
                      <h3 className="font-heading font-bold text-xl text-slate-900 dark:text-white">
                        {isComingSoon ? 'Coming Soon' : 'Registrations Closed'}
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-zinc-400">
                        {isComingSoon
                          ? `Registrations for ${event.title} will open soon. Stay tuned!`
                          : 'This event has already concluded and is no longer accepting new registrations.'}
                      </p>
                      <Link
                        to="/events"
                        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-[2px] bg-ieee-blue dark:bg-ieee-teal text-white dark:text-black font-bold text-xs uppercase tracking-widest"
                      >
                        <ArrowLeft size={14} />
                        <span>Browse Upcoming Events</span>
                      </Link>
                    </div>
                  ) : (
                    <>
                      {(authLoading || checkingExisting) && (
                        <div className="mb-6 p-4 border-l-[3px] border-ieee-blue bg-ieee-blue/10 text-ieee-blue dark:text-ieee-teal text-xs flex items-center gap-2">
                          <div className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0" />
                          <span>Checking your account and existing event registration...</span>
                        </div>
                      )}

                      {!authLoading && !authUser?.uid && (
                        <div className="mb-6 p-4 border-l-[3px] border-ieee-blue bg-ieee-blue/10 text-slate-700 dark:text-zinc-200 text-xs flex flex-wrap items-center justify-between gap-3">
                          <span>Sign in with your verified <strong>@nmamit.in</strong> account to reserve your seat.</span>
                          {onOpenAuth && (
                            <button
                              type="button"
                              onClick={() => onOpenAuth('login')}
                              className="px-3.5 py-1.5 rounded-[2px] bg-ieee-blue dark:bg-ieee-teal text-white dark:text-black font-mono text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                            >
                              Sign In
                            </button>
                          )}
                        </div>
                      )}

                      {lookupError && (
                        <div role="alert" className="mb-6 p-4 border-l-[3px] border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2">
                          <AlertCircle size={16} className="shrink-0" />
                          <span>{lookupError}</span>
                        </div>
                      )}

                      {errors.submit && (
                        <div className="mb-6 p-4 border-l-[3px] border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
                          <AlertCircle size={16} className="shrink-0" />
                          <span>{errors.submit}</span>
                        </div>
                      )}

                      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
                    {/* 1. Full Name */}
                    <div>
                      <label className="block font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-white/65 mb-2">
                        Full Name <span className="text-ieee-blue dark:text-ieee-teal">*</span>
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 flex w-11 items-center justify-center border-r border-slate-200 pointer-events-none text-slate-400 dark:border-white/10 dark:text-white/45">
                          <User size={16} />
                        </div>
                        <input
                          type="text"
                          value={formData.name}
                          onChange={(e) => handleChange('name', e.target.value)}
                          onBlur={() => handleBlur('name')}
                          placeholder="e.g. Rahul Sharma"
                          className={`w-full pl-14 pr-4 py-3 rounded-[2px] bg-white dark:bg-white/[0.04] border text-slate-900 dark:text-white text-sm focus:outline-none transition-all ${
                            touched.name && errors.name
                              ? 'border-rose-500 shadow-[inset_3px_0_0_0_#f43f5e]'
                              : 'border-slate-300 dark:border-white/20 focus:border-ieee-blue dark:focus:border-ieee-teal focus:shadow-[inset_3px_0_0_0_#0090FF]'
                          }`}
                        />
                      </div>
                      {touched.name && errors.name && (
                        <p className="mt-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-rose-500">{errors.name}</p>
                      )}
                    </div>

                    {/* 2. USN (University Seat Number) */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="block font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-white/65">
                          USN (University Seat Number) <span className="text-ieee-blue dark:text-ieee-teal">*</span>
                        </label>
                        <span className="text-[10px] font-mono text-slate-400 dark:text-zinc-500">
                          Auto-detects year & branch
                        </span>
                      </div>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 flex w-11 items-center justify-center border-r border-slate-200 pointer-events-none text-slate-400 dark:border-white/10 dark:text-white/45">
                          <CreditCard size={16} />
                        </div>
                        <input
                          type="text"
                          value={formData.usn}
                          onChange={(e) => handleUsnChange(e.target.value)}
                          onBlur={() => handleBlur('usn')}
                          placeholder="e.g. 4NM22CS001 or NN25CSE021"
                          maxLength={15}
                          className={`w-full pl-14 pr-4 py-3 rounded-[2px] bg-white dark:bg-white/[0.04] border text-slate-900 dark:text-white text-sm font-mono uppercase focus:outline-none transition-all ${
                            touched.usn && errors.usn
                              ? 'border-rose-500 shadow-[inset_3px_0_0_0_#f43f5e]'
                              : 'border-slate-300 dark:border-white/20 focus:border-ieee-blue dark:focus:border-ieee-teal focus:shadow-[inset_3px_0_0_0_#0090FF]'
                          }`}
                        />
                      </div>
                      {touched.usn && errors.usn ? (
                        <p className="mt-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-rose-500">{errors.usn}</p>
                      ) : (
                        <p className="mt-1.5 text-[11px] text-slate-500 dark:text-zinc-500 font-mono">
                          Enter your college USN format (4NM... or NN...).
                        </p>
                      )}
                    </div>

                    {/* 3. Year of Study & 4. Branch / Department Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      {/* Year */}
                      <div>
                        <label className="block font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-white/65 mb-2">
                          Year of Study <span className="text-ieee-blue dark:text-ieee-teal">*</span>
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 flex w-11 items-center justify-center border-r border-slate-200 pointer-events-none text-slate-400 dark:border-white/10 dark:text-white/45">
                            <GraduationCap size={16} />
                          </div>
                          <select
                            value={formData.year}
                            onChange={(e) => handleChange('year', e.target.value)}
                            onBlur={() => handleBlur('year')}
                            className={`w-full pl-14 pr-8 py-3 rounded-[2px] bg-white dark:bg-white/[0.04] border text-slate-900 dark:text-white text-sm focus:outline-none transition-all appearance-none ${
                              touched.year && errors.year
                                ? 'border-rose-500 shadow-[inset_3px_0_0_0_#f43f5e]'
                                : 'border-slate-300 dark:border-white/20 focus:border-ieee-blue dark:focus:border-ieee-teal focus:shadow-[inset_3px_0_0_0_#0090FF]'
                            }`}
                          >
                            <option value="">Select Year</option>
                            {YEAR_OPTIONS.map((y) => (
                              <option key={y} value={y}>
                                {y}
                              </option>
                            ))}
                          </select>
                        </div>
                        {touched.year && errors.year && (
                          <p className="mt-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-rose-500">{errors.year}</p>
                        )}
                      </div>

                      {/* Branch */}
                      <div>
                        <label className="block font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-white/65 mb-2">
                          Branch / Department <span className="text-ieee-blue dark:text-ieee-teal">*</span>
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 flex w-11 items-center justify-center border-r border-slate-200 pointer-events-none text-slate-400 dark:border-white/10 dark:text-white/45">
                            <Building2 size={16} />
                          </div>
                          <select
                            value={formData.branch}
                            onChange={(e) => handleChange('branch', e.target.value)}
                            onBlur={() => handleBlur('branch')}
                            className={`w-full pl-14 pr-8 py-3 rounded-[2px] bg-white dark:bg-white/[0.04] border text-slate-900 dark:text-white text-sm focus:outline-none transition-all appearance-none ${
                              touched.branch && errors.branch
                                ? 'border-rose-500 shadow-[inset_3px_0_0_0_#f43f5e]'
                                : 'border-slate-300 dark:border-white/20 focus:border-ieee-blue dark:focus:border-ieee-teal focus:shadow-[inset_3px_0_0_0_#0090FF]'
                            }`}
                          >
                            <option value="">Select Branch</option>
                            {BRANCH_OPTIONS.map((b) => (
                              <option key={b} value={b}>
                                {b}
                              </option>
                            ))}
                          </select>
                        </div>
                        {touched.branch && errors.branch && (
                          <p className="mt-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-rose-500">{errors.branch}</p>
                        )}
                      </div>
                    </div>

                    {/* 5. Email & 6. Phone Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      {/* Email */}
                      <div>
                        <label className="block font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-white/65 mb-2">
                          Email Address <span className="text-ieee-blue dark:text-ieee-teal">*</span>
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 flex w-11 items-center justify-center border-r border-slate-200 pointer-events-none text-slate-400 dark:border-white/10 dark:text-white/45">
                            <Mail size={16} />
                          </div>
                          <input
                            type="email"
                            value={formData.email}
                            onChange={(e) => handleChange('email', e.target.value)}
                            onBlur={() => handleBlur('email')}
                            placeholder="e.g. rahul@nmamit.in"
                            className={`w-full pl-14 pr-4 py-3 rounded-[2px] bg-white dark:bg-white/[0.04] border text-slate-900 dark:text-white text-sm focus:outline-none transition-all ${
                              touched.email && errors.email
                                ? 'border-rose-500 shadow-[inset_3px_0_0_0_#f43f5e]'
                                : 'border-slate-300 dark:border-white/20 focus:border-ieee-blue dark:focus:border-ieee-teal focus:shadow-[inset_3px_0_0_0_#0090FF]'
                            }`}
                          />
                        </div>
                        {touched.email && errors.email && (
                          <p className="mt-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-rose-500">{errors.email}</p>
                        )}
                      </div>

                      {/* Phone */}
                      <div>
                        <label className="block font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-white/65 mb-2">
                          WhatsApp / Mobile
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 flex w-11 items-center justify-center border-r border-slate-200 pointer-events-none text-slate-400 dark:border-white/10 dark:text-white/45">
                            <Phone size={16} />
                          </div>
                          <input
                            type="tel"
                            value={formData.phone}
                            onChange={(e) => handleChange('phone', e.target.value)}
                            onBlur={() => handleBlur('phone')}
                            placeholder="10-digit number"
                            maxLength={10}
                            className={`w-full pl-14 pr-4 py-3 rounded-[2px] bg-white dark:bg-white/[0.04] border text-slate-900 dark:text-white text-sm focus:outline-none transition-all ${
                              touched.phone && errors.phone
                                ? 'border-rose-500 shadow-[inset_3px_0_0_0_#f43f5e]'
                                : 'border-slate-300 dark:border-white/20 focus:border-ieee-blue dark:focus:border-ieee-teal focus:shadow-[inset_3px_0_0_0_#0090FF]'
                            }`}
                          />
                        </div>
                        {touched.phone && errors.phone && (
                          <p className="mt-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-rose-500">{errors.phone}</p>
                        )}
                      </div>
                    </div>

                    {/* Submit Button */}
                    <div className="pt-4">
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full flex items-center justify-center gap-3 py-4 rounded-xl bg-ieee-blue hover:bg-[#005a8f] dark:bg-ieee-teal dark:hover:bg-teal-400 text-white dark:text-black font-sans font-semibold text-sm uppercase tracking-[0.08em] transition-all shadow-lg hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed group cursor-pointer"
                      >
                        {isSubmitting ? (
                          <>
                            <div className="w-5 h-5 rounded-full border-2 border-white dark:border-black border-t-transparent animate-spin" />
                            <span>Validating & Registering...</span>
                          </>
                        ) : (
                          <>
                            <span>Complete Registration</span>
                            <Sparkles size={16} className="group-hover:rotate-12 transition-transform" />
                          </>
                        )}
                      </button>
                      <p className="text-center text-[11px] text-slate-500 dark:text-zinc-500 font-mono mt-3">
                        By registering, you confirm attendance for {event.title}.
                      </p>
                    </div>
                  </form>
                  </>
                  )}
                </div>
              </Reveal>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
