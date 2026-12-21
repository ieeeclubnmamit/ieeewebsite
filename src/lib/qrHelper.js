import { parseNmamitIdentity, parseNmamitUsn, BRANCH_CODES, toTitleCase } from './nmamitId.js';
import { findTeamMember } from './teamRegistry.js';
import { authorizedFetch } from './firebase.js';

const ALLOWED_QR_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

export function validateImageMagicBytesBuffer(bytes) {
  if (!bytes || bytes.length < 4) return false;
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp =
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  return isPng || isJpeg || isWebp;
}

/**
 * Checks whether a string resembles a URL, URL scheme, or web path.
 * Used to strictly prevent URLs (such as https://enterpriseapi.ieee.org/pkpass/...)
 * from ever being assigned as human names or USNs.
 * 
 * @param {string} str 
 * @returns {boolean}
 */
export function isUrlLike(str) {
  if (!str || typeof str !== 'string') return false;
  const s = str.trim().toLowerCase();
  return (
    s.startsWith('http://') ||
    s.startsWith('https://') ||
    s.startsWith('//') ||
    s.startsWith('www.') ||
    s.includes('enterpriseapi.ieee.org') ||
    s.includes('ieee.org/pkpass') ||
    s.includes('/pkpass/') ||
    (s.includes('/') && !s.includes(' '))
  );
}

/**
 * Helper to scan an image data buffer with jsQR.
 * @param {CanvasRenderingContext2D} ctx 
 * @param {number} x 
 * @param {number} y 
 * @param {number} w 
 * @param {number} h 
 * @returns {string|null}
 */
function attemptScan(jsQR, ctx, x, y, w, h) {
  try {
    const imgData = ctx.getImageData(x, y, w, h);
    const code = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
    if (code && code.data && code.data.trim().length > 0) {
      return code.data.trim();
    }
  } catch {
    // Ignore bounds errors
  }
  return null;
}

/**
 * Decodes a QR code from an image File or Blob using HTML5 Canvas and jsQR.
 * Lazily loads `jsqr` on demand so initial page loads pay zero QR decoder weight.
 * 
 * @param {File|Blob} file 
 * @returns {Promise<string>} Raw QR string payload
 */
