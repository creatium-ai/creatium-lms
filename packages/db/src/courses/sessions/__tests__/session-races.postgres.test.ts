import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { settleSessions } from '../index.js';
import { seedSession } from './world.js';

const url = process.env.TEST_POSTGRES_URL;

describe.runIf(url)('sessions at the same moment', () => {
  let real: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'sessions');
    db = real.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });
  afterAll(async () => {
    await real.close();
  });

  const crowd = async (s: Awaited<ReturnType<typeof seedSession>>, size: number) => {
    const people = [s.first];
    while (people.length < size) {
      people.push(await s.another());
    }
    return people;
  };
  const going = (line: { state: string }[]) => line.filter(({ state }) => state === 'going');

  it('give the last place to one of many', async () => {
    const s = await seedSession(db, org);
    const people = await crowd(s, 6);
    const dateId = await s.date({ places: 1 });
    const said = await Promise.all(people.map((person) => person.choose(dateId)));
    expect(said.filter(({ status }) => status === 'found')).toHaveLength(1);
    expect(await s.line(dateId)).toHaveLength(1);
  });

  it('give each free place once when several people leave', async () => {
    const s = await seedSession(db, org);
    const people = await crowd(s, 8);
    const dateId = await s.date({ places: 3 });
    for (const person of people) {
      await person.choose(dateId, true);
    }
    await Promise.all(people.slice(0, 2).map((person) => person.choose(null)));
    const line = await s.line(dateId);
    expect(going(line).map(({ attemptId }) => attemptId)).toEqual(
      people.slice(2, 5).map(({ attemptId }) => attemptId),
    );
    expect(await people[3].news()).toEqual(['You have a place']);
  });

  it('let two people swap dates without waiting for each other', async () => {
    const s = await seedSession(db, org);
    const [one, other] = await crowd(s, 2);
    const [early, late] = [await s.date(), await s.date({ inHours: 90 })];
    await one.choose(early);
    await other.choose(late);
    const said = await Promise.all([one.choose(late), other.choose(early)]);
    expect(said.map(({ status }) => status)).toEqual(['found', 'found']);
  });

  it('let people who wait for the date of each other move up without blocking', async () => {
    const s = await seedSession(db, org);
    const [one, other, third, fourth] = await crowd(s, 4);
    const [early, late] = [await s.date({ places: 2 }), await s.date({ places: 2, inHours: 90 })];
    await one.choose(early);
    await third.choose(early);
    await other.choose(late);
    await fourth.choose(late);
    await one.choose(late, true);
    await other.choose(early, true);
    await Promise.all([third.choose(null), fourth.choose(null)]);
    await settleSessions(db);
    expect([await s.line(early), await s.line(late)]).toEqual([
      [{ attemptId: other.attemptId, state: 'going' }],
      [{ attemptId: one.attemptId, state: 'going' }],
    ]);
  });

  it('leave one sign-up of a person who chooses two dates at once', async () => {
    const s = await seedSession(db, org);
    const [early, late] = [await s.date(), await s.date({ inHours: 90 })];
    await Promise.all([s.first.choose(early), s.first.choose(late)]);
    expect([...(await s.line(early)), ...(await s.line(late))]).toHaveLength(1);
  });

  it('mark everyone once for two trainers', async () => {
    const s = await seedSession(db, org);
    const people = await crowd(s, 4);
    const dateId = await s.date();
    for (const person of people) {
      await person.choose(dateId);
    }
    await s.begin(dateId);
    const said = await Promise.all([1, 2].map(() => s.mark(dateId, { mark: 'present' })));
    const marked = said.map((one) => (one.status === 'saved' ? one.marked : 0));
    expect(marked[0] + marked[1]).toBe(4);
    expect(said.flatMap((one) => (one.status === 'saved' ? one.events : []))).toHaveLength(8);
  });
});
