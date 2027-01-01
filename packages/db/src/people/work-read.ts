import { and, eq, isNotNull, ne } from 'drizzle-orm';
import { users, workDetails } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type PersonStatus } from './types.js';

export interface DirectManagerRow {
  id: string;
  displayName: string | null;
  email: string;
  /** `deactivated` for somebody who left: whoever asks them for something has to look. */
  status: PersonStatus;
}

export interface WorkRow {
  directManager: DirectManagerRow | null;
  startDate: string | null;
}

const { id, displayName, email, status } = users;
const isOf = (organisationId: string, userId: string) =>
  and(eq(workDetails.organisationId, organisationId), eq(workDetails.userId, userId));

/** What the company keeps about the work of a person. Nothing, for somebody it has no row of. */
export async function workOf(
  db: Database,
  organisationId: string,
  userId: string,
): Promise<WorkRow> {
  const [row] = await db
    .select({
      startDate: workDetails.startDate,
      directManager: { id, displayName, email, status },
    })
    .from(workDetails)
    .leftJoin(users, eq(users.id, workDetails.directManagerId))
    .where(isOf(organisationId, userId));
  return row ?? { directManager: null, startDate: null };
}

/** Who somebody reports to, if anyone is recorded. They may have left since: see `status`. */
export const directManagerOf = async (
  db: Database,
  organisationId: string,
  userId: string,
): Promise<DirectManagerRow | null> => (await workOf(db, organisationId, userId)).directManager;

/** Whether `managerId` is the direct manager of this person, and has not left. */
export async function isDirectManagerOf(
  db: Database,
  organisationId: string,
  { managerId, userId }: { managerId: string; userId: string },
): Promise<boolean> {
  const rows = await db
    .select({ id })
    .from(workDetails)
    .innerJoin(users, eq(users.id, workDetails.directManagerId))
    .where(and(isOf(organisationId, userId), eq(id, managerId), ne(status, 'deactivated')));
  return rows.length > 0;
}

/** Who reports to whom in a whole company, from each person to their direct manager. */
export async function directManagerLinks(
  db: Database,
  organisationId: string,
): Promise<Map<string, string>> {
  const rows = await db
    .select({ userId: workDetails.userId, managerId: workDetails.directManagerId })
    .from(workDetails)
    .where(
      and(eq(workDetails.organisationId, organisationId), isNotNull(workDetails.directManagerId)),
    );
  return new Map(
    rows.flatMap(({ userId, managerId }) => (managerId ? [[userId, managerId] as const] : [])),
  );
}
