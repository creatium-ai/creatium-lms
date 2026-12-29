import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LINK_CONTENT, seedCourse, seedEnrolment } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { seedVideo } from '../../__tests__/video-seeds.js';
import { type AuditActor } from '../../audit.js';
import { setPublished } from '../../courses/authoring.js';
import { launchCourse } from '../../courses/launch.js';
import { auditEvents, courses, videos } from '../../schema.js';
import { attachVideo } from '../attach.js';
import { claimVideoGarbage } from '../sweep.js';
import { claimCompletion, reopenUpload } from '../uploads.js';

const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 60 } as const;

let t: OpenTestDb;
let org: string;
let actor: AuditActor;
let courseId: string;
let videoId: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  actor = { id: await seedPerson(t.db, org), organisationId: org, requestId: 'req-s' };
});
beforeEach(async () => {
  courseId = await seedCourse(t.db, org, { ...LINK_CONTENT, published: false });
  videoId = (await seedVideo(t.db, org, courseId, { state: 'completing' })).id;
});
afterAll(() => t.close());

const attach = async (seen?: { wasPublished?: boolean }) =>
  (await attachVideo(t.db, actor, videoId, PROBED, seen)).status;
const publish = (published = true) => setPublished(t.db, actor, courseId, published);
const course = async () => (await t.db.select().from(courses).where(eq(courses.id, courseId)))[0];
const video = async () => (await t.db.select().from(videos).where(eq(videos.id, videoId)))[0];
const said = async () => {
  const rows = await t.db.select().from(auditEvents).where(eq(auditEvents.targetId, courseId));
  return rows.map(({ action }) => action);
};

describe('a video for a course that was a draft on the page, and is published by now', () => {
  beforeEach(() => publish());

  it('is not put in, and nothing is changed or written down', async () => {
    const before = await course();
    expect(await attach({ wasPublished: false })).toBe('published_meanwhile');
    expect(await course()).toEqual(before);
    expect(await said()).not.toContain('course.video_attached');
    expect((await video()).state).toBe('completing');
  });

  it('is kept for a day, so it goes in at the second press', async () => {
    await attach({ wasPublished: false });
    await reopenUpload(t.db, videoId);
    await t.db
      .update(videos)
      .set({ expiresAt: sql`${videos.expiresAt} - interval '23 hours'` })
      .where(eq(videos.id, videoId));
    expect((await claimVideoGarbage(t.db)).map(({ id }) => id)).not.toContain(videoId);

    expect(await claimCompletion(t.db, org, videoId)).toMatchObject({ id: videoId });
    expect(await attach({ wasPublished: true })).toBe('attached');
    expect(await course()).toMatchObject({ published: true, videoId });
  });

  it('goes in when the caller does not say what it saw', async () => {
    expect(await attach()).toBe('attached');
  });
});

describe('a video goes in without a question', () => {
  it('when the course still is a draft', async () => {
    expect(await attach({ wasPublished: false })).toBe('attached');
  });

  it('when it was published and is a draft again', async () => {
    await publish();
    await publish(false);
    expect(await attach({ wasPublished: false })).toBe('attached');
  });

  it('when it was published on the page, and is a draft by now', async () => {
    expect(await attach({ wasPublished: true })).toBe('attached');
  });
});

it('says first what no second press can change', async () => {
  const enrolment = await seedEnrolment(t.db, org, LINK_CONTENT);
  await launchCourse(t.db, enrolment);
  const { id } = await seedVideo(t.db, org, enrolment.courseId, { state: 'completing' });
  const { status } = await attachVideo(t.db, actor, id, PROBED, { wasPublished: false });
  expect(status).toBe('kind_in_use');
});
