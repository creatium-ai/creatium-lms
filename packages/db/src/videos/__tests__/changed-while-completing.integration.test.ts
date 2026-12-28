import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCmi5Package } from '../../__tests__/cmi5-seeds.js';
import {
  COACH_CONTENT,
  LINK_CONTENT,
  ROLEPLAY_CONTENT,
  seedCourse,
  seedEnrolment,
  VIDEO_CONTENT,
} from '../../__tests__/course-seeds.js';
import { seedLtiTool } from '../../__tests__/lti-seeds.js';
import { seedScormPackage } from '../../__tests__/scorm-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { seedCourseFile, seedVideo } from '../../__tests__/video-seeds.js';
import { type AuditActor } from '../../audit.js';
import { updateCourse } from '../../courses/authoring.js';
import { type CourseChanges } from '../../courses/changed-meanwhile.js';
import { launchCourse } from '../../courses/launch.js';
import * as schema from '../../schema.js';
import { attachVideo } from '../attach.js';
import { claimVideoGarbage } from '../sweep.js';

const { courses, videos } = schema;

const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 60 } as const;
const NEW_LINK = { ...LINK_CONTENT, contentUrl: 'https://example.test/new' };
const SHARE = { kind: 'video', completionRule: 'watched_share', completionPercent: 50 } as const;

let t: OpenTestDb;
let org: string;
let actor: AuditActor;
let courseId: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  actor = { id: await seedPerson(t.db, org), organisationId: org, requestId: 'req-w' };
});
beforeEach(async () => {
  courseId = await seedCourse(t.db, org, { ...LINK_CONTENT, published: false });
});
afterAll(() => t.close());

const uploadTo = async (id = courseId, state: 'uploading' | 'completing' = 'completing') =>
  (await seedVideo(t.db, org, id, { state })).id;
const attach = async (videoId: string) => (await attachVideo(t.db, actor, videoId, PROBED)).status;
const save = async (changes: CourseChanges, was = {}) =>
  (await updateCourse(t.db, actor, courseId, changes, was)).status;
const course = async () => (await t.db.select().from(courses).where(eq(courses.id, courseId)))[0];
const stateOf = async (id: string) =>
  (await t.db.select().from(videos).where(eq(videos.id, id)))[0].state;

describe('an upload whose course was given something else to open', () => {
  const lti = async () => ({
    ...{ kind: 'lti', contentUrl: '', completionRule: 'tool_reports' },
    ltiToolId: (await seedLtiTool(t.db, org)).id,
  });

  it.each([
    ['another link', () => save({ content: NEW_LINK })],
    ['a video at an address', () => save({ content: VIDEO_CONTENT })],
    ['a tool', async () => save({ content: (await lti()) as CourseChanges['content'] })],
    ['a SCORM package', () => seedScormPackage(t.db, org, courseId)],
    ['a cmi5 package', () => seedCmi5Package(t.db, org, courseId)],
  ])('does not take the place of %s', async (_what, change) => {
    const [checked, sending] = [await uploadTo(), await uploadTo(courseId, 'uploading')];
    await change();
    const before = await course();
    expect(await attach(checked)).toBe('not_completing');
    expect(await course()).toEqual(before);
    expect([await stateOf(checked), await stateOf(sending)]).toEqual(['deleting', 'deleting']);
  });

  // The same kind, and no address of its own: only which tool it is tells them apart.
  it('does not take the place of another tool put in place of a tool', async () => {
    const [first, second] = [await lti(), await lti()];
    await save({ content: first as CourseChanges['content'] });
    const video = await uploadTo();
    expect(await save({ content: second as CourseChanges['content'] })).toBe('updated');
    expect(await attach(video)).toBe('not_completing');
    expect(await course()).toMatchObject({ kind: 'lti', ltiToolId: second.ltiToolId });
  });

  // Both on one server: only the id it knows them by tells them apart.
  it.each([
    ['coach', COACH_CONTENT],
    ['roleplay', ROLEPLAY_CONTENT],
  ])('does not take the place of another %s put in place of one', async (_kind, first) => {
    const second = { ...first, launchTargetId: 'another-7' };
    await save({ content: first });
    const video = await uploadTo();
    expect(await save({ content: second })).toBe('updated');
    expect(await attach(video)).toBe('not_completing');
    expect(await course()).toMatchObject(second);
  });

  it('does not take the place of a newer version of the package', async () => {
    await seedScormPackage(t.db, org, courseId);
    const video = await uploadTo();
    await seedScormPackage(t.db, org, courseId);
    expect(await attach(video)).toBe('not_completing');
    expect((await course()).kind).toBe('scorm');
  });

  it('does not take the place of a link that was put in place of an earlier file', async () => {
    await seedCourseFile(t.db, org, courseId);
    const video = await uploadTo();
    expect(await save({ content: NEW_LINK })).toBe('updated');
    expect(await attach(video)).toBe('not_completing');
    expect(await course()).toMatchObject({ contentUrl: NEW_LINK.contentUrl, videoId: null });
  });

  it('does not come back with what the course opened before', async () => {
    const video = await uploadTo();
    await save({ content: NEW_LINK });
    await save({ content: LINK_CONTENT });
    expect(await attach(video)).toBe('not_completing');
  });

  it('is left to the sweep, once the time to complete it is over', async () => {
    const video = await uploadTo();
    await save({ content: NEW_LINK });
    const swept = async () => (await claimVideoGarbage(t.db)).map(({ id }) => id);
    expect(await swept()).not.toContain(video);
    await t.db
      .update(videos)
      .set({ expiresAt: sql`${videos.expiresAt} - interval '10 minutes'` })
      .where(eq(videos.id, video));
    expect(await swept()).toContain(video);
  });

  it('leaves the uploads of other courses alone', async () => {
    const other = await uploadTo(await seedCourse(t.db, org, { published: false }));
    await save({ content: NEW_LINK });
    expect(await stateOf(other)).toBe('completing');
  });
});

