import { setTimeout as sleep } from 'node:timers/promises';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { seedCourse, unnamed } from './course-seeds.js';
import { seedModule } from './module-seeds.js';
import { giveRoleRow, policy, seedActor, seedSignedIn } from './people.js';
import { newPackage } from './scorm-seeds.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { seedOrganisation, type TestDb } from './test-db.js';
import { seedCourseFile, seedFileEnrolment, seedVideo } from './video-seeds.js';
import { saveCoursePicture } from '../courses/cover.js';
import { launchCourse } from '../courses/launch.js';
import { addScormPackage } from '../courses/scorm/packages.js';
import { createEnrolmentRule } from '../enrolment-rules/index.js';
import { createInvites } from '../invites/create.js';
import { createPerson } from '../people/edit.js';
import { peopleAt } from '../people/import-here.js';
import { importPeople } from '../people/import.js';
import { deleteScimPerson } from '../people/scim.js';
import * as schema from '../schema.js';
import { attachVideo } from '../videos/attach.js';
import { grantPlayback } from '../videos/playback.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
// Which of two that wait is let through first is up to Postgres, and only one order ends badly.
const ROUNDS = 6;
const RULES = { people: policy('people'), roles: policy('roles') };
const rounds = Array.from({ length: ROUNDS }, (_, at) => at + 1);
const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 60 } as const;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
const IN_MODULES = { kind: null, contentUrl: null, completionRule: null, hasModules: true };

