import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isGone, ORDER_CASES } from '../../__tests__/lesson-order-cases.js';
import { seedOrderCase } from '../../__tests__/lesson-order-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { fileItem, READY, seedCaptions, seedVideo } from '../../__tests__/video-seeds.js';
import { PAGE_ITEM, seedPage } from '../../__tests__/page-seeds.js';
import { captionsFor } from '../captions.js';
import { previewFor } from '../preview.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

type Case = (typeof ORDER_CASES)[number];

/** The course of a case. The lessons it says nothing was done in play a file; the others are read. */
async function filmed(of: Case) {
  const films = new Map<number, string>();
  const states = of.modules.flat();
  const who = await seedOrderCase(t.db, org, of, async (index) => {
    if (of.prerequisite?.includes(index)) {
      return {};
    }
    if (states[index] === 'begun' || states[index] === 'done') {
      return { ...PAGE_ITEM, pageId: (await seedPage(t.db, org, `Page ${index}`)).pageId };
    }
    const { id } = await seedVideo(t.db, org, null, READY);
    await seedCaptions(t.db, org, id);
    films.set(index, id);
    return fileItem(id);
  });
  return { who, films };
}

describe('the video of a lesson in a course whose lessons open in order', () => {
  it.each(ORDER_CASES)('is seen and read only once the lesson opens: $name', async (of) => {
    const { who, films } = await filmed(of);
    for (const [index, videoId] of films) {
      const isOpen = !of.locked.includes(index) && !isGone(of.modules.flat()[index]);
      const preview = await previewFor(t.db, { ...who, itemId: who.lessons[index] });
      const captions = await captionsFor(t.db, { ...who, videoId, language: 'en' });
      expect([index, preview !== undefined, captions !== undefined]).toEqual([
        index,
        isOpen,
        isOpen,
      ]);
    }
  });
});
