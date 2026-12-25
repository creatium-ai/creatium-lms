import { and, eq, ne } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from './audit.js';
import { openOrganisation } from './company-access.js';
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
export async function calendarLinkSince(db: Database, learner: Learner): Promise<Date | null> {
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

export interface SavedCalendarLink {
  createdAt: Date;
  /** Another one stopped working. */
  renewed: boolean;
}

/** Keeps this link as the person's only one. Undefined for someone deactivated meanwhile. */
export function saveCalendarLink(
  db: Database,
  actor: Self,
  keyHash: string,
): Promise<SavedCalendarLink | undefined> {
  return db.transaction(async (tx) => {
    if (!(await holdActive(tx, actor))) {
      return undefined;
    }
    const { id: userId, organisationId } = actor;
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
    const ended = await dropCalendarLink(tx, actor.id);
    if (ended) {
      await recordAudit(tx, actor, eventOf('ended', actor.id));
    }
    return ended;
  });
}

/** Whose calendar it is, and the address of their LMS where it has one of its own. */
export type CalendarOwner = Learner & { slug: string | null };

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
    .where(
      and(
        eq(calendarLinks.keyHash, keyHash),
        ne(users.status, 'deactivated'),
        openOrganisation(calendarLinks.organisationId),
      ),
    );
  return owner;
}
