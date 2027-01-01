import 'server-only';
import {
  KeptPriorFile,
  AddedPriorLearning,
  MyPriorLearning,
  type NewPriorLearning,
  PersonPriorLearning,
  PersonPriorLearningParams,
  PRIOR_LEARNING_LIMITS,
  PriorLearningParams,
  type PriorLearningReview,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi } from './admin-call';
import { askApi, callApi, readAnswer, type ApiCallContext, type ApiResult } from './call';
import { failed, forwardUpload } from './forward-upload';

const MINE = '/me/prior-learning';
const ofPerson = (id: string): string =>
  `/progress/people/${encodeURIComponent(id)}/prior-learning`;
/** As long as a small file can take on a slow line. */
const FILE_TIMEOUT_MS = 60_000;

/** What the signed-in person learned elsewhere. */
export const readMyPriorLearning = () =>
  callApi({ method: 'GET', path: MINE, shape: MyPriorLearning });

export const addMyPriorLearning = (body: NewPriorLearning) =>
  callApi({ method: 'POST', path: MINE, body, shape: AddedPriorLearning });

export const removeMyPriorLearning = (id: string) =>
  callApi({ method: 'DELETE', path: `${MINE}/${id}`, shape: MyPriorLearning });

/** Keeps the file of one. What it is, is told by the API from its bytes. */
export async function forwardPriorFile(
  request: Request,
  rawParams: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<KeptPriorFile>> {
  const params = PriorLearningParams.safeParse(rawParams);
  if (!params.success) {
    return failed('not_found', 404);
  }
  const target = {
    path: `${MINE}/${params.data.priorLearningId}/file`,
    method: 'PUT' as const,
    type: 'application/octet-stream',
    maxBytes: PRIOR_LEARNING_LIMITS.fileBytes,
    shape: KeptPriorFile,
  };
  return forwardUpload(request, target, context);
}

async function openFile(path: string, context?: ApiCallContext): Promise<ApiResult<Response>> {
  const asked = await askApi({ method: 'GET', path, timeoutMs: FILE_TIMEOUT_MS }, context);
  return asked.ok && !asked.data.ok ? readAnswer(asked.data, z.never()) : asked;
}

export async function openMyPriorFile(
  rawParams: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<Response>> {
  const params = PriorLearningParams.safeParse(rawParams);
  return params.success
    ? openFile(`${MINE}/${params.data.priorLearningId}/file`, context)
    : failed('not_found', 404);
}

export async function openPriorFileOf(
  rawParams: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<Response>> {
  const params = PersonPriorLearningParams.safeParse(rawParams);
  return params.success
    ? openFile(`${ofPerson(params.data.id)}/${params.data.priorLearningId}/file`, context)
    : failed('not_found', 404);
}

export const fetchPriorLearning = (personId: string) =>
  callAdminApi({ path: ofPerson(personId), shape: PersonPriorLearning });

export const sendPriorReview = (
  { id, priorLearningId }: z.infer<typeof PersonPriorLearningParams>,
  body: PriorLearningReview,
) =>
  callAdminApi({
    path: `${ofPerson(id)}/${priorLearningId}/review`,
    method: 'POST',
    body,
    shape: MyPriorLearning,
  });
