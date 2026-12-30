import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedActor, policy } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation } from '../../__tests__/test-db.js';
import { notificationReceipts, notifications } from '../../schema.js';
import { createNotification, sendDueNotifications } from '../index.js';

const url = process.env.TEST_POSTGRES_URL;
let real: RealPostgres;
const draft = { title: 'News', message: 'New courses' };
const role = 'it_admin';
describe.skipIf(!url)('concurrent servers', () => {
  beforeAll(async () => {
    real = await openRealPostgres(url!, 'notifications');
  });
  afterAll(() => real?.close());
  it('claims a due notification only once', async () => {
    const { db } = real;
    const organisationId = await seedOrganisation(db);
    await seedActor(db, organisationId, role);
    await db
      .insert(notifications)
      .values({ ...draft, organisationId, audience: 'everyone', audienceName: 'Everyone' });
    const sent = await Promise.all([sendDueNotifications(db), sendDueNotifications(db)]);
    expect(sent.sort()).toEqual([0, 1]);
    expect(await db.$count(notificationReceipts)).toBe(1);
  });
  it('allows only one admin to take the final slot', async () => {
    const { db } = real;
    const org = await seedOrganisation(db);
    const one = await seedActor(db, org, role);
    const two = await seedActor(db, org, role);
    const send = (actor: typeof one) =>
      createNotification(db, actor, policy('roles'), { ...draft, audience: { kind: 'everyone' } });
    for (let i = 0; i < 19; i++) {
      await send(one);
    }
    const results = await Promise.all([send(one), send(two)]);
    expect(results.filter((r) => r === 'limit')).toHaveLength(1);
    expect(results.filter((r) => typeof r === 'object')).toHaveLength(1);
  });
});
