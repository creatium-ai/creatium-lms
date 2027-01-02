import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BrandPicture,
  Course,
  ErrorBody,
  LearningPath,
  MyCourse,
  MyCourseList,
  MyOutline,
  PersonCourseList,
  PICTURE_MAX_BYTES,
  ReportCourseList,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { asWritten, seedCourse, stored as rows } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9]);
const ADDRESS = 'https://images.example.test/safety.webp';
const bodyOf = (bytes: Buffer, contentType = 'image/png') => ({
  contentType,
  data: bytes.toString('base64'),
});
const NO_COVER = { coverPhoto: null, coverVersion: null };

let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

const at = (id: string) => `/courses/${id}/picture`;
const put = (actor: Actor, id: string, body: object = bodyOf(PNG)) =>
  actor.call('put', at(id), body);
const coverOf = async (id: string) => {
  const { thumbnailUrl, coverPhoto, coverVersion } = await rows.course(w.db, id);
  return { thumbnailUrl, coverPhoto, coverVersion };
};
const filesOf = (id: string) =>
  w.db.select().from(schema.coursePictures).where(eq(schema.coursePictures.courseId, id));
const changesOf = async (id: string) =>
  (
    await w.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.targetId, id))
      .orderBy(asWritten)
  ).map(({ action, actorId, details }) => ({ action, actorId, details }));

/** A course with an uploaded picture, and that picture's version. */
async function pictured(over = {}) {
  const id = await seedCourse(w.db, w.org, over);
  const { coverVersion } = Course.parse((await put(author, id)).body);
  return { id, version: coverVersion };
}
async function enrol(courseId: string, learner: Actor): Promise<void> {
  const { organisationId, id: userId } = learner;
  await w.db.insert(schema.enrolments).values({ organisationId, userId, courseId });
}

describe('uploading a picture for a course', () => {
  it('keeps the first upload until the second author has seen its version', async () => {
    const { id, version } = await pictured();
    const second = await w.actor(['author']);
    const mine = bodyOf(JPEG, 'image/jpeg');
    for (const coverVersion of [undefined, null, crypto.randomUUID()]) {
      const refused = await put(second, id, { ...mine, coverVersion });
      expect(refused.status).toBe(409);
      expect(ErrorBody.parse(refused.body).error.details).toMatchObject([{ path: 'coverVersion' }]);
    }
    expect((await author.call('get', at(id))).body).toEqual({ version, ...bodyOf(PNG) });
    expect(await changesOf(id)).toHaveLength(1);
    expect((await put(second, id, { ...mine, coverVersion: version })).status).toBe(200);
    expect((await author.call('get', at(id))).body).toMatchObject(mine);
  });

  it('returns the same version when the first upload was saved but its answer was lost', async () => {
    const { id, version } = await pictured();
    const replay = await put(author, id);
    expect(replay.status).toBe(200);
    expect(Course.parse(replay.body).coverVersion).toBe(version);
    expect(await filesOf(id)).toHaveLength(1);
    expect(await changesOf(id)).toHaveLength(1);
  });

  it('is read back exactly as it was sent, and is recorded', async () => {
    const { id, version } = await pictured();
    const picture = BrandPicture.parse((await author.call('get', at(id))).body);
    expect(picture).toEqual({ version, ...bodyOf(PNG) });
    expect(await changesOf(id)).toEqual([
      { action: 'course.updated', actorId: author.id, details: { changed: ['thumbnailUrl'] } },
    ]);
  });

  it('gets a new version when it is replaced, and keeps one file', async () => {
    const { id, version } = await pictured();
    const mine = { ...bodyOf(JPEG, 'image/jpeg'), coverVersion: version };
    const replaced = Course.parse((await put(author, id, mine)).body);
    expect(replaced.coverVersion).not.toBe(version);
    const picture = BrandPicture.parse((await author.call('get', at(id))).body);
    expect(picture).toEqual({ version: replaced.coverVersion, ...bodyOf(JPEG, 'image/jpeg') });
    expect(await filesOf(id)).toHaveLength(1);
  });

  it('takes the place of an address and of a chosen photo', async () => {
    const addressed = await pictured({ thumbnailUrl: ADDRESS });
    const chosen = await pictured({ coverPhoto: 'desk-forest' });
    for (const { id, version } of [addressed, chosen]) {
      const only = { thumbnailUrl: null, coverPhoto: null, coverVersion: version };
      expect(await coverOf(id)).toEqual(only);
    }
  });

  it.each([
    ['an SVG', bodyOf(Buffer.from('<svg/>'), 'image/svg+xml')],
    ['a file that is not what it says', bodyOf(JPEG)],
    ['a page called a picture', bodyOf(Buffer.from('<html></html>'))],
    ['a file that is too large', bodyOf(Buffer.concat([PNG, Buffer.alloc(PICTURE_MAX_BYTES)]))],
    ['nothing', { contentType: 'image/png', data: '' }],
  ])('refuses %s, and keeps what there was', async (_, body) => {
    const { id, version } = await pictured();
    const res = await put(author, id, body);
    expect(res.status).toBe(400);
    expect(ErrorBody.parse(res.body).error.code).toBe('validation_failed');
    expect((await coverOf(id)).coverVersion).toBe(version);
  });
});

