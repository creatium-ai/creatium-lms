import { and, asc, eq, exists, or, sql, type SQL } from 'drizzle-orm';
import { hasText } from '../search-text.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { afterPosition, sourceOfGroup } from './read.js';
import {
  type GroupFilter,
  type GroupListPosition,
  type GroupMemberPage,
  type PersonGroupPage,
} from './types.js';

const { groupMembers, groups, groupSortName, users } = schema;

// The order of the people list: by name, or by email for someone without one.
export const memberSortName = sql<string>`lower(coalesce(${users.displayName}, ${users.email}))`;

// A person held by several writers has several rows; the list shows them once, with every writer.
function membershipOf(groupId: SQL, userId: SQL) {
  const rows = sql`from ${groupMembers} where ${groupMembers.groupId} = ${groupId} and ${groupMembers.userId} = ${userId}`;
  return {
    sources: sql<
      string[]
    >`(select array_agg(distinct ${groupMembers.source} order by ${groupMembers.source}) ${rows})`,
    addedAt: sql`(select min(${groupMembers.createdAt}) ${rows})`.mapWith(groupMembers.createdAt),
  };
}

const isMember = (db: Database, groupId: SQL, userId: SQL): SQL =>
  exists(
    db
      .select({ one: sql`1` })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId))),
  );

export function nextOf<T extends { sortName: string; id: string }>(rows: T[], limit: number) {
  const shown = rows.slice(0, limit);
  const last = shown.at(-1);
  const next = last && rows.length > limit ? { sortName: last.sortName, id: last.id } : null;
  return { shown, next };
}

export function searching(search: string | undefined): SQL | undefined {
  if (search === undefined) {
    return undefined;
  }
  return or(hasText(users.displayName, search), hasText(users.email, search));
}

// The organisation always comes from the caller. A position only says where in it to start.
const isListed = (db: Database, organisationId: string, groupId: string, search?: string) =>
  and(
    eq(users.organisationId, organisationId),
    isMember(db, sql`${groupId}`, sql`${users.id}`),
    searching(search),
  );

/** How many people all the pages of this search in a group hold together. */
export const countGroupMembers = (
  db: Database,
  organisationId: string,
  groupId: string,
  search?: string,
): Promise<number> => db.$count(users, isListed(db, organisationId, groupId, search));

function memberPage(db: Database, organisationId: string, groupId: string, filter: GroupFilter) {
  return db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      status: users.status,
      sortName: memberSortName.as('sort_name'),
    })
    .from(users)
    .where(
      and(
        isListed(db, organisationId, groupId, filter.search),
        ...afterPosition(memberSortName, sql`${users.id}`, filter.after),
      ),
    )
    .orderBy(asc(memberSortName), asc(users.id))
    .limit(filter.limit + 1)
    .as('page');
}

/** A page of the group's members, or nothing when the organisation has no such group. */
export async function listGroupMembers(
  db: Database,
  organisationId: string,
  groupId: string,
  filter: GroupFilter,
): Promise<GroupMemberPage | undefined> {
  if ((await sourceOfGroup(db, organisationId, groupId)) === undefined) {
    return undefined;
  }
  const page = memberPage(db, organisationId, groupId, filter);
  // Who holds each person is read after the limit, so only for the people on the page.
  const rows = await db
    .select({
      id: page.id,
      email: page.email,
      displayName: page.displayName,
      status: page.status,
      sortName: page.sortName,
      ...membershipOf(sql`${groupId}`, sql`${page.id}`),
    })
    .from(page)
    .orderBy(asc(page.sortName), asc(page.id));
  const { shown, next } = nextOf(rows, filter.limit);
  return { members: shown.map(({ sortName: _sortName, ...member }) => member), next };
}

/**
 * Where a person stands in the order of the member lists, or nothing when the organisation has
 * no such person. A list is continued from here, so a cursor needs to hold only the person's id.
 */
export async function memberListPosition(
  db: Database,
  organisationId: string,
  personId: string,
): Promise<GroupListPosition | undefined> {
  const [position] = await db
    .select({ sortName: memberSortName, id: users.id })
    .from(users)
    .where(and(eq(users.id, personId), eq(users.organisationId, organisationId)));
  return position;
}

/** A page of the groups a person is in, or nothing when the organisation has no such person. */
export async function listGroupsOfPerson(
  db: Database,
  organisationId: string,
  personId: string,
  filter: Omit<GroupFilter, 'search'>,
): Promise<PersonGroupPage | undefined> {
  if ((await memberListPosition(db, organisationId, personId)) === undefined) {
    return undefined;
  }
  const page = db
    .select({ id: groups.id, name: groups.name, sortName: groupSortName.as('sort_name') })
    .from(groups)
    .where(
      and(
        eq(groups.organisationId, organisationId),
        isMember(db, sql`${groups.id}`, sql`${personId}`),
        ...afterPosition(groupSortName, sql`${groups.id}`, filter.after),
      ),
    )
    .orderBy(asc(groupSortName), asc(groups.id))
    .limit(filter.limit + 1)
    .as('page');
  const rows = await db
    .select({
      id: page.id,
      name: page.name,
      sortName: page.sortName,
      ...membershipOf(sql`${page.id}`, sql`${personId}`),
    })
    .from(page)
    .orderBy(asc(page.sortName), asc(page.id));
  const { shown, next } = nextOf(rows, filter.limit);
  return { groups: shown.map(({ sortName: _sortName, ...group }) => group), next };
}
