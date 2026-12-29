import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { seedCourseFile, seedVideo } from '../../__tests__/video-seeds.js';
import { untilWaiting, whileChanging } from '../../__tests__/while-changing.js';
import { courses, videos } from '../../schema.js';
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

  /** A course that plays a file, with a new one being completed and a link typed over the old. */
  async function both() {
    const id = await seedCourse(db, org);
    const opened = await seedCourseFile(db, org, id);
    const next = await seedVideo(db, org, id, { state: 'completing' });
    const was = { content: { ...FILE, videoId: opened.id } };
    const attach = async () => (await attachVideo(db, unnamed(org), next.id, PROBED)).status;
    const save = async () =>
      (await updateCourse(db, unnamed(org), id, { content: LINK }, was)).status;
    const left = async () => {
      const [course] = await db.select().from(courses).where(eq(courses.id, id));
      const [video] = await db.select().from(videos).where(eq(videos.id, next.id));
      const { videoId, contentUrl } = course;
      return { videoId, contentUrl, upload: video.state };
    };
    return { id, next, attach, save, left };
  }
  type Both = Awaited<ReturnType<typeof both>>;

  /** One has its way, and whoever sent the other hears that it did not. Never both. */
  const FILE_FIRST = { attached: 'attached', saved: 'changed_meanwhile' };
  const LINK_FIRST = { attached: 'not_completing', saved: 'updated' };
  const fileStays = ({ next }: Both) => ({ videoId: next.id, contentUrl: null, upload: 'ready' });
  const LINK_STAYS = { videoId: null, contentUrl: LINK.contentUrl, upload: 'deleting' };

  it('keep one of them and refuse the other, whichever comes first', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const one = await both();
      const [attached, saved] = await Promise.all([one.attach(), one.save()]);
      const isFile = attached === 'attached';
      expect({ attached, saved }).toEqual(isFile ? FILE_FIRST : LINK_FIRST);
      expect(await one.left()).toEqual(isFile ? fileStays(one) : LINK_STAYS);
    }
  });

  /** Both wait for the course before either gets it, and the first has waited longer. */
  async function inOrder<T>(id: string, first: () => Promise<T>, second: () => Promise<T>) {
    const later: Promise<T>[] = [];
    const hold = (other: TestDb) =>
      other.select().from(courses).where(eq(courses.id, id)).for('update');
    const early = await whileChanging(pg, hold, first, async () => {
      later.push(second());
      await untilWaiting(pg, 2);
    });
    return [early, await later[0]];
  }

  it('keep the file when it is first, and refuse the link', async () => {
    const one = await both();
    const [attached, saved] = await inOrder<string>(one.id, one.attach, one.save);
    expect({ attached, saved }).toEqual(FILE_FIRST);
    expect(await one.left()).toEqual(fileStays(one));
  });

  it('keep the link when it is first, and end the upload', async () => {
    const one = await both();
    const [saved, attached] = await inOrder<string>(one.id, one.save, one.attach);
    expect({ attached, saved }).toEqual(LINK_FIRST);
    expect(await one.left()).toEqual(LINK_STAYS);
  });
});