describe('who may change it', () => {
  it('is not a learner, nor someone who only reads progress', async () => {
    const { id, version } = await pictured();
    for (const actor of [await w.actor(), await w.actor(['manager'])]) {
      expect((await put(actor, id)).status).toBe(403);
      expect((await actor.call('delete', at(id))).status).toBe(403);
    }
    expect((await coverOf(id)).coverVersion).toBe(version);
  });

  it('is nobody of another organisation, who cannot read it either', async () => {
    const { id, version } = await pictured();
    const other = await w.actor(['admin'], w.otherOrg);
    expect((await put(other, id)).status).toBe(404);
    expect((await other.call('delete', at(id))).status).toBe(404);
    expect((await other.call('get', at(id))).status).toBe(404);
    expect((await other.call('get', `/me${at(id)}`)).status).toBe(404);
    expect((await coverOf(id)).coverVersion).toBe(version);
  });
});

describe('going back', () => {
  it('keeps a new upload when retrying a removal after a lost reply', async () => {
    const { id, version } = await pictured();
    const second = await w.actor(['author']);
    const learner = await w.actor();
    await enrol(id, learner);
    const remove = () => author.call('delete', `${at(id)}?coverVersion=${version?.toUpperCase()}`);
    expect((await remove()).status).toBe(200);
    expect((await remove()).status).toBe(200);
    expect(await changesOf(id)).toHaveLength(2);

    const mine = bodyOf(JPEG, 'image/jpeg');
    const fresh = Course.parse((await put(second, id, mine)).body);
    const refused = await remove();
    expect(refused.status).toBe(409);
    expect(ErrorBody.parse(refused.body).error.details).toMatchObject([{ path: 'coverVersion' }]);
    expect((await coverOf(id)).coverVersion).toBe(fresh.coverVersion);
    expect((await learner.call('get', `/me${at(id)}`)).body).toEqual({
      ...mine,
      version: fresh.coverVersion,
    });
    expect(await changesOf(id)).toHaveLength(3);
  });

  it('requires review after publication but an already removed upload needs no review', async () => {
    const { id, version } = await pictured({ published: false });
    const second = await w.actor(['author']);
    expect((await second.call('post', `/courses/${id}/publish`)).status).toBe(200);
    const remove = (seen: boolean) => author.call('delete', `${at(id)}?wasPublished=${seen}`);
    const before = await changesOf(id);
    const refused = await remove(false);
    expect(refused.status).toBe(409);
    expect(ErrorBody.parse(refused.body).error.details).toMatchObject([{ path: 'wasPublished' }]);
    expect((await coverOf(id)).coverVersion).toBe(version);
    expect(await filesOf(id)).toHaveLength(1);
    expect(await changesOf(id)).toEqual(before);
    expect((await remove(true)).status).toBe(200);
    expect((await remove(false)).status).toBe(200);
    expect(await filesOf(id)).toEqual([]);
    expect(await changesOf(id)).toHaveLength(before.length + 1);
  });

  it('requires publication review before the replacement version when both changed', async () => {
    const { id, version } = await pictured({ published: false });
    const other = await w.actor(['author']);
    const replacement = { ...bodyOf(JPEG, 'image/jpeg'), coverVersion: version };
    const fresh = Course.parse((await put(other, id, replacement)).body);
    expect((await other.call('post', `/courses/${id}/publish`)).status).toBe(200);
    const before = await changesOf(id);
    for (const [seen, path] of [
      [false, 'wasPublished'],
      [true, 'coverVersion'],
    ] as const) {
      const url = `${at(id)}?coverVersion=${version}&wasPublished=${seen}`;
      const refused = await author.call('delete', url);
      expect(refused.status).toBe(409);
      expect(ErrorBody.parse(refused.body).error.details).toMatchObject([{ path }]);
    }
    expect((await coverOf(id)).coverVersion).toBe(fresh.coverVersion);
    expect(await changesOf(id)).toEqual(before);
  });

  it('rejects invalid removal conditions before deleting anything', async () => {
    const { id, version } = await pictured();
    for (const query of ['coverVersion=bad', 'wasPublished=no', 'version=unknown']) {
      expect((await author.call('delete', `${at(id)}?${query}`)).status).toBe(400);
    }
    expect((await coverOf(id)).coverVersion).toBe(version);
    expect(await changesOf(id)).toHaveLength(1);
    const missing = `${at(crypto.randomUUID())}?coverVersion=${version}`;
    expect((await author.call('delete', missing)).status).toBe(404);
  });

  it('to the default picture deletes the file, once, and records it', async () => {
    const { id } = await pictured();
    const none = { thumbnailUrl: null, ...NO_COVER };
    expect((await author.call('delete', at(id))).body).toMatchObject(none);
    expect((await author.call('delete', at(id))).status).toBe(200);
    expect(await filesOf(id)).toEqual([]);
    expect((await author.call('get', at(id))).status).toBe(404);
    expect(await changesOf(id)).toHaveLength(2);
  });

  it.each([{ coverPhoto: 'team-table' }, { thumbnailUrl: ADDRESS }])(
    'to %j deletes the file',
    async (change) => {
      const { id } = await pictured();
      const res = await author.call('patch', `/courses/${id}`, change);
      expect(res.body).toMatchObject({ thumbnailUrl: null, ...NO_COVER, ...change });
      expect(await filesOf(id)).toEqual([]);
    },
  );

  it('does not happen when only the name changes', async () => {
    const { id, version } = await pictured();
    const res = await author.call('patch', `/courses/${id}`, { title: 'Renamed' });
    expect(res.body).toMatchObject({ title: 'Renamed', coverVersion: version });
    expect(await filesOf(id)).toHaveLength(1);
  });
});

