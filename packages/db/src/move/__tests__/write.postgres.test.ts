import { eq, isNull, sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyAll, joinGroup } from '../../__tests__/enrolment-rules.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { myNotifications, sendDueNotifications } from '../../notifications/index.js';
import * as schema from '../../schema.js';
import { cancelMoveIn, finishMoveIn, startMoveIn } from '../arrive.js';
import { countMovedRows, type MovedCounts } from '../count.js';
import { writeMovedPage } from '../write.js';
import { arrive, newLms, ROLE } from './arriving.js';
import { copyOf, seedCompany, type Copy } from './copy.js';
import { addRules } from './rules-company.js';

const url = process.env.TEST_POSTGRES_URL;
const EMAIL = 'mover@example.test';

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

// The in-process Postgres is always a superuser. An LMS on a server of its own often is not, and
// turning a trigger off is something not everybody may do. It also has only one connection.
describe.skipIf(!url)('a move between two databases, on real Postgres', () => {
  const role = `lms_move_${crypto.randomUUID().replaceAll('-', '')}`;
  const plain = new URL(url ?? 'postgres://localhost');
  let server: pg.Pool;
  let old: RealPostgres;
  let fresh: RealPostgres;
  let before: TestDb;
  let after: TestDb;
  let oak: string;
  let rules: Awaited<ReturnType<typeof addRules>>;
  let copy: Copy;
  let counts: MovedCounts;
  let adminId: string;

  beforeAll(async () => {
    server = new pg.Pool({ connectionString: url, max: 1 });
    await server.query(`create role ${role} login createdb nosuperuser password '${role}'`);
    plain.username = role;
    plain.password = role;
    old = await openRealPostgres(plain.toString(), 'move_from');
    before = old.db as unknown as TestDb;
    oak = await seedCompany(before);
    const mover = await seedPerson(before, oak, { email: EMAIL, status: 'active' });
    await before
      .insert(schema.roleAssignments)
      .values({ organisationId: oak, userId: mover, role: ROLE });
    rules = await addRules(before, oak);
    copy = await copyOf(before, oak);
    counts = await countMovedRows(before, oak);
  }, 120_000);

  afterAll(async () => {
    await old?.close();
    await server?.query(`drop role if exists ${role}`);
    await server?.end();
  });

  beforeEach(async () => {
    fresh = await openRealPostgres(plain.toString(), 'move_to');
    after = fresh.db as unknown as TestDb;
    adminId = await newLms(after, EMAIL);
    await arrive(after, adminId, copy);
  }, 120_000);
  afterEach(() => fresh?.close());

  const finish = () => finishMoveIn(after, { adminId, organisationId: oak, role: ROLE, counts });
  const cancel = () => cancelMoveIn(after, adminId);

  it('keeps the inbox and sends only the scheduled notification after opening', async () => {
    const { notifications, notificationReceipts } = schema;
    const [receipt] = await before.select().from(notificationReceipts);
    const person = { organisationId: oak, id: receipt.userId };
    const inbox = (db: TestDb) => myNotifications(db, person, { limit: 10 });
    const history = await inbox(before);
    expect(history.map((row) => row.opened)).toEqual([false, true]);
    expect(await inbox(after)).toEqual(history);
    const [due] = await after
      .update(notifications)
      .set({ sendAt: sql`now()` })
      .where(isNull(notifications.sentAt))
      .returning();
    expect(await sendDueNotifications(after)).toBe(0);
    expect(await finish()).toMatchObject({ status: 'finished' });
    expect(await sendDueNotifications(after)).toBe(1);
    expect(await sendDueNotifications(after)).toBe(0);
    expect(await inbox(after)).toEqual([expect.objectContaining({ id: due.id }), ...history]);
  });

  it('copies everything as it was, and enrolls people by itself again afterwards', async () => {
    const written = await copyOf(after, oak);
    for (const table of Object.keys(copy)) {
      expect(written[table], table).toEqual(copy[table]);
    }
    expect(await finish()).toEqual({ status: 'finished' });
    expect(await applyAll(after, oak)).toEqual(await applyAll(before, oak));

    const userId = await seedPerson(after, oak, { status: 'active' });
    const had = await after.$count(schema.enrolments, eq(schema.enrolments.userId, userId));
    await joinGroup(after, { organisationId: oak, userId }, rules.group);
    const has = await after.$count(schema.enrolments, eq(schema.enrolments.userId, userId));
    expect(has).toBeGreaterThan(had);
    const off = await after.execute(sql`select tgname from pg_trigger where tgenabled <> 'O'`);
    expect(off.rows).toEqual([]);
  }, 120_000);

  const waiting = async (count: number) => {
    const blocked = sql`select 1 from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`;
    await expect.poll(async () => (await after.execute(blocked)).rows.length).toBe(count);
  };

  /** Starts both while the admin is held, so they are truly under way at the same moment. */
  async function together<A, B>(first: () => Promise<A>, second: () => Promise<B>) {
    const holder = await fresh.pool.connect();
    try {
      await holder.query('begin');
      await holder.query('select 1 from users where id = $1 for update', [adminId]);
      const one = first();
      await waiting(1);
      const two = second();
      await waiting(2);
      await holder.query('commit');
      return await Promise.all([one, two]);
    } finally {
      holder.release();
    }
  }

  it('writes a page once when it is sent twice at the same moment', async () => {
    await cancel();
    await startMoveIn(after, { adminId, company: copy.organisations[0] });
    const write = () =>
      after.transaction((tx) => writeMovedPage(tx, oak, 'users', copy.users.slice(0, 3)));
    await Promise.all([write(), write(), write()]);
    expect(await after.$count(schema.users, eq(schema.users.organisationId, oak))).toBe(3);
  }, 120_000);

  const companies = () =>
    after
      .select({ id: schema.organisations.id, closedAt: schema.organisations.closedAt })
      .from(schema.organisations);

  it('is either finished or canceled when both are asked at once, never half', async () => {
    const [finished, canceled] = await together(finish, cancel);
    expect([finished.status, canceled]).toEqual(['finished', 'nothing']);
    expect(await companies()).toEqual([{ id: oak, closedAt: null }]);
  }, 120_000);

  it('keeps the empty company of the admin when the cancel came first', async () => {
    const [canceled, finished] = await together(cancel, finish);
    expect([canceled, finished.status]).toEqual(['canceled', 'not_arriving']);
    const left = await companies();
    expect(left).toHaveLength(1);
    expect(left[0].id).not.toBe(oak);
    expect(await after.$count(schema.users, eq(schema.users.id, adminId))).toBe(1);
  }, 120_000);
});
