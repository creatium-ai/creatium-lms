import { LibraryItem, LibraryList } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedLibraryItem } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { openRealWorld, POSTGRES_URL, type RealWorld } from '../../__tests__/at-once.js';
import type { Actor } from '../../__tests__/world.js';

const PATH = '/library-items';

async function page(actor: Actor, search: string, query: Record<string, string> = {}) {
  const response = await actor.call('get', `${PATH}?${new URLSearchParams({ search, ...query })}`);
  expect(response.status).toBe(200);
  return LibraryList.parse(response.body);
}

async function expectActive(actor: Actor, search: string, ids: string[]) {
  const found = await page(actor, search);
  expect(found).toMatchObject({ total: ids.length, nextCursor: null });
  expect(found.items.map(({ id }) => id).sort()).toEqual(ids.sort());
}

async function move(actor: Actor, id: string, action: 'archive' | 'restore') {
  const response = await actor.call('post', `${PATH}/${id}/${action}`);
  expect(response.status).toBe(200);
  return LibraryItem.parse(response.body);
}

async function archivedAt(world: RealWorld, id: string) {
  const [row] = await world.real.db
    .select({ at: schema.libraryItems.archivedAt })
    .from(schema.libraryItems)
    .where(eq(schema.libraryItems.id, id));
  return row && (row.at?.toISOString() ?? null);
}

const packageItem = (world: RealWorld, kind: 'scorm' | 'cmi5', search: string) =>
  seedLibraryItem(world.db, world.org, {
    kind,
    title: `${search} ${kind}`,
    contentUrl: null,
    completionRule: 'content_reports',
  });

async function distractors(world: RealWorld, admin: Actor, search: string) {
  const active = await seedLibraryItem(world.db, world.org, { title: `${search} handbook` });
  const unrelated = await seedLibraryItem(world.db, world.org, { title: 'Unrelated handbook' });
  await move(admin, unrelated, 'archive');
  const other = await world.actor(['admin'], world.otherOrg);
  const foreign = await seedLibraryItem(world.db, world.otherOrg, { title: `${search} foreign` });
  await move(other, foreign, 'archive');
  return active;
}

it.runIf(process.env.CI)('has PostgreSQL available in CI', () => expect(POSTGRES_URL).toBeTruthy());

it.skipIf(!POSTGRES_URL).each(['scorm', 'cmi5'] as const)(
  'finds reusable %s across management filters in its own organisation only',
  async (kind) => {
    const world = await openRealWorld('library_package_presence');
    try {
      const admin = await world.actor(['admin']);
      const search = 'Management handbook';
      const foreign = await world.actor(['admin'], world.otherOrg);
      await seedLibraryItem(world.db, world.org, { title: search });
      await seedLibraryItem(world.db, world.otherOrg, {
        kind,
        title: 'Foreign package',
        contentUrl: null,
        completionRule: 'content_reports',
      });
      expect(await page(admin, search)).toMatchObject({ hasPackageItems: false });
      expect(await page(foreign, search)).toMatchObject({ hasPackageItems: true, total: 0 });

      const id = await packageItem(world, kind, 'Local package');
      expect(await page(admin, search, { kind: 'video' })).toMatchObject({
        hasPackageItems: true,
        total: 0,
      });
      await move(admin, id, 'archive');
      expect(await page(admin, search, { limit: '1' })).toMatchObject({
        hasPackageItems: true,
        total: 1,
      });
      expect(await page(admin, search, { forCourse: 'true' })).not.toHaveProperty(
        'hasPackageItems',
      );
    } finally {
      await world.close();
    }
  },
);

it.skipIf(!POSTGRES_URL)(
  'pages archived packages and restores them into the active management search',
  async () => {
    const world = await openRealWorld('library_package_archive_page');
    try {
      const admin = await world.actor(['admin']);
      const search = 'Safety review';
      const scorm = await packageItem(world, 'scorm', search);
      const cmi5 = await packageItem(world, 'cmi5', search);
      const active = await distractors(world, admin, search);
      for (const [kind, id] of [
        ['scorm', scorm],
        ['cmi5', cmi5],
      ] as const) {
        const item = await move(admin, id, 'archive');
        expect(item).toMatchObject({ content: { kind }, archivedAt: expect.any(String) });
        expect(await archivedAt(world, id)).toBe(item.archivedAt);
      }

      const query = { archived: 'true', limit: '1' };
      const first = await page(admin, search, query);
      expect(first).toMatchObject({
        total: 2,
        nextCursor: expect.any(String),
        hasPackageItems: true,
      });
      expect(first.items).toHaveLength(1);
      const second = await page(admin, search, { ...query, cursor: first.nextCursor ?? '' });
      expect(second).toMatchObject({ total: 2, nextCursor: null, hasPackageItems: true });
      expect(second.items).toHaveLength(1);
      expect(
        [...first.items, ...second.items].map(({ id, content }) => [id, content.kind]).sort(),
      ).toEqual(
        [
          [scorm, 'scorm'],
          [cmi5, 'cmi5'],
        ].sort(),
      );
      expect(await page(admin, search, { ...query, kind: 'scorm' })).toMatchObject({
        items: [{ id: scorm }],
        total: 1,
        nextCursor: null,
      });

      const cmi5ArchivedAt = await archivedAt(world, cmi5);
      expect(await move(admin, scorm, 'restore')).toMatchObject({ archivedAt: null });
      expect(await archivedAt(world, scorm)).toBeNull();
      expect(await archivedAt(world, cmi5)).toBe(cmi5ArchivedAt);
      expect(await page(admin, search, query)).toMatchObject({
        items: [{ id: cmi5 }],
        total: 1,
        nextCursor: null,
      });
      await expectActive(admin, search, [active, scorm]);

      expect(await move(admin, cmi5, 'restore')).toMatchObject({ archivedAt: null });
      expect(await archivedAt(world, cmi5)).toBeNull();
      expect(await page(admin, search, query)).toEqual({
        items: [],
        total: 0,
        nextCursor: null,
        hasPackageItems: true,
      });
      await expectActive(admin, search, [active, scorm, cmi5]);
    } finally {
      await world.close();
    }
  },
  60_000,
);
