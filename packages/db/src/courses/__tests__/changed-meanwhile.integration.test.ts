import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { updateCourse, type CourseChanges } from '../authoring.js';
import { type CourseSeen } from '../changed-meanwhile.js';

const NOW = {
  title: 'Theirs',
  description: 'About it',
  objectives: ['Ask', 'Listen'],
  category: 'Sales',
};

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const save = async (changes: CourseChanges, was?: CourseSeen, now = {}) => {
  const id = await seedCourse(t.db, org, { ...NOW, ...now });
  return updateCourse(t.db, unnamed(org), id, changes, was);
};

describe('a course that was changed since the change to it was begun', () => {
  it.each([
    ['Sales EU', 'Sales  EU'],
    ['Caf\u00e9', 'Cafe\u0301'],
  ])('keeps a move from "%s" to "%s" distinct', async (before, category) => {
    expect(await save({ category: 'Safety' }, { category: before }, { category })).toEqual({
      status: 'changed_meanwhile',
      fields: ['category'],
    });
  });

  it.each([
    ['title', { title: 'Mine' }, { title: 'Old' }],
    ['description', { description: 'Mine' }, { description: null }],
    ['objectives', { objectives: [] }, { objectives: ['Ask'] }],
    ['category', { category: 'Safety' }, { category: 'Onboarding' }],
    ['category', { category: null }, { category: null }],
  ])('is left as it is when both changed the %s', async (field, changes, was) => {
    expect(await save(changes, was)).toEqual({ status: 'changed_meanwhile', fields: [field] });
  });

  it('names every field both changed, and saves none of the others', async () => {
    const id = await seedCourse(t.db, org, NOW);
    const changes = { title: 'Mine', description: 'Mine', objectives: ['Mine'] };
    const was = { title: 'Old', description: 'About it', objectives: ['Old'] };
    expect(await updateCourse(t.db, unnamed(org), id, changes, was)).toEqual({
      status: 'changed_meanwhile',
      fields: ['title', 'objectives'],
    });
    const after = await updateCourse(t.db, unnamed(org), id, { title: 'Later' });
    expect(after).toMatchObject({ course: { ...NOW, title: 'Later' } });
  });

  it('takes a line added below one with two spaces, and the same save again', async () => {
    const id = await seedCourse(t.db, org, { ...NOW, objectives: ['Ask  twice'] });
    const add = { objectives: ['Ask twice', 'Listen'] };
    for (const _ of ['first', 'again']) {
      const result = await updateCourse(t.db, unnamed(org), id, add, { objectives: ['Ask twice'] });
      expect(result).toMatchObject({ status: 'updated', course: add });
    }
  });

  it('is changed when only other fields are not as they were', async () => {
    const result = await save({ description: 'Mine' }, { title: 'Old', description: 'About it' });
    expect(result).toMatchObject({ status: 'updated', course: { ...NOW, description: 'Mine' } });
  });

  it('takes a change that is there already, as after an answer that was lost', async () => {
    const result = await save({ title: 'Theirs' }, { title: 'Old' });
    expect(result).toMatchObject({ status: 'updated', course: NOW });
  });

  it.each([
    ['spaces around it', { title: ' Theirs ' }, { title: 'Theirs' }],
    ['an empty text for none', { description: '' }, { description: null }],
    ['none for an empty text', { description: null }, { description: '' }],
    ['a category in another letter case', { category: 'sales' }, { category: 'Sales' }],
    [
      'spaces around a line',
      { objectives: [' Ask', 'Listen', ''] },
      { objectives: NOW.objectives },
    ],
  ])('counts %s as the same', async (_, now, was) => {
    const changes = {
      title: 'Mine',
      description: 'Mine',
      objectives: ['Mine'],
      category: 'Mine',
    };
    const same = Object.fromEntries(Object.keys(was).map((field) => [field, true]));
    const sent = Object.fromEntries(Object.entries(changes).filter(([field]) => same[field]));
    expect(await save(sent, was, now)).toMatchObject({ status: 'updated', course: sent });
  });

  // Left: as an older version, an import or another program stored it. Right: as a form sends it.
  it.each<[string, Partial<typeof NOW>, CourseSeen]>([
    ['two spaces in a line', { objectives: ['Ask  twice'] }, { objectives: ['Ask twice'] }],
    ['a fixed space in a line', { objectives: ['10\u00a0% off'] }, { objectives: ['10 % off'] }],
    ['a tab in a line', { objectives: ['Ask\ttwice'] }, { objectives: ['Ask twice'] }],
    [
      'a line break in a line',
      { objectives: ['Ask\r\nListen'] },
      { objectives: ['Ask', 'Listen'] },
    ],
    ['only empty lines', { objectives: ['', '\u00a0'] }, { objectives: [] }],
    ['two spaces in the name', { title: 'Price  talk' }, { title: 'Price  talk' }],
    ['a fixed space around the name', { title: '\u00a0Price talk' }, { title: 'Price talk' }],
    ['line breaks of Windows', { description: 'One\r\nTwo' }, { description: 'One\nTwo' }],
    ['old line breaks of a Mac', { description: 'One\rTwo' }, { description: 'One\nTwo' }],
    ['only spaces', { description: ' \u00a0\r\n' }, { description: null }],
  ])('can be changed by the only one there when it has %s', async (_, stored, was) => {
    const mine = { title: 'Mine', description: 'Mine', objectives: ['Mine'] };
    const [field] = Object.keys(was) as [keyof typeof mine];
    const changes = { [field]: mine[field] };
    expect(await save(changes, was, stored)).toMatchObject({ status: 'updated', course: changes });
  });

  it('is changed whatever it was when nobody says what they saw', async () => {
    expect(await save({ title: 'Mine' })).toMatchObject({ status: 'updated' });
    expect(await save({ title: 'Mine' }, {})).toMatchObject({ status: 'updated' });
  });

  it('is not there for someone else', async () => {
    const id = await seedCourse(t.db, await seedOrganisation(t.db), NOW);
    const result = await updateCourse(t.db, unnamed(org), id, { title: 'Mine' }, { title: 'Old' });
    expect(result).toEqual({ status: 'not_found' });
  });
});

