import { randomUUID } from 'node:crypto';
import { asc, eq, sql } from 'drizzle-orm';
import { type CollectionForm } from '../courses/collections/index.js';
import { timeText } from '../courses/raw.js';
import * as schema from '../schema.js';
import { type QuestionSet } from '../schema.js';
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

export const SESSION_ITEM = {
  kind: 'session',
  title: 'Meet the trainer',
  description: 'A day of practice in small groups.',
  contentUrl: null,
  completionRule: 'on_result',
} satisfies ItemValues;

/** Questions of the bank, chosen or from a category, as a lesson. */
export const questionsItem = (set: Partial<QuestionSet>) =>
  ({
    kind: 'questions',
    title: 'Check what you know',
    contentUrl: null,
    completionRule: 'on_result',
    questionSet: {
      questionIds: [],
      category: null,
      count: null,
      passPercent: 80,
      tries: null,
      showAnswers: true,
      ...set,
    },
  }) satisfies ItemValues;

/** The fields of `COLLECTION_ITEM`. The last one was taken out by its author. */
export const ENTRY_FIELDS = {
  name: '5b0c6f0e-1111-4d0e-9d55-0d0f5f8f6a01',
  link: '5b0c6f0e-2222-4d0e-9d55-0d0f5f8f6a02',
  gone: '5b0c6f0e-3333-4d0e-9d55-0d0f5f8f6a03',
} as const;

export const COLLECTION_FORM = {
  fields: [
    { id: ENTRY_FIELDS.name, label: 'Word', type: 'short_text', required: true },
    { id: ENTRY_FIELDS.link, label: 'Read more', type: 'link', required: false },
    { id: ENTRY_FIELDS.gone, label: 'Old', type: 'short_text', required: false, hidden: true },
  ],
  seenBy: 'everyone',
  approval: false,
  entriesNeeded: 2,
} satisfies CollectionForm;

/** A collection with `COLLECTION_FORM`, or with other settings. */
export const collectionItem = (settings: Partial<CollectionForm> = {}) =>
  ({
    kind: 'collection',
    title: 'Words we use',
    contentUrl: null,
    completionRule: 'on_result',
    collection: JSON.stringify({ ...COLLECTION_FORM, ...settings }),
  }) satisfies ItemValues;

/** Someone's attempt at a collection, with one entry in it. */
export async function seedEntry(
  db: Database,
  place: Record<'organisationId' | 'enrolmentId' | 'itemId', string>,
  {
    approvedAt = new Date(),
    word = 'Onboarding',
  }: { approvedAt?: Date | null; word?: string } = {},
): Promise<{ attemptId: string; entryId: string }> {
  const { organisationId } = place;
  const [attempt] = await db
    .insert(schema.attempts)
    // The first number is for the course itself.
    .values({ ...place, number: 2 })
    .returning();
  const answers = [{ fieldId: ENTRY_FIELDS.name, label: 'Word', value: word }];
  const [entry] = await db
    .insert(schema.collectionEntries)
    .values({ id: randomUUID(), organisationId, attemptId: attempt.id, answers, approvedAt })
    .returning();
  return { attemptId: attempt.id, entryId: entry.id };
}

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
    .values({
      organisationId,
      enrolmentId,
      itemId,
      // The first number is for the course itself.
      number: sql`(select coalesce(max(a.number), 1) + 1 from attempts a
        where a.enrolment_id = ${enrolmentId})`,
    })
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
