import {
  CertificateRenewalRefusal,
  RENEWAL_OPENS_DAYS,
  renewalRefusalPath,
} from '@open-lms/contracts';
import type { ClientFailure } from '../_client/learner-api';

const DAY_MS = 86_400_000;

/** Whether a certificate with this last day can be renewed now. Days are in UTC, as on the server. */
export function isRenewable(expiresOn: string | null, now: Date): boolean {
  if (expiresOn === null) {
    return false;
  }
  const today = Date.parse(now.toISOString().slice(0, 10));
  return (Date.parse(expiresOn) - today) / DAY_MS <= RENEWAL_OPENS_DAYS;
}

type Said = Exclude<CertificateRenewalRefusal, 'running'>;

const REASONS: Readonly<Record<Said, string>> = {
  certificates_off: 'This course does not give certificates any more.',
  no_certificate: 'You have no certificate from this course to renew.',
  no_expiry: 'Your certificate does not expire, so there is nothing to renew.',
  not_assigned:
    'This course is no longer assigned to you, so there is nothing to renew. You keep what you finished.',
  too_early: `You can renew from ${RENEWAL_OPENS_DAYS} days before your certificate expires.`,
};
const NOT_YOURS = 'You are not enrolled in this course any more.';
const BY_CODE: Readonly<Record<string, string>> = {
  not_found: NOT_YOURS,
  not_enrolled: NOT_YOURS,
  access_ended: 'Your access to this course has ended.',
  course_not_published: 'This course is not open right now.',
  unauthenticated: 'You are signed out. Reload the page and sign in again.',
};
const FAILED = 'Could not start the renewal. Try again.';

/** Why nothing began, or null when it had begun already: in another tab, or by a lost answer. */
export function whyNot({ code, paths = [] }: ClientFailure): string | null {
  const reason = CertificateRenewalRefusal.options.find((one) =>
    paths.includes(renewalRefusalPath(one)),
  );
  if (reason === 'running') {
    return null;
  }
  return reason ? REASONS[reason] : (BY_CODE[code] ?? FAILED);
}
