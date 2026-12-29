import { eq, isNull } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { anyone, tokenFor } from '../../__tests__/every-table-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { CompanyClosedError } from '../../company-access.js';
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
  // So that a test that fails halfway leaves nothing closed for the next one.
  afterEach(async () => {
    const { companyMoves, organisations } = schema;
    await db
      .update(companyMoves)
      .set({ canceledAt: new Date() })
      .where(isNull(companyMoves.canceledAt));
    await db.update(organisations).set({ closedAt: null });
  });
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

  describe('while a file of assignments that began before is being saved', () => {
    /** Asks for the pause once the file is held against the company, and looks at it in between. */
    async function pausedDuring(
      by: typeof admin,
      look: (pause: () => void, answers: readonly string[]) => Promise<void>,
    ) {
      const { organisationId } = admin;
      const key = (await connect(await makeCode())) as string;
      const courseId = await seedCourse(db, organisationId);
      const userId = await seedPerson(db, organisationId, { status: 'active' });
      const answers: string[] = [];
      const asked: Promise<unknown>[] = [];
      const pause = () => {
        const answer = pauseForMove(db, { keyHash: key, pauseHours: 12 }, FROM);
        asked.push(answer.then((one) => answers.push(one)));
      };
      try {
        const saved = await assignByFile(db, by, anyone, async () => {
          await look(pause, answers);
          return [{ userId, courseId, dueAt: null, endsAt: null, endIsNew: false }];
        });
        expect(saved).toEqual({ status: 'assigned' });
        await Promise.all(asked);
        const { enrolments } = schema;
        expect(await db.$count(enrolments, eq(enrolments.userId, userId))).toBe(1);
        expect(await closedAt()).not.toBeNull();
        // From here on nothing is saved that the copy would miss.
        const later = assignByFile(db, by, anyone, () => Promise.resolve([]));
        await expect(later).rejects.toThrow(CompanyClosedError);
        return answers;
      } finally {
        await Promise.allSettled(asked);
        await cancelMoveByKey(db, key, 'new-lms');
      }
    }
    const aMoment = () => new Promise((resolve) => setTimeout(resolve, 500));

    it('closes the company at once, and says that it is paused when the file is there', async () => {
      // Another admin than the one who made the code: the pause does not wait for their row.
      const id = await seedPerson(db, admin.organisationId, { status: 'active' });
      const answers = await pausedDuring({ ...admin, id }, async (pause, soFar) => {
        pause();
        await vi.waitFor(async () => expect(await closedAt()).not.toBeNull(), { timeout: 10_000 });
        // Asked again after a lost answer, when the company is closed already.
        pause();
        await aMoment();
        expect(soFar).toEqual([]);
      });
      expect(answers).toEqual(['paused', 'paused']);
    });

    it('waits just as well when the admin who made the code saves the file', async () => {
      const answers = await pausedDuring(admin, async (pause, soFar) => {
        pause();
        await aMoment();
        expect(soFar).toEqual([]);
      });
      expect(answers).toEqual(['paused']);
    });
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
