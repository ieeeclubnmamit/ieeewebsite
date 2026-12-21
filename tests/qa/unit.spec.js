process.env.NODE_ENV = 'test';
process.env.USE_MEMORY_DB = 'true';
process.env.REQUIRE_POSTGRES = 'false';

import { describe, it, expect } from 'vitest';
import {
  isValidEmail,
  isCollegeEmail,
  normalizeRole,
  normalizeUsn,
  isValidUsn,
  sanitizeSocialValue,
  sanitizePhotoUrl,
  validateProfileUpdatePayload,
  validateEventRegistrationPayload,
} from '../../server/utils/validation.js';
import { sanitizePgError } from '../../server/db/postgres.js';
import { parseNmamitUsn, parseNmamitIdentity, computeYearLabel } from '../../src/lib/nmamitId.js';
import {
  isUrlLike,
  validateImageMagicBytesBuffer,
  parseMemberQrPayload,
  decodeQrFromImage,
} from '../../src/lib/qrHelper.js';
import { resolveApiUrl, friendlyFirebaseAuthError } from '../../src/lib/firebase.js';
import { EVENTS_DATA } from '../../src/data/events.js';

describe('QA Unit Suite: Validation, Identity, QR & File Upload Guards', () => {
  it('validates college emails and normalizes RBAC roles safely', () => {
    expect(isValidEmail('qa.student@nmamit.in')).toBe(true);
    expect(isValidEmail('bad-email')).toBe(false);
    expect(isCollegeEmail('qa.student@nmamit.in')).toBe(true);
    expect(isCollegeEmail('qa.student@gmail.com')).toBe(false);

    expect(normalizeRole('student')).toBe('student');
    expect(normalizeRole('member')).toBe('student');
    expect(normalizeRole('event_coordinator')).toBe('event_coordinator');
    expect(normalizeRole('officer')).toBe('event_coordinator');
    expect(normalizeRole('admin')).toBe('admin');
    expect(normalizeRole('root')).toBeNull();
  });

  it('validates USNs and blocks XSS/unsafe social or photo URLs', () => {
    expect(normalizeUsn(' nn25cse901 ')).toBe('NN25CSE901');
    expect(isValidUsn('NN25CSE901')).toBe(true);
    expect(isValidUsn('4NM22CS001')).toBe(true);
    expect(isValidUsn("'; DROP TABLE users;--")).toBe(false);

    expect(sanitizeSocialValue('https://github.com/qa-test', 'github')).toBe('https://github.com/qa-test');
    expect(() => sanitizeSocialValue('javascript:alert(1)', 'website')).toThrow(/forbidden URL scheme/i);
    expect(() => sanitizeSocialValue('data:text/html,<script>', 'website')).toThrow(/forbidden URL scheme/i);

    expect(sanitizePhotoUrl('https://cdn.example.com/avatar.png')).toBe('https://cdn.example.com/avatar.png');
    expect(() => sanitizePhotoUrl('http://insecure.example.com/pic.png')).toThrow(/https/i);
    const validPngDataUrl = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64')}`;
    expect(sanitizePhotoUrl(validPngDataUrl)).toBe(validPngDataUrl);
    expect(() => sanitizePhotoUrl('data:image/svg+xml;base64,PHN2Zz4=')).toThrow(/PNG, JPEG, or WebP/i);
    expect(() => sanitizePhotoUrl('data:image/png;base64,PGh0bWw+')).toThrow(/valid PNG, JPEG, or WebP/i);
    expect(sanitizePhotoUrl('')).toBe('');
  });

  it('prevents non-admin privilege/email escalation in profile updates & event registration payloads', () => {
    const profileOut = validateProfileUpdatePayload(
      {
        name: 'QA Test Member',
        usn: 'NN25CSE901',
        role: 'admin',
        collegeEmail: 'spoofed@nmamit.in',
        socialLinks: { github: 'https://github.com/qa-user' },
      },
      { isAdmin: false }
    );
    expect(profileOut.name).toBe('QA Test Member');
    expect(profileOut.usn).toBe('NN25CSE901');
    expect(profileOut.role).toBeUndefined();
    expect(profileOut.collegeEmail).toBeUndefined();

    expect(() =>
      validateProfileUpdatePayload({ name: 'X' }, { isAdmin: false })
    ).toThrow(/2 and 100/);

    const authStudent = { uid: 'qa-u1', email: 'qa.one@nmamit.in', role: 'student' };
    const validReg = validateEventRegistrationPayload(
      {
        name: 'QA Student One',
        usn: 'NN25CSE901',
        year: '2nd Year',
        branch: 'CSE',
        email: 'qa.one@nmamit.in',
        phone: '9876543210',
      },
      authStudent
    );
    expect(validReg.email).toBe('qa.one@nmamit.in');
    expect(validReg.phone).toBe('9876543210');

    expect(() =>
      validateEventRegistrationPayload(
        {
          name: 'QA Student One',
          usn: 'NN25CSE901',
          year: '2nd Year',
          branch: 'CSE',
          email: 'qa.other@nmamit.in',
        },
        authStudent
      )
    ).toThrow(/must match/i);

    expect(() =>
      validateEventRegistrationPayload(
        {
          name: 'QA Student One',
          usn: 'NN25CSE901',
          year: '2nd Year',
          branch: 'CSE',
          email: 'qa.one@nmamit.in',
          phone: '12345',
        },
        authStudent
      )
    ).toThrow(/10 digits/);
  });

  it('parses synthetic NMAMIT USN & Google Workspace display names reliably', () => {
    const u1 = parseNmamitUsn('NN25CSE901');
    expect(u1.branchCode).toBe('CSE');
    expect(u1.branchName).toBe('Computer Science and Engineering');
    expect(u1.gradYear).toBe('2029');

    const id1 = parseNmamitIdentity('4NM22CS999 QA EXAMPLE');
    expect(id1.usn).toBe('4NM22CS999');
    expect(id1.name).toBe('Qa Example');
    expect(parseNmamitUsn('INVALID')).toBeNull();
    expect(computeYearLabel(2099)).toBe('Batch of 2099');
  });

  it('enforces strict file upload and QR image content restrictions', async () => {
    expect(isUrlLike('https://enterpriseapi.ieee.org/pkpass/abc')).toBe(true);
    expect(isUrlLike('QA Member')).toBe(false);

    expect(validateImageMagicBytesBuffer(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(true);
    expect(validateImageMagicBytesBuffer(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(validateImageMagicBytesBuffer(new TextEncoder().encode('<svg>'))).toBe(false);

    const parsedQr = parseMemberQrPayload(
      JSON.stringify({ name: 'QA Card User', usn: 'NN25CSE901', membershipId: '99887766' })
    );
    expect(parsedQr.usn).toBe('NN25CSE901');
    expect(parsedQr.isQrVerified).toBe(false);

    await expect(decodeQrFromImage({ type: 'image/svg+xml', size: 100 })).rejects.toThrow(
      /not permitted/i
    );
    await expect(decodeQrFromImage({ type: 'image/png', size: 11 * 1024 * 1024 })).rejects.toThrow(
      /10 MB/i
    );
  });

  it('sanitizes PostgreSQL error credentials/SQL and resolves frontend API paths', () => {
    const dbErr = sanitizePgError({
      code: 'ECONNREFUSED',
      message: 'connect failed postgresql://qauser:SecretPass99@10.0.0.1:5432/ieee_qa',
    });
    expect(dbErr.status).toBe(503);
    expect(dbErr.message).not.toContain('SecretPass99');
    expect(dbErr.message).not.toContain('10.0.0.1');

    expect(resolveApiUrl('/api/health')).toBe('/api/health');
    expect(resolveApiUrl('api/events')).toBe('/api/events');
  });

  it('excludes the removed GRSS workshop from EVENTS_DATA and maps Google auth errors cleanly', () => {
    expect(EVENTS_DATA.some((ev) => ev.id === 'grss-event-upcoming')).toBe(false);
    expect(EVENTS_DATA.some((ev) => /GRSS Event:\s*Earth Observation/i.test(ev.title || ''))).toBe(false);

    expect(friendlyFirebaseAuthError('auth/popup-blocked')).toMatch(/popup was blocked/i);
    expect(friendlyFirebaseAuthError('auth/unauthorized-domain')).toMatch(/not authorized/i);
    expect(friendlyFirebaseAuthError('auth/operation-not-allowed')).toMatch(/not enabled/i);
    expect(friendlyFirebaseAuthError('auth/popup-closed-by-user')).toMatch(/closed before completion/i);
    expect(friendlyFirebaseAuthError('auth/account-exists-with-different-credential')).toMatch(/already exists/i);
    expect(friendlyFirebaseAuthError('auth/unknown-code', 'Custom fallback')).toBe('Custom fallback');
  });
});
