'use server';

import { WebsiteBrandAnswer, WebsiteBrandBody, WebsitePictures } from '@open-lms/contracts';
import { callApi, type ApiCall } from '../../../../_api/call';

type Proposal<T> =
  { kind: 'ready'; value: T } | { kind: 'invalid' | 'busy' | 'refused' | 'signed_out' | 'failed' };

// Read through the existing organisation-scoped API. No website address becomes a fetch target here.
async function propose<T>(
  input: unknown,
  path: string,
  shape: ApiCall<T>['shape'],
): Promise<Proposal<T>> {
  const body = WebsiteBrandBody.safeParse(input);
  if (!body.success) {
    return { kind: 'invalid' };
  }
  const answer = await callApi({ method: 'POST', path, body: body.data, shape, timeoutMs: 25_000 });
  if (answer.ok) {
    return { kind: 'ready', value: answer.data };
  }
  switch (answer.failure.status) {
    case 400:
    case 422:
      return { kind: 'invalid' };
    case 401:
      return { kind: 'signed_out' };
    case 403:
      return { kind: 'refused' };
    case 429:
      return { kind: 'busy' };
    default:
      return { kind: 'failed' };
  }
}

export async function suggestBrand(input: unknown): Promise<Proposal<WebsiteBrandAnswer>> {
  return propose(input, '/admin/brand/website', WebsiteBrandAnswer);
}

export async function suggestPictures(input: unknown): Promise<Proposal<WebsitePictures>> {
  return propose(input, '/admin/brand/website/pictures', WebsitePictures);
}
