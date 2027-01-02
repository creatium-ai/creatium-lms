import {
  certificateExpired,
  CertificateParams,
  ChangeCertificateSettings,
  CourseCertificateSettings,
  CourseParams,
  MyCourseCertificate,
} from '@open-lms/contracts';
import {
  readCertificateSettings,
  readMyCourseCertificate,
  saveCertificateSettings,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import type { Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { noSuchCourse } from './course-shapes.js';

const PATH = '/courses/:courseId/certificate-settings';

type Award = NonNullable<Awaited<ReturnType<typeof readMyCourseCertificate>>>;

function status(record: Award): MyCourseCertificate['status'] {
  if (record.withdrawnAt) {
    return 'withdrawn';
  }
  return certificateExpired(record, new Date(), record.timeZone) ? 'expired' : 'valid';
}

function registerPolicyRead(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: PATH,
    access: 'courses.manage',
    params: CourseParams,
    response: CourseCertificateSettings,
    errors: ['not_found'],
    handler: async ({ principal, params }) => {
      const settings = await readCertificateSettings(db(), {
        organisationId: principal.organisationId,
        courseId: params.courseId,
      });
      if (!settings) {
        throw noSuchCourse();
      }
      return settings;
    },
  });
}

function registerPolicyWrite(api: Api, db: () => Database): void {
  api.route({
    method: 'put',
    path: PATH,
    access: 'courses.manage',
    params: CourseParams,
    body: ChangeCertificateSettings,
    response: CourseCertificateSettings,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, body }) => {
      const saved = await saveCertificateSettings(db(), actorOf(principal, requestId), {
        courseId: params.courseId,
        ...body,
      });
      if (!saved) {
        throw noSuchCourse();
      }
      if (saved === 'changed_meanwhile') {
        throw changedMeanwhile('these certificate settings', ['settings']);
      }
      return saved;
    },
  });
}

export function registerCourseCertificateRoutes(api: Api, db: () => Database): void {
  registerPolicyRead(api, db);
  registerPolicyWrite(api, db);
  api.route({
    method: 'get',
    path: '/me/certificates/:certificateId',
    access: 'signed-in',
    params: CertificateParams,
    response: MyCourseCertificate,
    errors: ['not_found'],
    handler: async ({ principal, params }) => {
      const record = await readMyCourseCertificate(db(), {
        organisationId: principal.organisationId,
        userId: principal.id,
        certificateId: params.certificateId,
      });
      if (!record) {
        throw new ApiError('not_found', 'There is no such certificate');
      }
      const { withdrawnAt: _withdrawn, timeZone: _zone, ...details } = record;
      return { ...details, status: status(record) };
    },
  });
}
