import 'server-only';
import { MyLmsList, NewLmsResponse, type NewLmsBody } from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const PATH = '/me/lms';
// It may have a logo to send.
const MAKING_MS = 30_000;

export const readMyLms = (
  context?: ApiCallContext,
  timeoutMs?: number,
): Promise<ApiResult<MyLmsList>> =>
  callApi({ method: 'GET', path: PATH, shape: MyLmsList, timeoutMs }, context);

export const postNewLms = (
  body: NewLmsBody,
  context?: ApiCallContext,
): Promise<ApiResult<NewLmsResponse>> =>
  callApi(
    { method: 'POST', path: PATH, body, shape: NewLmsResponse, timeoutMs: MAKING_MS },
    context,
  );
