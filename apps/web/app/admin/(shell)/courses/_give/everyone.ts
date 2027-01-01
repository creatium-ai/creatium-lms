import 'server-only';
import { GIVE_COURSES_LIMITS, PEOPLE_LIMITS } from '@open-lms/contracts';
import { z } from 'zod';
import type { ApiResult } from '../../../../_api/admin-call';
import { fetchGroupMembers } from '../../../../_api/groups';
import { fetchMembers } from '../../../../_api/org-units';
import { fetchPeople } from '../../../../_api/people';
import { parseListState, toApiQuery } from '../../people/_list/list-state';
import { failureOf, type Failure } from '../_actions/outcome';

/** Everyone in the people list as it is filtered, in a group, or in a team. */
const From = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('list'),
    q: z.string().nullable(),
    status: z.string().nullable(),
    role: z.string().nullable(),
  }),
  z.object({ kind: z.literal('group'), id: z.guid() }),
  /** `below`: the people of the teams inside it too. */
  z.object({ kind: z.literal('team'), id: z.guid(), below: z.boolean() }),
]);
export type From = z.infer<typeof From>;

export interface Named {
  id: string;
  name: string;
}
export type Everyone = { kind: 'people'; people: Named[] } | { kind: 'too_many' } | Failure;

interface Row {
  id: string;
  displayName: string | null;
  email: string;
  status: string;
}
type Read = (
  cursor: string | null,
) => Promise<ApiResult<{ items: Row[]; nextCursor: string | null }>>;

const LIMIT = PEOPLE_LIMITS.pageSize;
/** Deactivated people do not count, yet reading past many of them has to end too. */
const MAX_PAGES = 20;

function readerOf(from: From): Read {
  if (from.kind === 'team') {
    return (cursor) =>
      fetchMembers(from.id, {
        descendants: from.below,
        limit: LIMIT,
        ...(cursor !== null && { cursor }),
      });
  }
  const fetchPage = from.kind === 'group' ? fetchGroupMembers.bind(null, from.id) : fetchPeople;
  const query =
    from.kind === 'group'
      ? ''
      : toApiQuery(
          parseListState({
            q: from.q ?? undefined,
            status: from.status ?? undefined,
            role: from.role ?? undefined,
          }),
        );
  return (cursor) => {
    const page = new URLSearchParams(query);
    page.set('limit', String(LIMIT));
    if (cursor !== null) {
      page.set('cursor', cursor);
    }
    return fetchPage(page.toString());
  };
}

/** Everyone there who can have a course, unless they are more than one save takes. */
export async function findEveryone(asked: unknown): Promise<Everyone> {
  const from = From.safeParse(asked);
  if (!from.success) {
    return { kind: 'failed', requestId: null };
  }
  const read = readerOf(from.data);
  const people = new Map<string, Named>();
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const answer: Awaited<ReturnType<Read>> = await read(cursor);
    if (!answer.ok) {
      return failureOf(answer);
    }
    for (const { id, displayName, email, status } of answer.data.items) {
      if (status !== 'deactivated') {
        people.set(id, { id, name: displayName ?? email });
      }
    }
    if (people.size > GIVE_COURSES_LIMITS.people) {
      return { kind: 'too_many' };
    }
    cursor = answer.data.nextCursor;
    if (cursor === null) {
      return { kind: 'people', people: [...people.values()] };
    }
  }
  return { kind: 'too_many' };
}
