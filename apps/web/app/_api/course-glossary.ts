import 'server-only';
import {
  CourseGlossary,
  CourseParams,
  GlossarySettings,
  GlossaryTerm,
  MyGlossary,
  NewTermBody,
  type SaveTermBody,
  type TermParams,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi } from './admin-call';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const pathOf = (courseId: string) => `/courses/${encodeURIComponent(courseId)}/glossary`;
const oneOf = ({ courseId, termId }: TermParams) =>
  `${pathOf(courseId)}/terms/${encodeURIComponent(termId)}`;

export const fetchGlossary = (courseId: string) =>
  callAdminApi({ path: pathOf(courseId), shape: CourseGlossary });

export const saveGlossarySettings = (courseId: string, body: GlossarySettings) =>
  callAdminApi({ method: 'PUT', path: pathOf(courseId), body, shape: GlossarySettings });

export const addTerm = (courseId: string, body: NewTermBody) =>
  callAdminApi({ method: 'POST', path: `${pathOf(courseId)}/terms`, body, shape: GlossaryTerm });

export const saveTerm = (place: TermParams, body: SaveTermBody) =>
  callAdminApi({ method: 'PUT', path: oneOf(place), body, shape: GlossaryTerm });

export const removeTerm = (place: TermParams) =>
  callAdminApi({ method: 'DELETE', path: oneOf(place), shape: z.null() });

export const declineTerm = (place: TermParams) =>
  callAdminApi({ method: 'POST', path: `${oneOf(place)}/decline`, shape: z.null() });

const INVALID = {
  ok: false,
  failure: { code: 'validation_failed', status: 400, requestId: null },
} as const;

/** The glossary of a course for the signed-in learner. */
export async function fetchMyGlossary(
  courseId: string,
  context?: ApiCallContext,
): Promise<ApiResult<MyGlossary>> {
  const params = CourseParams.safeParse({ courseId });
  return params.success
    ? callApi(
        { method: 'GET', path: `/me${pathOf(params.data.courseId)}`, shape: MyGlossary },
        context,
      )
    : INVALID;
}

/** Sends a term to the authors. What arrives is read as untrusted input. */
export async function suggestMyTerm(
  courseId: string,
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<MyGlossary>> {
  const params = CourseParams.safeParse({ courseId });
  const body = NewTermBody.safeParse(input);
  if (!params.success || !body.success) {
    return INVALID;
  }
  const path = `/me${pathOf(params.data.courseId)}`;
  return callApi({ method: 'POST', path, body: body.data, shape: MyGlossary }, context);
}
