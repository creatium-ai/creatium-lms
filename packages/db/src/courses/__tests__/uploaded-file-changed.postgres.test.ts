import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { seedCourseFile, seedVideo } from '../../__tests__/video-seeds.js';
import { courses } from '../../schema.js';
import { attachVideo } from '../../videos/attach.js';
import { updateCourse } from '../authoring.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 40;
const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 300 } as const;
const FILE = { kind: 'video', completionRule: 'watched_share', completionPercent: 90 } as const;
const LINK = {
  kind: 'link',
  contentUrl: 'https://mine.example.org/',
  completionRule: 'on_open',
} as const;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a new file and a link, for one course at once', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'uploaded_file');
    db = pg.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });
  afterAll(() => pg?.close());

  it('never lose the new file without a word', async () => {
    const saves = { updated: 0, changed_meanwhile: 0 };
    for (let round = 0; round < ROUNDS; round += 1) {
      const id = await seedCourse(db, org);
      const opened = await seedCourseFile(db, org, id);
      const next = await seedVideo(db, org, id, { state: 'completing' });
      const was = { content: { ...FILE, videoId: opened.id } };
      const attach = () => attachVideo(db, unnamed(org), next.id, PROBED);
      const save = () => updateCourse(db, unnamed(org), id, { content: LINK }, was);
      const running = round % 2 === 0 ? [attach(), save()] : [save(), attach()];
      const statuses = (await Promise.all(running)).map(({ status }) => status);

      // Whichever was first: the file came after the link, or the link was refused.
      const [course] = await db.select().from(courses).where(eq(courses.id, id));
      expect(course.videoId).toBe(next.id);
      expect(statuses).toContain('attached');
      saves[statuses.includes('updated') ? 'updated' : 'changed_meanwhile'] += 1;
    }
    expect(saves.updated + saves.changed_meanwhile).toBe(ROUNDS);
    expect(saves.changed_meanwhile).toBeGreaterThan(0);
  });
});
