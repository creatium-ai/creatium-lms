import { setTimeout as sleep } from 'node:timers/promises';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedPerson, seedUnit, type TestDb } from '../../__tests__/test-db.js';
import { emailSent, takeEmail } from '../../mail-queue/index.js';
import { mailQueue } from '../../schema.js';
import { readFinishedLetter, TEAM_FINISHED } from '../index.js';
import { finishedTeam } from './finished.js';
import { monday } from './managers.js';

const url = process.env.TEST_POSTGRES_URL;
const SERVERS = 4;
const TEAMS = 12;
const ACTIVE = { status: 'active' } as const;

let real: RealPostgres;
let db: TestDb;

/** Many teams of one company, each with its own manager and one person who finished. */
async function teams() {
  const w = await finishedTeam(db);
  const managers = [w.manager];
  while (managers.length < TEAMS) {
    const unit = await seedUnit(db, w.org);
    const [manager, person] = [
      await seedPerson(db, w.org, ACTIVE),
      await seedPerson(db, w.org, ACTIVE),
    ];
    await w.role(manager, 'manager', unit);
    await w.join(person, unit);
    await w.finish(person, 'Safety');
    managers.push(manager);
  }
  return { ...w, managers };
}

/** One API process: looks, then sends until nothing is left. Gives whom it told. */
async function server(look: () => Promise<number>): Promise<string[]> {
  await look();
  const told: string[] = [];
  for (let empty = 0; empty < 3;) {
    const email = await takeEmail(db, { kinds: [TEAM_FINISHED] });
    if (!email) {
      empty += 1;
      await sleep(100);
      continue;
    }
    expect((await readFinishedLetter(db, email))?.total).toBe(1);
    await emailSent(db, email);
    told.push(email.userId);
  }
  return told;
}

describe.skipIf(!url)('who finished, on a real Postgres', { timeout: 120_000 }, () => {
  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'finished_emails');
    db = real.db as unknown as TestDb;
  });
  afterAll(() => real.close());

  it('tells each manager once across four servers, and not again after a restart', async () => {
    const { org, managers, look, settings } = await teams();
    const all = () => Promise.all(Array.from({ length: SERVERS }, () => server(look)));
    expect((await all()).flat().sort()).toEqual([...managers].sort());
    await settings({ lookedAt: monday(1) });
    expect((await all()).flat()).toEqual([]);
    expect(await db.$count(mailQueue, sql`organisation_id = ${org}`)).toBe(TEAMS);
  });
});
