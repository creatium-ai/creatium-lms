import { describe, expect, it } from 'vitest';
import {
  certificateExpired,
  courseCertificate,
  CourseCertificate,
  CourseCertificateSettings,
} from '../certificate.js';

const holder = {
  organisationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  courseId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
};
const term = { enabled: true, validForMonths: 1 } as const;
const permanent = { enabled: true, validForMonths: null } as const;
const recipient = 'Asha Rao';
const completedAt = '2026-06-01T21:14:00.000Z';
const completion = { ...holder, displayName: recipient, completedAt };
const first = { ...holder, recipient, completedAt, expiresOn: '2026-07-01' };

describe('certificates for completing a course', () => {
  it('does not issue anything until enabled and completed', () => {
    expect(courseCertificate(null, completion)).toEqual({ status: 'off' });
    expect(courseCertificate({ enabled: false }, completion)).toEqual({ status: 'off' });
    expect(courseCertificate(term, { ...completion, completedAt: null })).toEqual({
      status: 'pending',
    });
  });

  it.each([null, '  ', '123', 'a@example.org', 'Asha <a@example.org>', 'a＠example.org'])(
    'waits for a name instead of printing %s',
    (displayName) => {
      expect(courseCertificate(term, { ...completion, displayName })).toEqual({
        status: 'needs-name',
      });
    },
  );

  it.each([0, -1, 1.5, 121, '12', undefined])('rejects an invalid term %s', (validForMonths) => {
    expect(CourseCertificateSettings.safeParse({ enabled: true, validForMonths }).success).toBe(
      false,
    );
  });

  it('rejects settings that carry a hidden term or a date chosen by a client', () => {
    expect(CourseCertificateSettings.safeParse({ ...term, enabled: false }).success).toBe(false);
    expect(CourseCertificateSettings.safeParse({ ...term, expiresOn: '2030-01-01' }).success).toBe(
      false,
    );
  });

  it('starts from the completion day and expires at the first instant of the expiry day', () => {
    expect(courseCertificate(term, completion)).toEqual({ status: 'issued', certificate: first });
    expect(certificateExpired(first, new Date('2026-06-30T23:59:59.999Z'), null)).toBe(false);
    expect(certificateExpired(first, new Date('2026-07-01T00:00:00Z'), null)).toBe(true);
  });

  it('uses the UTC day through an offset and a leap day', () => {
    const earned = { ...completion, completedAt: '2024-03-01T02:00:00+05:30' };
    expect(courseCertificate({ ...term, validForMonths: 12 }, earned)).toEqual({
      status: 'issued',
      certificate: {
        ...holder,
        recipient,
        completedAt: '2024-02-29T20:30:00.000Z',
        expiresOn: '2025-02-28',
      },
    });
  });

  it.each([
    ['2026-06-12', '2026-08-01'],
    ['2026-07-01', '2026-08-01'],
    ['2026-07-04', '2026-08-04'],
  ])('renews on %s without losing days or filling a gap', (day, expiresOn) => {
    const renewed = { ...completion, completedAt: day + 'T12:00:00.000Z' };
    expect(courseCertificate(term, renewed, first)).toEqual({
      status: 'renewed',
      certificate: { ...first, completedAt: renewed.completedAt, expiresOn },
    });
    expect(first.expiresOn).toBe('2026-07-01');
  });

  it('starts the new term at the old expiry even when its length changes', () => {
    const earned = {
      ...completion,
      displayName: '  આશા ',
      completedAt: '2026-06-25T00:00:00.000Z',
    };
    expect(courseCertificate({ ...term, validForMonths: 2 }, earned, first)).toEqual({
      status: 'renewed',
      certificate: {
        ...first,
        recipient: 'આશા',
        completedAt: earned.completedAt,
        expiresOn: '2026-09-01',
      },
    });
  });

  it.each([null, completion.completedAt, '2026-06-02T02:44:00+05:30', '2026-05-18T16:30:00Z'])(
    'keeps the original award on an incomplete course, a retry or a stale completion (%s)',
    (completedAt) => {
      const result = courseCertificate(permanent, { ...completion, completedAt }, first);
      expect(result).toEqual({ status: 'unchanged', certificate: first });
    },
  );

  it('never shortens a lifetime certificate', () => {
    const certificate = { ...first, expiresOn: null };
    expect(courseCertificate(permanent, completion)).toEqual({ status: 'issued', certificate });
    const later = { ...completion, completedAt: '2027-02-13T13:00:00Z' };
    expect(courseCertificate(term, later, certificate)).toEqual({
      status: 'unchanged',
      certificate,
    });
    expect(certificateExpired(certificate, new Date('2040-01-01T00:00:00Z'), null)).toBe(false);
  });

  it.each(Object.keys(holder))('rejects a prior award with another %s', (field) => {
    const mismatch = { ...first, [field]: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' };
    expect(() => courseCertificate(term, completion, mismatch)).toThrow(RangeError);
  });

  it('recognises the same person if the ID was capitalised', () => {
    const person = { ...completion, userId: holder.userId.toUpperCase() };
    expect(courseCertificate(term, person, first)).toEqual({
      status: 'unchanged',
      certificate: first,
    });
  });

  it('rejects invalid completions and impossible prior expiry dates', () => {
    expect(() =>
      courseCertificate(term, { ...completion, completedAt: '2026-02-30T09:00:00Z' }),
    ).toThrow();
    expect(CourseCertificate.safeParse({ ...first, expiresOn: '2026-06-01' }).success).toBe(false);
    expect(CourseCertificate.safeParse({ ...first, expiresOn: '2026-02-30' }).success).toBe(false);
  });
});
