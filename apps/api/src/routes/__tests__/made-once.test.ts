import { randomUUID } from 'node:crypto';
import { PathList, LibraryItem, LibraryList, LtiToolList } from '@open-lms/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ltiOptions, testTool, type TestTool } from '../../__tests__/lti-tool.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

// What a page adds when it is sent again, because the answer to the first try never came.
let world: World;
let tool: TestTool;
let author: Actor;
let colleague: Actor;

beforeAll(async () => {
  tool = await testTool(() => world.server);
  world = await openWorld({ lti: ltiOptions({ fetch: tool.fetch }) });
  author = await world.actor(['author', 'it_admin']);
  colleague = await world.actor(['author', 'admin']);
});

afterAll(() => world.close());

const idOf = (res: { body: unknown }): string => (res.body as { id: string }).id;
const link = (title: string, key?: string) => ({
  title,
  content: { kind: 'link', url: 'https://example.com/page' },
  ...(key && { key }),
});
const add = (title: string, key?: string, by = author) =>
  by.call('post', '/library-items', link(title, key));
const itemsNamed = async (title: string) => {
  const res = await author.call('get', `/library-items?search=${title}`);
  return LibraryList.parse(res.body).items;
};
const itemAt = async (id: string) =>
  LibraryItem.parse((await author.call('get', `/library-items/${id}`)).body);

describe('an item of the library', () => {
  it('is added once, however often the same try arrives', async () => {
    const key = randomUUID();
    const first = await add('Resent', key);
    const again = await add('Resent', key.toUpperCase());

    expect([again.status, idOf(again)]).toEqual([201, idOf(first)]);
    expect(await itemsNamed('Resent')).toHaveLength(1);
  });

  it('takes what was sent last, when it was changed between the tries', async () => {
    const key = randomUUID();
    const first = await add('Draft', key);
    await add('Draft finished', key);

    expect((await itemAt(idOf(first))).title).toBe('Draft finished');
    expect(await itemsNamed('Draft')).toHaveLength(1);
  });

  it.each([
    [
      'renamed',
      (id: string) => colleague.call('patch', `/library-items/${id}`, { title: 'Theirs' }),
    ],
    ['archived', (id: string) => colleague.call('post', `/library-items/${id}/archive`)],
  ])('is left as a colleague %s it in between', async (what, change) => {
    const key = randomUUID();
    const first = await add(`Mine ${what}`, key);
    await change(idOf(first));
    const before = await itemAt(idOf(first));

    const again = await add(`Mine ${what}, longer`, key);

    expect([again.status, idOf(again)]).toEqual([201, idOf(first)]);
    expect(await itemAt(idOf(first))).toEqual(before);
  });

  it('is another one with no key, and for another person with the same key', async () => {
    const key = randomUUID();
    await add('Separate', key);
    await add('Separate', key, colleague);
    await add('Separate');
    await add('Separate');

    expect(await itemsNamed('Separate')).toHaveLength(4);
  });
});

describe('a learning path', () => {
  const make = (title: string, key: string) =>
    author.call('post', '/learning-paths', { title, key });
  const pathsNamed = async (title: string) =>
    PathList.parse((await author.call('get', `/learning-paths?search=${title}`)).body).items;

  it('is made once, however often the same try arrives', async () => {
    const key = randomUUID();
    const first = await make('Onboarding', key);
    const again = await make('Onboarding', key);

    expect([again.status, idOf(again)]).toEqual([201, idOf(first)]);
    expect(await pathsNamed('Onboarding')).toHaveLength(1);
  });

  it('does not come back after it was deleted', async () => {
    const key = randomUUID();
    const first = await make('Gone', key);
    await author.call('delete', `/learning-paths/${idOf(first)}`);

    expect((await make('Gone', key)).status).toBe(409);
    expect(await pathsNamed('Gone')).toHaveLength(0);
  });
});

describe('an outside tool', () => {
  const register = (over: object) =>
    author.call('post', '/admin/lti/tools', { ...tool.registration(), ...over });
  const tools = async () =>
    LtiToolList.parse((await author.call('get', '/admin/lti/tools')).body).items;

  it('is registered once, and takes what was corrected between the tries', async () => {
    const addKey = randomUUID();
    const first = await register({ addKey, name: 'Lab' });
    const again = await register({ addKey, name: 'Lab two' });

    expect([again.status, idOf(again)]).toEqual([201, idOf(first)]);
    expect((await tools()).map(({ name }) => name)).toEqual(['Lab two']);
  });

  it('does not come back after it was removed', async () => {
    const addKey = randomUUID();
    const first = await register({ addKey, name: 'Short lived' });
    await author.call('delete', `/admin/lti/tools/${idOf(first)}`);

    expect((await register({ addKey, name: 'Short lived' })).status).toBe(409);
    expect((await tools()).map(({ name }) => name)).not.toContain('Short lived');
  });
});
