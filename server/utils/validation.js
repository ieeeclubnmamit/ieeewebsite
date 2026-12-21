export const ALLOWED_COLLEGE_DOMAIN = 'nmamit.in';
export const VALID_ROLES = ['student', 'event_coordinator', 'admin'];
export const VALID_REGISTRATION_STATUSES = ['CONFIRMED', 'CANCELLED', 'CHECKED_IN'];

const ROLE_ALIASES = {
  student: 'student',
  member: 'student',
  user: 'student',
  event_coordinator: 'event_coordinator',
  coordinator: 'event_coordinator',
  officer: 'event_coordinator',
  admin: 'admin',
};

export function normalizeRole(role) {
  if (!role || typeof role !== 'string') return 'student';
  const clean = role.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return ROLE_ALIASES[clean] || null;
}

export function stripControlChars(str, { allowNewlines = false } = {}) {
  const s = String(str ?? '');
  const cleaned = allowNewlines
    ? s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    : s.replace(/[\x00-\x1F\x7F]/g, ' ');
  return cleaned.trim();
}

export function createValidationError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  err.expose = true;
  return err;
}

export function isValidEmail(email) {
  return typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function isCollegeEmail(email) {
  return isValidEmail(email) && email.toLowerCase().endsWith(`@${ALLOWED_COLLEGE_DOMAIN}`);
}

export function normalizeUsn(usn) {
  return stripControlChars(usn).replace(/\s+/g, '').toUpperCase();
}

export function isValidUsn(usn) {
  return /^(?:4NM|NNM|NN)\d{2}[A-Z]{2,6}\d{2,4}$/.test(usn) || /^[0-9A-Z]{6,15}$/.test(usn);
}

export function sanitizeSocialValue(val, fieldName) {
  if (val === undefined || val === null) return '';
  if (typeof val !== 'string') {
    throw createValidationError(`${fieldName} must be a string.`);
  }
  const clean = stripControlChars(val);
  if (!clean) return '';
  if (clean.length > 300) {
    throw createValidationError(`${fieldName} must be 300 characters or fewer.`);
  }
  if (/^(javascript|data|vbscript|file):/i.test(clean)) {
    throw createValidationError(`${fieldName} contains a forbidden URL scheme.`);
  }
  if (clean.includes('://')) {
    let parsed;
    try {
      parsed = new URL(clean);
    } catch {
      throw createValidationError(`${fieldName} must be a valid http/https URL.`);
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw createValidationError(`${fieldName} must use http or https.`);
    }
    return parsed.toString();
  }
  if (clean.includes(':')) {
    throw createValidationError(`${fieldName} contains an invalid URL scheme.`);
  }
  return clean;
}

const MAX_PHOTO_DATA_URL_LENGTH = 200000;
const MAX_PHOTO_DATA_BYTES = 150 * 1024;
const PHOTO_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i;

function hasValidRasterImageMagicBytes(buf, subtype) {
  if (!buf || buf.length < 4) return false;
  const kind = subtype.toLowerCase();
  if (kind === 'png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (kind === 'jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (kind === 'webp') {
    return (
      buf.length >= 12 &&
      buf[0] === 0x52 &&
      buf[1] === 0x49 &&
      buf[2] === 0x46 &&
      buf[3] === 0x46 &&
      buf[8] === 0x57 &&
      buf[9] === 0x45 &&
      buf[10] === 0x42 &&
      buf[11] === 0x50
    );
  }
  return false;
}

export function sanitizePhotoUrl(val) {
  if (val === undefined || val === null) return '';
  if (typeof val !== 'string') {
    throw createValidationError('photoURL must be a string.');
  }
  const clean = stripControlChars(val);
  if (!clean) return '';

  if (/^data:/i.test(clean)) {
    if (clean.length > MAX_PHOTO_DATA_URL_LENGTH) {
      throw createValidationError('Uploaded profile photo is too large. Please choose a smaller image.');
    }
    const match = clean.match(PHOTO_DATA_URL_RE);
    if (!match) {
      throw createValidationError('photoURL must be a valid PNG, JPEG, or WebP image.');
    }
    const subtype = match[1].toLowerCase();
    const b64 = match[2];
    const bytes = Buffer.from(b64, 'base64');
    if (bytes.length === 0 || bytes.length > MAX_PHOTO_DATA_BYTES || !hasValidRasterImageMagicBytes(bytes, subtype)) {
      throw createValidationError('photoURL does not contain valid PNG, JPEG, or WebP image data.');
    }
    return `data:image/${subtype};base64,${b64}`;
  }

  if (clean.length > 500) {
    throw createValidationError('photoURL must be 500 characters or fewer.');
  }
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    throw createValidationError('photoURL must be a valid https URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw createValidationError('photoURL must use https.');
  }
  return parsed.toString();
}

/**
 * Validates and sanitizes profile update payloads.
 * Strictly strips privilege/identity fields (role, uid, email, isIeeeVerified) for non-admins.
 */
export function validateProfileUpdatePayload(body, { isAdmin = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createValidationError('Request body must be a JSON object.');
  }

  const out = {};

  if (body.name !== undefined) {
    const name = stripControlChars(body.name);
    if (name.length < 2 || name.length > 100) {
      throw createValidationError('Name must be between 2 and 100 characters.');
    }
    out.name = name;
  }

  if (body.usn !== undefined) {
    const usn = normalizeUsn(body.usn);
    if (usn && !isValidUsn(usn)) {
      throw createValidationError('Invalid USN format.');
    }
    out.usn = usn;
  }

  if (body.branch !== undefined) {
    const branch = stripControlChars(body.branch);
    if (branch.length > 120) {
      throw createValidationError('Branch must be 120 characters or fewer.');
    }
    out.branch = branch;
  }

  if (body.year !== undefined) {
    const year = stripControlChars(body.year);
    if (year.length > 60) {
      throw createValidationError('Year must be 60 characters or fewer.');
    }
    out.year = year;
  }

  if (body.bio !== undefined) {
    const bio = stripControlChars(body.bio, { allowNewlines: true });
    if (bio.length > 1000) {
      throw createValidationError('Bio must be 1000 characters or fewer.');
    }
    out.bio = bio;
  }

  if (body.photoURL !== undefined) {
    out.photoURL = sanitizePhotoUrl(body.photoURL);
  }

  if (body.membershipId !== undefined) {
    const membershipId = stripControlChars(body.membershipId).toUpperCase();
    if (membershipId && !/^[0-9A-Z-]{4,32}$/.test(membershipId)) {
      throw createValidationError('Invalid membership ID format.');
    }
    out.membershipId = membershipId;
  }

  if (body.subsection !== undefined) {
    const subsection = stripControlChars(body.subsection);
    if (subsection.length > 100) {
      throw createValidationError('Subsection must be 100 characters or fewer.');
    }
    out.subsection = subsection;
  }

  if (body.validThrough !== undefined) {
    const validThrough = stripControlChars(body.validThrough);
    if (validThrough.length > 60) {
      throw createValidationError('validThrough must be 60 characters or fewer.');
    }
    out.validThrough = validThrough;
  }

  if (body.skills !== undefined) {
    if (!Array.isArray(body.skills) || body.skills.length > 30) {
      throw createValidationError('skills must be an array of at most 30 items.');
    }
    out.skills = body.skills.map((s) => {
      if (typeof s !== 'string') throw createValidationError('Each skill must be a string.');
      const clean = stripControlChars(s);
      if (!clean || clean.length > 50) {
        throw createValidationError('Each skill must be 1 to 50 characters.');
      }
      return clean;
    });
  }

  const rawSocials = body.socialLinks !== undefined ? body.socialLinks : body.socials;
  if (rawSocials !== undefined) {
    if (typeof rawSocials !== 'object' || rawSocials === null || Array.isArray(rawSocials)) {
      throw createValidationError('socialLinks must be an object.');
    }
    out.socials = {
      linkedin: sanitizeSocialValue(rawSocials.linkedin, 'linkedin'),
      github: sanitizeSocialValue(rawSocials.github, 'github'),
      instagram: sanitizeSocialValue(rawSocials.instagram, 'instagram'),
      website: sanitizeSocialValue(rawSocials.website, 'website'),
    };
  }

  if (body.achievements !== undefined) {
    if (!Array.isArray(body.achievements) || body.achievements.length > 30) {
      throw createValidationError('achievements must be an array of at most 30 items.');
    }
    out.achievements = body.achievements.map((item, idx) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw createValidationError('Each achievement must be an object.');
      }
      const title = stripControlChars(item.title || '');
      const description = stripControlChars(item.description || '', { allowNewlines: true });
      const date = stripControlChars(item.date || '');
      const id = stripControlChars(item.id || `achievement-${idx}`).slice(0, 80);
      if (!title || title.length > 150) {
        throw createValidationError('Achievement title must be 1 to 150 characters.');
      }
      if (description.length > 1000) {
        throw createValidationError('Achievement description must be 1000 characters or fewer.');
      }
      if (date.length > 60) {
        throw createValidationError('Achievement date must be 60 characters or fewer.');
      }
      return { id, title, description, date };
    });
  }

  // Only admins may update collegeEmail directly; non-admins stay bound to Firebase verified email
  if (isAdmin && body.collegeEmail !== undefined) {
    const cleanEmail = stripControlChars(body.collegeEmail).toLowerCase();
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      throw createValidationError('Invalid college email format.');
    }
    out.collegeEmail = cleanEmail;
  }

  return out;
}

