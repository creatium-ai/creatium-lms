import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  hideItem,
  seedInModules,
  setHidden,
  setModuleHidden,
  type InModules,
} from '../../__tests__/course-item-seeds.js';
import { seedCourse, seedEnrolment } from '../../__tests__/course-seeds.js';
import {
  constraintOf,
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { divide } from '../../courses/modules/write.js';
import * as schema from '../../schema.js';
import {
  changeLearnerNote,
  createLearnerNote,
  deleteLearnerNote,
  findLearnerNote,
  listLearnerNotes,
  MAX_LEARNER_NOTES,
} from '../index.js';

const { auditEvents, courseItems, courses, enrolments, learnerNotes, users } = schema;
const WORDS = { text: 'Ask about the oven', atSeconds: 83 };

let t: OpenTestDb;
let org: string;
let mine: InModules;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  mine = await seedInModules(t.db, org, [{ title: 'First' }, { title: 'Second' }]);
});

type Who = Pick<InModules, 'organisationId' | 'userId'>;
type Place = { courseId: string; itemId?: string };
const who = ({ organisationId, userId }: Who): Who => ({ organisationId, userId });

async function write(place: Place, words: Partial<typeof WORDS> = {}, learner: Who = mine) {
  const id = randomUUID();
  const { courseId, itemId } = place;
  const refused = await createLearnerNote(t.db, who(learner), {
    ...WORDS,
    ...words,
    id,
    courseId,
    itemId,
  });
  return { id, refused };
}
const inFirst = () => ({ courseId: mine.courseId, itemId: mine.items[0] });
const all = (learner: Who = mine) => listLearnerNotes(t.db, who(learner));
const only = async (learner: Who = mine) => (await all(learner))[0];
const edit = (table: typeof enrolments, values: Partial<typeof enrolments.$inferInsert>) =>
  t.db.update(table).set(values).where(eq(enrolments.id, mine.id));

describe('writing a note', () => {
  it('waits until the lesson opens, and keeps what was written before it got a date', async () => {
    await write(inFirst());
    const opensAt = (at: Date) =>
      t.db.update(courseItems).set({ opensAt: at }).where(eq(courseItems.id, mine.items[0]));
    await opensAt(new Date('2095-01-05T14:00:00Z'));
    expect((await write(inFirst())).refused).toBe('not_found');
    expect((await write({ courseId: mine.courseId, itemId: mine.items[1] })).refused).toBeNull();
    expect((await all()).map(({ text }) => text)).toEqual([WORDS.text, WORDS.text]);
    await opensAt(new Date('2026-01-05T14:00:00Z'));
    expect((await write(inFirst())).refused).toBeNull();
  });

  it('keeps the words, the moment and the lesson', async () => {
    const { id, refused } = await write(inFirst());
    expect(refused).toBeNull();
    expect(await all()).toEqual([
      {
        id,
        ...WORDS,
        version: 1,
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        course: { id: mine.courseId, title: expect.any(String), isOpen: true },
        lesson: { id: mine.items[0], title: 'First' },
      },
    ]);
  });

  it('keeps one that is sent twice once', async () => {
    const note = { ...WORDS, ...inFirst(), id: randomUUID() };
    expect(await createLearnerNote(t.db, who(mine), note)).toBeNull();
    expect(await createLearnerNote(t.db, who(mine), note)).toBeNull();
    expect(await all()).toHaveLength(1);
  });

  it('is refused the same for everything the person cannot open', async () => {
    const other = await seedInModules(t.db, org, [{ title: 'Not theirs' }]);
    await setHidden(t.db, mine.items[1]);
    const places: Place[] = [
      { courseId: other.courseId, itemId: other.items[0] },
      { courseId: mine.courseId, itemId: other.items[0] },
      { courseId: mine.courseId, itemId: mine.items[1] },
      { courseId: mine.courseId },
      { courseId: randomUUID() },
    ];
    for (const place of places) {
      expect((await write(place)).refused).toBe('not_found');
    }
    for (const values of [{ endsAt: new Date(0) }, { removedAt: new Date() }]) {
      await edit(enrolments, { endsAt: null, removedAt: null, ...values });
      expect((await write(inFirst())).refused).toBe('not_found');
    }
    expect(await all()).toEqual([]);
  });

  it('stops at the limit of one person, and nobody else’s', async () => {
    await t.db.insert(learnerNotes).values(
      Array.from({ length: MAX_LEARNER_NOTES - 1 }, () => ({
        ...WORDS,
        ...who(mine),
        ...inFirst(),
        id: randomUUID(),
      })),
    );
    const last = await write(inFirst());
    expect(last.refused).toBeNull();
    expect((await write(inFirst())).refused).toBe('full');
    const other = await seedEnrolment(t.db, org);
    expect((await write({ courseId: other.courseId }, {}, other)).refused).toBeNull();
    await deleteLearnerNote(t.db, who(mine), { id: last.id, version: 1 });
    expect((await write(inFirst())).refused).toBeNull();
  });

  it('leaves no trace in the audit log', async () => {
    const before = await t.db.$count(auditEvents);
    const { id } = await write(inFirst());
    await changeLearnerNote(t.db, who(mine), { ...WORDS, id, version: 1, text: 'Other' });
    await deleteLearnerNote(t.db, who(mine), { id, version: 2 });
    expect(await t.db.$count(auditEvents)).toBe(before);
  });

  it('is held to its length by the database too', async () => {
    const long = write(inFirst(), { text: 'a'.repeat(2001) });
    expect(await constraintOf(long)).toBe('learner_notes_text_length');
  });
});

