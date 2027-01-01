import 'server-only';
import {
  CertificateParams,
  CertificateRenewal,
  CourseParams,
  MyCourseCertificate,
} from '@open-lms/contracts';
import { z } from 'zod';
import { askApi, callApi, readAnswer, type ApiCallContext, type ApiResult } from './call';

const Award = MyCourseCertificate.extend(CertificateParams.shape);
const absent = { ok: false, failure: { code: 'not_found', status: 404, requestId: null } } as const;

/** Most completed courses have no certificate. A missing award is a normal, empty view. */
export async function readEarnedCertificate(
  courseId: string,
  context?: ApiCallContext,
): Promise<ApiResult<z.infer<typeof Award> | null>> {
  const course = CourseParams.safeParse({ courseId });
  if (!course.success) {
    return absent;
  }
  const result = await callApi(
    { method: 'GET', path: `/me/courses/${course.data.courseId}/certificate`, shape: Award },
    context,
  );
  if (!result.ok && result.failure.status === 404 && result.failure.code === 'not_found') {
    return { ok: true, data: null };
  }
  return result;
}

/** The person takes the course again, for a new certificate. */
export async function renewCertificate(
  courseId: string,
  context?: ApiCallContext,
): Promise<ApiResult<CertificateRenewal>> {
  const course = CourseParams.safeParse({ courseId });
  if (!course.success) {
    return absent;
  }
  const path = `/me/courses/${course.data.courseId}/certificate/renewal`;
  return callApi({ method: 'POST', path, shape: CertificateRenewal }, context);
}

const invalid = { ok: false, failure: { code: 'unexpected', status: 0, requestId: null } } as const;

function isPdfResponse(answer: Response) {
  const type = answer.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  return answer.status === 200 && !answer.redirected && type === 'application/pdf';
}

/** Only relay the complete server-generated PDF. Never turn a login page into a download. */
export async function fetchCertificatePdf(
  certificateId: string,
  context?: ApiCallContext,
): Promise<ApiResult<ArrayBuffer>> {
  const id = CertificateParams.safeParse({ certificateId });
  if (!id.success) {
    return absent;
  }
  const path = `/me/certificates/${id.data.certificateId}/download`;
  const result = await askApi({ method: 'GET', path }, context);
  if (!result.ok) {
    return result;
  }
  const answer = result.data;
  if (!answer.ok) {
    return readAnswer(answer, z.never());
  }
  if (!isPdfResponse(answer)) {
    return invalid;
  }
  try {
    const data = await answer.arrayBuffer();
    const bytes = Buffer.from(data);
    if (
      bytes.toString('ascii', 0, 5) !== '%PDF-' ||
      !bytes.subarray(-32).toString('ascii').trimEnd().endsWith('%%EOF')
    ) {
      return invalid;
    }
    return { ok: true, data };
  } catch {
    return invalid;
  }
}
