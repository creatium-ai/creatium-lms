import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { type TestDb } from '../../../__tests__/test-db.js';
import { editAnnouncement } from '../index.js';
import { announcementWorld, rights, words } from './world.js';

const url = process.env.TEST_POSTGRES_URL;

describe.skipIf(!url)('two requests at the same moment', () => {
  let real: RealPostgres;
  let db: TestDb;
  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'announcements');
    db = real.db as unknown as TestDb;
  });
  afterAll(() => real.close());

  it('sends one notification for a double click', async () => {
    const { add, sent, all, userId } = await announcementWorld(db);
    const id = crypto.randomUUID();
    const answers = await Promise.all(Array.from({ length: 4 }, () => add({ id, notify: true })));
    expect(answers.map(({ status }) => status)).toEqual(['saved', 'saved', 'saved', 'saved']);
    expect((await sent()).people).toEqual([userId]);
    expect(await all()).toHaveLength(1);
  });

  it('keeps one of two changes and refuses the other', async () => {
    const { add, author, courseId } = await announcementWorld(db);
    const id = crypto.randomUUID();
    await add({ id });
    const by = (text: string) =>
      editAnnouncement(db, author, rights, { ...words, courseId, id, text, was: words });
    const answers = await Promise.all([by('One'), by('Two')]);
    expect(answers.map(({ status }) => status).sort()).toEqual(['changed_meanwhile', 'saved']);
  });
});
