import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedActor, policy } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { changeCover, putPicture } from '../../courses/cover.js';
import { rowsOf } from '../../courses/raw.js';
import { notificationReceipts, notifications } from '../../schema.js';
import { createNotification, sendDueNotifications } from '../index.js';

const url = process.env.TEST_POSTGRES_URL;
let real: RealPostgres;
let db: TestDb;
const draft = { title: 'News', message: 'New courses' };
const role = 'it_admin';
const targets = ['audience', 'linked'] as const;

async function duringUpload(held: (typeof targets)[number]) {
  const org = await seedOrganisation(db);
  const actor = await seedActor(db, org, role);
  const audience = { kind: 'course', id: await seedCourse(db, org) } as const;
  const courseId = await seedCourse(db, org);
  const course = held === 'audience' ? audience.id : courseId;
  const picture = { contentType: 'image/png', bytes: Buffer.from('cover') } as const;
  let sent: ReturnType<typeof createNotification> | undefined;
  await changeCover(db, actor, course, async (tx) => {
    sent = createNotification(db, actor, policy('roles'), { ...draft, audience, courseId });
    const blocked = sql`select 1 from pg_locks
      where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`;
    await expect.poll(() => rowsOf(tx, blocked)).toHaveLength(1);
    // The upload must be free to take the company lock while the sender waits.
    await tx.execute(sql`select id from organisations where id = ${org} for share nowait`);
    return putPicture(tx, org, course, picture);
  });
  expect(await sent).toMatchObject({ state: 'sent' });
}

describe.skipIf(!url)('concurrent servers', () => {
  beforeAll(async () => {
    real = await openRealPostgres(url!, 'notifications');
    db = real.db as unknown as TestDb;
  });
  afterAll(() => real?.close());
  it.each(targets)('can upload a cover for the %s course', duringUpload);
  it('claims a due notification only once', async () => {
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
