import { createHash } from 'node:crypto';
import { z } from 'zod';
import { memberListPosition, type Database, type GroupListPosition } from '@open-lms/db';
import { ApiError } from '../errors.js';

// Longer than the sort key of any group name. A NUL is the one character Postgres refuses.
const SORT_NAME_MAX = 1024;
const Position = z.tuple([
  z
    .string()
    .max(SORT_NAME_MAX)
    .regex(/^[^\0]*$/),
  z.guid(),
]);

// Not signed on purpose: the organisation and the group always come from the request, so a
// made-up cursor only starts the page somewhere else in a list the caller may read anyway.
export function encodeCursor(position: GroupListPosition | null): string | null {
  if (!position) {
    return null;
  }
  return Buffer.from(JSON.stringify([position.sortName, position.id])).toString('base64url');
}

// A member list sorts by name or email. Its cursor holds only the id of the last person shown,
// so no name or email ends up in an address, and no name is too long for a cursor. The mark tells
// whether that person still stands where they stood: from another place, people would be left out
// or come twice.
const MemberPosition = z.tuple([z.guid(), z.string().regex(/^[0-9a-f]{16}$/)]);

const markOf = ({ sortName, id }: GroupListPosition): string =>
  createHash('sha256').update(`${id} ${sortName}`).digest('hex').slice(0, 16);

export function encodeMemberCursor(position: GroupListPosition | null): string | null {
  return (
    position && Buffer.from(JSON.stringify([position.id, markOf(position)])).toString('base64url')
  );
}

function parse(cursor: string): unknown {
  try {
    return JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    return undefined;
  }
}

const refused = (message: string): ApiError =>
  new ApiError('validation_failed', 'Some of the input is not valid', [
    { path: 'query.cursor', message },
  ]);
const NOT_HANDED_OUT = 'Not a cursor this list handed out';

export function decodeCursor(cursor: string | undefined): GroupListPosition | undefined {
  if (cursor === undefined) {
    return undefined;
  }
  const position = Position.safeParse(parse(cursor));
  if (!position.success) {
    throw refused(NOT_HANDED_OUT);
  }
  const [sortName, id] = position.data;
  return { sortName, id };
}

/** The person a member list is continued after, and the mark of where they stood. */
export function decodeMemberCursor(
  cursor: string | undefined,
): { personId: string; mark: string } | undefined {
  if (cursor === undefined) {
    return undefined;
  }
  const position = MemberPosition.safeParse(parse(cursor));
  if (!position.success) {
    throw refused(NOT_HANDED_OUT);
  }
  const [personId, mark] = position.data;
  return { personId, mark };
}

/**
 * Where the list goes on: the place of the cursor's person in the caller's organisation. A person
 * who was deleted or renamed, or who is in another organisation, is not there, and the list starts
 * again.
 */
export async function memberPositionOf(
  db: Database,
  organisationId: string,
  cursor: string | undefined,
): Promise<GroupListPosition | undefined> {
  const last = decodeMemberCursor(cursor);
  if (last === undefined) {
    return undefined;
  }
  const position = await memberListPosition(db, organisationId, last.personId);
  if (!position || markOf(position) !== last.mark) {
    throw refused('This cursor no longer points into the list');
  }
  return position;
}
