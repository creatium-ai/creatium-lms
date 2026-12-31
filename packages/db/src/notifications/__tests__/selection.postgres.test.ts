import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { policy, seedActor, seedSignedIn } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { rowsOf } from '../../courses/raw.js';
import { notificationReceipts, users } from '../../schema.js';
import { changeNotificationGroup, createNotification } from '../index.js';

const url = process.env.TEST_POSTGRES_URL;
const access = policy('roles');
const role = 'it_admin';
const draft = { title: 'News', message: 'Welcome' };
const groupKind = 'group';
const kinds = ['people', groupKind] as const;
const blocked = sql`select pid from pg_locks
  where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`;
let real: RealPostgres;
let db: TestDb;

async function setup() {
  const org = await seedOrganisation(db);
  const actor = await seedActor(db, org, role);
  const learner = await seedSignedIn(db, org);
  const ids = [learner, actor.id];
  const group = await changeNotificationGroup(db, actor, access, { name: 'Crew', ids });
  if (typeof group === 'string' || !('id' in group)) {
    throw new Error('Could not save group');
  }
  const send = (kind: (typeof kinds)[number]) => {
    const audience = kind === groupKind ? { kind, id: group.id } : { kind, ids };
    return createNotification(db, actor, access, { ...draft, audience });
  };
  return { send, learner, org };
}

async function duringRestore() {
  const { send, learner, org } = await setup();
  const left = new Date();
  await db
    .update(users)
    .set({ status: 'deactivated', deactivatedAt: left, scimDeletedAt: left })
    .where(eq(users.id, learner));
  let sent: ReturnType<typeof send> | undefined;
  await db.transaction(async (tx) => {
    // SCIM holds the company lock before it restores the person.
    await tx.execute(sql`select id from organisations where id=${org} for no key update`);
    sent = send(groupKind);
    await expect.poll(() => rowsOf(tx, blocked)).toHaveLength(1);
    await tx.execute(sql`select id from users where id=${learner} for no key update nowait`);
    await tx
      .update(users)
      .set({ status: 'active', deactivatedAt: null, scimDeletedAt: null })
      .where(eq(users.id, learner));
  });
  expect(await sent).toMatchObject({ recipients: 2 });
}

async function lockOrder() {
  const org = await seedOrganisation(db);
  const actor = await seedActor(db, org, role);
  const id = await seedSignedIn(db, org, { id: '00000000-0000-0000-0000-000000000001' });
  const audience = { kind: 'people' as const, ids: [actor.id, id] };
  let sent: ReturnType<typeof createNotification> | undefined;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select id from users where id=${id} for update`);
    sent = createNotification(db, actor, access, { ...draft, audience });
    await expect.poll(() => rowsOf(tx, blocked)).toHaveLength(1);
    await tx.execute(sql`select id from users where id=${actor.id} for no key update nowait`);
    await tx.execute(sql`select id from organisations where id=${org} for share nowait`);
  });
  expect(await sent).toMatchObject({ recipients: 2 });
}

describe.skipIf(!url)('immediate notifications', () => {
  beforeAll(async () => {
    real = await openRealPostgres(url!, 'selection');
    db = real.db as unknown as TestDb;
  });
  afterAll(() => real?.close());

  it('locks a lower user ID before the sender and company', lockOrder);
  it('lets SCIM restore a group member while the send waits for the company', duringRestore);
  it.each(kinds)('makes deactivation wait for %s', async (kind) => {
    const { send, learner } = await setup();
    let sent: ReturnType<typeof send> | undefined;
    let changed: Promise<unknown> | undefined;
    await db.transaction(async (tx) => {
      // Pause the send after selection and before it writes any receipts.
      await tx.execute(sql`lock table notification_people in share mode`);
      sent = send(kind);
      const waiting = () => rowsOf<{ pid: number }>(tx, blocked);
      await expect.poll(waiting).toHaveLength(1);
      const [sender] = await waiting();
      changed = db
        .update(users)
        .set({ status: 'deactivated', deactivatedAt: new Date() })
        .where(eq(users.id, learner))
        .execute();
      const queued = sql`select 1 from pg_locks
        where not granted and ${sender.pid} = any(pg_blocking_pids(pid))`;
      await expect.poll(() => rowsOf(tx, queued)).toHaveLength(1);
    });
    await changed;
    expect(await sent).toMatchObject({ state: 'sent', recipients: 2 });
    expect(await db.$count(notificationReceipts, eq(notificationReceipts.userId, learner))).toBe(1);
  });
});