describe('an upload whose course opens what it did', () => {
  it.each<[string, CourseChanges]>([
    ['the same link again, from an older form', { title: 'New', content: LINK_CONTENT }],
    [
      'the same link, done another way',
      { content: { ...LINK_CONTENT, completionRule: 'on_open' } },
    ],
    ['another name and picture', { title: 'New', thumbnailUrl: 'https://example.test/a.png' }],
  ])('goes in after a save of %s', async (_what, changes) => {
    const video = await uploadTo();
    expect(await save(changes)).toBe('updated');
    expect(await attach(video)).toBe('attached');
    expect((await course()).videoId).toBe(video);
  });

  it('goes in after a save of an address that is only written out in full', async () => {
    const at = (contentUrl: string) => ({ ...LINK_CONTENT, contentUrl });
    await t.db.update(courses).set(at('https://example.test')).where(eq(courses.id, courseId));
    const video = await uploadTo();
    expect(await save({ content: at('https://example.test/') })).toBe('updated');
    expect(await attach(video)).toBe('attached');
  });

  it('goes in after another length or share of the video at the same address', async () => {
    await t.db.update(courses).set(VIDEO_CONTENT).where(eq(courses.id, courseId));
    const video = await uploadTo();
    const content = { ...VIDEO_CONTENT, completionPercent: 50, durationSeconds: 700 };
    expect(await save({ content })).toBe('updated');
    expect(await attach(video)).toBe('attached');
    expect((await course()).completionPercent).toBe(50);
  });

  it('goes in after another share of the file it replaces', async () => {
    await seedCourseFile(t.db, org, courseId);
    const video = await uploadTo();
    expect(await save({ content: SHARE })).toBe('updated');
    expect(await attach(video)).toBe('attached');
  });

  it('goes in after a change that was refused', async () => {
    const video = await uploadTo();
    const was = { content: { ...LINK_CONTENT, contentUrl: 'https://example.test/older' } };
    expect(await save({ content: NEW_LINK }, was)).toBe('changed_meanwhile');
    expect(await stateOf(video)).toBe('completing');

    const enrolment = await seedEnrolment(t.db, org, VIDEO_CONTENT);
    await launchCourse(t.db, enrolment);
    const started = await uploadTo(enrolment.courseId);
    const { status } = await updateCourse(t.db, actor, enrolment.courseId, { content: NEW_LINK });
    expect(status).toBe('kind_in_use');
    expect(await attach(started)).toBe('attached');
  });
});

// The upload page says so: the last to finish becomes the course video.
it('of two uploads the last to finish stays, whichever was started first', async () => {
  const [first, second] = [await uploadTo(), await uploadTo()];
  expect([await attach(second), await attach(first)]).toEqual(['attached', 'attached']);
  expect((await course()).videoId).toBe(first);
});
