import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openTestDb, type TestDb } from '../../__tests__/test-db.js';
import { chooseNotice, noticeChoices } from '../../notices/index.js';
import {
  claimPhoneAlerts,
  countUnopened,
  listNotifications,
  openAllNotifications,
  registerDevice,
} from '../../notifications/index.js';
import { notificationReceipts, notifications, users } from '../../schema.js';
import { deleteCommunityPost, updateCommunitySettings } from '../index.js';
import { bellOf, company, PAGE, posted, replied, RULES } from './seeds.js';

let db: TestDb;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await openTestDb());
});
afterAll(() => close());

const TITLE = 'New reply';

describe('a new reply', () => {
  it('tells who wrote the post and who replied, and nobody else', async () => {
    const { organisationId, ana, ben, person } = await company(db);
    const [cleo, dan] = [await person('Cleo Park'), await person('Dan Wu')];
    const postId = await posted(db, ana);
    await replied(db, ben, postId);
    expect(await bellOf(db, ana)).toEqual([{ title: TITLE, opened: false, postId }]);
    expect(await bellOf(db, ben)).toEqual([]);
    await replied(db, cleo, postId);
    expect(await bellOf(db, ben)).toEqual([{ title: TITLE, opened: false, postId }]);
    expect(await bellOf(db, dan)).toEqual([]);
    // The list of what admins sent has none of it.
    expect(await listNotifications(db, organisationId, PAGE)).toEqual([]);
  });

  it('is one notice for a post until it is read, and then a new one', async () => {
    const { ana, ben } = await company(db);
    const postId = await posted(db, ana);
    await replied(db, ben, postId);
    await replied(db, ben, postId);
    expect(await countUnopened(db, ana)).toBe(1);
    await openAllNotifications(db, ana);
    expect(await countUnopened(db, ana)).toBe(0);
    await replied(db, ben, postId);
    expect(await bellOf(db, ana)).toEqual([{ title: TITLE, opened: false, postId }]);
  });

  it('rings the phone, unless the person turned alerts on it off', async () => {
    const { ana, ben } = await company(db);
    const phone = { key: 'A'.repeat(43), platform: 'ios', timeZone: 'UTC' } as const;
    await registerDevice(db, ana, { ...phone, token: 'phone of Ana' });
    const notice = { notice: 'message', channel: 'phone' } as const;
    await replied(db, ben, await posted(db, ana));
    const noon = new Date();
    noon.setUTCHours(12, 0, 0, 0);
    const ofAna = eq(notificationReceipts.userId, ana.id);
    await db.update(notificationReceipts).set({ sentAt: noon }).where(ofAna);
    const turn = (on: boolean) =>
      chooseNotice(db, { ...ana, requestId: 'request' }, { ...notice, on });
    await turn(false);
    expect(await claimPhoneAlerts(db, noon)).toEqual([]);
    await turn(true);
    expect(await claimPhoneAlerts(db, noon)).toMatchObject([{ userId: ana.id, count: 1 }]);
  });

  it('tells nobody who turned it off, is deactivated, or took the reply back', async () => {
    const { ana, ben, person } = await company(db);
    const [cleo, dan] = [await person('Cleo Park'), await person('Dan Wu')];
    const postId = await posted(db, ana);
    const choice = { notice: 'community', channel: 'inbox', on: false } as const;
    await chooseNotice(db, { ...ana, requestId: 'request' }, choice);
    const taken = await replied(db, cleo, postId);
    await deleteCommunityPost(db, cleo, taken);
    await replied(db, dan, postId);
    await db
      .update(users)
      .set({ status: 'deactivated', deactivatedAt: new Date() })
      .where(eq(users.id, dan.id));
    await replied(db, ben, postId);
    expect([await bellOf(db, ana), await bellOf(db, cleo), await bellOf(db, dan)]).toEqual([
      [],
      [],
      [],
    ]);
  });

  it('goes with the post, and when Community is turned off', async () => {
    const { organisationId, admin, ana, ben } = await company(db);
    const [first, second] = [await posted(db, ana), await posted(db, ana)];
    await replied(db, ben, first);
    await replied(db, ben, second);
    await deleteCommunityPost(db, ana, first);
    expect(await bellOf(db, ana)).toMatchObject([{ postId: second }]);
    await updateCommunitySettings(db, admin, RULES, { enabled: false, version: 1 });
    expect(await bellOf(db, ana)).toEqual([]);
    const ofCompany = eq(notifications.organisationId, organisationId);
    expect(await db.$count(notifications, ofCompany)).toBe(0);
  });
});

it('the choice is there only while the company has Community', async () => {
  const { admin, ana } = await company(db);
  const mine = { notice: 'community', channel: 'inbox', on: true };
  expect(await noticeChoices(db, ana)).toContainEqual(mine);
  await updateCommunitySettings(db, admin, RULES, { enabled: false, version: 1 });
  expect(await noticeChoices(db, ana)).not.toContainEqual(mine);
});
