import 'server-only';
import { BadgePageKey, BrandPicture, PublicBadge } from '@open-lms/contracts';
import { cache } from 'react';
import { headers } from 'next/headers';
import type { ZodType } from 'zod';
import { apiBaseUrl } from '../_auth/session';
import { readAnswer, type ApiResult } from './call';
import { peerAddress } from './peer-address';

const TIMEOUT_MS = 8000;

/** Anyone may ask, so neither call carries the visitor's session, and no address is logged. */
async function read<T>(key: string, suffix: string, shape: ZodType<T>): Promise<ApiResult<T>> {
  const base = apiBaseUrl();
  if (base === null) {
    return { ok: false, failure: { code: 'unexpected', status: 0, requestId: null } };
  }
  // What cannot be a key takes the same way to the same answer.
  const asked = BadgePageKey.safeParse(key).data ?? 'none';
  try {
    const response = await fetch(`${base}/public/badges/${asked}${suffix}`, {
      headers: { accept: 'application/json', ...peerAddress(await headers()) },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return await readAnswer(response, shape);
  } catch {
    return { ok: false, failure: { code: 'unreachable', status: 0, requestId: null } };
  }
}

// The title of the tab and the page share one lookup.
export const readPublicBadge = cache((key: string) => read(key, '', PublicBadge));
export const readPublicBadgeLogo = (key: string) => read(key, '/logo', BrandPicture);
export const readPublicBadgePicture = (key: string) => read(key, '/picture', BrandPicture);
