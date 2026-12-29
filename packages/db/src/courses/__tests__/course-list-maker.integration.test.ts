import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { createCourse, updateCourse } from '../authoring.js';
import { listCourses, type CourseListKey } from '../course-list.js';

let t: OpenTestDb;
let org: string;
let me: AuditActor;
let colleague: AuditActor;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  me = { organisationId: org, id: crypto.randomUUID(), requestId: 'mine' };
  colleague = { organisationId: org, id: crypto.randomUUID(), requestId: 'theirs' };
});

afterAll(async () => {
  await t.close();
});

async function make(actor: AuditActor, title: string): Promise<string> {
  return (await createCourse(t.db, actor, { title, description: null, content: null }))!.id;
}

const list = (filter: Partial<Parameters<typeof listCourses>[1]>) =>
  listCourses(t.db, { organisationId: org, limit: 10, ...filter });
const idsOf = async (filter: Parameters<typeof list>[0]) =>
  (await list(filter)).items.map(({ id }) => id);

describe('the courses one person made', () => {
  it('are theirs alone, also when a colleague used the same name', async () => {
    const theirs = await make(colleague, 'Same name');
    const mine = await make(me, 'Same name');

    expect(await idsOf({ search: 'Same name', madeBy: me.id })).toEqual([mine]);
    expect((await idsOf({ search: 'Same name' })).sort()).toEqual([mine, theirs].sort());
  });

  it('are found whatever the accents in the title', async () => {
    const mine = await make(me, 'Café basics');
    expect(await idsOf({ search: 'cafe', madeBy: me.id })).toEqual([mine]);
  });

  it('do not become those of someone who only changed them', async () => {
    const theirs = await make(colleague, 'Changed by me');
    await updateCourse(t.db, me, theirs, { title: 'Changed by me, twice' });
    expect(await idsOf({ search: 'Changed by me', madeBy: me.id })).toEqual([]);
  });

  it('leave out a course nobody knows the maker of', async () => {
    await seedCourse(t.db, org, { title: 'No record' });
    expect(await idsOf({ search: 'No record', madeBy: me.id })).toEqual([]);
  });

  it('leave out one a sync made under the same id', async () => {
    await make({ ...me, type: 'scim_token' } as AuditActor, 'Made by a token');
    expect(await idsOf({ search: 'Made by a token', madeBy: me.id })).toEqual([]);
  });

  it('are never those of another organisation', async () => {
    const elsewhere = { ...me, organisationId: await seedOrganisation(t.db) };
    await make(elsewhere, 'Elsewhere');
    expect(await idsOf({ search: 'Elsewhere', madeBy: me.id })).toEqual([]);
  });

  it('come page by page, with a search, and skip none between those of others', async () => {
    const mine: string[] = [];
    for (const title of ['Paged 1', 'Paged 2', 'Paged 3']) {
      await make(colleague, title);
      mine.push(await make(me, title));
    }
    const seen: string[] = [];
    let after: CourseListKey | undefined;
    do {
      const page = await list({ search: 'paged', madeBy: me.id, limit: 1, after });
      expect(page.items).toHaveLength(1);
      seen.push(...page.items.map(({ id }) => id));
      after = page.next ?? undefined;
    } while (after);
    expect(seen).toEqual(mine);
  });
});
