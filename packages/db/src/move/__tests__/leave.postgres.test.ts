import { eq, isNotNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { anyone, tokenFor } from '../../__tests__/every-table-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { requireOpenCompany } from '../../company-access.js';
import { assignByFile } from '../../courses/assign-by-file.js';
import { makeMoveCode, readMoveOut } from '../leave.js';
import { cancelMoveByKey, connectMove, finishMoveOut, pauseForMove } from '../new-server.js';

const url = process.env.TEST_POSTGRES_URL;
const FROM = { requestId: 'new-lms', policy: anyone };

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a move asked for twice at the same moment, on real Postgres', () => {
  let real: RealPostgres;
  let db: TestDb;
  let admin: { id: string; organisationId: string; requestId: string };
  let serial = 0;

  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'move_out');
    db = real.db as unknown as TestDb;
    const organisationId = await seedOrganisation(db);
    const id = await seedPerson(db, organisationId, { status: 'active' });
    admin = { id, organisationId, requestId: 'admin' };
  }, 60_000);
  afterAll(() => real?.close());

  const secret = () => tokenFor(`secret ${++serial}`).tokenHash;
  const makeCode = async () => {
    const codeHash = secret();
    await makeMoveCode(db, admin, anyone, { codeHash, lifetimeMinutes: 60 });
    return codeHash;
  };
  const connect = async (codeHash: string) => {
    const keyHash = secret();
    return (await connectMove(db, { codeHash, keyHash }, FROM)) && keyHash;
  };
  const closedAt = async () => {
    const { organisations } = schema;
    const mine = eq(organisations.id, admin.organisationId);
    return (await db.select().from(organisations).where(mine))[0].closedAt;
  };

  it('gives one key for one code', async () => {
    const code = await makeCode();
    const keys = await Promise.all(Array.from({ length: 8 }, () => connect(code)));
    expect(keys.filter((key) => key)).toHaveLength(1);
  });

  it('keeps one code when two are made', async () => {
    const codes = await Promise.all([makeCode(), makeCode(), makeCode()]);
    const keys = await Promise.all(codes.map(connect));
    expect(keys.filter((key) => key)).toHaveLength(1);
  });

  it('pauses once, and tells every request so, when several ask at once', async () => {
    for (let i = 0; i < 20; i += 1) {
      const key = (await connect(await makeCode())) as string;
      const pause = () => pauseForMove(db, { keyHash: key, pauseHours: 12 }, FROM);
      expect(await Promise.all([pause(), pause(), pause()])).toEqual([
        'paused',
        'paused',
        'paused',
      ]);
      await cancelMoveByKey(db, key, 'new-lms');
      expect(await closedAt()).toBeNull();
    }
    const { auditEvents } = schema;
    const told = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.organisationId, admin.organisationId));
    expect(told.filter(({ action }) => action === 'organisation.move_paused')).toHaveLength(20);
  });

  it('is either finished or canceled when both are asked at once, and never half of each', async () => {
    const mine = eq(schema.organisations.id, admin.organisationId);
    for (let i = 0; i < 20; i += 1) {
      const key = (await connect(await makeCode())) as string;
      await pauseForMove(db, { keyHash: key, pauseHours: 12 }, FROM);
      const [finished, canceled] = await Promise.all([
        finishMoveOut(db, { keyHash: key, pauseHours: 12 }, FROM),
        cancelMoveByKey(db, key, 'new-lms'),
      ]);
      expect(canceled).toBe(finished === 'finished' ? 'finished' : 'canceled');
      expect((await closedAt()) !== null).toBe(finished === 'finished');
      // As the operator would, for the next round.
      await db.update(schema.companyMoves).set({ canceledAt: new Date() });
      await db.update(schema.organisations).set({ closedAt: null }).where(mine);
    }
  });

  it('says that it is paused only once a file of assignments that began before is saved', async () => {
    const { enrolments, organisations } = schema;
    const { organisationId } = admin;
    const key = (await connect(await makeCode())) as string;
    const pause = () => pauseForMove(db, { keyHash: key, pauseHours: 12 }, FROM);
    const courseId = await seedCourse(db, organisationId);
    const userId = await seedPerson(db, organisationId, { status: 'active' });
    // Another admin than the one who made the code, whose own row the pause waits for anyway.
    const id = await seedPerson(db, organisationId, { status: 'active' });
    const other = { ...admin, id };
    const answers: string[] = [];
    let asked: Promise<unknown>[] = [];

    const saved = await assignByFile(db, other, anyone, async () => {
      asked = [pause().then((answer) => answers.push(answer))];
      await vi.waitFor(async () => expect(await closedAt()).not.toBeNull());
      // Asked again after a lost answer, when the company is closed already.
      asked.push(pause().then((answer) => answers.push(answer)));
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(answers).toEqual([]);
      return [{ userId, courseId, dueAt: null, endsAt: null, endIsNew: false }];
    });

    expect(saved).toEqual({ status: 'assigned' });
    await Promise.all(asked);
    expect(answers).toEqual(['paused', 'paused']);
    expect(await db.$count(enrolments, eq(enrolments.userId, userId))).toBe(1);
    await expect(requireOpenCompany(db, organisationId)).rejects.toThrow();
    await expect(assignByFile(db, other, anyone, () => Promise.resolve([]))).rejects.toThrow();
    await cancelMoveByKey(db, key, 'new-lms');
    expect(await db.$count(organisations, isNotNull(organisations.closedAt))).toBe(0);
  });

  it('never leaves the company closed when a pause and a cancel meet', async () => {
    for (let i = 0; i < 10; i += 1) {
      const key = (await connect(await makeCode())) as string;
      await Promise.all([
        pauseForMove(db, { keyHash: key, pauseHours: 12 }, FROM),
        cancelMoveByKey(db, key, 'new-lms'),
      ]);
      expect(await closedAt()).toBeNull();
      expect(await readMoveOut(db, admin.organisationId)).toBeUndefined();
    }
  });
});
