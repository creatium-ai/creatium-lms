import { randomUUID } from 'node:crypto';
import { asc, eq, sql } from 'drizzle-orm';
import { timeText } from '../courses/raw.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';

const { courseItems, courseModules, courses } = schema;

type NewItem = typeof courseItems.$inferInsert;
type ItemValues = Omit<NewItem, 'organisationId' | 'courseId' | 'moduleId' | 'position'>;

export const LINK_ITEM = {
  kind: 'link',
  title: 'Read the guide',
  contentUrl: 'https://example.test/guide',
  completionRule: 'on_confirm',
} satisfies ItemValues;

export const VIDEO_ITEM = {
  kind: 'video',
  title: 'Watch the talk',
  contentUrl: 'https://example.test/talk.mp4',
  completionRule: 'watched_share',
  completionPercent: 90,
  durationSeconds: 600,
} satisfies ItemValues;

export const COACH_ITEM = {
  kind: 'coach',
  title: 'Practice with the coach',
  contentUrl: 'https://coach.example.test',
  completionRule: 'on_result',
  launchTargetId: 'coach-profile-7',
} satisfies ItemValues;

export const ROLEPLAY_ITEM = {
  kind: 'roleplay',
  title: 'Play the call',
  contentUrl: 'https://roleplay.example.test',
  completionRule: 'on_result',
  launchTargetId: 'agent-42',
} satisfies ItemValues;

export const SCORM_ITEM = {
  kind: 'scorm',
  title: 'Play the game',
  contentUrl: null,
  completionRule: 'content_reports',
} satisfies ItemValues;

export const ASSIGNMENT_ITEM = {
  kind: 'assignment',
  title: 'Plan a talk',
  contentUrl: null,
  completionRule: 'on_result',
  instructions: 'Plan a talk of ten minutes.',
  handInWays: 'text,link',
} satisfies ItemValues;

/** The bytes of a small PDF. */
export const HANDED_IN_PDF = Buffer.from('%PDF-1.7\nMy talk\n%%EOF\n');

/** An attempt at an assignment: one version with its file that waits, and a score by hand. */
export async function seedHandIn(
  db: Database,
  {
    organisationId,
    enrolmentId,
    itemId,
  }: Record<'organisationId' | 'enrolmentId' | 'itemId', string>,
): Promise<{ attemptId: string; handInId: string }> {
  const [attempt] = await db
    .insert(schema.attempts)
    // The first number is for the course itself.
    .values({ organisationId, enrolmentId, itemId, number: 2 })
    .returning();
  const [version] = await db
    .insert(schema.handIns)
    .values({
      id: randomUUID(),
      organisationId,
      attemptId: attempt.id,
      number: 1,
      format: 'text',
      body: 'My talk starts with a question.',
    })
    .returning();
  await db
    .insert(schema.gradeCorrections)
    .values({ organisationId, attemptId: attempt.id, number: 1, score: 80, reason: 'Said aloud' });
  const place = { organisationId, attemptId: attempt.id, handInId: version.id };
  await db.insert(schema.handInFiles).values({
    ...place,
    id: randomUUID(),
    name: 'My talk.pdf',
    contentType: 'application/pdf',
    bytes: HANDED_IN_PDF,
  });
  return { attemptId: attempt.id, handInId: version.id };
}

/** A lesson that opens an outside tool of the organisation. */
export const toolItem = (ltiToolId: string) =>
  ({
    kind: 'lti',
    title: 'Practice in the tool',
    contentUrl: 'https://tool.example.test/launch?activity=2',
    completionRule: 'tool_reports',
    ltiToolId,
  }) satisfies ItemValues;

export interface SeededModule {
  id: string;
  organisationId: string;
  courseId: string;
}

/** A module at the given place of a course. The course is marked as made of modules. */
export async function seedModule(
  db: Database,
  { organisationId, courseId }: { organisationId: string; courseId: string },
  position = 0,
  title = `Module ${position + 1}`,
): Promise<SeededModule> {
  await db.update(courses).set({ hasModules: true }).where(eq(courses.id, courseId));
  const [row] = await db
    .insert(courseModules)
    // Only these two: a module of the same course may be given, and has an id of its own.
    .values({ organisationId, courseId, position, title })
    .returning();
  return { id: row.id, organisationId: row.organisationId, courseId: row.courseId };
}

/** Which removal of the item it is, as the list of removed items says it. */
export async function removalOf(db: Database, itemId: string): Promise<string> {
  const { id, removedAt } = courseItems;
  const [row] = await db
    .select({ removal: timeText(sql`${removedAt}`) })
    .from(courseItems)
    .where(eq(id, itemId));
  return row?.removal ?? 'none';
}

/** An item at the given place of a module: a link, unless the values say otherwise. */
export async function seedItem(
  db: Database,
  module: SeededModule,
  position = 0,
  values: Partial<NewItem> = {},
): Promise<string> {
  const { id: moduleId, organisationId, courseId } = module;
  const [row] = await db
    .insert(courseItems)
    .values({ ...LINK_ITEM, organisationId, courseId, moduleId, position, ...values })
    .returning();
  return row.id;
}

/** What the two tables hold for a course, in order. */
export const storedModules = {
  modulesOf: (db: Database, courseId: string) =>
    db
      .select()
      .from(courseModules)
      .where(eq(courseModules.courseId, courseId))
      .orderBy(asc(courseModules.position)),
  itemsOf: (db: Database, courseId: string) =>
    db
      .select()
      .from(courseItems)
      .where(eq(courseItems.courseId, courseId))
      .orderBy(asc(courseItems.moduleId), asc(courseItems.position)),
};
