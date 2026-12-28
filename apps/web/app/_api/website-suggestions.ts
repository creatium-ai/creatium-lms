import 'server-only';
import { WebsiteBrandAnswer, WebsiteBrandBody, WebsitePictures } from '@open-lms/contracts';
import { callApi, type ApiCall, type ApiResult } from './call';

// Only the existing organisation-scoped API reads a website. The address stays in the body.
async function suggest<T>(
  input: unknown,
  path: string,
  shape: ApiCall<T>['shape'],
  signal: AbortSignal,
): Promise<ApiResult<T>> {
  const body = WebsiteBrandBody.safeParse(input);
  if (!body.success) {
    return { ok: false, failure: { code: 'validation_failed', status: 400, requestId: null } };
  }
  return callApi({ method: 'POST', path, body: body.data, shape, signal, timeoutMs: 25_000 });
}

export const websiteBrand = (body: unknown, signal: AbortSignal) =>
  suggest(body, '/admin/brand/website', WebsiteBrandAnswer, signal);

export const websitePictures = (body: unknown, signal: AbortSignal) =>
  suggest(body, '/admin/brand/website/pictures', WebsitePictures, signal);
