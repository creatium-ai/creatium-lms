import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MadePicture, type CreateCourseBody } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, stored } from '@open-lms/db/testing';
import {
  pictureAnswer,
  plainPicture,
  startFakeOpenAi,
  type FakeOpenAi,
} from '../../__tests__/fake-openai.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { secretBox } from '../../modules/secrets/secret-box.js';

const KEY = 'made-up-key-for-tests-0001';
const PER_DAY = 3;
const SETTINGS = '/admin/course-picture-settings';
const NO_PICTURE = { thumbnailUrl: null, coverPhoto: null, coverVersion: null };

let openAi: FakeOpenAi;
let w: World;
let author: Actor;
let admin: Actor;

beforeAll(async () => {
  openAi = await startFakeOpenAi();
  w = await openWorld({
    aiProviders: {
      status: 'ready',
      box: secretBox(randomBytes(32)),
      noLearnerData: true,
      fetch: openAi.fetch,
    },
    coursePictures: { model: 'image-model-1', quality: 'medium', perDay: PER_DAY },
  });
  author = await w.actor(['author']);
  admin = await w.actor(['it_admin']);
});
afterAll(async () => {
  await w.close();
  await openAi.close();
});
beforeEach(async () => {
  openAi.reset();
  await w.db.delete(schema.madePictures);
  await w.db.delete(schema.coursePictureSettings);
  await w.db.delete(schema.brandLooks);
  await saveKey();
});

const saveKey = () =>
  admin.call('put', '/admin/ai-provider/openai', { model: 'text-model', key: KEY });
const at = (id: string) => `/courses/${id}/picture/make`;
const press = async (id: string, by = author) =>
  MadePicture.parse((await by.call('post', at(id))).body);
const stateOf = async (id: string) => MadePicture.parse((await author.call('get', at(id))).body);
const coverOf = async (id: string) => {
  const { thumbnailUrl, coverPhoto, coverVersion } = await stored.course(w.db, id);
  return { thumbnailUrl, coverPhoto, coverVersion };
};
const settled = (id: string) =>
  vi.waitFor(async () => {
    const now = await stateOf(id);
    expect(now.state).not.toBe('making');
    return now;
  });
const auditOf = async (id: string) =>
  (await w.db.select().from(schema.auditEvents).where(eq(schema.auditEvents.targetId, id))).map(
    ({ action, actorId, details }) => ({ action, actorId, details }),
  );
const turnOn = (forNewCourses = true) => admin.call('put', SETTINGS, { forNewCourses });
const create = async (body: Partial<CreateCourseBody> = {}) =>
  (
    (await author.call('post', '/courses', { title: 'Safe lifting', ...body })).body as {
      id: string;
    }
  ).id;
/** Answers when it is told to. */
function held() {
  let release = (): void => undefined;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  openAi.says(async () => {
    await wait;
    return { body: pictureAnswer(await plainPicture()) };
  });
  return release;
}

