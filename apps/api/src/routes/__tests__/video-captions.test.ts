import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CAPTIONS_MAX_BYTES,
  CAPTIONS_MEDIA_TYPE,
  CaptionLanguage,
  LaunchResponse,
  MAX_CAPTION_LANGUAGES,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  deactivate,
  seedCaptions,
  seedCourse,
  seedCourseFile,
  VIDEO_CONTENT,
} from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';

const { auditEvents, courses } = schema;
const VTT = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHello\n';
const SRT = Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nHello\n');

let w: World;
let admin: Actor;
let courseId: string;
let videoId: string;

const at = (language = 'en', video = videoId) => `/videos/${video}/captions/${language}`;
const put = (bytes: Buffer, path = at(), who = admin) =>
  who.upload(path, bytes, CAPTIONS_MEDIA_TYPE);
const answered = ({ status, body }: { status: number; body: unknown }) => [
  status,
  (body as { error?: { code: string } }).error?.code,
];

async function publishedVideo(organisationId = w.org) {
  const course = await seedCourse(w.db, organisationId, { ...VIDEO_CONTENT, published: false });
  const video = await seedCourseFile(w.db, organisationId, course);
  await w.db.update(courses).set({ published: true }).where(eq(courses.id, course));
  return { courseId: course, videoId: video.id };
}

async function learnerOfIt(): Promise<Actor> {
  const learner = await w.actor(['learner']);
  await admin.call('put', `/courses/${courseId}/enrolments/${learner.id}`);
  return learner;
}

beforeAll(async () => {
  w = await openWorld({ media: memoryMediaStore() });
  admin = await w.actor(['admin']);
});
beforeEach(async () => {
  ({ courseId, videoId } = await publishedVideo());
});
afterAll(() => w.close());

describe('the captions an author adds', () => {
  it('are listed by language, replaced one by one and removed, each on record', async () => {
    expect((await admin.call('get', `/videos/${videoId}/captions`)).body).toEqual({
      languages: [],
    });
    expect((await put(SRT, at('de'))).body).toEqual({ languages: ['de'] });
    expect((await put(SRT)).body).toEqual({ languages: ['en', 'de'] });
    expect((await put(SRT, at('de'))).status).toBe(200);
    expect((await admin.call('delete', at('de'))).body).toEqual({ languages: ['en'] });
    expect(answered(await admin.call('delete', at('de')))).toEqual([404, 'not_found']);
    const kept = await w.db.select().from(auditEvents).where(eq(auditEvents.targetId, videoId));
    expect(kept.map(({ action, details }) => [action, details])).toEqual([
      ['video_captions.added', { language: 'de' }],
      ['video_captions.added', { language: 'en' }],
      ['video_captions.replaced', { language: 'de' }],
      ['video_captions.removed', { language: 'de' }],
    ]);
  });

  it('are refused for a broken file, with the line, and leave the old ones alone', async () => {
    await put(SRT);
    const res = await put(Buffer.from('1\n00:00:01,000 --> soon\nHi'));
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      error: { code: 'validation_failed', details: [{ path: 'body.line.2' }] },
    });
    const learner = await learnerOfIt();
    expect((await learner.call('get', `/me${at()}`)).body).toEqual({ language: 'en', vtt: VTT });
  });

  it('are refused for a file over the limit, and for one that grows past it', async () => {
    expect(answered(await put(Buffer.alloc(CAPTIONS_MAX_BYTES + 1, 'a')))).toEqual([
      413,
      'payload_too_large',
    ]);
    const grows = Buffer.alloc(CAPTIONS_MAX_BYTES, '&');
    SRT.copy(grows);
    expect(answered(await put(grows))).toEqual([413, 'payload_too_large']);
  });

  it('are refused in a language nobody knows, and in one too many', async () => {
    expect((await put(SRT, at('xx'))).status).toBe(400);
    const [last, ...others] = CaptionLanguage.options.slice(0, MAX_CAPTION_LANGUAGES + 1);
    for (const language of others) {
      await seedCaptions(w.db, w.org, videoId, language);
    }
    expect(answered(await put(SRT, at(last)))).toEqual([409, 'conflict']);
    expect((await put(SRT, at(others[0]))).status).toBe(200);
  });

  it('never reach a video of another company', async () => {
    const theirs = await publishedVideo(w.otherOrg);
    await seedCaptions(w.db, w.otherOrg, theirs.videoId);
    const path = at('en', theirs.videoId);
    const learner = await learnerOfIt();
    const list = `/videos/${theirs.videoId}/captions`;
    for (const res of [
      await put(SRT, path),
      await admin.call('delete', path),
      await admin.call('get', list),
      await learner.call('get', `/me${path}`),
    ]) {
      expect(answered(res)).toEqual([404, 'not_found']);
    }
  });

  it('are not for a learner to change or list', async () => {
    const learner = await learnerOfIt();
    expect(answered(await put(SRT, at(), learner))).toEqual([403, 'forbidden']);
    expect((await learner.call('get', `/videos/${videoId}/captions`)).status).toBe(403);
  });
});

describe('the captions a learner gets', () => {
  it('are named by a launch, and left out of one for a video without any', async () => {
    const learner = await learnerOfIt();
    const launch = async () => {
      const res = await learner.call('post', `/me/courses/${courseId}/launch`);
      return LaunchResponse.parse(res.body).playback;
    };
    expect(await launch()).not.toHaveProperty('captions');
    await put(SRT);
    await put(SRT, at('de'));
    expect((await launch())?.captions).toEqual(['de', 'en']);
  });

  it.each<[string, (learner: Actor) => Promise<unknown>]>([
    [
      'the enrolment is removed',
      (learner) => admin.call('delete', `/courses/${courseId}/enrolments/${learner.id}`),
    ],
    ['the course is unpublished', () => admin.call('post', `/courses/${courseId}/unpublish`)],
    ['the course plays another file', () => seedCourseFile(w.db, w.org, courseId)],
  ])('stop once %s, as the video does', async (_what, change) => {
    await put(SRT);
    const learner = await learnerOfIt();
    expect((await learner.call('get', `/me${at()}`)).status).toBe(200);
    await change(learner);
    expect(answered(await learner.call('get', `/me${at()}`))).toEqual([404, 'not_found']);
  });

  it('are not for someone who is not enrolled, or was deactivated', async () => {
    await put(SRT);
    const other = await w.actor(['learner']);
    expect(answered(await other.call('get', `/me${at()}`))).toEqual([404, 'not_found']);
    const learner = await learnerOfIt();
    await deactivate(w.db, learner.id);
    expect((await learner.call('get', `/me${at()}`)).status).toBe(403);
  });
});
