import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launchCmi5, seedCmi5Package } from '../../../__tests__/cmi5-seeds.js';
import {
  seedInModules,
  setHidden,
  setModuleHidden,
  setModuleOpening,
  setOpening,
  type InModules,
} from '../../../__tests__/course-item-seeds.js';
import { FILE_ITEM, seedLessonFile } from '../../../__tests__/file-seeds.js';
import { SCORM_ITEM } from '../../../__tests__/module-seeds.js';
import { PAGE_ITEM, seedPage } from '../../../__tests__/page-seeds.js';
import { launchScorm, seedScormPackage } from '../../../__tests__/scorm-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { fileItem, READY, seedCaptions, seedVideo } from '../../../__tests__/video-seeds.js';
import { lessonFileFor } from '../../../lesson-files/index.js';
import { findMyItemPage } from '../../../lesson-pages/mine.js';
import { findMyLessonPicture } from '../../../lesson-pages/pictures.js';
import { captionsFor } from '../../../videos/captions.js';
import { previewFor } from '../../../videos/preview.js';
import { findCmi5Session } from '../../cmi5/session.js';
import { previewItem, previewOutline } from '../../preview/index.js';
import { confirmCompletion } from '../../progress.js';
import { findScormSession } from '../../scorm/session.js';
import { launchItem } from '../launch.js';

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

type Read = () => Promise<unknown>;
/** A course whose first lesson is this one, and what somebody can still get of it. */
type Setup = () => Promise<{ who: InModules; read: Read }>;

const course = (item: Parameters<typeof seedInModules>[2][number]) =>
  seedInModules(t.db, org, [item, {}]);
const at = (who: InModules) => ({ ...who, itemId: who.items[0] });

const READERS: Record<string, Setup> = {
  'its launch': async () => {
    const who = await course({});
    const read = async () => (await launchItem(t.db, at(who))).status === 'launched' || undefined;
    return { who, read };
  },
  'finishing it': async () => {
    const who = await course({});
    const launched = await launchItem(t.db, at(who));
    if (launched.status !== 'launched') {
      throw new Error(launched.status);
    }
    const attemptId = launched.attempt.id;
    const read = async () =>
      (await confirmCompletion(t.db, { ...who, attemptId })).status === 'ok' || undefined;
    return { who, read };
  },
  'its file': async () => {
    const who = await course({ ...FILE_ITEM, fileId: await seedLessonFile(t.db, org) });
    return { who, read: () => lessonFileFor(t.db, at(who)) };
  },
  'its page': async () => {
    const who = await course({ ...PAGE_ITEM, pageId: (await seedPage(t.db, org)).pageId });
    return { who, read: () => findMyItemPage(t.db, at(who)) };
  },
  'a picture in its page': async () => {
    const { pageId, pictureId } = await seedPage(t.db, org);
    const who = await course({ ...PAGE_ITEM, pageId });
    return { who, read: () => findMyLessonPicture(t.db, { ...at(who), pictureId }) };
  },
  'the picture of its video': async () => {
    const who = await course(fileItem((await seedVideo(t.db, org, null, READY)).id));
    return { who, read: () => previewFor(t.db, at(who)) };
  },
  'the captions of its video': async () => {
    const { id: videoId } = await seedVideo(t.db, org, null, READY);
    await seedCaptions(t.db, org, videoId);
    const who = await course(fileItem(videoId));
    return { who, read: () => captionsFor(t.db, { ...who, videoId, language: 'en' }) };
  },
  'an open SCORM session': async () => {
    const who = await course(SCORM_ITEM);
    const { itemId } = at(who);
    await seedScormPackage(t.db, org, who.courseId, { target: { itemId } });
    const { tokenHash } = await launchScorm(t.db, who, { itemId });
    const read = async () =>
      (await findScormSession(t.db, { tokenHash })).status === 'open' || undefined;
    return { who, read };
  },
  'an open cmi5 session': async () => {
    const who = await course({});
    const { itemId } = at(who);
    await seedCmi5Package(t.db, org, who.courseId, { target: { itemId } });
    const { grantId } = await launchCmi5(t.db, who, { itemId });
    const read = async () => {
      const session = await findCmi5Session(t.db, grantId);
      return (session && !session.refusal) || undefined;
    };
    return { who, read };
  },
  'the lesson in a preview': async () => {
    const who = await course({});
    const read = () =>
      t.db.transaction(async (tx) => {
        const found = await previewItem(tx, at(who));
        return found.status === 'found' || undefined;
      });
    return { who, read };
  },
};

describe.each([
  ['a lesson', (who: InModules, hidden: boolean) => setHidden(t.db, who.items[0], hidden)],
  ['its module', (who: InModules, hidden: boolean) => setModuleHidden(t.db, who.module.id, hidden)],
])('hiding %s', (_what, hide) => {
  it.each(Object.entries(READERS))('keeps back %s until it is shown again', async (_, setup) => {
    const { who, read } = await setup();
    expect(await read()).toBeDefined();
    await hide(who, true);
    expect(await read()).toBeUndefined();
    await hide(who, false);
    expect(await read()).toBeDefined();
  });
});

const COMING = { opensAfterDays: 1 };
const CAME = { opensAfterDays: 0 };
const { 'the lesson in a preview': previewed, ...ofLearners } = READERS;

describe.each([
  ['a lesson', (who: InModules, day: typeof COMING) => setOpening(t.db, who.items[0], day)],
  [
    'its module',
    (who: InModules, day: typeof COMING) => setModuleOpening(t.db, who.module.id, day),
  ],
])('a day that is given to %s', (_what, give) => {
  it.each(Object.entries(ofLearners))('keeps back %s until it comes', async (_, setup) => {
    const { who, read } = await setup();
    expect(await read()).toBeDefined();
    await give(who, COMING);
    expect(await read()).toBeUndefined();
    await give(who, CAME);
    expect(await read()).toBeDefined();
  });

  it('keeps nothing back from an author who previews the course', async () => {
    const { who, read } = await previewed();
    await give(who, COMING);
    expect(await read()).toBeDefined();
    const outline = await t.db.transaction((tx) => previewOutline(tx, who));
    expect(outline?.modules[0].items[0].opensAt).toEqual(expect.any(String));
    expect(JSON.stringify(outline)).not.toContain('opensAfter');
  });
});

it('shows an author in the preview what learners see', async () => {
  const secret = `Secret ${randomUUID()}`;
  const who = await seedInModules(t.db, org, [{ title: secret }, { title: 'In sight' }]);
  await setHidden(t.db, who.items[0]);
  const outline = await t.db.transaction((tx) => previewOutline(tx, who));
  expect(JSON.stringify(outline)).toContain('In sight');
  expect(JSON.stringify(outline)).not.toContain(secret);
});