describe('a course that is deleted', () => {
  it('keeps its picture until it is gone for good, and none can be read or added', async () => {
    const { id } = await pictured();
    expect((await author.call('delete', `/courses/${id}`)).status).toBe(200);
    expect((await author.call('get', at(id))).status).toBe(404);
    expect((await put(author, id)).status).toBe(404);
    expect((await author.call('delete', at(id))).status).toBe(404);
    expect(await filesOf(id)).toHaveLength(1);
    const gone = `/deleted-courses/${id}?deletion=${await rows.deletion(w.db, id)}`;
    expect((await author.call('delete', gone)).status).toBe(200);
    expect(await filesOf(id)).toEqual([]);
  });
});

describe('a photo of ours', () => {
  it('is kept by its name from the start, and through a new name', async () => {
    const made = await author.call('post', '/courses', { title: 'New', coverPhoto: 'desk-sunset' });
    expect(made.status).toBe(201);
    const { id } = Course.parse(made.body);
    await author.call('patch', `/courses/${id}`, { title: 'Newer' });
    const read = Course.parse((await author.call('get', `/courses/${id}`)).body);
    expect(read).toMatchObject({ coverPhoto: 'desk-sunset', coverVersion: null });
  });

  it('has to be one there is', async () => {
    const id = await seedCourse(w.db, w.org, { coverPhoto: 'desk-forest' });
    const res = await author.call('patch', `/courses/${id}`, { coverPhoto: 'no-such-photo' });
    expect(res.status).toBe(400);
    expect((await coverOf(id)).coverPhoto).toBe('desk-forest');
  });
});

