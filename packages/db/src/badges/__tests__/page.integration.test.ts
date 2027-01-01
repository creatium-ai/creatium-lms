import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { exportOwnData } from '../../person-data/export.js';
import { type PersonRow } from '../../person-data/types.js';
import { badgeAwards, organisations, users } from '../../schema.js';
import { listMyBadges } from '../mine.js';
import { closeBadgePage, findBadgePage, openBadgePage } from '../page.js';
import { giveBadge, takeBadgeBack } from '../people.js';
import { madeBadge, RULES } from './seeds.js';

const NAME = 'Riya Kept';
let t: OpenTestDb;
let org: string;
let admin: PeopleActor;
let me: PeopleActor;
let badgeId: string;
let awardId: string;

const newKey = () => randomBytes(32).toString('base64url');
const open = (who = me, key = newKey()) => openBadgePage(t.db, who, { awardId, key });
const close = (who = me) => closeBadgePage(t.db, who, awardId);
const give = () => giveBadge(t.db, admin, RULES, { badgeId, userId: me.id });
const mine = () => listMyBadges(t.db, { organisationId: org, userId: me.id });
const setMe = (more: Partial<typeof users.$inferInsert>) =>
  t.db.update(users).set(more).where(eq(users.id, me.id));

async function opened(): Promise<string> {
  const page = await open();
  if (typeof page === 'string') {
    throw new Error(page);
  }
  return page.pageKey;
}

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
  const id = await seedPerson(t.db, org, { status: 'active', displayName: NAME });
  me = { ...admin, id };
  badgeId = (await madeBadge(t.db, admin)).id;
  await give();
  [{ id: awardId }] = await mine();
});

describe('the public page of a badge', () => {
  it('is not there until its owner turns it on, and then says what is public', async () => {
    expect(await mine()).toMatchObject([{ pageKey: null }]);
    const key = await opened();
    expect(await mine()).toMatchObject([{ pageKey: key }]);
    expect(await findBadgePage(t.db, key)).toEqual({
      organisationId: org,
      name: 'First aid',
      about: 'Finished the first aid training.',
      shape: 'shield',
      person: NAME,
      givenAt: expect.any(Date),
    });
  });

  it('keeps its address while it is on, and never has the old one again', async () => {
    const first = await opened();
    expect(await opened()).toBe(first);
    expect(await close()).toBe('closed');
    expect(await close()).toBe('closed');
    expect(await findBadgePage(t.db, first)).toBeUndefined();
    const second = await opened();
    expect(second).not.toBe(first);
    expect(await findBadgePage(t.db, first)).toBeUndefined();
  });

  it('is recorded each time it changes, without the address', async () => {
    await opened();
    await opened();
    await close();
    await close();
    const events = (await auditAbout(t.db, me.id)).filter(({ action }) => action.includes('page_'));
    expect(events).toMatchObject([
      { action: 'badge.page_opened', actorId: me.id, details: { badgeId } },
      { action: 'badge.page_closed', actorId: me.id, details: { badgeId } },
    ]);
  });

  it('is turned on and off by nobody else, in this company or another', async () => {
    const key = await opened();
    const elsewhere = { ...me, organisationId: await seedOrganisation(t.db) };
    for (const who of [admin, elsewhere]) {
      expect(await open(who)).toBe('not_found');
      expect(await close(who)).toBe('not_found');
    }
    expect(await findBadgePage(t.db, key)).toBeDefined();
  });

  it.each([null, 'riya@example.test', '   '])('is refused to the name %j', async (displayName) => {
    await setMe({ displayName });
    expect(await open()).toBe('no_name');
    expect(await mine()).toMatchObject([{ pageKey: null }]);
  });

  it('never shows an email address that became the name later', async () => {
    const key = await opened();
    await setMe({ displayName: 'riya@example.test' });
    expect(await findBadgePage(t.db, key)).toBeUndefined();
  });

  it('ends when the badge is taken back, also for the same badge given again', async () => {
    const key = await opened();
    await takeBadgeBack(t.db, admin, RULES, { badgeId, userId: me.id });
    expect(await findBadgePage(t.db, key)).toBeUndefined();
    expect(await close()).toBe('not_found');
    await give();
    expect(await mine()).toMatchObject([{ pageKey: null }]);
    expect(await findBadgePage(t.db, key)).toBeUndefined();
  });

  it('is not there for someone who was deactivated, or in a closed company', async () => {
    const key = await opened();
    await setMe({ status: 'deactivated', deactivatedAt: new Date() });
    expect(await findBadgePage(t.db, key)).toBeUndefined();
    await setMe({ status: 'active', deactivatedAt: null });
    expect(await findBadgePage(t.db, key)).toBeDefined();
    await t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org));
    expect(await findBadgePage(t.db, key)).toBeUndefined();
  });

  it('is in the download of the person, and goes when they are deleted', async () => {
    const key = await opened();
    let badges: PersonRow[] = [];
    const take = ({ as }: { as: string }, rows: PersonRow[]) => {
      badges = as === 'badges' ? [...badges, ...rows] : badges;
    };
    await exportOwnData(t.db, me, { take, finish: () => Promise.resolve('the file') });
    expect(badges).toMatchObject([{ badge: 'First aid', public_page: `/public/badges/${key}` }]);
    await t.db.delete(users).where(eq(users.id, me.id));
    expect(await findBadgePage(t.db, key)).toBeUndefined();
    expect(await t.db.$count(badgeAwards, eq(badgeAwards.id, awardId))).toBe(0);
  });
});
