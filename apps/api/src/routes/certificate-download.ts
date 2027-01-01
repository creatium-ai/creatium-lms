import {
  certificateDetails,
  CertificateParams,
  CourseCertificate,
  CourseParams,
  MyEarnedCertificate,
} from '@open-lms/contracts';
import { hasFilesNotHandedIn, ownCompletedCertificate, type Database } from '@open-lms/db';
import { z } from 'zod';
import type { Principal } from '../auth/principal.js';
import { printBrand } from '../certificates/brand.js';
import { certificatePdf } from '../certificates/pdf.js';
import { ApiError } from '../errors.js';
import type { Api } from '../http/route.js';
import { attemptCap } from '../invites/attempts.js';
import { atMostAtOnce } from '../scorm/content/at-once.js';

const missing = () => new ApiError('not_found', 'There is no such certificate');
const fileType = 'application/pdf';

async function owned(
  db: Database,
  { id: userId, organisationId, onlyCourse }: Principal,
  key: { courseId: string } | { certificateId: string },
) {
  const row = await ownCompletedCertificate(db, { ...key, userId, organisationId });
  if (!row || (onlyCourse !== undefined && row.courseId !== onlyCourse)) {
    throw missing();
  }
  const award = CourseCertificate.safeParse({
    organisationId,
    userId,
    courseId: row.courseId,
    recipient: row.recipient,
    // The day that counts, which for a mark by hand is the one its author chose.
    completedAt: `${row.completedOn}T00:00:00.000Z`,
    expiresOn: row.expiresOn,
  });
  if (!award.success) {
    throw missing();
  }
  const record = {
    award: award.data,
    company: row.company,
    course: row.course,
    withdrawn: false,
    shared: false,
  };
  return { certificateId: row.certificateId, record };
}

function registerDownload(api: Api, db: () => Database) {
  const tries = attemptCap({ most: 10, windowMs: 60_000 });
  const render = atMostAtOnce(2);
  api.route({
    method: 'get',
    path: '/me/certificates/:certificateId/download',
    access: 'signed-in',
    params: CertificateParams,
    response: z.instanceof(Buffer),
    sends: [fileType],
    statuses: [200],
    errors: ['not_found', 'too_many_requests'],
    cacheControl: 'private, no-store',
    handler: async ({ principal, params }) => {
      const key = `${principal.organisationId}:${principal.id}`;
      if (!tries.take(key)) {
        throw new ApiError('too_many_requests', 'Try again shortly.', undefined, {
          retryAfterMs: tries.waitMs(key),
        });
      }
      const { record } = await owned(db(), principal, params);
      const file = await render('certificates', async () =>
        certificatePdf(record, new Date(), await printBrand(db(), principal.organisationId)),
      );
      if (!file) {
        throw missing();
      }
      return file;
    },
    send: (file, _req, res) => {
      res.set('X-Content-Type-Options', 'nosniff');
      res.attachment('certificate.pdf').type(fileType).send(file);
      return Promise.resolve();
    },
  });
}

/** The course page needs a private award ID. No other person's ID is accepted on either route. */
export function registerCertificateDownloadRoutes(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/me/courses/:courseId/certificate',
    access: 'signed-in',
    params: CourseParams,
    response: MyEarnedCertificate,
    errors: ['not_found'],
    cacheControl: 'private, no-store',
    handler: async ({ principal, params }) => {
      const { certificateId, record } = await owned(db(), principal, params);
      const { id: userId, organisationId } = principal;
      const filesNotHandedIn = await hasFilesNotHandedIn(db(), {
        organisationId,
        userId,
        courseId: params.courseId,
      });
      return {
        certificateId,
        ...certificateDetails(record, new Date()),
        ...(filesNotHandedIn && { filesNotHandedIn }),
      };
    },
  });
  registerDownload(api, db);
}