// Each test holds one lock, lets two changes queue so that each has what the other wants next, and
// then lets go. Were there a cycle, Postgres would stop one of the two.
describe.skipIf(!url)('two changes that want the same locks', { timeout: 60_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'lock_cycles');
    // Both drivers run the same queries; only the seeds' parameter type tells them apart.
    db = pg.db as unknown as TestDb;
  });
  beforeEach(async () => {
    org = await seedOrganisation(db);
    // Its row is there from now on, so whoever asks for this lock first is given it first.
    await pg.pool.query('select enrolment_rules_lock($1)', [org]);
  });
  afterEach(() => void vi.unstubAllEnvs());
  afterAll(() => pg.close());

  async function hold(text: string, id: string): Promise<() => Promise<void>> {
    const client = await pg.pool.connect();
    await client.query('begin');
    await client.query(text, [id]);
    return async () => {
      await client.query('commit');
      client.release();
    };
  }
  const holdRules = () => hold('select enrolment_rules_lock($1)', org);

  /** Once this many statements wait for a lock. A change that needs none is not waited for long. */
  async function untilWaiting(wanted: number): Promise<void> {
    for (let tries = 0; tries < 30; tries += 1) {
      const { rowCount } = await pg.pool.query(`select 1 from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`);
      if ((rowCount ?? 0) >= wanted) {
        return;
      }
      await sleep(20);
    }
  }

  async function uploadForModule() {
    const courseId = await seedCourse(db, org, IN_MODULES);
    const { id: moduleId } = await seedModule(db, { organisationId: org, courseId });
    const video = await seedVideo(db, org, courseId, { state: 'completing', moduleId });
    return { courseId, attach: () => attachVideo(db, unnamed(org), video.id, PROBED) };
  }
  const aPerson = () => ({ email: `${crypto.randomUUID()}@example.test`, displayName: null });

  it.each(rounds)('a video for a module, and a rule for its course (%i)', async () => {
    const { courseId, attach } = await uploadForModule();
    const letGo = await holdRules();
    const attaching = attach();
    await untilWaiting(1);
    const target = { kind: 'organisation' } as const;
    const creating = createEnrolmentRule(db, unnamed(org), { courseId, target });
    await untilWaiting(2);
    await letGo();
    const [attached, created] = await Promise.all([attaching, creating]);
    expect([attached.status, created.status]).toEqual(['attached', 'created']);
  });

  it.each(rounds)('a video for a module, and a person, in a company with limits (%i)', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1000');
    vi.stubEnv('COMPANY_MAX_PEOPLE', '1000');
    const admin = await seedActor(db, org, 'admin');
    const { attach } = await uploadForModule();
    const letGo = await holdRules();
    const attaching = attach();
    await untilWaiting(1);
    const adding = createPerson(db, admin, RULES.people, aPerson());
    await untilWaiting(2);
    await letGo();
    const [attached, added] = await Promise.all([attaching, adding]);
    expect([attached.status, added.ok]).toEqual(['attached', true]);
  });

  it.each(rounds)('a video for a module, a picture of its course, and a person (%i)', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1000');
    vi.stubEnv('COMPANY_MAX_PEOPLE', '1000');
    const admin = await seedActor(db, org, 'admin');
    const { courseId, attach } = await uploadForModule();
    const letGo = await hold('select id from organisations where id = $1 for update', org);
    // Next in line for the company, and then it wants the rules, which the video has by then.
    const adding = createPerson(db, admin, RULES.people, aPerson());
    await untilWaiting(1);
    const picture = { contentType: 'image/png', bytes: Buffer.from('x') } as const;
    const saving = saveCoursePicture(db, unnamed(org), courseId, picture);
    await untilWaiting(2);
    const attaching = attach();
    await untilWaiting(3);
    await letGo();
    const [added, saved, attached] = await Promise.all([adding, saving, attaching]);
    expect([added.ok, saved?.id, attached.status]).toEqual([true, courseId, 'attached']);
  });

  it('a video for a module waits for a course that is busy for long', async () => {
    const { courseId, attach } = await uploadForModule();
    const letGo = await hold('select id from courses where id = $1 for update', courseId);
    const attaching = attach();
    await sleep(6000);
    await letGo();
    expect(await attaching).toMatchObject({ status: 'attached' });
  });

  it.each<[string, (courseId: string) => Promise<unknown>]>([
    ['a package', (courseId) => addScormPackage(db, unnamed(org), newPackage(courseId))],
    [
      'a picture',
      (courseId) =>
        saveCoursePicture(db, unnamed(org), courseId, {
          contentType: 'image/png',
          bytes: Buffer.from('x'),
        }),
    ],
    [
      'a video',
      async (courseId) => {
        const { id } = await seedVideo(db, org, courseId, { state: 'completing' });
        return attachVideo(db, unnamed(org), id, PROBED);
      },
    ],
  ])('%s for a course that a rule gives everyone, and a person', async (_, write) => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1000');
    vi.stubEnv('COMPANY_MAX_PEOPLE', '1000');
    const admin = await seedActor(db, org, 'admin');
    const courseId = await seedCourse(db, org, EMPTY);
    const target = { kind: 'organisation' } as const;
    await createEnrolmentRule(db, unnamed(org), { courseId, target });
    const letGo = await holdRules();
    const adding = createPerson(db, admin, RULES.people, aPerson());
    await untilWaiting(1);
    const writing = write(courseId);
    await untilWaiting(2);
    await letGo();
    const [added, written] = await Promise.all([adding, writing]);
    expect(added.ok).toBe(true);
    expect(written).toBeDefined();
  });

  it.each(rounds)('another invite for someone, and an import that changes them (%i)', async () => {
    const [one, other] = [await seedActor(db, org, 'admin'), await seedActor(db, org, 'admin')];
    const { email } = aPerson();
    const invite = (now: Date) =>
      createInvites(db, one, RULES, {
        invites: [{ email, tokenHash: crypto.randomUUID().replaceAll('-', '').repeat(2) }],
        now,
        expiresAt: new Date(now.getTime() + 3_600_000),
        minGapMs: 0,
      });
    expect(await invite(new Date())).toMatchObject({ ok: true });
    const before = (await peopleAt(db, org, [email])).get(email);
    if (!before) {
      throw new Error('nobody was invited');
    }

    const letGo = await holdRules();
    const inviting = invite(new Date(Date.now() + 60_000));
    await untilWaiting(1);
    const importing = importPeople(db, other, RULES, {
      people: [aPerson()],
      changes: [{ before, displayName: 'Ada' }],
      existing: 0,
    });
    await untilWaiting(2);
    await letGo();
    expect(await Promise.all([inviting, importing])).toMatchObject([{ ok: true }, { ok: true }]);
  });

  it('a directory that takes an admin away, and a person', async () => {
    const admin = await seedActor(db, org, 'admin');
    const [leaver, staying] = [await seedSignedIn(db, org), await seedSignedIn(db, org)];
    await giveRoleRow(db, org, leaver, 'it_admin');
    await giveRoleRow(db, org, staying, 'it_admin');
    const [group] = await db
      .insert(schema.groups)
      .values({ organisationId: org, name: 'Synced' })
      .returning();
    const member = { organisationId: org, groupId: group.id, userId: leaver, source: 'scim' };
    await db.insert(schema.groupMembers).values(member);
    const id = crypto.randomUUID();
    const token = { type: 'scim_token', id, organisationId: org, requestId: null } as const;

    const letGo = await hold('select id from groups where id = $1 for update', group.id);
    const removing = deleteScimPerson(db, token, RULES.people, leaver);
    await untilWaiting(1);
    const adding = createPerson(db, admin, RULES.people, aPerson());
    await untilWaiting(2);
    await letGo();
    await removing;
    expect(await adding).toMatchObject({ ok: true });
  });

  it('two new addresses for one player while its file is replaced leave it at the last', async () => {
    const { userId, courseId } = await seedFileEnrolment(db, org);
    const launched = await launchCourse(db, { organisationId: org, userId, courseId });
    if (launched.status !== 'launched') {
      throw new Error(launched.status);
    }
    const { launchId, attempt } = launched;
    const at = { organisationId: org, userId, attemptId: attempt.id, launchId };
    await seedCourseFile(db, org, courseId);

    // The first one stops before it writes to the attempt.
    const client = await pg.pool.connect();
    const query = client.query.bind(client) as (...asked: unknown[]) => unknown;
    const reached = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    const stopping = async (...asked: unknown[]) => {
      const [first] = asked as [string | { text: string }];
      if (/^\s*update attempts/.test(typeof first === 'string' ? first : first.text)) {
        reached.resolve();
        await gate.promise;
      }
      return query(...asked);
    };
    const slow = drizzle(Object.assign(client, { query: stopping }), { schema });
    const first = grantPlayback(slow, at);
    await reached.promise;

    const second = (async () => {
      const { id } = await seedCourseFile(db, org, courseId);
      return { id, granted: await grantPlayback(db, at) };
    })();
    await Promise.race([second, sleep(500)]);
    gate.resolve();
    await first;
    const { id, granted } = await second;
    Object.assign(client, { query });
    client.release();

    expect(granted).toMatchObject({ status: 'granted', videoId: id });
    const { attempts } = schema;
    const [left] = await db
      .select({ videoId: sql<string>`${attempts.state}->>'videoId'` })
      .from(attempts)
      .where(eq(attempts.id, attempt.id));
    expect(left.videoId).toBe(id);
  });
});
