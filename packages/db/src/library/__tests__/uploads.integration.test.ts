import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedLibraryItem } from '../../__tests__/library-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { seedCourseFile, seedVideo } from '../../__tests__/video-seeds.js';
import { listLibraryWithUploads, type LibraryFilter } from '../index.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  org = await seedOrganisation(t.db);
});

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 10, minute));
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;

async function upload(title: string, createdAt = at(0), organisationId = org) {
  const id = await seedCourse(t.db, organisationId, { ...EMPTY, title, createdAt });
  const video = await seedCourseFile(t.db, organisationId, id);
  return { id, videoId: video.id };
}

const list = (filter: Partial<LibraryFilter> = {}) =>
  listLibraryWithUploads(t.db, { organisationId: org, archived: false, limit: 25, ...filter });
type Entry = Awaited<ReturnType<typeof list>>['items'][number];
const titleOf = (entry: Entry) => ('video' in entry ? entry.course.title : entry.title);

describe('the library with the uploaded videos', () => {
  it('has both, newest first, with the total on each page', async () => {
    await seedLibraryItem(t.db, org, { title: 'Page 1', createdAt: at(1) });
    await upload('Film 2', at(2));
    await seedLibraryItem(t.db, org, { title: 'Page 3', createdAt: at(3) });
    await upload('Film 4', at(4));

    const first = await list({ limit: 3 });
    const second = await list({ limit: 3, after: first.next ?? undefined });
    expect(first.items.map(titleOf)).toEqual(['Film 4', 'Page 3', 'Film 2']);
    expect(second.items.map(titleOf)).toEqual(['Page 1']);
    expect([first.total, second.total, second.next]).toEqual([4, 4, null]);
  });

  it('misses and repeats nothing among those added at the same moment', async () => {
    for (const n of [1, 2, 3]) {
      await seedLibraryItem(t.db, org, { title: `Page ${n}`, createdAt: at(1) });
      await upload(`Film ${n}`, at(1));
    }
    const seen: string[] = [];
    let after: LibraryFilter['after'];
    do {
      const page = await list({ limit: 2, after });
      seen.push(...page.items.map(titleOf));
      after = page.next ?? undefined;
    } while (after);
    expect(seen.sort()).toEqual(['Film 1', 'Film 2', 'Film 3', 'Page 1', 'Page 2', 'Page 3']);
  });

  it('gives the course with its file, and searches by its title', async () => {
    const { id, videoId } = await upload('Lifting safely');
    await upload('Fire drill');
    const found = await list({ search: 'LIFTING' });
    expect(found.items).toMatchObject([{ course: { id }, video: { id: videoId } }]);
    expect(found.total).toBe(1);
  });

  it('leaves out other courses, uploads that are not finished and other organizations', async () => {
    await seedCourse(t.db, org, { title: 'A link' });
    const waiting = await seedCourse(t.db, org, { ...EMPTY, title: 'Still uploading' });
    await seedVideo(t.db, org, waiting);
    await upload('Theirs', at(1), await seedOrganisation(t.db));
    expect(await list()).toEqual({ items: [], next: null, total: 0 });
  });
});
