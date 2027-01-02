import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { auditEvents, courses, enrolments, organisations, users } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { joinByCode } from '../catalog-join.js';
import { readCatalogSetting, renewJoinCode, saveCatalogSetting } from '../catalog-settings.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 15;
const LISTED = { until: null, listed: true };
const moved = 'changed_meanwhile';

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('the code of a course, on real Postgres', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: Database;
  let organisationId: string;
  let courseId: string;
  let admin: string;

  async function newPerson(): Promise<string> {
    const id = crypto.randomUUID();
    const email = `${id}@example.test`;
    await db
      .insert(users)
      .values({ id, organisationId, email, displayName: 'Someone', status: 'active' });
    return id;
  }
  const actor = () => ({ organisationId, id: admin, requestId: null });
  const code = async () => (await readCatalogSetting(db, { courseId, organisationId }))?.code?.text;
  const join = (id: string, typed: string) =>
    joinByCode(db, { organisationId, id, requestId: null }, { code: typed });
  const turnOn = () =>
    saveCatalogSetting(db, actor(), { courseId, enabled: false, was: false, code: LISTED });

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'join_code');
    db = pg.db as unknown as Database;
  });
  afterAll(() => pg.close());
  beforeEach(async () => {
    [{ id: organisationId }] = await db
      .insert(organisations)
      .values({ name: 'join code' })
      .returning();
    admin = await newPerson();
    [{ id: courseId }] = await db
      .insert(courses)
      .values({
        organisationId,
        title: 'Course',
        published: true,
        kind: 'link',
        contentUrl: 'https://example.test/page',
        completionRule: 'on_confirm',
      })
      .returning();
  });

  it('enrolls once for presses at the same moment', async () => {
    await turnOn();
    const typed = (await code()) ?? '';
    for (let round = 0; round < ROUNDS; round += 1) {
      const person = await newPerson();
      const answers = await Promise.all([1, 2, 3, 4].map(() => join(person, typed)));
      expect(answers.map((answer) => answer?.status).sort()).toEqual([
        'already_enrolled',
        'already_enrolled',
        'already_enrolled',
        'joined',
      ]);
      const rows = await db.select().from(enrolments).where(eq(enrolments.userId, person));
      const noted = await db.select().from(auditEvents).where(eq(auditEvents.targetId, person));
      expect([rows.length, noted.length]).toEqual([1, 1]);
    }
  });

  it('makes one new code for two who ask at once, and the old one is over for both', async () => {
    await turnOn();
    for (let round = 0; round < ROUNDS; round += 1) {
      const was = (await code()) ?? '';
      const person = await newPerson();
      const [one, other, joined] = await Promise.all([
        renewJoinCode(db, actor(), { courseId, was }),
        renewJoinCode(db, actor(), { courseId, was }),
        join(person, was),
      ]);
      expect([one, other].filter((answer) => answer === moved)).toHaveLength(1);
      const rows = await db.select().from(enrolments).where(eq(enrolments.userId, person));
      expect(rows).toHaveLength(joined ? 1 : 0);
      expect(await join(await newPerson(), was)).toBeNull();
    }
  });

  it('makes one code for two who turn it on at once', async () => {
    const [one, other] = await Promise.all([turnOn(), turnOn()]);
    expect(one).toEqual(other);
    expect(one).toMatchObject({ code: { text: await code() } });
  });
});
