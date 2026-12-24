import { eq, sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyAll, joinGroup } from '../../__tests__/enrolment-rules.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedPerson, type TestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { finishMoveIn } from '../arrive.js';
import { countMovedRows } from '../count.js';
import { arrive, newLms, ROLE } from './arriving.js';
import { copyOf, seedCompany, type Copy } from './copy.js';
import { addRules } from './rules-company.js';

const url = process.env.TEST_POSTGRES_URL;
const EMAIL = 'mover@example.test';

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

// The in-process Postgres is always a superuser. An LMS on a server of its own often is not, and
// turning a trigger off is something not everybody may do.
describe.skipIf(!url)('a move between two databases, on real Postgres', () => {
  const role = `lms_move_${crypto.randomUUID().replaceAll('-', '')}`;
  let server: pg.Pool;
  let old: RealPostgres;
  let fresh: RealPostgres;
  let before: TestDb;
  let after: TestDb;

  beforeAll(async () => {
    server = new pg.Pool({ connectionString: url, max: 1 });
    await server.query(`create role ${role} login createdb nosuperuser password '${role}'`);
    const plain = new URL(url ?? '');
    plain.username = role;
    plain.password = role;
    old = await openRealPostgres(plain.toString(), 'move_from');
    fresh = await openRealPostgres(plain.toString(), 'move_to');
    before = old.db as unknown as TestDb;
    after = fresh.db as unknown as TestDb;
  }, 120_000);

  afterAll(async () => {
    await old?.close();
    await fresh?.close();
    await server?.query(`drop role if exists ${role}`);
    await server?.end();
  });

  it('copies everything as it was, and enrolls people by itself again afterwards', async () => {
    const oak = await seedCompany(before);
    const mover = await seedPerson(before, oak, { email: EMAIL, status: 'active' });
    await before
      .insert(schema.roleAssignments)
      .values({ organisationId: oak, userId: mover, role: ROLE });
    const rules = await addRules(before, oak);
    const copy: Copy = await copyOf(before, oak);

    const adminId = await newLms(after, EMAIL);
    await arrive(after, adminId, copy);
    const written = await copyOf(after, oak);
    for (const table of Object.keys(copy)) {
      expect(written[table], table).toEqual(copy[table]);
    }

    const counts = await countMovedRows(before, oak);
    const end = { adminId, organisationId: oak, role: ROLE, counts };
    expect(await finishMoveIn(after, end)).toEqual({ status: 'finished' });
    expect(await applyAll(after, oak)).toEqual(await applyAll(before, oak));

    const userId = await seedPerson(after, oak, { status: 'active' });
    const had = await after.$count(schema.enrolments, eq(schema.enrolments.userId, userId));
    await joinGroup(after, { organisationId: oak, userId }, rules.group);
    const has = await after.$count(schema.enrolments, eq(schema.enrolments.userId, userId));
    expect(has).toBeGreaterThan(had);
    const off = await after.execute(sql`select tgname from pg_trigger where tgenabled <> 'O'`);
    expect(off.rows).toEqual([]);
  }, 120_000);
});
