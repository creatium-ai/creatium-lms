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

/** The newest certificate of one course, for the person who earned it. */
export const MyEarnedCertificate = MyCourseCertificate.extend({
  ...CertificateParams.shape,
  /** Files wait in the course that were not handed in. A renewal removes them. Left out without any. */
  filesNotHandedIn: z.literal(true).optional(),
});