describe('making a picture for a course', () => {
  it('stays unavailable with a saved key when the daily limit is zero', async () => {
    const disabled = await openWorld({
      aiProviders: {
        status: 'ready',
        box: secretBox(randomBytes(32)),
        noLearnerData: true,
        fetch: openAi.fetch,
      },
      coursePictures: { model: 'image-model-1', quality: 'medium', perDay: 0 },
    });
    try {
      const owner = await disabled.actor(['it_admin']);
      const writer = await disabled.actor(['author']);
      const saved = await owner.call('put', '/admin/ai-provider/openai', {
        model: 'text-model',
        key: KEY,
      });
      expect(saved.status).toBe(200);
      expect((await owner.call('get', SETTINGS)).body).toMatchObject({
        available: false,
        perDay: 0,
      });
      const id = await seedCourse(disabled.db, disabled.org);
      expect((await writer.call('get', at(id))).body).toMatchObject({ available: false });
      expect((await writer.call('post', at(id))).body).toMatchObject({
        available: false,
        problem: 'not_set_up',
      });
      expect(await disabled.db.select().from(schema.madePictures)).toHaveLength(0);
      expect(openAi.asked).toHaveLength(0);
    } finally {
      await disabled.close();
    }
  }, 60000);

  it('asks OpenAI once with the company’s key and color, and stores the picture drawn anew', async () => {
    const mainColor = '#1A5FB4';
    await w.db
      .insert(schema.brandLooks)
      .values({ organisationId: w.org, mainColor, accentColor: '#D9A73E' });
    const id = await seedCourse(w.db, w.org, { title: 'Safe lifting' });
    expect(await press(id)).toEqual({ available: true, state: 'making', problem: null });
    expect(await settled(id)).toEqual({ available: true, state: 'made', problem: null });

    expect(openAi.asked).toHaveLength(1);
    const [{ path, authorization, body }] = openAi.asked;
    expect({ path, authorization }).toEqual({
      path: '/v1/images/generations',
      authorization: `Bearer ${KEY}`,
    });
    const { prompt, ...rest } = body;
    expect(rest).toEqual({
      model: 'image-model-1',
      quality: 'medium',
      n: 1,
      size: '1536x1024',
      output_format: 'webp',
      output_compression: 90,
      background: 'opaque',
    });
    expect(prompt).toContain('Safe lifting');
    expect(prompt).toContain(mainColor);

    const { bytes } = await storedPicture(id);
    expect(await sharp(bytes).metadata()).toMatchObject({ format: 'webp', width: 1400 });
    expect(await auditOf(id)).toEqual([
      { action: 'course.picture_ordered', actorId: author.id, details: { asked: 'button' } },
      { action: 'course.updated', actorId: author.id, details: { changed: ['thumbnailUrl'] } },
    ]);
  });

  it('makes one at a time for a course', async () => {
    const release = held();
    const id = await seedCourse(w.db, w.org);
    const [first, second] = [await press(id), await press(id)];
    expect([first.state, second.state]).toEqual(['making', 'making']);
    release();
    await settled(id);
    expect(openAi.asked).toHaveLength(1);
  });

  it('stops at the day’s limit, also for pictures that failed', async () => {
    openAi.says(() => ({ status: 500, body: {} }));
    const id = await seedCourse(w.db, w.org);
    for (let made = 0; made < PER_DAY; made += 1) {
      await press(id);
      await settled(id);
    }
    expect(await press(id)).toEqual({ available: true, state: 'failed', problem: 'day_limit' });
    expect(openAi.asked).toHaveLength(PER_DAY);
    const yesterday = new Date(Date.now() - 25 * 60 * 60 * 1000);
    await w.db.update(schema.madePictures).set({ askedAt: yesterday });
    expect((await press(id)).state).toBe('making');
    await settled(id);
  });

  it('leaves the picture that somebody uploads meanwhile', async () => {
    const release = held();
    const id = await seedCourse(w.db, w.org);
    await press(id);
    const data = (await plainPicture(30, 20)).toString('base64');
    await author.call('put', `/courses/${id}/picture`, { contentType: 'image/png', data });
    const chosen = await coverOf(id);
    release();
    expect(await settled(id)).toMatchObject({ state: 'failed', problem: 'replaced' });
    expect(await coverOf(id)).toEqual(chosen);
  });

  it('gives up on one that a stopped server left behind', async () => {
    const id = await seedCourse(w.db, w.org);
    const past = new Date(Date.now() - 1000);
    await w.db
      .insert(schema.madePictures)
      .values({ organisationId: w.org, courseId: id, endsAt: past });
    expect(await stateOf(id)).toMatchObject({ state: 'failed', problem: 'unreachable' });
    await press(id);
    expect(await settled(id)).toMatchObject({ state: 'made' });
  });

  it('is for who may change courses, in their own company', async () => {
    const id = await seedCourse(w.db, w.org);
    const theirs = await seedCourse(w.db, w.otherOrg);
    const learner = await w.actor();
    expect((await learner.call('post', at(id))).status).toBe(403);
    expect((await author.call('post', at(theirs))).status).toBe(404);
    expect((await author.call('get', at(theirs))).status).toBe(404);
    expect(openAi.asked).toHaveLength(0);
  });
});