describe('what a course opens, changed since the change to it was begun', () => {
  const LINK = {
    kind: 'link',
    contentUrl: 'https://a.example.org/',
    completionRule: 'on_open',
  } as const;
  const VIDEO = {
    kind: 'video',
    contentUrl: 'https://a.example.org/v.mp4',
    completionRule: 'watched_share',
    completionPercent: 80,
    durationSeconds: 90,
  } as const;
  const MINE = { ...LINK, contentUrl: 'https://mine.example.org/' };
  const refused = { status: 'changed_meanwhile', fields: ['content'] };

  it.each([
    ['its address', LINK, { ...LINK, contentUrl: 'https://old.example.org/' }],
    ['how it is done', LINK, { ...LINK, completionRule: 'on_confirm' }],
    ['its type', VIDEO, LINK],
    ['its length', VIDEO, { ...VIDEO, durationSeconds: 60 }],
    ['the share to watch', VIDEO, { ...VIDEO, completionPercent: 100 }],
  ] as const)('stays when someone else changed %s', async (_, now, content) => {
    expect(await save({ content: MINE }, { content }, now)).toEqual(refused);
  });

  it('is changed as one when nobody else did, whatever else they changed', async () => {
    const was = { title: 'Old', content: VIDEO };
    const result = await save({ content: MINE }, was, VIDEO);
    expect(result).toMatchObject({
      status: 'updated',
      course: { ...MINE, title: 'Theirs', durationSeconds: null, completionPercent: null },
    });
  });

  it.each([
    ['as it was typed', 'https://a.example.org', 'https://a.example.org/'],
    ['with a space', 'https://a.example.org/My file.pdf', 'https://a.example.org/My%20file.pdf'],
    ['in capitals', 'https://A.Example.org/Ok', 'https://a.example.org/Ok'],
  ])('is the same address where an older row has it %s', async (_, contentUrl, writtenOut) => {
    const was = { content: { ...LINK, contentUrl: writtenOut } };
    const result = await save({ content: MINE }, was, { ...LINK, contentUrl });
    expect(result).toMatchObject({ status: 'updated', course: MINE });
  });

  it('is taken again when it is there already', async () => {
    const result = await save({ content: MINE }, { content: LINK }, MINE);
    expect(result).toMatchObject({ status: 'updated', course: MINE });
  });

  it('is an uploaded file only while the course has one', async () => {
    const { contentUrl: _, ...file } = VIDEO;
    expect(await save({ content: MINE }, { content: file }, VIDEO)).toEqual(refused);
  });
});
