import 'server-only';
import {
  Badge,
  BadgePeople,
  Badges,
  MyBadges,
  type BadgeChangesBody,
  type NewBadgeBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi } from './admin-call';
import { callApi, type ApiCallContext } from './call';

const BADGES = '/badges';
const one = (id: string): string => `${BADGES}/${encodeURIComponent(id)}`;
const holder = (id: string, userId: string): string =>
  `${one(id)}/people/${encodeURIComponent(userId)}`;

/** The badges the signed-in person has. */
export const readMyBadges = (context?: ApiCallContext) =>
  callApi({ method: 'GET', path: '/me/badges', shape: MyBadges }, context);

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
