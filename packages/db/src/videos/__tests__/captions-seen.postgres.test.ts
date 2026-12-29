import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { unnamed } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { READY, seedVideo } from '../../__tests__/video-seeds.js';
import { videoCaptions } from '../../schema.js';
import { captionsSavedAt } from '../captions-seen.js';
import { removeCaptions, saveCaptions } from '../captions.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 40;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two authors with one video open, at once', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'captions_seen');
    db = pg.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });
  afterAll(() => pg?.close());

  const save = (videoId: string, vtt: string, seen?: Date | null) =>
    saveCaptions(db, unnamed(org), { videoId, language: 'en', vtt, seen }, 10);
  const words = async (videoId: string) => {
    const rows = await db.select().from(videoCaptions).where(eq(videoCaptions.videoId, videoId));
    return rows.map(({ vtt }) => vtt);
  };

  it('keep the captions of the one who adds them first', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const { id } = await seedVideo(db, org, null, READY);
      const files = ['one', 'other'];
      const results = await Promise.all(files.map((vtt) => save(id, vtt, null)));
      expect([...results].sort()).toEqual(['moved', 'saved']);
      expect(await words(id)).toEqual([files[results.indexOf('saved')]]);
    }
  });

  it('do not both replace and remove what they saw', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const { id: videoId } = await seedVideo(db, org, null, READY);
      await save(videoId, 'before');
      const { en: seen } = await captionsSavedAt(db, videoId);
      const [saved, removed] = await Promise.all([
        save(videoId, 'after', seen),
        removeCaptions(db, unnamed(org), { videoId, language: 'en', seen }),
      ]);
      expect([
        ['saved', 'moved'],
        ['moved', true],
      ]).toContainEqual([saved, removed]);
      expect(await words(videoId)).toEqual(saved === 'saved' ? ['after'] : []);
    }
  });
});
