import { z } from 'zod';

/** A certificate can be renewed from this many days before the day it expires, and ever after. */
export const RENEWAL_OPENS_DAYS = 60;

/**
 * Why a certificate cannot be renewed now. A refusal names it in its details, as `renewal.<reason>`.
 * `not_assigned`: they keep the course for having finished it, and nobody assigns it to them any more.
 * `running`: a renewal has begun already, so the course is there to be taken.
 */
export const CertificateRenewalRefusal = z.enum([
  'certificates_off',
  'no_certificate',
  'no_expiry',
  'running',
  'not_assigned',
  'too_early',
]);
export type CertificateRenewalRefusal = z.infer<typeof CertificateRenewalRefusal>;

export const renewalRefusalPath = (reason: CertificateRenewalRefusal): string =>
  `renewal.${reason}`;

/** The course is in progress again from `startedAt`. The certificate stays valid until its day. */
export const CertificateRenewal = z.strictObject({
  startedAt: z.iso.datetime(),
  certificateId: z.guid(),
  expiresOn: z.iso.date(),
});
export type CertificateRenewal = z.infer<typeof CertificateRenewal>;

/**
 * True while the person takes a course again to renew their certificate. The course stays completed,
 * with its first date, wherever others read it. Left out otherwise.
 */
export const Renewing = z.boolean().optional();
