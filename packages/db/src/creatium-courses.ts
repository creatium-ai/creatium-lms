import { and, asc, count, eq, isNull, lte, sql } from 'drizzle-orm';
import { type PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { recordAudit, type Transaction } from './audit.js';
import { openOrganisation } from './company-access.js';
import { type PeopleActor } from './people/types.js';
import { creatiumCourses, organisations } from './schema.js';
import { type Database } from './sign-in.js';

export type CreatiumCourseRow = typeof creatiumCourses.$inferSelect;
type Values = PgUpdateSetSource<typeof creatiumCourses>;

/** Longer than sending, or fetching and unpacking one course, may take. */
const LEASE_MINUTES = 30;
/** How many one organisation may have made at once, so one chat cannot spend everything. */
export const MOST_CREATIUM_COURSES_AT_ONCE = 3;

const inSeconds = (seconds: number) => sql`now() + make_interval(secs => ${seconds})`;
const LEASE = inSeconds(LEASE_MINUTES * 60);

export interface NewCreatiumCourse {
  title: string;
  description: string | null;
  /** The lesson to start from. */
  fromLessonId?: string;
  request: Record<string, unknown>;
}

type Started =
  /**
   * `again`: the same person asked for the same course, and it is still being made. What learners
   * read about it is only kept here, so a new description is taken without making it once more.
   */
  { status: 'started' | 'again'; course: CreatiumCourseRow } | { status: 'too_many' };

const making = (organisationId: string) =>
  and(eq(creatiumCourses.organisationId, organisationId), eq(creatiumCourses.status, 'making'));

async function sameAsked(tx: Transaction, actor: PeopleActor, wish: NewCreatiumCourse) {
  const { title, request, fromLessonId } = wish;
  const [same] = await tx
    .select()
    .from(creatiumCourses)
    .where(
      and(
        making(actor.organisationId),
        eq(creatiumCourses.askedBy, actor.id),
        eq(creatiumCourses.title, title),
        fromLessonId === undefined
          ? isNull(creatiumCourses.fromLessonId)
          : eq(creatiumCourses.fromLessonId, fromLessonId),
        sql`md5((${JSON.stringify(request)}::jsonb)::text) = ${creatiumCourses.requestDigest}`,
      ),
    )
    .limit(1);
  return same as CreatiumCourseRow | undefined;
}

/**
 * Nothing new when none was given: that is no wish to take the old one away. Not while the company
 * is held: whoever brings the course in holds the course first, and the company after it.
 */
async function withNewest(
  db: Database,
  course: CreatiumCourseRow,
  { description }: NewCreatiumCourse,
): Promise<CreatiumCourseRow> {
  if (description === null || description === course.description) {
    return course;
  }
  const [row] = await db
    .update(creatiumCourses)
    .set({ description })
    .where(and(eq(creatiumCourses.id, course.id), eq(creatiumCourses.status, 'making')))
    .returning();
  return row ?? course;
}

async function hasRoom(tx: Transaction, organisationId: string): Promise<boolean> {
  const [{ held }] = await tx
    .select({ held: count() })
    .from(creatiumCourses)
    .where(making(organisationId));
  return held < MOST_CREATIUM_COURSES_AT_ONCE;
}

function recordWish(db: Database, actor: PeopleActor, wish: NewCreatiumCourse): Promise<Started> {
  const { organisationId } = actor;
  return db.transaction(async (tx): Promise<Started> => {
    // One at a time, so that two chats, or one that tries again, are counted one after the other.
    await tx
      .select({ id: organisations.id })
      .from(organisations)
      .where(eq(organisations.id, organisationId))
      .for('no key update');
    const same = await sameAsked(tx, actor, wish);
    if (same) {
      return { status: 'again', course: same };
    }
    if (!(await hasRoom(tx, organisationId))) {
      return { status: 'too_many' };
    }
    const [course] = await tx
      .insert(creatiumCourses)
      .values({
        ...wish,
        organisationId,
        requestDigest: sql`md5((${JSON.stringify(wish.request)}::jsonb)::text)`,
        askedBy: actor.id,
        via: actor.via,
        claim: crypto.randomUUID(),
        nextLookAt: LEASE,
      })
      .returning();
    await recordAudit(tx, actor, {
      action: 'creatium.course_asked',
      targetId: organisationId,
      details: {},
    });
    return { status: 'started', course };
  });
}

/** Records the wish before Creatium hears of it. The caller holds it, and sends it next. */
export async function startCreatiumCourse(
  db: Database,
  actor: PeopleActor,
  wish: NewCreatiumCourse,
): Promise<Started> {
  const started = await recordWish(db, actor, wish);
  return started.status === 'again'
    ? { status: 'again', course: await withNewest(db, started.course, wish) }
    : started;
}

/** Takes the one that has waited longest, so that no other server works on it too. */
export async function claimCreatiumCourse(db: Database): Promise<CreatiumCourseRow | undefined> {
  const due = db
    .select({ id: creatiumCourses.id })
    .from(creatiumCourses)
    .where(
      and(
        eq(creatiumCourses.status, 'making'),
        lte(creatiumCourses.nextLookAt, sql`now()`),
        openOrganisation(creatiumCourses.organisationId),
      ),
    )
    .orderBy(asc(creatiumCourses.nextLookAt))
    .limit(1)
    .for('update', { skipLocked: true });
  const [taken] = await db
    .update(creatiumCourses)
    .set({ claim: crypto.randomUUID(), nextLookAt: LEASE })
    .where(eq(creatiumCourses.id, sql`(${due})`))
    .returning();
  return taken;
}

const held = ({ id, claim }: CreatiumCourseRow) =>
  and(
    eq(creatiumCourses.id, id),
    eq(creatiumCourses.claim, claim ?? ''),
    eq(creatiumCourses.status, 'making'),
  );

/** Undefined when another server took it over meanwhile. */
export async function changeCreatiumCourse(
  db: Database | Transaction,
  course: CreatiumCourseRow,
  values: Values,
): Promise<CreatiumCourseRow | undefined> {
  const [row] = await db.update(creatiumCourses).set(values).where(held(course)).returning();
  return row;
}

/** Creatium has it, so what was sent need not be kept. It is let go, to be looked at later. */
export const creatiumTookCourse = (
  db: Database,
  course: CreatiumCourseRow,
  jobId: string,
  seconds: number,
) =>
  changeCreatiumCourse(db, course, {
    jobId,
    request: null,
    claim: null,
    nextLookAt: inSeconds(seconds),
  });

/** Creatium finished the lesson. It is kept, so a lost answer does not lose the lesson. */
export const creatiumMadeLesson = (db: Database, course: CreatiumCourseRow, lessonId: string) =>
  changeCreatiumCourse(db, course, { lessonId });

export const lookAgainAtCreatiumCourse = (
  db: Database,
  course: CreatiumCourseRow,
  seconds: number,
) => changeCreatiumCourse(db, course, { claim: null, nextLookAt: inSeconds(seconds) });
