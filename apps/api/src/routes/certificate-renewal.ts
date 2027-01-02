import {
  CertificateRenewal,
  type CertificateRenewalRefusal,
  CourseParams,
  RENEWAL_OPENS_DAYS,
  renewalRefusalPath,
} from '@open-lms/contracts';
import { renewCourse, type Database, type RenewalRefusal } from '@open-lms/db';
import { ApiError } from '../errors.js';
import type { Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { noSuchCourse } from './course-shapes.js';
import { REFUSED } from './learning-refusals.js';

const WHY: Record<CertificateRenewalRefusal, string> = {
  certificates_off: 'This course no longer gives a certificate',
  no_certificate: 'You have no certificate from this course to renew',
  no_expiry: 'Your certificate does not expire',
  running: 'You are already renewing this certificate',
  not_assigned: 'This course is no longer assigned to you',
  too_early: `You can renew from ${RENEWAL_OPENS_DAYS} days before the certificate expires`,
};

function refusal(status: RenewalRefusal): ApiError {
  if (status === 'not_found') {
    return noSuchCourse();
  }
  if (status === 'not_enrolled' || status === 'not_published' || status === 'access_ended') {
    return REFUSED[status]();
  }
  const message = WHY[status];
  return new ApiError('conflict', message, [{ path: renewalRefusalPath(status), message }]);
}

/** I take a course again, for a new certificate. What I did before stays as it is. */
export function registerCertificateRenewalRoute(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: '/me/courses/:courseId/certificate/renewal',
    access: 'signed-in',
    params: CourseParams,
    response: CertificateRenewal,
    errors: ['not_found', 'not_enrolled', 'access_ended', 'course_not_published', 'conflict'],
    handler: async ({ principal, requestId, params }) => {
      const learner = { ...actorOf(principal, requestId), id: principal.id };
      const result = await renewCourse(db(), learner, {
        courseId: params.courseId,
        opensDays: RENEWAL_OPENS_DAYS,
      });
      if (result.status !== 'started') {
        throw refusal(result.status);
      }
      const { startedAt, certificateId, expiresOn } = result;
      return { startedAt: startedAt.toISOString(), certificateId, expiresOn };
    },
  });
}
