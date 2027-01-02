import { z } from 'zod';
import { MyNameBody } from '../people.js';
import { dayIn } from '../time-zone.js';
import type { Enrolment } from './enrolment.js';

/** No policy means off. A null term gives a certificate that never expires. */
export const CourseCertificateSettings = z.discriminatedUnion('enabled', [
  z.strictObject({ enabled: z.literal(false) }),
  z.strictObject({ enabled: z.literal(true), validForMonths: z.int().min(1).max(120).nullable() }),
]);
export type CourseCertificateSettings = z.infer<typeof CourseCertificateSettings>;

const Identity = z.strictObject({
  organisationId: z.guid().toLowerCase(),
  courseId: z.guid().toLowerCase(),
  userId: z.guid().toLowerCase(),
});

/** The award follows the recorded completion instant, as the day it is in UTC. */
const CompletedAt = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value).toISOString())
  .pipe(z.iso.datetime());
const dayOf = (instant: string) => instant.slice(0, 10);

const Recipient = MyNameBody.shape.displayName
  .regex(/\p{L}/u)
  .refine((name) => !name.normalize('NFKC').includes('@'));

/** `expiresOn` is the first day the certificate is no longer valid. */
export const CourseCertificate = Identity.extend({
  recipient: Recipient,
  completedAt: CompletedAt,
  expiresOn: z.iso.date().nullable(),
}).refine(({ completedAt, expiresOn }) => expiresOn === null || expiresOn > dayOf(completedAt), {
  path: ['expiresOn'],
  message: 'Expiry must be after the day the course was completed.',
});
export type CourseCertificate = z.infer<typeof CourseCertificate>;

type Completion = Pick<Enrolment, 'userId' | 'courseId' | 'completedAt'> & {
  organisationId: string;
  displayName: string | null;
};

export type CertificateDecision =
  | { status: 'off' | 'pending' | 'needs-name' }
  | { status: 'issued' | 'renewed' | 'unchanged'; certificate: CourseCertificate };

function previousFor(holder: z.infer<typeof Identity>, previous: CourseCertificate | null) {
  if (!previous) {
    return null;
  }
  const last = CourseCertificate.parse(previous);
  if (
    last.organisationId !== holder.organisationId ||
    last.courseId !== holder.courseId ||
    last.userId !== holder.userId
  ) {
    throw new RangeError('The previous certificate belongs to another company, course or person.');
  }
  return last;
}

function expiry(completedAt: string, months: number | null, oldExpiry?: string | null) {
  if (months === null) {
    return null;
  }
  const day = dayOf(completedAt);
  // Renewing early keeps the unspent time. A late renewal starts a fresh term.
  const start = oldExpiry && oldExpiry > day ? oldExpiry : day;
  const end = new Date(start);
  const date = end.getUTCDate();
  // Clamp to the last day of a shorter month, e.g. 31 January to 28 or 29 February.
  end.setUTCMonth(end.getUTCMonth() + months + 1, 0);
  end.setUTCDate(Math.min(date, end.getUTCDate()));
  return dayOf(end.toISOString());
}

function keepAward(last: CourseCertificate, finished: string | null) {
  return !finished || finished <= last.completedAt || last.expiresOn === null;
}

/**
 * The caller supplies the LMS completion and the most recent award for this person and course.
 * Replaying an old completion cannot add a second term, even after a policy change.
 * Persist an issued or renewed award as a new record, preserving the earlier award.
 */
export function courseCertificate(
  settings: CourseCertificateSettings | null,
  completion: Completion,
  previous: CourseCertificate | null = null,
): CertificateDecision {
  const policy = CourseCertificateSettings.nullable().parse(settings);
  if (!policy?.enabled) {
    return { status: 'off' };
  }
  const { organisationId, courseId, userId, completedAt } = completion;
  const holder = Identity.parse({ organisationId, courseId, userId });
  const last = previousFor(holder, previous);
  const finished = CompletedAt.nullable().parse(completedAt);
  if (last && keepAward(last, finished)) {
    return { status: 'unchanged', certificate: last };
  }
  if (!finished) {
    return { status: 'pending' };
  }
  const recipient = Recipient.safeParse(completion.displayName);
  if (!recipient.success) {
    return { status: 'needs-name' };
  }
  const expiresOn = expiry(finished, policy.validForMonths, last?.expiresOn);
  const certificate = CourseCertificate.parse({
    ...holder,
    recipient: recipient.data,
    completedAt: finished,
    expiresOn,
  });
  return { status: last ? 'renewed' : 'issued', certificate };
}

/** From the start of that day for its holder, so never before the day printed on it. */
export function certificateExpired(
  { expiresOn }: Pick<CourseCertificate, 'expiresOn'>,
  now: Date,
  timeZone: string | null,
): boolean {
  return expiresOn !== null && dayIn(now, timeZone) >= expiresOn;
}
