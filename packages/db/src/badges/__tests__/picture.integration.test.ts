import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { badgePictures } from '../../schema.js';
import { createBadge, deleteBadge } from '../change.js';
import { findBadgePicture } from '../picture.js';
import { findBadge } from '../read.js';
import { madeBadge, newBadge, RULES, save } from './seeds.js';

let t: OpenTestDb;
let admin: PeopleActor;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
});

const ONE = { contentType: 'image/png', bytes: Buffer.from('one') } as const;
const TWO = { contentType: 'image/jpeg', bytes: Buffer.from('two') } as const;
const versionOf = async (id: string) => (await findBadge(t.db, org, id))?.picture?.version ?? '';

it('is kept under a version that is new for each picture, for its company alone', async () => {
  const badge = await madeBadge(t.db, admin, { picture: ONE });
  const first = badge.picture?.version ?? '';
  expect(await findBadgePicture(t.db, org, first)).toEqual({ version: first, ...ONE });
  const other = await seedOrganisation(t.db);
  expect(await findBadgePicture(t.db, other, first)).toBeUndefined();

  await save(t.db, admin, badge, { picture: TWO });
  const second = await versionOf(badge.id);
  expect(second).not.toBe(first);
  expect(await findBadgePicture(t.db, org, second)).toMatchObject(TWO);
  expect(await findBadgePicture(t.db, org, first)).toBeUndefined();
});

it('stays when a save says nothing of it, and the same one again is no change', async () => {
  const badge = await madeBadge(t.db, admin, { picture: ONE });
  const renamed = await save(t.db, admin, badge, { name: 'Other' });
  expect(renamed).toMatchObject({ ok: true, badge: { picture: badge.picture, revision: 1 } });
  const again = await save(t.db, admin, badge, { name: 'Other', revision: 1, picture: ONE });
  expect(again).toMatchObject({ ok: true, badge: { picture: badge.picture, revision: 1 } });
});

it('goes when a save says so or its badge goes, and the audit log says so', async () => {
  const badge = await madeBadge(t.db, admin, { picture: ONE });
  expect(await save(t.db, admin, badge, { picture: null })).toMatchObject({
    badge: { picture: null, revision: 1 },
  });
  expect(await auditAbout(t.db, badge.id)).toContainEqual(
    expect.objectContaining({ action: 'badge.changed', details: { changed: ['picture'] } }),
  );
  await save(t.db, admin, badge, { picture: TWO, revision: 1 });
  await deleteBadge(t.db, admin, RULES, { id: badge.id, revision: 2 });
  expect(await t.db.$count(badgePictures, eq(badgePictures.badgeId, badge.id))).toBe(0);
});

it('is part of what one key asks for', async () => {
  const asked = newBadge({ picture: ONE });
  const first = await createBadge(t.db, admin, RULES, asked);
  expect(await createBadge(t.db, admin, RULES, asked)).toEqual(first);
  expect(await createBadge(t.db, admin, RULES, { ...asked, picture: TWO })).toEqual({
    ok: false,
    refused: 'made_otherwise',
  });
});
