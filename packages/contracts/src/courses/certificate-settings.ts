import { z } from 'zod';
import { CourseCertificateSettings, CourseCertificate } from './certificate.js';

/** An edit must identify the policy the author saw. */
export const ChangeCertificateSettings = z.strictObject({
  was: CourseCertificateSettings,
  settings: CourseCertificateSettings,
});
export type ChangeCertificateSettings = z.infer<typeof ChangeCertificateSettings>;

export const CertificateParams = z.strictObject({ certificateId: z.guid().toLowerCase() });

/** A private, signed-in view. The stored day can differ from the timestamp for a manual mark. */
export const MyCourseCertificate = z.strictObject({
  company: z.string(),
  course: z.string(),
  recipient: CourseCertificate.shape.recipient,
  completedOn: z.iso.date(),
  expiresOn: z.iso.date().nullable(),
  status: z.enum(['valid', 'expired', 'withdrawn']),
});
export type MyCourseCertificate = z.infer<typeof MyCourseCertificate>;

/**
 * The newest one from a course. `canRenew` is left out unless nobody assigns the course to the
 * person any more: they keep what they finished, and are not asked to do it again.
 */
export const NewestCourseCertificate = MyCourseCertificate.extend({
  ...CertificateParams.shape,
  canRenew: z.literal(false).optional(),
});
export type NewestCourseCertificate = z.infer<typeof NewestCourseCertificate>;
