import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ErrorBody, LibraryItem } from '@open-lms/contracts';
import type * as DbModule from '@open-lms/db';
import { type Database, schema } from '@open-lms/db';
import { seedPage } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const after = vi.hoisted(() => ({
  look: undefined as ((pageIds: readonly string[]) => Promise<unknown>) | undefined,
}));

vi.mock('@open-lms/db', async (original) => {
  const db = await original<typeof DbModule>();
  return {
    ...db,
    haveAllPages: async (database: Database, org: string, pageIds: readonly string[]) => {
      const all = await db.haveAllPages(database, org, pageIds);
      await after.look?.(pageIds);
      return all;
    },
  };
});

let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

const item = async () => {
  const { pageId } = await seedPage(w.db, w.org);
  return { title: 'Read me', content: { kind: 'page', pageId } };
};

describe('when the cleanup takes an old page after the look for it', () => {
  it.each(['post', 'patch'] as const)('%s says there is no such page', async (method) => {
    const added = await author.call('post', '/library-items', await item());
    const { id } = LibraryItem.parse(added.body);
    after.look = ([pageId]) =>
      w.db.delete(schema.lessonPages).where(eq(schema.lessonPages.id, pageId));
    const path = method === 'post' ? '/library-items' : `/library-items/${id}`;
    const res = await author.call(method, path, await item());
    after.look = undefined;
    expect(res.status).toBe(404);
    expect(ErrorBody.parse(res.body).error.message).toBe('There is no such page');
  });
});
