import { CertificateParams, MyCourseCertificate } from '@open-lms/contracts';
import { z } from 'zod';

/** What the page asks this site for: the award, and how the company looks. */
export const EarnedAward = MyCourseCertificate.extend({
  ...CertificateParams.shape,
  brand: z.object({ picture: z.string().nullable(), primary: z.string().optional() }).optional(),
});
