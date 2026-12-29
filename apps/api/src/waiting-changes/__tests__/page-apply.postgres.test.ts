import { findPage, savePage, schema } from '@open-lms/db';
import {
  openRealPostgres,
  pageDoc,
  partOf,
  type RealPostgres,
  type TestDb,
  whileChanging,
} from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWaitingWorld, type WaitingWorld } from './world.js';

const url = process.env.TEST_POSTGRES_URL;

describe.skipIf(!url)('applying a page proposal on real Postgres', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let world: WaitingWorld;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'waiting_page');
    world = await openWaitingWorld(async () => ({
      db: pg.db as unknown as TestDb,
      close: pg.close,
    }));
  });
  afterAll(() => (world ? world.close() : pg?.close()));

  it('refuses a page proposal when an editor commits new words while Apply waits', async () => {
    const { courseId, page: itemId, pageId, pictureId } = await world.live();
    const assistant = await world.assistantOf();
    const person = await world.personOf();
    const original = await findPage(world.db, world.org, pageId);
    if (!original) {
      throw new Error('Missing original page');
    }
    const { body } = await assistant.call('update_page_lesson', {
      courseId,
      pageId,
      pageRevision: original.revision,
      from: 0,
      nextBlock: null,
      markdown: `Proposed words\n\n![](picture:${pictureId})`,
    });
    const proposal = body.waiting as { id: string } | undefined;
    if (!proposal) {
      throw new Error('No page proposal was saved');
    }
    await world.change(courseId, { published: false });
    const editorDoc = pageDoc('Words from the editor', [pictureId]);
    const response = await whileChanging(
      pg,
      async (tx) => {
        const saved = await savePage(partOf(tx), world.org, original, {
          doc: editorDoc,
          pictureIds: [pictureId],
        });
        expect(saved.status).toBe('saved');
      },
      async () => await person.decide('apply', courseId, proposal.id),
    );

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('conflict');
    expect((await person.waiting(courseId)).map(({ id }) => id)).toEqual([proposal.id]);
    const [item] = await world.db
      .select()
      .from(schema.courseItems)
      .where(eq(schema.courseItems.id, itemId));
    expect(item.pageId).toBe(pageId);
    expect(await findPage(world.db, world.org, pageId)).toMatchObject({
      revision: original.revision + 1,
      doc: editorDoc,
    });
  });
});
