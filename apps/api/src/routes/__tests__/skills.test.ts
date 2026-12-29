import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { PERSON } from '../../__tests__/test-app.js';
import { registerSkillRoutes } from '../skills.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

// Exercise the registered schemas and handlers against the same in-process database.
async function company() {
  const organisationId = await seedOrganisation(t.db);
  const id = await seedPerson(t.db, organisationId);
  const principal = { ...PERSON, id, organisationId, permissions: ['org.manage'] };
  const input = { principal, requestId: crypto.randomUUID() };
  const route = vi.fn();
  registerSkillRoutes({ route, routes: [], tools: [] }, () => t.db);
  const spec = (method: string) => route.mock.calls.find(([s]) => s.method === method)?.[0];
  const list = spec('get');
  const choices = route.mock.calls.find(([s]) => s.path === '/assessment-skills')?.[0];
  const add = spec('post');
  const rename = spec('patch');
  return {
    choices: (query = {}) => choices.handler({ ...input, query: choices.query.parse(query) }),
    list: async (query = {}) => list.handler({ ...input, query: list.query.parse(query) }),
    add: (name: string) => add.handler({ ...input, body: add.body.parse({ name }) }),
    rename: (id: string, name: string) =>
      rename.handler({
        ...input,
        params: rename.params.parse({ id }),
        body: rename.body.parse({ name }),
      }),
  };
}

it('returns only company skills, rejects duplicates and keeps the id on rename', async () => {
  const mine = await company();
  const other = await company();
  const skill = await mine.add(' Editing ');
  const foreign = await other.add('Editing');
  await expect(mine.add('editing')).rejects.toMatchObject({ status: 409 });
  await expect(mine.rename(foreign.id, 'Writing')).rejects.toMatchObject({ status: 404 });
  const renamed = await mine.rename(skill.id, 'Writing');
  expect(renamed).toEqual({ id: skill.id, name: 'Writing' });
  expect(await mine.list()).toEqual({
    items: [{ ...renamed, titleCount: 0, assessmentCount: 0 }],
    nextCursor: null,
  });
  expect(await other.list()).toEqual({
    items: [{ ...foreign, titleCount: 0, assessmentCount: 0 }],
    nextCursor: null,
  });
});

it('limits the page and resumes from its cursor', async () => {
  const mine = await company();
  const last = await mine.add('Writing');
  const first = await mine.add('Editing');
  const page = await mine.list({ limit: '1' });
  expect(page.items).toEqual([{ ...first, titleCount: 0, assessmentCount: 0 }]);
  expect(await mine.list({ cursor: page.nextCursor })).toEqual({
    items: [{ ...last, titleCount: 0, assessmentCount: 0 }],
    nextCursor: null,
  });
  await expect(mine.list({ limit: '101' })).rejects.toThrow();
  await expect(mine.list({ cursor: 'invalid' })).rejects.toMatchObject({ status: 400 });
});

it('shows authors only names and IDs from their company when choosing assessment skills', async () => {
  const mine = await company();
  const other = await company();
  await other.add('Private');
  const first = await mine.add('Editing');
  const second = await mine.add('Writing');
  const page = await mine.choices({ limit: 1 });
  expect(page.items).toEqual([first]);
  expect(await mine.choices({ cursor: page.nextCursor })).toEqual({
    items: [second],
    nextCursor: null,
  });
});