describe('changing a note', () => {
  it('counts up, and refuses a change made on older words, with nothing lost', async () => {
    const { id } = await write(inFirst());
    const change = (text: string, version: number) =>
      changeLearnerNote(t.db, who(mine), { id, version, text, atSeconds: null });
    expect(await change('From one tab', 1)).toBeNull();
    expect(await change('From the other tab', 1)).toBe('changed');
    expect(await only()).toMatchObject({ text: 'From one tab', version: 2, atSeconds: null });
    // The same change once more: its answer never arrived.
    expect(await change('From one tab', 1)).toBeNull();
    expect((await only()).version).toBe(2);
  });

  it('deletes only what the person saw', async () => {
    const { id } = await write(inFirst());
    await changeLearnerNote(t.db, who(mine), { ...WORDS, id, version: 1, text: 'Newer' });
    expect(await deleteLearnerNote(t.db, who(mine), { id, version: 1 })).toBe('changed');
    expect(await deleteLearnerNote(t.db, who(mine), { id, version: 2 })).toBeNull();
    expect(await deleteLearnerNote(t.db, who(mine), { id, version: 2 })).toBe('not_found');
  });

  it('works after the person lost the course', async () => {
    const { id } = await write(inFirst());
    await edit(enrolments, { removedAt: new Date() });
    const change = { ...WORDS, id, version: 1, text: 'Still mine' };
    expect(await changeLearnerNote(t.db, who(mine), change)).toBeNull();
    expect((await only()).text).toBe('Still mine');
  });
});

describe('whose a note is', () => {
  it('is nobody else’s: not of a colleague, and not of the same id in another company', async () => {
    const { id } = await write(inFirst());
    const colleague = { organisationId: org, userId: await seedPerson(t.db, org) };
    const elsewhere = { organisationId: await seedOrganisation(t.db), userId: mine.userId };
    for (const stranger of [colleague, elsewhere]) {
      expect(await all(stranger)).toEqual([]);
      expect(await findLearnerNote(t.db, stranger, id)).toBeNull();
      const change = { ...WORDS, id, version: 1, text: 'Not yours' };
      expect(await changeLearnerNote(t.db, stranger, change)).toBe('not_found');
      expect(await deleteLearnerNote(t.db, stranger, { id, version: 1 })).toBe('not_found');
    }
    expect((await findLearnerNote(t.db, who(mine), id))?.text).toBe(WORDS.text);
  });

  it('says nothing of an id somebody else has', async () => {
    const { id } = await write(inFirst());
    const other = await seedEnrolment(t.db, org);
    const note = { ...WORDS, id, courseId: other.courseId };
    expect(await createLearnerNote(t.db, who(other), note)).toBe('not_found');
    expect(await all(other)).toEqual([]);
  });

  it('goes with the person', async () => {
    await write(inFirst());
    await t.db.delete(users).where(eq(users.id, mine.userId));
    expect(await t.db.$count(learnerNotes, eq(learnerNotes.userId, mine.userId))).toBe(0);
  });
});

