import { and, eq, sql, type SQL } from 'drizzle-orm';
import { courseItems, courses, sessionDates, sessionSignUps } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type UnitScope } from '../../unit-scope.js';
import { courseInScope } from '../course-scope.js';
import { type AttemptOwner } from '../progress.js';
import { type OfDate, onDate } from './for-trainers.js';
import { ofLesson } from './rows.js';
import { type Refusal, refusalOf, standingOf } from './standing.js';

/** The room of a date that is open now. */
export interface OpenRoom {
  dateId: string;
  /** That of the lesson. */
  title: string;
  endsAt: Date;
}

/**
 * `not_found`: no such date for this person, or not one in the meeting room. `closed`: it is too
 * early, over or canceled.
 */
export type RoomResult = { status: 'open'; room: OpenRoom } | { status: 'closed' | Refusal };

/** From a quarter of an hour before the start until the end, by the clock of the database. */
const isOpen = sql<boolean>`(${sessionDates.canceledAt} is null
  and ${sessionDates.startsAt} - interval '15 minutes' <= now() and now() < ${sessionDates.endsAt})`;

const ROOM = {
  isOpen,
  dateId: sessionDates.id,
  title: courseItems.title,
  endsAt: sessionDates.endsAt,
};

async function roomOf(
  db: Database,
  {
    organisationId,
    courseId,
    dateId,
  }: { organisationId: string; courseId: string; dateId: string },
  reach?: SQL,
): Promise<RoomResult> {
  const [found] = await db
    .select(ROOM)
    .from(sessionDates)
    .innerJoin(courseItems, eq(courseItems.id, sessionDates.itemId))
    .innerJoin(courses, eq(courses.id, courseItems.courseId))
    .where(
      and(
        eq(sessionDates.id, dateId),
        eq(sessionDates.inMeetingRoom, true),
        ofLesson(organisationId, courseId),
        reach,
      ),
    );
  if (!(found as typeof found | undefined)) {
    return { status: 'not_found' };
  }
  const { isOpen: open, ...room } = found;
  return open ? { status: 'open', room } : { status: 'closed' };
}

/** Writes down the first time. False for someone who has no place on the date. */
async function hasPlace(
  db: Database,
  { dateId, attemptId }: { dateId: string; attemptId: string },
  enters: boolean,
): Promise<boolean> {
  const mine = and(
    eq(sessionSignUps.dateId, dateId),
    eq(sessionSignUps.attemptId, attemptId),
    eq(sessionSignUps.state, 'going'),
  );
  if (!enters) {
    return (await db.$count(sessionSignUps, mine)) > 0;
  }
  const entered = await db
    .update(sessionSignUps)
    .set({ joinedAt: sql`coalesce(${sessionSignUps.joinedAt}, now())` })
    .where(mine)
    .returning({ id: sessionSignUps.id });
  return entered.length > 0;
}

export interface MyRoom extends AttemptOwner {
  dateId: string;
  /** They go in now, which is written down. Without it, this only says whether they may. */
  enters: boolean;
}

/** The room for a learner: only of a date they have a place on, in a course they can still open. */
export const roomForLearner = (db: Database, asked: MyRoom): Promise<RoomResult> =>
  db.transaction(async (tx) => {
    const found = await standingOf(tx, asked);
    const refused = refusalOf(found);
    if (refused || !found) {
      return { status: refused ?? 'not_found' };
    }
    const { organisationId, courseId } = found;
    const room = await roomOf(
      tx,
      { organisationId, courseId, dateId: asked.dateId },
      eq(sessionDates.itemId, found.itemId),
    );
    const answers = room.status !== 'open' || (await hasPlace(tx, asked, asked.enters));
    return answers ? room : { status: 'not_found' };
  });

/** Somebody of theirs is on the date, so a team leader does not lead a room of other teams only. */
const hasPeople = async (db: Database, of: OfDate): Promise<boolean> =>
  of.scope.units === 'all' ||
  (await onDate(db, of, eq(sessionSignUps.state, 'going')).limit(1)).length > 0;

/** The room for whoever plans the dates of the course, or marks the people on this one. */
export async function roomForTrainer(
  db: Database,
  of: { scope: UnitScope; courseId: string; dateId: string },
): Promise<RoomResult> {
  const { organisationId } = of.scope;
  const room = await roomOf(
    db,
    { organisationId, courseId: of.courseId, dateId: of.dateId },
    courseInScope(of.scope, courses.id),
  );
  return room.status !== 'open' || (await hasPeople(db, of)) ? room : { status: 'not_found' };
}
