import { and, count, desc, eq, gt, lt, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { type CourseRow } from './content-values.js';
import { changeCover, putPicture, type NewCoursePicture } from './cover.js';

const { brandLooks, courses, madePictures, coursePictureSettings } = schema;

/** What goes into a picture, and what the course showed when it was asked for. */
export interface PictureOrder {
  id: string;
  course: CourseRow;
  /** Null: the company has the standard colors. */
  mainColor: string | null;
}

export interface PictureLimits {
  perDay: number;
  /** After this a picture that is still being made counts as failed. */
  giveUpAfterMs: number;
}

/** `not_wanted`: the course has a picture somebody chose, or the company's switch is off. */
export type OrderResult =
  | { status: 'ordered'; order: PictureOrder }
  | { status: 'not_found' | 'making' | 'day_limit' | 'not_wanted' };

const ofCompany = (organisationId: string) => eq(madePictures.organisationId, organisationId);
const dayAgo = sql`now() - interval '1 day'`;
const weekAgo = sql`now() - interval '7 days'`;

export async function madeForNewCourses(db: Database, organisationId: string): Promise<boolean> {
  const [row] = await db
    .select({ on: coursePictureSettings.forNewCourses })
    .from(coursePictureSettings)
    .where(eq(coursePictureSettings.organisationId, organisationId));
  return row?.on ?? false;
}

/** Turns the pictures for new courses on or off. */
export function setMadeForNewCourses(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  forNewCourses: boolean,
): Promise<'saved' | 'not_allowed'> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const { organisationId } = actor;
    await holdOpenCompany(tx, organisationId, 'no key update');
    if ((await madeForNewCourses(tx, organisationId)) === forNewCourses) {
      return 'saved';
    }
    await tx
      .insert(coursePictureSettings)
      .values({ organisationId, forNewCourses })
      .onConflictDoUpdate({ target: coursePictureSettings.organisationId, set: { forNewCourses } });
    await recordAudit(tx, actor, {
      action: 'ai_provider.new_course_pictures_set',
      targetId: organisationId,
      details: { pictures: forNewCourses ? 'on' : 'off' },
    });
    return 'saved';
  });
}

/** Ends what a server that stopped left behind, and forgets what no limit counts any more. */
async function tidy(tx: Transaction, organisationId: string): Promise<void> {
  await tx
    .update(madePictures)
    .set({ state: 'failed', problem: 'unreachable' })
    .where(
      and(
        ofCompany(organisationId),
        eq(madePictures.state, 'making'),
        lt(madePictures.endsAt, sql`now()`),
      ),
    );
  await tx
    .delete(madePictures)
    .where(and(ofCompany(organisationId), lt(madePictures.askedAt, weekAgo)));
}

async function whyNot(
  tx: Transaction,
  { organisationId, id }: CourseRow,
  perDay: number,
): Promise<'making' | 'day_limit' | undefined> {
  const [now] = await tx
    .select({ id: madePictures.id })
    .from(madePictures)
    .where(and(eq(madePictures.courseId, id), eq(madePictures.state, 'making')));
  if (now) {
    return 'making';
  }
  const [today] = await tx
    .select({ made: count() })
    .from(madePictures)
    .where(and(ofCompany(organisationId), gt(madePictures.askedAt, dayAgo)));
  return today.made >= perDay ? 'day_limit' : undefined;
}

async function isWanted(tx: Transaction, course: CourseRow): Promise<boolean> {
  const isBare = course.thumbnailUrl === null && course.coverVersion === null;
  return isBare && madeForNewCourses(tx, course.organisationId);
}

async function write(tx: Transaction, course: CourseRow, giveUpAfterMs: number) {
  const { id: courseId, organisationId } = course;
  const endsAt = sql`now() + ${giveUpAfterMs} * interval '1 millisecond'`;
  const [[{ id }], [look]] = [
    await tx
      .insert(madePictures)
      .values({ organisationId, courseId, endsAt })
      .returning({ id: madePictures.id }),
    await tx
      .select({ mainColor: brandLooks.mainColor })
      .from(brandLooks)
      .where(eq(brandLooks.organisationId, organisationId)),
  ];
  return { id, course, mainColor: look?.mainColor ?? null };
}

