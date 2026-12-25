import { and, asc, eq, ne, sql, type SQL } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from './audit.js';
import { openOrganisation } from './company-access.js';
import { unfinishedCourses, withDueDate, type DueCourse } from './courses/due-courses.js';
import { type Learner } from './courses/my-course.js';
import * as schema from './schema.js';
import { type Database } from './sign-in.js';

const { calendarLinks, organisations, users } = schema;

type Self = AuditActor & { id: string };

const eventOf = (what: 'made' | 'renewed' | 'ended', targetId: string) => ({
  action: `person.calendar_link_${what}` as const,
  targetId,
  details: {},
});

/** When the person's link was made, or null when they have none. */
export async function calendarLinkSince(
  db: Database | Transaction,
  learner: Learner,
): Promise<Date | null> {
  const [link] = await db
    .select({ createdAt: calendarLinks.createdAt })
    .from(calendarLinks)
    .where(eq(calendarLinks.userId, learner.userId));
  return link?.createdAt ?? null;
}

// Held until the end of the change: whoever deactivates the person waits, then takes the link away.
async function holdActive(tx: Transaction, { id, organisationId }: Self): Promise<boolean> {
  const [person] = await tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, id),
        eq(users.organisationId, organisationId),
        ne(users.status, 'deactivated'),
      ),
    )
    .for('no key update');
  return person !== undefined;
}

/** Ends the person's link for good. False when there was none. */
export async function dropCalendarLink(tx: Transaction, userId: string): Promise<boolean> {
  const gone = await tx
    .delete(calendarLinks)
    .where(eq(calendarLinks.userId, userId))
    .returning({ userId: calendarLinks.userId });
  return gone.length > 0;
}

export interface NewCalendarKey {
  keyHash: string;
  /** When the link was made that the person knows of and gives up, or null for none. */
  replaces: Date | null;
}

export interface SavedCalendarLink {
  createdAt: Date;
  /** Another one stopped working. */
  renewed: boolean;
}

/**
 * Keeps this link as the person's only one. `changed`: they have another link than they know of,
 * from another window or from a request whose answer was lost, and nothing was done.
 */
export function saveCalendarLink(
  db: Database,
  actor: Self,
  { keyHash, replaces }: NewCalendarKey,
): Promise<SavedCalendarLink | 'deactivated' | 'changed'> {
  return db.transaction(async (tx) => {
    if (!(await holdActive(tx, actor))) {
      return 'deactivated';
    }
    const { id: userId, organisationId } = actor;
    const now = await calendarLinkSince(tx, { userId, organisationId });
    if (now?.getTime() !== replaces?.getTime()) {
      return 'changed';
    }
    const renewed = await dropCalendarLink(tx, userId);
    const [link] = await tx
      .insert(calendarLinks)
      .values({ userId, organisationId, keyHash })
      .returning({ createdAt: calendarLinks.createdAt });
    await recordAudit(tx, actor, eventOf(renewed ? 'renewed' : 'made', userId));
    return { createdAt: link.createdAt, renewed };
  });
}

/** What the person does themselves. False when they had no link. */
export function endCalendarLink(db: Database, actor: Self): Promise<boolean> {
  return db.transaction(async (tx) => {
    // A new link that is being made now ends too, once it is there.
    await holdActive(tx, actor);
    const ended = await dropCalendarLink(tx, actor.id);
    if (ended) {
      await recordAudit(tx, actor, eventOf('ended', actor.id));
    }
    return ended;
  });
}

/** Whose calendar it is, and the address of their LMS where it has one of its own. */
export type CalendarOwner = Learner & { slug: string | null };

// The rule for every read of a calendar. For a query that joins `users`.
const isOpen = (keyHash: string): SQL | undefined =>
  and(
    eq(calendarLinks.keyHash, keyHash),
    ne(users.status, 'deactivated'),
    openOrganisation(calendarLinks.organisationId),
  );

/** Whom a link belongs to, asked anew on every read. Nothing says why it opens nothing. */
export async function calendarOwner(
  db: Database,
  keyHash: string,
): Promise<CalendarOwner | undefined> {
  const [owner] = await db
    .select({
      userId: calendarLinks.userId,
      organisationId: calendarLinks.organisationId,
      slug: organisations.slug,
    })
    .from(calendarLinks)
    .innerJoin(users, eq(users.id, calendarLinks.userId))
    .innerJoin(organisations, eq(organisations.id, calendarLinks.organisationId))
    .where(isOpen(keyHash));
  return owner;
}

/**
 * What stands in the owner's calendar. The link is asked for once more in the same statement:
 * undefined when it ended since the owner was read, and never an empty calendar for that.
 */
export async function listDueCourses(
  db: Database,
  owner: Learner,
  keyHash: string,
): Promise<DueCourse[] | undefined> {
  const course = unfinishedCourses(db, owner);
  const rows = await db
    .select({ id: course.id, title: course.title, due: course.due, pathDay: course.pathDay })
    .from(calendarLinks)
    .innerJoin(users, eq(users.id, calendarLinks.userId))
    .leftJoin(course, sql`true`)
    .where(isOpen(keyHash))
    .orderBy(asc(course.id));
  return rows.length === 0
    ? undefined
    : withDueDate(
        rows.flatMap(({ id, title, ...days }) =>
          id === null || title === null ? [] : [{ id, title, ...days }],
        ),
      );
}
