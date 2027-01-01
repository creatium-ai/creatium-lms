import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  hideItem,
  seedInModules,
  setHidden,
  setModuleHidden,
  setModuleOpening,
  setOpening,
  type InModules,
} from '../../__tests__/course-item-seeds.js';
import { LINK_CONTENT, seedCourse, seedEnrolment } from '../../__tests__/course-seeds.js';
import { LINK_ITEM } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, sampleBook, seedPage } from '../../__tests__/page-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { ENDED, setEnd } from '../../__tests__/access-end.js';
import { removeEnrolment } from '../../courses/enrolments.js';
import * as schema from '../../schema.js';
import { type LessonPlace } from '../place.js';
import { searchMyLessons } from '../search.js';

const { courseItems, courses, enrolments, lessonPages } = schema;

const TOMORROW = { opensAfterDays: 1 };

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

type Learner = Pick<InModules, 'organisationId' | 'userId'>;

const search = async (
  { organisationId, userId }: Learner,
  typed: string,
  limit = 10,
  after?: LessonPlace,
) => {
  const page = await searchMyLessons(t.db, { organisationId, userId, typed, after, limit });
  return page ?? { items: [], next: null };
};
const titles = async (who: Learner, typed: string) =>
  (await search(who, typed)).items.map(({ title }) => title);

const pageItem = async (title: string, text: string, organisationId = org) => ({
  ...PAGE_ITEM,
  title,
  pageId: (await seedPage(t.db, organisationId, text)).pageId,
});
const withPage = async (text: string, organisationId = org) =>
  seedInModules(t.db, organisationId, [await pageItem('A page', text, organisationId)]);

describe('what a search in lessons finds', () => {
  it('is every word, in any order, in the title, the description or the page', async () => {
    const who = await seedInModules(t.db, org, [
      await pageItem('Reading', 'Handle a price objection with care.'),
      { ...LINK_ITEM, title: 'Prices', description: 'How to answer an objection' },
      { ...LINK_ITEM, title: 'Price objections' },
      { ...LINK_ITEM, title: 'Price lists' },
    ]);
    expect(await titles(who, 'objection PRICE')).toEqual(['Price objections', 'Prices', 'Reading']);
    expect(await titles(who, 'object pri')).toHaveLength(3);
    expect(await titles(who, 'bjection')).toEqual([]);
  });

  it('finds a chapter title and words in a subchapter together', async () => {
    const item = await pageItem('A book', 'Before');
    await t.db
      .update(lessonPages)
      .set({ doc: sampleBook() })
      .where(eq(lessonPages.id, item.pageId));
    const who = await seedInModules(t.db, org, [item]);
    expect(await titles(who, 'equipment gloves insulation')).toEqual(['A book']);
  });

  it('comes with its course and the text around the match', async () => {
    const who = await withPage('First we rest. Then we negotiate.');
    const { items } = await search(who, 'nego');
    expect(items).toEqual([
      {
        courseId: who.courseId,
        courseTitle: expect.any(String) as string,
        itemId: who.items[0],
        kind: 'page',
        title: 'A page',
        piece: { text: 'First we rest. Then we negotiate.', marks: [[23, 32]] },
      },
    ]);
    expect((await search(who, 'a page')).items[0].piece).toBeNull();
  });

  it('finds and highlights words in a top-level checklist', async () => {
    const who = await withPage('Before');
    const [item] = await t.db.select().from(courseItems).where(eq(courseItems.id, who.items[0]));
    const paragraph = { type: 'paragraph', content: [{ type: 'text', text: 'Wear gloves' }] };
    const task = { type: 'taskItem', attrs: { checked: false }, content: [paragraph] };
    const list = { type: 'taskList', content: [task] };
    await t.db
      .update(lessonPages)
      .set({ doc: { type: 'doc', content: [list] } })
      .where(eq(lessonPages.id, item.pageId as string));
    expect((await search(who, 'gloves')).items).toMatchObject([
      { title: 'A page', piece: { text: 'Wear gloves', marks: [[5, 11]] } },
    ]);
    expect(await titles(who, 'before')).toEqual([]);
  });

  it('is the same with and without accents, in any script', async () => {
    const who = await withPage('Straße Łódź café Привет नमस्ते 안녕하세요 İstanbul');
    for (const typed of ['lodz', 'CAFÉ', 'cafe\u0301', 'приве', 'नमस्ते', '안녕', 'istanbul']) {
      expect(await titles(who, typed), typed).toEqual(['A page']);
    }
  });

  it('is not led astray by signs, and finds what stands between them', async () => {
    const who = await withPage('Use v2.0 and/or "covid-19" at a\\b,\nnewline (100%) x@y.example');
    for (const typed of [
      'v2.0',
      'covid-19',
      'or',
      'newline',
      '100%',
      'b',
      "'; drop",
      'a & | ! <->',
    ]) {
      const isThere = !typed.includes('drop');
      expect(await titles(who, typed), typed).toEqual(isThere ? ['A page'] : []);
    }
    expect(await titles(who, '%')).toEqual([]);
  });

  it('keeps every letter after a backslash, in a title, a description and a page', async () => {
    const who = await seedInModules(t.db, org, [
      { ...LINK_ITEM, title: String.raw`In C:\Users\nora`, description: null },
      { ...LINK_ITEM, title: 'Second', description: String.raw`Open C:\Users\nora` },
      await pageItem('Third', String.raw`Look in C:\Users\nora`),
    ]);
    expect(await titles(who, 'users nora')).toEqual([
      String.raw`In C:\Users\nora`,
      'Second',
      'Third',
    ]);
    expect(await titles(who, 'sers')).toEqual([]);
  });

  it('is the same with and without the signs for vowels, in Arabic and Hebrew', async () => {
    const [arabic, plainArabic] = [
      '\u0645\u064f\u062f\u064e\u0631\u0651\u0650\u0633',
      '\u0645\u062f\u0631\u0633',
    ];
    const [hebrew, plainHebrew] = [
      '\u05e9\u05c1\u05b8\u05dc\u05d5\u05b9\u05dd',
      '\u05e9\u05dc\u05d5\u05dd',
    ];
    const signed = await withPage(`${arabic} ${hebrew}`);
    const plain = await withPage(`${plainArabic} ${plainHebrew}`);
    for (const typed of [arabic, plainArabic, hebrew, plainHebrew]) {
      expect(await titles(signed, typed), typed).toEqual(['A page']);
      expect(await titles(plain, typed), typed).toEqual(['A page']);
    }
    expect((await search(signed, plainArabic)).items[0].piece?.marks).toEqual([[0, arabic.length]]);
  });

  it('tells words apart that differ in a vowel of Hindi', async () => {
    const who = await withPage('\u0915\u0940');
    expect(await titles(who, '\u0915\u0940')).toEqual(['A page']);
    expect(await titles(who, '\u0915\u093e')).toEqual([]);
  });

  it('has the description of a course without modules', async () => {
    const who = await seedEnrolment(t.db, org, {
      ...LINK_CONTENT,
      title: 'Plain course',
      description: 'About haggling',
    });
    expect((await search(who, 'haggl')).items).toMatchObject([
      { courseId: who.courseId, itemId: null, title: 'Plain course', piece: { marks: [[6, 14]] } },
    ]);
    expect(await titles(who, 'plain')).toEqual([]);
  });

  it('comes in pages, with none twice', async () => {
    const items = Array.from({ length: 5 }, (_unused, index) => ({
      ...LINK_ITEM,
      title: `Lesson ${index}`,
    }));
    const who = await seedInModules(t.db, org, items);
    const first = await search(who, 'lesson', 3);
    expect(first.next).toMatchObject({ itemId: who.items[2] });
    const rest = await search(who, 'lesson', 3, first.next ?? undefined);
    expect(rest.next).toBeNull();
    expect([...first.items, ...rest.items].map(({ title }) => title)).toEqual(
      items.map(({ title }) => title),
    );
  });
});