export async function decodeQrFromImage(file) {
  if (!file) {
    throw new Error('No file selected.');
  }

  const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
  if (!ALLOWED_QR_IMAGE_TYPES.has((file.type || '').toLowerCase()) && !validTypes.includes((file.type || '').toLowerCase())) {
    throw new Error('Please select a valid image file (PNG, JPG, or WebP). SVG and other formats are not permitted.');
  }

  const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB limit
  if (file.size > MAX_SIZE_BYTES) {
    throw new Error('File exceeds the 10 MB size limit. Please upload a smaller image.');
  }

  if (typeof file.slice === 'function') {
    const headerBuf = await file.slice(0, 12).arrayBuffer();
    if (!validateImageMagicBytesBuffer(new Uint8Array(headerBuf))) {
      throw new Error('Invalid image file content. Only genuine PNG, JPG, or WebP files are accepted.');
    }
  }

  const { default: jsQR } = await import('jsqr');

  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      const img = new Image();

      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d', { willReadFrequently: true });

          const origWidth = img.naturalWidth || img.width;
          const origHeight = img.naturalHeight || img.height;

          if (origWidth > 8000 || origHeight > 8000 || origWidth <= 0 || origHeight <= 0) {
            return reject(new Error('Image dimensions exceed safe limits (max 8000x8000 px).'));
          }

          // Pass 1: Scaled canvas (max 1400px)
          let targetWidth = origWidth;
          let targetHeight = origHeight;
          const maxDim = 1400;
          if (targetWidth > maxDim || targetHeight > maxDim) {
            const ratio = Math.min(maxDim / targetWidth, maxDim / targetHeight);
            targetWidth = Math.round(targetWidth * ratio);
            targetHeight = Math.round(targetHeight * ratio);
          }

          canvas.width = targetWidth;
          canvas.height = targetHeight;
          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

          let decoded = attemptScan(jsQR, ctx, 0, 0, targetWidth, targetHeight);
          if (decoded) return resolve(decoded);

          // Pass 2: High-contrast binarization
          const imgData = ctx.getImageData(0, 0, targetWidth, targetHeight);
          const d = imgData.data;
          for (let i = 0; i < d.length; i += 4) {
            const gray = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
            const val = gray > 135 ? 255 : 0;
            d[i] = val;
            d[i + 1] = val;
            d[i + 2] = val;
          }
          ctx.putImageData(imgData, 0, 0);
          decoded = attemptScan(jsQR, ctx, 0, 0, targetWidth, targetHeight);
          if (decoded) return resolve(decoded);

          // Pass 3: Original dimensions if previously downscaled
          if (targetWidth !== origWidth || targetHeight !== origHeight) {
            canvas.width = origWidth;
            canvas.height = origHeight;
            ctx.drawImage(img, 0, 0, origWidth, origHeight);
            decoded = attemptScan(jsQR, ctx, 0, 0, origWidth, origHeight);
            if (decoded) return resolve(decoded);
          }

          // Pass 4: Right-half scan (common for IEEE student cards where QR is on the right)
          const rx = Math.round(canvas.width * 0.45);
          const ry = Math.round(canvas.height * 0.1);
          const rw = Math.round(canvas.width * 0.53);
          const rh = Math.round(canvas.height * 0.8);
          decoded = attemptScan(jsQR, ctx, rx, ry, rw, rh);
          if (decoded) return resolve(decoded);

          // Pass 5: Center-crop scan
          const cx = Math.round(canvas.width * 0.15);
          const cy = Math.round(canvas.height * 0.15);
          const cw = Math.round(canvas.width * 0.7);
          const ch = Math.round(canvas.height * 0.7);
          decoded = attemptScan(jsQR, ctx, cx, cy, cw, ch);
          if (decoded) return resolve(decoded);

          reject(
            new Error(
              'No readable QR code found in this image. Please ensure the QR code is clearly visible, well-lit, and in focus.'
            )
          );
        } catch (err) {
          reject(new Error('Failed to process image data: ' + err.message));
        }
      };

      img.onerror = () => {
        reject(new Error('Failed to load image. The file may be corrupt or unreadable.'));
      };

      img.src = e.target.result;
    };

    reader.onerror = () => {
      reject(new Error('Failed to read the selected file.'));
    };

    reader.readAsDataURL(file);
  });
}

/**
 * Extracts key-value mappings from multiline, pipe, semicolon, or comma-separated text.
 * @param {string} text 
 * @returns {Object}
 */
function parseKeyValueLines(text) {
  const result = {};
  const lines = text.split(/[\r\n;,|]+/).map((l) => l.trim()).filter(Boolean);

  for (const line of lines) {
    const delimiterIndex = line.indexOf(':') !== -1 ? line.indexOf(':') : line.indexOf('=');
    if (delimiterIndex > 0) {
      const key = line.slice(0, delimiterIndex).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const value = line.slice(delimiterIndex + 1).trim();
      if (key && value) {
        result[key] = value;
      }
    }
  }

  return result;
}

/**
 * Parses vCard format text (e.g. from IEEE Student Member Cards).
 * Handles N:, FN:, TITLE:, ORG:, and NOTE: with Member# and Expiry date.
 * 
 * @param {string} text 
 * @returns {Object}
 */
function parseVCard(text) {
  const result = {};
  const lines = text.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);

  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const rawKey = line.slice(0, colonIdx).toUpperCase().split(';')[0].trim();
    const val = line.slice(colonIdx + 1).trim();

    if (rawKey === 'FN') {
      if (!isUrlLike(val)) result.name = val;
    } else if (rawKey === 'N' && !result.name) {
      const parts = val.split(';').map((p) => p.trim()).filter(Boolean);
      const fullName = parts.reverse().join(' ');
      if (!isUrlLike(fullName)) result.name = fullName;
    } else if (rawKey.includes('EMAIL')) {
      if (val && !isUrlLike(val)) result.email = val;
    } else if (rawKey === 'ORG') {
      result.branch = val;
    } else if (rawKey === 'TITLE') {
      result.role = val;
    } else if (rawKey === 'UID' || rawKey === 'X-IEEE-ID') {
      result.membershipId = val;
    } else if (rawKey === 'NOTE' || rawKey === 'X-NOTE') {
      const memberMatch = val.match(/Member(?:#|\s*ID)?[:\s]*(\d{7,9})/i);
      if (memberMatch) {
        result.membershipId = memberMatch[1];
      }

      const expiryMatch = val.match(/(?:Expires|Valid(?:\s*through)?)[^0-9]*(\d{1,2}\/\d{1,2}\/(\d{4})|\d{4})/i);
      if (expiryMatch) {
        result.validThrough = expiryMatch[1];
        result.expiryYear = expiryMatch[2] || expiryMatch[1];
        result.year = expiryMatch[2] || expiryMatch[1];
      }

      const subMatch = val.match(/([a-zA-Z\s]+Subsection)/i);
      if (subMatch) {
        result.subsection = subMatch[1].trim();
      }

      const parsedNote = parseKeyValueLines(val);
      Object.assign(result, parsedNote);
    }
  }

  return result;
}