describe('what a person sees of the course of a note', () => {
  it.each([
    ['taken off it', () => edit(enrolments, { removedAt: new Date() })],
    [
      'after it was unpublished',
      () => t.db.update(courses).set({ published: false }).where(eq(courses.id, mine.courseId)),
    ],
  ])('is nothing once they are %s', async (_, lose) => {
    await write(inFirst());
    await lose();
    expect(await only()).toMatchObject({ text: WORDS.text, course: null, lesson: null });
  });

  it('is the title without a way in, when their access has ended', async () => {
    await write(inFirst());
    await edit(enrolments, { endsAt: new Date(0) });
    expect((await only()).course).toMatchObject({ isOpen: false });
  });

  it.each([
    ['hidden', () => setHidden(t.db, mine.items[0])],
    ['in a hidden module', () => setModuleHidden(t.db, mine.module.id)],
    ['taken out', () => hideItem(t.db, mine.items[0])],
  ])('is the course alone when the lesson is %s', async (_, hide) => {
    await write(inFirst());
    await hide();
    const note = await only();
    expect(note).toMatchObject({ text: WORDS.text, lesson: null });
    expect(note.course).toMatchObject({ id: mine.courseId, isOpen: true });
  });

  it('is nothing once the lesson and the course are gone for good', async () => {
    await write(inFirst());
    await t.db.delete(courseItems).where(eq(courseItems.id, mine.items[0]));
    expect(await only()).toMatchObject({ lesson: null, course: { id: mine.courseId } });
    await t.db.delete(enrolments).where(eq(enrolments.id, mine.id));
    await t.db.delete(courses).where(eq(courses.id, mine.courseId));
    expect(await only()).toMatchObject({ text: WORDS.text, lesson: null, course: null });
  });
});

describe('the order and the place of notes', () => {
  it('is the order of the lessons, then of the moments', async () => {
    const [first, second] = mine.items;
    await write({ courseId: mine.courseId, itemId: second }, { text: 'd' });
    await write(inFirst(), { text: 'c', atSeconds: undefined });
    await t.db.update(learnerNotes).set({ atSeconds: null }).where(eq(learnerNotes.text, 'c'));
    await write(inFirst(), { text: 'b', atSeconds: 90 });
    await write(inFirst(), { text: 'a', atSeconds: 10 });
    expect((await all()).map(({ text }) => text).join('')).toBe('abcd');
    const one = await listLearnerNotes(t.db, who(mine), { courseId: mine.courseId, itemId: first });
    expect(one.map(({ text }) => text).join('')).toBe('abc');
  });

  it('stays with a course of one lesson, also once that is divided', async () => {
    const whole = await seedEnrolment(t.db, org, { title: 'Whole' });
    await write({ courseId: whole.courseId }, {}, whole);
    expect((await only(whole)).lesson).toEqual({ id: null, title: 'Whole' });

    const [course] = await t.db.select().from(courses).where(eq(courses.id, whole.courseId));
    const held = {
      ...{ id: course.id, title: 'Whole', kind: course.kind, contentUrl: course.contentUrl },
      completionRule: course.completionRule,
    };
    await t.db.transaction((tx) => divide(tx, course, held as Parameters<typeof divide>[2]));

    expect((await only(whole)).lesson).toEqual({ id: course.id, title: 'Whole' });
    // A tab that was open all the while still asks, and writes, as before.
    expect((await write({ courseId: course.id }, {}, whole)).refused).toBeNull();
    const place = { courseId: course.id };
    expect(await listLearnerNotes(t.db, who(whole), place)).toHaveLength(2);
  });

  it('is not in a course without anything in it', async () => {
    const empty = { kind: null, contentUrl: null, completionRule: null, published: false };
    const courseId = await seedCourse(t.db, org, empty);
    await t.db.insert(enrolments).values({ ...who(mine), courseId });
    expect((await write({ courseId })).refused).toBe('not_found');
  });
});
