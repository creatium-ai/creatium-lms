import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedInModules, setModuleOpening } from '../../../__tests__/course-item-seeds.js';
import { seedCourse } from '../../../__tests__/course-seeds.js';
import { SCORM_ITEM, seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { newPackage } from '../../../__tests__/scorm-seeds.js';
import { openTestDb, type OpenTestDb, seedOrganisation } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { findMyOutline } from '../../items/outline.js';
import { findCourseModules } from '../../modules/index.js';
import { addScormLessons, addScormPackage } from '../index.js';

const { courseItems, courseModules, scormPackageFiles, scormPackages } = schema;
const { MAX_COURSE_MODULES, MAX_MODULE_ITEMS } = schema;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

type Titles = [title: string | null, lessons: string[]][];

/** One stored package with these lessons, sent to a module. */
function add(courseId: string, moduleId: string, titles: Titles) {
  const {
    target: _target,
    title: _title,
    launchHref: _launchHref,
    settings,
    ...shared
  } = newPackage(courseId);
  const groups = titles.map(([title, lessons]) => ({
    title,
    lessons: lessons.map((name) => ({ title: name, launchHref: `${name}.html`, settings })),
  }));
  const actor = { id: null, organisationId: org, requestId: null };
  return addScormLessons(t.db, actor, { ...shared, moduleId, groups });
}

async function twoModules() {
  const courseId = await seedCourse(t.db, org, EMPTY);
  const course = { organisationId: org, courseId };
  const first = await seedModule(t.db, course, 0, 'First');
  await seedModule(t.db, course, 1, 'Last');
  await seedItem(t.db, first, 0, { title: 'Page' });
  return { courseId, course, first };
}

const outline = async (courseId: string) =>
  (await findCourseModules(t.db, org, courseId))!.modules.map(({ title, items }) => [
    title,
    items.map((item) => item.title),
  ]);
const rowsOf = (courseId: string) =>
  t.db
    .select()
    .from(scormPackages)
    .where(eq(scormPackages.courseId, courseId))
    .orderBy(asc(scormPackages.launchHref));

const BEFORE = [
  ['First', ['Page']],
  ['Last', []],
];

describe('a package with several lessons', () => {
  it('puts loose lessons in its module, and each folder in a new one after it', async () => {
    const { courseId, first } = await twoModules();
    const added = await add(courseId, first.id, [
      [null, ['a', 'b']],
      ['Tools', ['c']],
      ['Rules', ['d']],
    ]);
    expect(added).toMatchObject({ status: 'added', package: { title: 'a', version: 1 } });
    expect(await outline(courseId)).toEqual([
      ['First', ['Page', 'a', 'b']],
      ['Tools', ['c']],
      ['Rules', ['d']],
      ['Last', []],
    ]);
    expect((await findCourseModules(t.db, org, courseId))!.revision).toBe(1);
  });

  it('gives the modules of its folders the day of the module it goes into', async () => {
    const { courseId, first } = await twoModules();
    await setModuleOpening(t.db, first.id, { opensAfterDays: 14 });
    expect((await add(courseId, first.id, [['Tools', ['a']]])).status).toBe('added');
    const modules = (await findCourseModules(t.db, org, courseId))!.modules;
    expect(modules.slice(0, 2)).toMatchObject([
      { id: first.id, opensAfterDays: 14 },
      { title: 'Tools', opensAt: null, opensAfterDays: 14 },
    ]);
  });

  it('keeps the modules of its folders hidden when it goes into a hidden one', async () => {
    const who = await seedInModules(t.db, org, [{}]);
    const hidden = await seedModule(t.db, who, 1, 'Later');
    await t.db.update(courseModules).set({ hidden: true }).where(eq(courseModules.id, hidden.id));
    const seen = () => findMyOutline(t.db, who);
    const before = await seen();
    expect(before).toMatchObject({ outline: { itemCounts: { total: 1 } } });
    const added = await add(who.courseId, hidden.id, [
      ['Tools', ['a']],
      ['Rules', ['b']],
    ]);
    expect(added.status).toBe('added');
    expect(await seen()).toEqual(before);
    expect((await findCourseModules(t.db, org, who.courseId))!.modules.slice(1)).toMatchObject([
      { title: 'Later', hidden: true },
      { title: 'Tools', hidden: true },
      { title: 'Rules', hidden: true },
    ]);
  });

  it('gives each lesson a record of its own, on one set of files', async () => {
    const { courseId, first } = await twoModules();
    const added = await add(courseId, first.id, [['Tools', ['a', 'b']]]);
    const rows = await rowsOf(courseId);
    expect(rows.map(({ itemId }) => itemId)).toEqual('itemIds' in added ? added.itemIds : []);
    expect(rows).toMatchObject([
      { title: 'a', launchHref: 'a.html', version: 1 },
      { title: 'b', launchHref: 'b.html', version: 1 },
    ]);
    expect(new Set(rows.map(({ storagePrefix }) => storagePrefix)).size).toBe(1);
    for (const { id, fileCount } of rows) {
      const files = await t.db.$count(scormPackageFiles, eq(scormPackageFiles.packageId, id));
      expect(files).toBe(fileCount);
    }
  });

  it('lets one lesson be replaced, and the others stay as they are', async () => {
    const { courseId, first } = await twoModules();
    const added = await add(courseId, first.id, [[null, ['a', 'b']]]);
    const [itemId] = 'itemIds' in added ? added.itemIds : [];
    const actor = { id: null, organisationId: org, requestId: null };
    const next = newPackage(courseId, { target: { itemId }, launchHref: 'z.html' });
    expect(await addScormPackage(t.db, actor, next)).toMatchObject({ package: { version: 2 } });
    expect((await rowsOf(courseId)).map((row) => [row.launchHref, row.version])).toEqual([
      ['a.html', 1],
      ['b.html', 1],
      ['z.html', 2],
    ]);
  });
});

describe('a package with too many lessons', () => {
  const many = (count: number) => Array.from({ length: count }, (_, at) => `l${at}`);

  it.each([
    ['module_full', [[null, many(MAX_MODULE_ITEMS)]]],
    ['module_full', [['Tools', many(MAX_MODULE_ITEMS + 1)]]],
    [
      'course_full',
      [
        ['A', many(MAX_MODULE_ITEMS)],
        ['B', many(MAX_MODULE_ITEMS)],
      ],
    ],
    ['modules_full', many(MAX_COURSE_MODULES - 1).map((name) => [name, ['a']])],
  ] as [string, Titles][])('is refused as %s, and nothing is added', async (status, titles) => {
    const { courseId, first } = await twoModules();
    expect(await add(courseId, first.id, titles)).toEqual({ status });
    expect(await outline(courseId)).toEqual(BEFORE);
    expect(await rowsOf(courseId)).toEqual([]);
  });

  it('does not count items that were taken out', async () => {
    const { courseId, course, first } = await twoModules();
    const gone = { ...SCORM_ITEM, ...course, removedAt: new Date() };
    await t.db.insert(courseItems).values(many(5).map((_, position) => ({ ...gone, position })));
    const added = await add(courseId, first.id, [[null, many(MAX_MODULE_ITEMS - 1)]]);
    expect(added).toMatchObject({ status: 'added' });
  });
});

describe('several lessons with nowhere to go', () => {
  it('are refused', async () => {
    const { courseId } = await twoModules();
    const other = await twoModules();
    const plain = await seedCourse(t.db, org, EMPTY);
    const lessons: Titles = [[null, ['a', 'b']]];
    expect(await add(courseId, other.first.id, lessons)).toEqual({ status: 'no_place' });
    expect(await add(plain, plain, lessons)).toEqual({ status: 'not_divided' });
    expect(await add(crypto.randomUUID(), plain, lessons)).toEqual({ status: 'not_found' });
  });
});
