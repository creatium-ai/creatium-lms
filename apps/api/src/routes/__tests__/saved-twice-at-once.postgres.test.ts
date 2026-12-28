import { pageDoc } from '@open-lms/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  meetAt,
  openRealWorld,
  POSTGRES_URL,
  statusesOf,
  type RealWorld,
} from '../../__tests__/at-once.js';
import { type Actor } from '../../__tests__/world.js';

describe.skipIf(!POSTGRES_URL)('two authors who both saw it as it was', () => {
  let world: RealWorld;
  let one: Actor;
  let two: Actor;

  beforeAll(async () => {
    world = await openRealWorld('saved_twice');
  });
  afterAll(() => world.close());
  beforeEach(async () => {
    [one, two] = await world.twoAdmins();
  });

  describe('and save one lesson page', () => {
    const saved = async () =>
      (await one.call('post', '/lesson-pages', { doc: pageDoc('Was') })).body;

    it('store the first, and tell the second', async () => {
      const { id, revision } = await saved();
      const save = (by: Actor, text: string) => () =>
        by.call('put', `/lesson-pages/${id}`, { revision, doc: pageDoc(text) });

      const sent = await meetAt(world.real, 'lesson_pages', [save(one, 'One'), save(two, 'Two')]);

      expect(statusesOf(sent)).toEqual([200, 409]);
      expect(sent[1].body.error.code).toBe('page_changed');
      const now = (await one.call('get', `/lesson-pages/${id}`)).body;
      expect([now.revision, now.doc]).toEqual([revision + 1, pageDoc('One')]);
    });
  });

  describe('and change one item of the library', () => {
    let path: string;
    let seenUpdatedAt: string;

    beforeEach(async () => {
      const content = {
        kind: 'link',
        url: 'https://example.test/one',
        completionRule: 'on_confirm',
      };
      const { body, status } = await one.call('post', '/library-items', { title: 'Was', content });
      expect(status).toBe(201);
      path = `/library-items/${body.id}`;
      seenUpdatedAt = body.updatedAt;
    });
    const change = (by: Actor, body: object) => () =>
      by.call('patch', path, { ...body, seenUpdatedAt });
    const putAway = () => two.call('post', `${path}/archive`);
    const now = async () => (await one.call('get', path)).body;

    it.each(['library_items', 'audit_events'])(
      'store one, and tell the other (%s)',
      async (table) => {
        const sent = await meetAt(world.real, table, [
          change(one, { title: 'One' }),
          change(two, { title: 'Two' }),
        ]);

        expect(statusesOf(sent)).toEqual([200, 409]);
        expect((await now()).title).toBe('One');
      },
    );

    it('are both told of a field the other did not touch', async () => {
      const sent = await meetAt(world.real, 'audit_events', [
        change(one, { title: 'One' }),
        change(two, { description: 'Two' }),
      ]);

      expect(statusesOf(sent)).toEqual([200, 409]);
      expect(await now()).toMatchObject({ title: 'One', description: null });
    });

    it('are both content when they save the same', async () => {
      const same = { title: 'Same' };
      const sent = await meetAt(world.real, 'audit_events', [change(one, same), change(two, same)]);

      expect(statusesOf(sent)).toEqual([200, 200]);
    });

    it('do not write over it while the other puts it away', async () => {
      const sent = await meetAt(world.real, 'audit_events', [
        putAway,
        change(one, { title: 'One' }),
      ]);

      expect(statusesOf(sent)).toEqual([200, 409]);
      expect(await now()).toMatchObject({ title: 'Was', archivedAt: expect.any(String) });
    });

    it('keep the change when the other puts it away after it', async () => {
      const sent = await meetAt(world.real, 'audit_events', [
        change(one, { title: 'One' }),
        putAway,
      ]);

      expect(statusesOf(sent)).toEqual([200, 200]);
      expect(await now()).toMatchObject({ title: 'One', archivedAt: expect.any(String) });
    });
  });
});