const storedPicture = async (id: string) => {
  const [row] = await w.db
    .select()
    .from(schema.coursePictures)
    .where(eq(schema.coursePictures.courseId, id));
  return row;
};

describe('when no picture comes', () => {
  // As OpenAI words it: part of the key comes back in the text.
  const refusal = { error: { message: `Incorrect API key provided: ${KEY}` } };
  it.each([
    [401, refusal, 'key_refused'],
    [403, refusal, 'no_model_access'],
    [429, { error: { code: 'insufficient_quota' } }, 'limit_reached'],
    [400, { error: { code: 'billing_hard_limit_reached' } }, 'limit_reached'],
    [400, { error: { code: 'moderation_blocked' } }, 'not_accepted'],
    [503, {}, 'unreachable'],
    [200, { data: [] }, 'failed'],
    [200, pictureAnswer(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), 'failed'],
    [200, pictureAnswer(Buffer.from('no picture at all')), 'failed'],
  ])(
    'answers %i %o with a plain reason, and keeps the course as it was',
    async (status, body, problem) => {
      openAi.says(() => ({ status, body }));
      const id = await seedCourse(w.db, w.org);
      await press(id);
      expect(await settled(id)).toEqual({ available: true, state: 'failed', problem });
      expect(await coverOf(id)).toEqual(NO_PICTURE);
      expect(openAi.asked).toHaveLength(1);
      expect(JSON.stringify(w.logLines())).not.toContain(KEY);
    },
  );

  it('sends nothing without a key', async () => {
    await admin.call('delete', '/admin/ai-provider/openai');
    await turnOn();
    const id = await create();
    expect(await press(id)).toEqual({ available: false, state: 'failed', problem: 'not_set_up' });
    expect(await stateOf(id)).toEqual({ available: false, state: 'none', problem: null });
    expect(openAi.asked).toHaveLength(0);
  });
});

describe('a picture for each new course', () => {
  it('is off until an admin turns it on, which is recorded', async () => {
    const id = await create();
    expect((await admin.call('get', SETTINGS)).body).toEqual({
      forNewCourses: false,
      available: true,
      perDay: PER_DAY,
    });
    expect((await author.call('put', SETTINGS, { forNewCourses: true })).status).toBe(403);
    expect((await turnOn()).body).toMatchObject({ forNewCourses: true });
    expect(await stateOf(id)).toMatchObject({ state: 'none' });
    expect(openAi.asked).toHaveLength(0);
    expect(await auditOf(w.org)).toContainEqual({
      action: 'ai_provider.new_course_pictures_set',
      actorId: admin.id,
      details: { pictures: 'on' },
    });
  });

  it('is made after the course, over a photo that nobody chose', async () => {
    await turnOn();
    const id = await create({ coverPhoto: 'team-table', coverIsDefault: true });
    expect(await settled(id)).toMatchObject({ state: 'made' });
    expect((await coverOf(id)).coverPhoto).toBeNull();
    expect(await auditOf(id)).toContainEqual(
      expect.objectContaining({ details: { asked: 'new_course' } }),
    );
  });

  it.each([
    { coverPhoto: 'team-table' as const },
    { thumbnailUrl: 'https://images.example.test/a.webp' },
  ])('is not made for a course that came with %o', async (body) => {
    await turnOn();
    const id = await create(body);
    expect(await stateOf(id)).toMatchObject({ state: 'none' });
    expect(openAi.asked).toHaveLength(0);
  });

  it('leaves the default photo when it fails', async () => {
    openAi.says(() => ({ status: 401, body: {} }));
    await turnOn();
    const id = await create({ coverPhoto: 'team-table', coverIsDefault: true });
    await vi.waitFor(() => expect(openAi.asked).toHaveLength(1));
    await settled(id);
    expect(await coverOf(id)).toEqual({ ...NO_PICTURE, coverPhoto: 'team-table' });
  });
});