describe('the picture for a learner', () => {
  it('comes with their course, and the file from their own address', async () => {
    const { id, version } = await pictured();
    const learner = await w.actor();
    await enrol(id, learner);

    const listed = MyCourseList.parse((await learner.call('get', '/me/courses')).body);
    const course = MyCourse.parse((await learner.call('get', `/me/courses/${id}`)).body);
    const outline = MyOutline.parse((await learner.call('get', `/me/courses/${id}/outline`)).body);
    const picture = await learner.call('get', `/me${at(id)}`);

    expect(listed.items[0]?.course).toMatchObject({ coverPhoto: null, coverVersion: version });
    expect(course.course).toMatchObject({ coverPhoto: null, coverVersion: version });
    expect(outline).toMatchObject({ coverPhoto: null, coverVersion: version });
    expect(BrandPicture.parse(picture.body)).toEqual({ version, ...bodyOf(PNG) });
    expect((await learner.call('get', at(id))).status).toBe(403);
  });

  it('is not given for a draft, nor to someone who is not enrolled', async () => {
    const draft = await pictured({ published: false });
    const open = await pictured();
    const learner = await w.actor();
    await enrol(draft.id, learner);
    for (const { id } of [draft, open]) {
      const res = await learner.call('get', `/me${at(id)}`);
      expect(res.status).toBe(404);
      expect(JSON.stringify(res.body)).not.toContain(bodyOf(PNG).data);
    }
  });
});

describe('the picture elsewhere', () => {
  it('is told in a path, in the report and on a person’s page', async () => {
    const { id, version } = await pictured();
    const admin = await w.actor(['admin']);
    const learner = await w.actor();
    await enrol(id, learner);
    const path = await admin.call('post', '/learning-paths', { title: 'First week' });
    const { id: pathId } = LearningPath.partial().parse(path.body);
    await admin.call('put', `/learning-paths/${pathId}/courses`, { courseIds: [id] });

    const read = await admin.call('get', `/learning-paths/${pathId}`);
    const report = await admin.call('get', '/progress/courses?limit=100');
    const person = await admin.call('get', `/progress/people/${learner.id}/courses`);

    const cover = { id, coverPhoto: null, coverVersion: version };
    expect(LearningPath.parse(read.body).courses[0]).toMatchObject(cover);
    const listed = ReportCourseList.parse(report.body).items.find((item) => item.id === id);
    expect(listed).toMatchObject(cover);
    expect(PersonCourseList.parse(person.body).items[0].course).toMatchObject(cover);
  });

  it('is given to a manager of a team only for courses the team learns', async () => {
    const { id } = await pictured();
    const learner = await w.actor();
    const manager = await w.actor();
    const { organisationId } = manager;
    const [unit] = await w.db
      .insert(schema.orgUnits)
      .values({ organisationId, name: 'Team', kind: 'team' })
      .returning();
    await w.db
      .insert(schema.orgUnitMembers)
      .values({ organisationId, orgUnitId: unit.id, userId: learner.id });
    await w.db
      .insert(schema.roleAssignments)
      .values({ organisationId, userId: manager.id, role: 'manager', orgUnitId: unit.id });

    expect((await manager.call('get', at(id))).status).toBe(404);
    await enrol(id, learner);
    expect((await manager.call('get', at(id))).status).toBe(200);
  });
});
