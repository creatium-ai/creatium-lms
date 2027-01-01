import 'server-only';
import {
  Badge,
  BadgePage,
  BadgeParams,
  BadgePeople,
  BadgePictureParams,
  Badges,
  BrandPicture,
  MyBadges,
  type BadgeChangesBody,
  type NewBadgeBody,
} from '@open-lms/contracts';
import { z, type ZodType } from 'zod';
import { callAdminApi } from './admin-call';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const BADGES = '/badges';
const one = (id: string): string => `${BADGES}/${encodeURIComponent(id)}`;
const holder = (id: string, userId: string): string =>
  `${one(id)}/people/${encodeURIComponent(userId)}`;

/** The badges the signed-in person has. */
export const readMyBadges = (context?: ApiCallContext) =>
  callApi({ method: 'GET', path: '/me/badges', shape: MyBadges }, context);

const UNKNOWN = {
  ok: false,
  failure: { code: 'not_found', status: 404, requestId: null },
} as const;

/** One picture of the company's own, by its version. */
export async function readBadgePicture(version: string): Promise<ApiResult<BrandPicture>> {
  const own = BadgePictureParams.safeParse({ version });
  const path = `/me/badge-pictures/${own.data?.version}`;
  return own.success ? callApi({ method: 'GET', path, shape: BrandPicture }) : UNKNOWN;
}

/** The public page of one badge the signed-in person has: made with POST, taken away with DELETE. */
async function ownPage<T>(
  method: 'POST' | 'DELETE',
  id: string,
  shape: ZodType<T>,
): Promise<ApiResult<T>> {
  const own = BadgeParams.safeParse({ id });
  return own.success ? callApi({ method, path: `/me/badges/${own.data.id}/page`, shape }) : UNKNOWN;
}
export const openBadgePage = (id: string) => ownPage('POST', id, BadgePage);
export const closeBadgePage = (id: string) => ownPage('DELETE', id, z.null());

export const fetchBadges = () => callAdminApi({ path: BADGES, shape: Badges });

export const fetchBadge = (id: string) => callAdminApi({ path: one(id), shape: Badge });

export const createBadge = (body: NewBadgeBody) =>
  callAdminApi({ method: 'POST', path: BADGES, body, shape: Badge });

export const changeBadge = (id: string, body: BadgeChangesBody) =>
  callAdminApi({ method: 'PUT', path: one(id), body, shape: Badge });

/** Only one that was never given. */
export const deleteBadge = (id: string, revision: number) =>
  callAdminApi({
    method: 'DELETE',
    path: one(id),
    query: { revision: String(revision) },
    shape: z.null(),
  });

export const fetchBadgePeople = (id: string, query: { cursor?: string }) =>
  callAdminApi({ path: `${one(id)}/people`, query, shape: BadgePeople });

export const giveBadge = (id: string, userId: string) =>
  callAdminApi({ method: 'PUT', path: holder(id, userId), shape: z.null() });

export const takeBadgeBack = (id: string, userId: string) =>
  callAdminApi({ method: 'DELETE', path: holder(id, userId), shape: z.null() });
