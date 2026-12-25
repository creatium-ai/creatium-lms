import { and, asc, count, desc, eq, isNull, lte, sql } from 'drizzle-orm';
import { type PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { type AuditActor, recordAudit, type Transaction } from './audit.js';
import { openOrganisation } from './company-access.js';
import { createCourse } from './courses/authoring.js';
import { type PeopleActor } from './people/types.js';
import { type CreatiumCourseFault, courses, creatiumCourses, organisations } from './schema.js';
import { type Database } from './sign-in.js';

export type CreatiumCourseRow = typeof creatiumCourses.$inferSelect;
type Values = PgUpdateSetSource<typeof creatiumCourses>;

/** Longer than sending, or fetching and unpacking one course, may take. */
const LEASE_MINUTES = 30;
/** How many one organisation may have made at once, so one chat cannot spend everything. */
export const MOST_CREATIUM_COURSES_AT_ONCE = 3;
const LISTED = 20;

const inSeconds = (seconds: number) => sql`now() + make_interval(secs => ${seconds})`;
const LEASE = inSeconds(LEASE_MINUTES * 60);

export interface NewCreatiumCourse {
  title: string;
  description: string | null;
  request: Record<string, unknown>;
}

type Started =
  /** `again`: the same person asked for the same course, and it is still being made. */
  { status: 'started' | 'again'; course: CreatiumCourseRow } | { status: 'too_many' };

const making = (organisationId: string) =>
  and(eq(creatiumCourses.organisationId, organisationId), eq(creatiumCourses.status, 'making'));

async function sameAsked(
  tx: Transaction,
  actor: PeopleActor,
  { title, request }: NewCreatiumCourse,
) {
  const [same] = await tx
    .select()
    .from(creatiumCourses)
    .where(
      and(
        making(actor.organisationId),
        eq(creatiumCourses.askedBy, actor.id),
        eq(creatiumCourses.title, title),
        sql`md5((${JSON.stringify(request)}::jsonb)::text) = ${creatiumCourses.requestDigest}`,
      ),
    )
    .limit(1);
  return same as CreatiumCourseRow | undefined;
}

async function hasRoom(tx: Transaction, organisationId: string): Promise<boolean> {
  const [{ held }] = await tx
    .select({ held: count() })
    .from(creatiumCourses)
    .where(making(organisationId));
  return held < MOST_CREATIUM_COURSES_AT_ONCE;
}

/** Records the wish before Creatium hears of it. The caller holds it, and sends it next. */
export function startCreatiumCourse(
  db: Database,
  actor: PeopleActor,
  wish: NewCreatiumCourse,
): Promise<Started> {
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
async function change(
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
) => change(db, course, { jobId, request: null, claim: null, nextLookAt: inSeconds(seconds) });

/** Creatium finished the lesson. It is kept, so a lost answer does not lose the lesson. */
export const creatiumMadeLesson = (db: Database, course: CreatiumCourseRow, lessonId: string) =>
  change(db, course, { lessonId });

export const lookAgainAtCreatiumCourse = (
  db: Database,
  course: CreatiumCourseRow,
  seconds: number,
) => change(db, course, { claim: null, nextLookAt: inSeconds(seconds) });

export const failCreatiumCourse = (
  db: Database,
  course: CreatiumCourseRow,
  problem: CreatiumCourseFault,
) => change(db, course, { status: 'failed', problem, request: null, claim: null, courseId: null });

export const finishCreatiumCourse = (db: Database, course: CreatiumCourseRow) =>
  change(db, course, { status: 'ready', claim: null });

/** Whoever asked, through the assistant they asked, long after the request itself ended. */
export const creatiumCourseActor = (course: CreatiumCourseRow): AuditActor => ({
  id: course.askedBy,
  organisationId: course.organisationId,
  requestId: null,
  ...(course.via && { via: course.via }),
});

/** The draft the lesson goes into, made once. Undefined when another server took this over. */
export function draftForCreatiumCourse(
  db: Database,
  course: CreatiumCourseRow,
): Promise<string | undefined> {
  return db.transaction(async (tx) => {
    const now = await change(tx, course, { claim: course.claim });
    if (!now || now.courseId) {
      return now?.courseId ?? undefined;
    }
    const { title, description } = course;
    const draft = await createCourse(tx, creatiumCourseActor(course), {
      title,
      description,
      content: null,
    });
    await change(tx, course, { courseId: draft?.id });
    return draft?.id;
  });
}

/** The draft made for it, while it is still held and nothing is in the draft. */
export async function emptyCreatiumDraft(
  db: Database,
  course: CreatiumCourseRow,
): Promise<string | undefined> {
  const [draft] = await db
    .select({ id: courses.id })
    .from(creatiumCourses)
    .innerJoin(courses, eq(courses.id, creatiumCourses.courseId))
    .where(
      and(
        held(course),
        isNull(courses.kind),
        eq(courses.hasModules, false),
        eq(courses.published, false),
      ),
    );
  return draft?.id;
}

/** What one person asked for, newest first. */
export const listCreatiumCourses = (
  db: Database,
  organisationId: string,
  askedBy: string,
): Promise<CreatiumCourseRow[]> =>
  db
    .select()
    .from(creatiumCourses)
    .where(
      and(eq(creatiumCourses.organisationId, organisationId), eq(creatiumCourses.askedBy, askedBy)),
    )
    .orderBy(desc(creatiumCourses.createdAt))
    .limit(LISTED);
