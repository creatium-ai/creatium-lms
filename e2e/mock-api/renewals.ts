// Certificates that run out, and taking a course again for a new one, as the real API does it.
import { RENEWAL_OPENS_DAYS, renewalRefusalPath } from '@open-lms/contracts';
import { itemsOf, type MockEnrolment } from './courses.ts';
import { type Answer } from './learning.ts';
import type { Session } from './sessions.ts';

const DAY_MS = 86_400_000;
const TERM_DAYS = 365;
const FIRST = '5c5c5c5c-0000-4000-8000-000000000002';
export const RENEWED = '5c5c5c5c-0000-4000-8000-000000000003';

export interface MockCertificate {
  certificateId: string;
  completedOn: string;
  expiresOn: string;
}

const dayFrom = (start: number, days: number): string =>
  new Date(start + days * DAY_MS).toISOString().slice(0, 10);

/** The course was finished almost a year ago, and its certificate ends in so many days. */
export function certificateEnds(held: MockEnrolment, days: number): void {
  const at = new Date(Date.now() + (days - TERM_DAYS) * DAY_MS).toISOString();
  held.completedAt = at;
  for (const item of itemsOf(held)) {
    item.completedAt = at;
  }
  held.certificate = {
    certificateId: FIRST,
    completedOn: at.slice(0, 10),
    expiresOn: dayFrom(Date.now(), days),
  };
}

/** The course is done again. The new certificate runs from the last day of the one before. */
export function endRenewal(held: MockEnrolment): void {
  if (!held.renewing || !held.certificate) {
    return;
  }
  const from = Math.max(Date.now(), Date.parse(held.certificate.expiresOn));
  held.renewing = undefined;
  held.certificate = {
    certificateId: RENEWED,
    completedOn: dayFrom(Date.now(), 0),
    expiresOn: dayFrom(from, TERM_DAYS),
  };
}

function conflict(reason: Parameters<typeof renewalRefusalPath>[0]): Answer {
  const details = [{ path: renewalRefusalPath(reason), message: 'mock refusal' }];
  return { ok: false, failure: { status: 409, code: 'conflict', details } };
}

export function renewCourse({ enrolments }: Session, courseId: string): Answer {
  const held = enrolments.find(({ course, removed }) => course.id === courseId && !removed);
  if (!held?.certificate) {
    return conflict('no_certificate');
  }
  if (held.renewing) {
    return conflict('running');
  }
  if (held.unassigned) {
    return conflict('not_assigned');
  }
  const { certificateId, expiresOn } = held.certificate;
  if (Date.parse(expiresOn) - Date.parse(dayFrom(Date.now(), 0)) > RENEWAL_OPENS_DAYS * DAY_MS) {
    return conflict('too_early');
  }
  held.renewing = true;
  for (const each of [held, ...itemsOf(held)]) {
    each.attempt = null;
  }
  for (const item of itemsOf(held)) {
    item.completedAt = null;
  }
  return {
    ok: true,
    body: { startedAt: new Date().toISOString(), certificateId, expiresOn },
  };
}