describe('what a search in lessons never finds', () => {
  it.each<[string, (who: InModules) => Promise<unknown>]>([
    ['the enrollment was taken back', (who) => removeEnrolment(t.db, who)],
    [
      'the course is no longer published, even for who completed it',
      async (who) => {
        await t.db
          .update(enrolments)
          .set({ completedAt: new Date() })
          .where(eq(enrolments.id, who.id));
        await t.db.update(courses).set({ published: false }).where(eq(courses.id, who.courseId));
      },
    ],
    ['the lesson was removed', (who) => hideItem(t.db, who.items[0])],
    ['the lesson was hidden', (who) => setHidden(t.db, who.items[0])],
    ['its module was hidden', (who) => setModuleHidden(t.db, who.module.id)],
    ['the lesson was given a day to come', (who) => setOpening(t.db, who.items[0], TOMORROW)],
    ['its module was given one', (who) => setModuleOpening(t.db, who.module.id, TOMORROW)],
    ['access has ended', (who) => setEnd(t.db, who, ENDED)],
  ])('is a lesson once %s', async (_what, change) => {
    const who = await withPage('Secret words');
    expect(await titles(who, 'secret')).toEqual(['A page']);
    await change(who);
    expect(await titles(who, 'secret')).toEqual([]);
  });

  it('is a course of another person, or of another company', async () => {
    const other = await seedOrganisation(t.db);
    await withPage('Onlytheirs');
    await withPage('Onlytheirs', other);
    const who = await withPage('Mine');
    expect(await titles(who, 'onlytheirs')).toEqual([]);
    await seedCourse(t.db, org, { description: 'Onlytheirs' });
    expect(await titles(who, 'onlytheirs')).toEqual([]);
    expect(await titles({ ...who, organisationId: other }, 'mine')).toEqual([]);
  });

  it('is a page that is still being written, and not what it said before it was saved', async () => {
    const who = await withPage('Published words');
    const draft = await seedPage(t.db, org, 'Drafted words');
    expect(await titles(who, 'drafted')).toEqual([]);
    await t.db
      .update(courseItems)
      .set({ pageId: draft.pageId })
      .where(eq(courseItems.id, who.items[0]));
    expect(await titles(who, 'drafted')).toEqual(['A page']);
    expect(await titles(who, 'published')).toEqual([]);
  });

  it('is an old word of a page that was written over', async () => {
    const who = await withPage('Oldword');
    const { pageId } = await seedPage(t.db, org, 'Newword');
    const [{ doc }] = await t.db.select().from(lessonPages).where(eq(lessonPages.id, pageId));
    const [item] = await t.db.select().from(courseItems).where(eq(courseItems.id, who.items[0]));
    await t.db
      .update(lessonPages)
      .set({ doc })
      .where(eq(lessonPages.id, item.pageId as string));
    expect([await titles(who, 'oldword'), await titles(who, 'newword')]).toEqual([[], ['A page']]);
  });
});

describe('a search over many long pages', () => {
  it('stays quick', async () => {
    const text = 'some ordinary words that fill a page '.repeat(1200);
    const items = await Promise.all(
      Array.from({ length: 100 }, (_unused, index) =>
        pageItem(`Lesson ${index}`, `${text} finale`),
      ),
    );
    const who = await seedInModules(t.db, org, items);
    const start = performance.now();
    expect((await search(who, 'finale')).items).toHaveLength(10);
    expect(performance.now() - start).toBeLessThan(3000);
  }, 60_000);
});