/**
 * Notes that a picture is about to be made, before anything is sent, so that no two are made for one
 * course and the company stays within its day. `automatic`: nobody pressed a button for it.
 */
export function orderCoursePicture(
  db: Database,
  actor: AuditActor,
  { courseId, automatic }: { courseId: string; automatic: boolean },
  { perDay, giveUpAfterMs }: PictureLimits,
): Promise<OrderResult> {
  const { organisationId } = actor;
  const mine = and(eq(courses.id, courseId), eq(courses.organisationId, organisationId));
  return db.transaction(async (tx): Promise<OrderResult> => {
    // Uploads lock the course before the company. Take the insert's foreign key lock in that
    // same order, then read the latest cover after waiting for other orders.
    await tx.select({ id: courses.id }).from(courses).where(mine).for('key share');
    // One order at a time in a company, or two would both be the last one of the day.
    await holdOpenCompany(tx, organisationId, 'no key update');
    const [course] = await tx.select().from(courses).where(mine);
    if (!course) {
      return { status: 'not_found' };
    }
    if (automatic && !(await isWanted(tx, course))) {
      return { status: 'not_wanted' };
    }
    await tidy(tx, organisationId);
    const refused = await whyNot(tx, course, perDay);
    if (refused) {
      return { status: refused };
    }
    const order = await write(tx, course, giveUpAfterMs);
    await recordAudit(tx, actor, {
      action: 'course.picture_ordered',
      targetId: courseId,
      details: { asked: automatic ? 'new_course' : 'button' },
    });
    return { status: 'ordered', order };
  });
}

const isStillMaking = (id: string) =>
  and(eq(madePictures.id, id), eq(madePictures.state, 'making'));

const showsTheSame = (now: CourseRow, before: CourseRow): boolean =>
  now.thumbnailUrl === before.thumbnailUrl &&
  now.coverPhoto === before.coverPhoto &&
  now.coverVersion === before.coverVersion;

/** Gives the course its picture, unless somebody chose another one while it was made. */
export async function saveMadePicture(
  db: Database,
  actor: AuditActor,
  { id, course: before }: PictureOrder,
  picture: NewCoursePicture,
): Promise<'made' | 'replaced'> {
  let result: 'made' | 'replaced' = 'replaced';
  await changeCover(db, actor, before.id, async (tx, now) => {
    const [mine] = await tx
      .update(madePictures)
      .set(showsTheSame(now, before) ? { state: 'made' } : { state: 'failed', problem: 'replaced' })
      .where(isStillMaking(id))
      .returning({ state: madePictures.state });
    if (mine?.state !== 'made') {
      return {};
    }
    result = 'made';
    return putPicture(tx, actor.organisationId, before.id, picture);
  });
  return result;
}

export async function failMadePicture(db: Database, id: string, problem: string): Promise<void> {
  await db.update(madePictures).set({ state: 'failed', problem }).where(isStillMaking(id));
}

export interface MadePictureRow {
  state: 'making' | 'made' | 'failed';
  problem: string | null;
}

/** How the last picture made for a course went. Undefined when none was, or it is a week ago. */
export async function findMadePicture(
  db: Database,
  organisationId: string,
  courseId: string,
): Promise<MadePictureRow | undefined> {
  const isOver = sql<boolean>`${madePictures.endsAt} < now()`;
  const [row] = await db
    .select({ state: madePictures.state, problem: madePictures.problem, isOver })
    .from(madePictures)
    .where(and(ofCompany(organisationId), eq(madePictures.courseId, courseId)))
    .orderBy(desc(madePictures.askedAt))
    .limit(1);
  if (row?.state === 'making' && row.isOver) {
    return { state: 'failed', problem: 'unreachable' };
  }
  return row && { state: row.state, problem: row.problem };
}