/**
 * Parses and normalizes member data from any membership QR payload format:
 * 1. IEEE Digital Pass / Apple Wallet / Google Wallet URL:
 *    https://enterpriseapi.ieee.org/pkpass/<token> -> verified server-side via /api/resolve-ieee-pass
 * 2. IEEE Student Member Card vCard:
 *    BEGIN:VCARD ... N:M P;Suraj ... NOTE:Member#: 102728615 | Membership Expires: 12/31/2027 ...
 * 3. JSON format: {"name":"...","usn":"...","email":"...","branch":"...","year":"...","membershipId":"..."}
 * 4. Verification URL with Query Parameters
 * 5. Multiline / Key-Value Text
 * 6. Colon-Delimited String (e.g. IEEE-NMAMIT:USN:NAME:BRANCH:YEAR:MEMBERSHIP_ID)
 * 7. Raw USN or IEEE Member ID
 * 
 * Automatically infers missing branch and graduation year from USN using NMAMIT identity rules.
 * Strictly guarantees that URLs will NEVER be assigned to human names or USNs.
 * 
 * @param {string} rawData 
 * @returns {Object} Normalized member identity
 */
export function parseMemberQrPayload(rawData) {
  if (!rawData || typeof rawData !== 'string') {
    throw new Error('Invalid QR payload data.');
  }

  const trimmed = rawData.trim();
  const isUrl = /^https?:\/\//i.test(trimmed) || trimmed.startsWith('//');
  let extracted = {};

  // 1. IEEE Official Digital Membership Pass (Apple Wallet PKPASS or Google Wallet pass URL)
  const isIeeePassUrl = /enterpriseapi\.ieee\.org\/pkpass|ieee\.org\/pkpass|\/pkpass\/[a-zA-Z0-9_-]+/i.test(trimmed);
  const isGoogleWalletUrl = /pay\.google\.com\/gp\/v\/save\//i.test(trimmed);

  if (isIeeePassUrl) {
    const tokenMatch = trimmed.match(/pkpass\/([a-zA-Z0-9_-]+)/i);
    const passToken = tokenMatch ? tokenMatch[1] : '';

    extracted = {
      membershipId: '',
      passToken,
      needsServerResolution: Boolean(passToken),
      isIeeePass: true,
      role: 'Member',
      validThrough: '31 December 2027',
      subsection: 'Mangalore Subsection',
      bio: '',
      name: '',
      usn: '',
      branch: '',
      year: '',
      email: '',
    };
  } else if (isGoogleWalletUrl) {
    try {
      const jwtPart = trimmed.split('/save/')[1];
      if (jwtPart) {
        const payloadB64 = jwtPart.split('.')[1];
        const decodedStr = typeof atob === 'function'
          ? atob(payloadB64.replace(/-/g, '+').replace(/_/g, '/'))
          : Buffer.from(payloadB64, 'base64').toString();
        const payload = JSON.parse(decodedStr);
        const objId = payload?.payload?.genericObjects?.[0]?.id || payload?.genericObjects?.[0]?.id || '';
        const match = objId.match(/\d{7,9}$/);
        if (match) {
          extracted = {
            membershipId: match[0],
            isIeeePass: true,
            role: 'Member',
            validThrough: '31 December 2027',
            subsection: 'Mangalore Subsection',
            bio: `Verified IEEE Member (Member ID: ${match[0]})`,
            name: '',
            usn: '',
            branch: '',
            year: '',
            email: '',
          };
        }
      }
    } catch {
      // Fall through
    }
  }

  // 2. vCard format (Official IEEE Student Member Cards)
  if (!extracted.membershipId && !extracted.needsServerResolution && trimmed.toUpperCase().includes('BEGIN:VCARD')) {
    const vcard = parseVCard(trimmed);
    extracted = {
      name: isUrlLike(vcard.name) ? '' : (vcard.name || ''),
      usn: vcard.usn || vcard.rollno || '',
      email: vcard.email || vcard.collegeemail || '',
      branch: vcard.branch || vcard.department || '',
      year: vcard.year || vcard.expiryYear || vcard.gradyear || '',
      membershipId: vcard.membershipId || vcard.membershipid || vcard.memberid || vcard.ieeeid || '',
      role: vcard.role || 'Student Member',
      validThrough: vcard.validThrough || '31 December 2027',
      subsection: vcard.subsection || 'Mangalore Subsection',
      isIeeePass: true,
    };
  }

  // 3. JSON format
  if (!extracted.membershipId && !extracted.needsServerResolution && trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      const candName = (parsed.name || parsed.fullName || parsed.studentName || parsed.memberName || parsed.displayName || '').toString().trim();
      extracted = {
        name: isUrlLike(candName) ? '' : candName,
        usn: (parsed.usn || parsed.USN || parsed.rollNo || parsed.rollNumber || parsed.regNo || parsed.registrationNo || '').toString().trim(),
        email: (parsed.email || parsed.collegeEmail || parsed.mail || '').toString().trim(),
        branch: (parsed.branch || parsed.department || parsed.dept || parsed.branchName || parsed.course || '').toString().trim(),
        year: (parsed.year || parsed.gradYear || parsed.graduationYear || parsed.batch || parsed.batchYear || parsed.classYear || '').toString().trim(),
        membershipId: (parsed.membershipId || parsed.memberId || parsed.membershipNo || parsed.membershipNumber || parsed.ieeeId || parsed.ieeeNumber || parsed.id || '').toString().trim(),
        role: parsed.role || parsed.designation || 'Student Member',
        bio: parsed.bio || '',
        validThrough: parsed.validThrough || '',
        subsection: parsed.subsection || 'Mangalore Subsection',
        achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
        socialLinks: parsed.socialLinks || {},
        phone: parsed.phone || parsed.mobile || '',
      };
    } catch {
      // Fall through
    }
  }

  // 4. Verification URL with Query Parameters (e.g. https://domain.org/?usn=...&name=...)
  if (!extracted.usn && !extracted.membershipId && !extracted.needsServerResolution && isUrl) {
    try {
      const url = new URL(trimmed);
      const nameParam = url.searchParams.get('name') || url.searchParams.get('fullName') || '';
      extracted = {
        usn: url.searchParams.get('usn') || url.searchParams.get('USN') || url.searchParams.get('roll') || '',
        name: isUrlLike(nameParam) ? '' : nameParam,
        email: url.searchParams.get('email') || url.searchParams.get('collegeEmail') || '',
        branch: url.searchParams.get('branch') || url.searchParams.get('dept') || '',
        year: url.searchParams.get('year') || url.searchParams.get('gradYear') || '',
        membershipId: url.searchParams.get('membershipId') || url.searchParams.get('memberId') || url.searchParams.get('ieeeId') || url.searchParams.get('id') || '',
        role: url.searchParams.get('role') || 'Member',
      };
    } catch {
      // Fall through
    }
  }

  // 5. Multiline or Key-Value text (Only if not a URL)
  if (!isUrl && !extracted.usn && !extracted.membershipId && !extracted.needsServerResolution && (trimmed.includes(':') || trimmed.includes('='))) {
    const kv = parseKeyValueLines(trimmed);
    const candidateName = kv.name || kv.fullname || kv.studentname || kv.membername;
    const candidateUsn = kv.usn || kv.roll || kv.rollno || kv.regno || kv.registrationno;
    const candidateBranch = kv.branch || kv.department || kv.dept || kv.course;
    const candidateYear = kv.year || kv.gradyear || kv.graduationyear || kv.batch || kv.membershipexpires;
    const candidateId = kv.membershipid || kv.memberid || kv.ieeeid || kv.ieeenumber || kv.membershipno || kv.memberno || kv.member;
    const candidateEmail = kv.email || kv.collegeemail;

    if (candidateName || candidateUsn || candidateId || candidateEmail) {
      extracted = {
        name: isUrlLike(candidateName) ? '' : (candidateName || ''),
        usn: candidateUsn || '',
        email: candidateEmail || '',
        branch: candidateBranch || '',
        year: candidateYear || '',
        membershipId: candidateId || '',
        role: kv.title || kv.role || 'Member',
        bio: kv.bio || '',
      };
    }
  }

  // 6. Colon-delimited format (Only if NOT a URL: e.g. IEEE-NMAMIT:USN:NAME:BRANCH:YEAR:MEMBERSHIP_ID)
  if (!isUrl && !extracted.usn && !extracted.membershipId && !extracted.needsServerResolution && trimmed.toUpperCase().includes('IEEE') && trimmed.includes(':')) {
    const parts = trimmed.split(':').map((p) => p.trim());
    if (parts.length >= 2) {
      const usnCandidate = parts.find((p) => /^(?:NN(M)?|4NM)\d{2}[A-Za-z]{2,6}\d{3}$/i.test(p));
      const idCandidate = parts.find((p) => /^\d{7,9}$/.test(p));
      const yearCandidate = parts.find((p) => /^(20\d{2}|[1-4](st|nd|rd|th)?\s*Year)$/i.test(p));
      const branchCandidate = parts.find((p) => /^(CSE?|ISE?|ECE?|EEE?|AIML|AIDS|MECH?|CIVIL?|BTY|VLSI|CCE?)$/i.test(p));

      extracted.usn = usnCandidate || '';
      extracted.membershipId = idCandidate || '';
      extracted.year = yearCandidate || '';
      extracted.branch = branchCandidate || '';
      const rawName = parts.find((p) => p !== parts[0] && p !== usnCandidate && p !== idCandidate && p !== yearCandidate && p !== branchCandidate && p.length > 2) || '';
      extracted.name = isUrlLike(rawName) ? '' : rawName;
    }
  }

  // 7. Regex searches across raw string if key fields are still missing
  const rawClean = trimmed;

  // Search USN
  if (!extracted.usn) {
    const usnMatch = rawClean.match(/(?:NN(M)?|4NM)\d{2}[A-Za-z]{2,6}\d{3}/i);
    if (usnMatch) {
      extracted.usn = usnMatch[0].toUpperCase();
    }
  }

  // Search IEEE Membership ID (7 to 9 digits, e.g. 102728615)
  if (!extracted.membershipId) {
    const ieeeMatch = rawClean.match(/(?:IEEE|MEMBER(?:SHIP)?\s*(?:ID|NO|#)?[:\s]*)?\b(\d{7,9})\b/i);
    if (ieeeMatch) {
      extracted.membershipId = ieeeMatch[1];
    }
  }

  // Search Email
  if (!extracted.email) {
    const emailMatch = rawClean.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (emailMatch && !isUrlLike(emailMatch[0])) {
      extracted.email = emailMatch[0].toLowerCase();
    }
  }

  // 8. Normalization & Inference using NMAMIT identity logic
  let finalUsn = (extracted.usn || '').toUpperCase().trim();
  let finalName = (extracted.name || '').trim();
  if (isUrlLike(finalName)) finalName = '';

  let finalBranch = (extracted.branch || '').trim();
  if (isUrlLike(finalBranch)) finalBranch = '';

  let finalYear = (extracted.year || extracted.expiryYear || '').trim();
  if (isUrlLike(finalYear)) finalYear = '';

  let finalEmail = (extracted.email || '').trim().toLowerCase();
  if (isUrlLike(finalEmail)) finalEmail = '';

  let finalMembershipId = (extracted.membershipId || '').trim();
  if (isUrlLike(finalMembershipId)) finalMembershipId = '';

  // If USN is present, infer missing academic fields
  if (finalUsn) {
    const parsedUsn = parseNmamitUsn(finalUsn);
    if (parsedUsn) {
      if (!finalBranch) finalBranch = parsedUsn.branchName;
      if (!finalYear) finalYear = parsedUsn.gradYear || parsedUsn.yearLabel;
    }

    if (!finalEmail) {
      finalEmail = `${finalUsn.toLowerCase()}@nmamit.in`;
    }
  }

  // Expand branch short code if needed
  if (finalBranch && BRANCH_CODES[finalBranch.toUpperCase()]) {
    finalBranch = BRANCH_CODES[finalBranch.toUpperCase()];
  }

  // Look up known branch registry member for enriched profile data (by name only, no PII in public registry)
  const registered = finalName && finalName !== 'IEEE Member' ? findTeamMember(finalName) : null;
  if (registered) {
    if (!finalName || finalName === 'IEEE Member') finalName = registered.name;
    if (!finalBranch || finalBranch === 'Not set') finalBranch = registered.dept;
    if (!finalYear || finalYear === 'Not set') finalYear = registered.year;
    if (!extracted.role || extracted.role === 'Member' || extracted.role === 'Student Member') {
      extracted.role = registered.role;
    }
    if (!extracted.bio) extracted.bio = registered.bio;
    if (registered.socials) {
      extracted.socialLinks = {
        linkedin: registered.socials.linkedin || '',
        github: registered.socials.github || '',
        instagram: '',
        website: '',
      };
    }
  }

  // Set friendly display name fallback: NEVER a URL or path
  if (!finalName && finalUsn) {
    const identity = parseNmamitIdentity(`${finalUsn} Member`);
    finalName = identity?.name || `IEEE Member (${finalUsn})`;
  } else if (!finalName) {
    finalName = 'IEEE Member';
  } else {
    finalName = toTitleCase(finalName);
  }

  // If no official IEEE ID found and USN is present, fallback to USN
  if (!finalMembershipId && finalUsn) {
    finalMembershipId = finalUsn;
  }

  // Validate that the QR code actually contained an IEEE/NMAMIT identity (not a random QR code)
  const hasValidNmamitEmail = finalEmail.endsWith('@nmamit.in');
  const hasIdentity = Boolean(finalMembershipId || finalUsn || hasValidNmamitEmail || extracted.needsServerResolution);
  if (!hasIdentity) {
    throw new Error('This QR code does not appear to be a valid IEEE membership card or NMAMIT student pass.');
  }

  const role = extracted.role || (finalMembershipId ? 'Student Member' : 'Member');
  const subsection = extracted.subsection || 'Mangalore Subsection';
  const validThrough = extracted.validThrough || (finalYear ? `31 December ${finalYear}` : '31 December 2027');

  const bio = extracted.bio || (finalMembershipId
    ? `Verified IEEE ${role} · ${subsection} · Member ID: ${finalMembershipId} (Valid through ${validThrough})`
    : 'Verified IEEE Member');

  return {
    usn: finalUsn,
    name: finalName,
    email: finalEmail,
    collegeEmail: finalEmail,
    branch: finalBranch,
    year: finalYear,
    membershipId: finalMembershipId,
    role,
    validThrough,
    subsection,
    bio,
    achievements: extracted.achievements || [],
    socialLinks: extracted.socialLinks || { linkedin: '', github: '', instagram: '', website: '' },
    phone: extracted.phone || '',
    isIeeePass: Boolean(extracted.isIeeePass || isIeeePassUrl || isGoogleWalletUrl || trimmed.includes('VCARD')),
    isQrVerified: false, // Local QR parsing alone is never treated as cryptographically verified
    needsServerResolution: Boolean(extracted.needsServerResolution),
    passToken: extracted.passToken || '',
    raw: trimmed,
  };
}

/**
 * Resolves and verifies an IEEE QR payload, hitting /api/resolve-ieee-pass for opaque digital pass tokens.
 * @param {string} rawData
 * @returns {Promise<Object>}
 */
export async function resolveMemberQrPayload(rawData) {
  const parsed = parseMemberQrPayload(rawData);
  if (parsed.needsServerResolution && parsed.raw) {
    const res = await authorizedFetch(`/api/resolve-ieee-pass?url=${encodeURIComponent(parsed.raw)}`);
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success || !data?.memberNumber) {
      throw new Error(data?.error || 'Could not verify this IEEE digital pass.');
    }
    const memberNumber = String(data.memberNumber).trim();
    const enriched = parseMemberQrPayload(
      JSON.stringify({
        membershipId: memberNumber,
        role: parsed.role,
        subsection: parsed.subsection,
        validThrough: parsed.validThrough,
      })
    );
    return {
      ...enriched,
      isIeeePass: true,
      isQrVerified: true,
      passToken: parsed.passToken,
      raw: parsed.raw,
    };
  }
  return parsed;
}
