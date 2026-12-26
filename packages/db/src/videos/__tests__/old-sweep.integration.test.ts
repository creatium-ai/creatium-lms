import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { hideItem, seedInModules } from '../../__tests__/course-item-seeds.js';
import { unnamed } from '../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { fileItem, READY, seedVideo } from '../../__tests__/video-seeds.js';
import { rowsOf } from '../../courses/raw.js';
import { videos } from '../../schema.js';
import { claimVideoGarbage } from '../sweep.js';
import { endVideoUpload } from '../uploads.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

/** The sweep of the version before items had files. It still runs while a new version rolls out. */
const oldSweep = async () =>
  (
    await rowsOf<{ id: string }>(
      t.db,
      sql`update videos set state = 'deleting'
          where id in (
            select id from videos
            where ((state in ('uploading', 'completing') and expires_at < now())
               or (state = 'ready' and ready_at < now() - interval '5 minutes'
                 and not exists (select 1 from courses where courses.video_id = videos.id))
               or state = 'deleting')
            order by created_at
            limit 50
            for update skip locked)
          returning id::text as "id"`,
    )
  ).map(({ id }) => id);
const stateOf = async (id: string) =>
  (await t.db.select().from(videos).where(eq(videos.id, id)))[0].state;

it('never gets the file of an item, and still gets one that nothing plays', async () => {
  const played = await seedVideo(t.db, org, null, READY);
  const unused = await seedVideo(t.db, org, null, READY);
  const { items } = await seedInModules(t.db, org, [fileItem(played.id)]);
  expect(await oldSweep()).toEqual([unused.id]);
  expect([await stateOf(played.id), await stateOf(unused.id)]).toEqual(['ready', 'deleting']);

  await hideItem(t.db, items[0]);
  const swept = (await claimVideoGarbage(t.db)).map(({ id }) => id);
  expect(swept).toContain(played.id);
});

it('leaves an upload that was canceled or refused to the sweep', async () => {
  const canceled = await seedVideo(t.db, org, null);
  const refused = await seedVideo(t.db, org, null, { state: 'completing' });
  const by = unnamed(org);
  expect(await endVideoUpload(t.db, by, canceled.id, { cancelled: true })).toBe(true);
  expect(await endVideoUpload(t.db, by, refused.id, { refused: 'codec' })).toBe(true);
  expect(await oldSweep()).toEqual(expect.arrayContaining([canceled.id, refused.id]));
});
