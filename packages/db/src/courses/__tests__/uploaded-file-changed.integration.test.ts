import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  COACH_CONTENT,
  LINK_CONTENT,
  seedCourse,
  unnamed,
  VIDEO_CONTENT,
} from '../../__tests__/course-seeds.js';
import { seedLtiTool } from '../../__tests__/lti-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { seedCourseFile, seedVideo } from '../../__tests__/video-seeds.js';
import { courses } from '../../schema.js';
import { attachVideo } from '../../videos/attach.js';
import { updateCourse, type CourseChanges } from '../authoring.js';
import { type CourseSeen } from '../changed-meanwhile.js';

const FILE = { kind: 'video', completionRule: 'watched_share', completionPercent: 90 } as const;
const LINK = {
  kind: 'link',
  contentUrl: 'https://mine.example.org/',
  completionRule: 'on_open',
} as const;
const PERCENT = { ...FILE, completionPercent: 95 };
const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 300 } as const;
const REFUSED = { status: 'changed_meanwhile', fields: ['content'] };

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

/** A course that plays an uploaded file. */
async function withFile() {
  const id = await seedCourse(t.db, org);
  const { id: videoId } = await seedCourseFile(t.db, org, id);
  return { id, opened: { content: { ...FILE, videoId } } };
}
const save = (id: string, content: CourseChanges['content'], was: CourseSeen) =>
  updateCourse(t.db, unnamed(org), id, { content }, was);
const stored = async (id: string) =>
  (await t.db.select().from(courses).where(eq(courses.id, id)))[0];

describe.each([
  ['a link', LINK],
  ['another share to watch', PERCENT],
])('%s, saved for a course with an uploaded file', (_, mine) => {
  it('is refused when someone else replaced the file, though its rule is the same', async () => {
    const { id, opened } = await withFile();
    const theirs = await seedCourseFile(t.db, org, id);
    expect(await save(id, mine, opened)).toEqual(REFUSED);
    expect(await stored(id)).toMatchObject({ ...FILE, videoId: theirs.id });
  });

  it('is saved while it is the same file, and again after an answer that was lost', async () => {
    const { id, opened } = await withFile();
    expect(await save(id, mine, opened)).toMatchObject({ status: 'updated', course: mine });
    expect(await save(id, mine, opened)).toMatchObject({ status: 'updated', course: mine });
  });

  it('is saved while another file is still being processed', async () => {
    const { id, opened } = await withFile();
    await seedVideo(t.db, org, id, { state: 'completing' });
    expect(await save(id, mine, opened)).toMatchObject({ status: 'updated', course: mine });
  });

  it('is refused once that other file is in', async () => {
    const { id, opened } = await withFile();
    const next = await seedVideo(t.db, org, id, { state: 'completing' });
    await attachVideo(t.db, unnamed(org), next.id, PROBED);
    expect(await save(id, mine, opened)).toEqual(REFUSED);
    expect(await stored(id)).toMatchObject({ videoId: next.id });
  });

  it('is saved for any file when the caller does not say which it saw', async () => {
    const { id } = await withFile();
    await seedCourseFile(t.db, org, id);
    expect(await save(id, mine, { content: FILE })).toMatchObject({ status: 'updated' });
  });
});

it('a new share to watch is not taken as saved when the same one is on another file', async () => {
  const { id, opened } = await withFile();
  await seedCourseFile(t.db, org, id);
  await t.db.update(courses).set({ completionPercent: 95 }).where(eq(courses.id, id));
  expect(await save(id, PERCENT, opened)).toEqual(REFUSED);
});

describe('a link, saved for a course that opens something of another kind by now', () => {
  const PACKAGE = { contentUrl: null, completionRule: 'content_reports' } as const;
  const EMPTY = { kind: null, contentUrl: null, completionRule: null } as const;

  const tool = async () => ({
    kind: 'lti' as const,
    contentUrl: LINK_CONTENT.contentUrl,
    completionRule: 'tool_reports' as const,
    ltiToolId: (await seedLtiTool(t.db, org)).id,
  });

  it.each([
    ['a SCORM package', () => ({ ...PACKAGE, kind: 'scorm' as const })],
    ['a cmi5 package', () => ({ ...PACKAGE, kind: 'cmi5' as const })],
    ['an outside tool', tool],
    ['a coach', () => COACH_CONTENT],
    ['a video at an address', () => VIDEO_CONTENT],
  ])('is refused: %s', async (_, content) => {
    const now = await content();
    const id = await seedCourse(t.db, org, now);
    const was = LINK_CONTENT;
    expect(await save(id, LINK, { content: was })).toEqual(REFUSED);
    expect(await save(id, LINK, { content: null })).toEqual(REFUSED);
    expect(await save(id, LINK, { content: { ...FILE, videoId: id } })).toEqual(REFUSED);
    expect(await stored(id)).toMatchObject(now);
  });

  it('is refused: an uploaded file where there was nothing', async () => {
    const id = await seedCourse(t.db, org, { ...EMPTY, published: false });
    const { id: videoId } = await seedCourseFile(t.db, org, id);
    expect(await save(id, LINK, { content: null })).toEqual(REFUSED);
    expect(await stored(id)).toMatchObject({ videoId });
  });
});
