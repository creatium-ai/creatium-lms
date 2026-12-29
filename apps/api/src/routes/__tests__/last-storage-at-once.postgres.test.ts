import { seedCourse } from '@open-lms/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { meetAt, openRealWorld, POSTGRES_URL, type RealWorld } from '../../__tests__/at-once.js';
import { plainPicture } from '../../__tests__/fake-openai.js';
import { auditAbout } from '../../__tests__/people.js';
import { type Actor } from '../../__tests__/world.js';

/** Two of these do not fit into the one megabyte the company may have. */
const bytes = Buffer.alloc(560 * 1024);
bytes.set([255, 216, 255]);
const picture = { contentType: 'image/jpeg', data: bytes.toString('base64') };

describe.skipIf(!POSTGRES_URL)('the last storage of a company', () => {
  let world: RealWorld;
  let one: Actor;
  let two: Actor;

  beforeAll(async () => {
    world = await openRealWorld('last_storage');
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await world.close();
  });
  beforeEach(async () => {
    [one, two] = await world.twoAdmins();
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
  });

  it('accepts just one first icon when both admins saw none', async () => {
    const path = '/admin/brand/v2/icon?version=none';
    const icon = async (size: number) => ({
      contentType: 'image/png',
      data: (await plainPicture(size, size)).toString('base64'),
    });
    const first = await icon(32);
    const second = await icon(64);
    const replies = await meetAt(world.real, 'brand_icons', [
      () => one.call('put', path, first),
      () => two.call('put', path, second),
    ]);
    expect(replies.map(({ status }) => status)).toEqual([200, 409]);
    expect(replies[1].body.error.code).toBe('conflict');
    expect(await auditAbout(world, one.organisationId)).toEqual([
      expect.objectContaining({ action: 'brand.icon_changed', actorId: one.id }),
    ]);
    expect((await two.call('get', '/me/brand/icon')).body).toMatchObject(first);
  });

  const uploads = {
    lesson: (by: Actor) => by.call('post', '/lesson-pictures', picture),
    course: async (by: Actor) => {
      const courseId = await seedCourse(world.db, by.organisationId, { published: false });
      return by.call('put', `/courses/${courseId}/picture`, picture);
    },
    coach: (by: Actor) => by.call('put', '/admin/ai-coach/picture', picture),
    signIn: (by: Actor) => by.call('put', '/admin/brand/sign-in', picture),
  };
  const TABLES = {
    lesson: 'lesson_pictures',
    course: 'course_pictures',
    coach: 'ai_coaches',
    signIn: 'sign_in_pictures',
  };

  it.each([
    ['lesson', 'lesson'],
    ['lesson', 'course'],
    ['course', 'course'],
    ['course', 'coach'],
    ['coach', 'signIn'],
    ['signIn', 'lesson'],
  ] as const)('goes to one of two pictures: %s and %s', async (first, second) => {
    const sent = await meetAt(world.real, TABLES[first], [
      () => uploads[first](one),
      () => uploads[second](two),
    ]);

    expect(sent.map(({ status }) => status < 300)).toEqual([true, false]);
    expect(sent[1].body.error.code).toBe('company_storage_limit');
  });
});