export function validateEventRegistrationPayload(body, authenticatedUser) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createValidationError('Request body must be a JSON object.');
  }

  const name = stripControlChars(body.name || authenticatedUser?.name || '');
  if (name.length < 2 || name.length > 100 || !/^[a-zA-Z\s.'-]+$/.test(name)) {
    throw createValidationError('Full name is required (2–100 valid characters).');
  }

  const usn = normalizeUsn(body.usn || authenticatedUser?.usn || '');
  if (!usn || !isValidUsn(usn)) {
    throw createValidationError('Valid college USN is required.');
  }

  const year = stripControlChars(body.year || authenticatedUser?.year || '');
  if (!year || year.length > 80) {
    throw createValidationError('Year of study is required.');
  }

  const branch = stripControlChars(body.branch || authenticatedUser?.branch || '');
  if (!branch || branch.length > 120) {
    throw createValidationError('Branch/Department is required.');
  }

  const requestedEmail = stripControlChars(body.email || authenticatedUser?.email || '').toLowerCase();
  if (!isValidEmail(requestedEmail)) {
    throw createValidationError('Valid email address is required.');
  }

  // Enforce ownership: non-admins must register with their own authenticated email
  if (authenticatedUser && authenticatedUser.role !== 'admin') {
    const authEmail = (authenticatedUser.email || '').toLowerCase();
    if (authEmail && requestedEmail !== authEmail) {
      throw createValidationError('Registration email must match your signed-in account.', 403);
    }
  }

  const rawPhone = body.phone ? stripControlChars(body.phone) : '';
  const cleanPhone = rawPhone ? rawPhone.replace(/\D/g, '') : '';
  if (rawPhone && cleanPhone.length !== 10) {
    throw createValidationError('Phone number must be 10 digits.');
  }

  const membershipId = stripControlChars(body.membershipId || '').toUpperCase();
  if (membershipId && !/^[0-9A-Z-]{4,32}$/.test(membershipId)) {
    throw createValidationError('Invalid membership ID format.');
  }

  return {
    name,
    usn,
    year,
    branch,
    email: requestedEmail,
    phone: cleanPhone,
    isIeeeMember: Boolean(body.isIeeeMember),
    membershipId,
  };
}
