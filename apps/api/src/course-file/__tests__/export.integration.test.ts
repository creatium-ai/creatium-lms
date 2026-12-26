import { once } from 'node:events';
import { get, type IncomingMessage } from 'node:http';
import { type AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { schema } from '@open-lms/db';
import { seedCourse, seedCourseFile, seedLtiTool } from '@open-lms/db/testing';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { openWorld, type Actor } from '../../__tests__/world.js';
import { onDisk } from '../../scorm/package/__tests__/packages.js';
import { type CourseWorld, filesIn, jsonIn, openCourseWorld } from './course-world.js';
import { foreignReaders, unpackedBy } from './foreign-readers.js';

const { auditEvents, scormPackageFiles, scormPackages, users } = schema;

let w: CourseWorld;
let author: Actor;

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => w.close());

const records = (courseId: string) =>
  w.db
    .select({ actorId: auditEvents.actorId, details: auditEvents.details })
    .from(auditEvents)
    .where(and(eq(auditEvents.targetId, courseId), eq(auditEvents.action, 'course.exported')));

describe('downloading a course', () => {
  it('answers a file to save, and records who took it', async () => {
    const id = await w.wholeCourse(author);
    const res = await w.exported(author, id);
    expect(res.status).toBe(200);
    expect(res.headers).toMatchObject({
      'content-type': 'application/zip',
      'content-disposition': 'attachment; filename=course.zip',
      'cache-control': 'no-store',
    });
    expect(await records(id)).toEqual([
      { actorId: author.id, details: { modules: '3', lessons: '10' } },
    ]);
  });

  it('has no one in it, and no id of this LMS', async () => {
    const [person] = await w.db.select().from(users).where(eq(users.id, author.id));
    for (const id of [await w.wholeCourse(author), await w.videoCourse()]) {
      const words = (await w.download(author, id)).toString('latin1');
      // The name an author gave the video's file is not in it either.
      for (const secret of [w.org, author.id, id, person.email, 'lesson.mp4']) {
        expect(words).not.toContain(secret);
      }
      expect(words).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    }
  });

  it.each(foreignReaders())('$name reads it, and finds every checksum right', async (reader) => {
    const zip = await w.download(author, await w.wholeCourse(author));
    const path = await onDisk(zip);
    const unpacked = await unpackedBy(reader, path, join(dirname(path), 'out'));
    const files = await filesIn(zip);
    expect([...unpacked.keys()].sort()).toEqual([...files.keys()].sort());
    expect(unpacked.get('packages/1/Übungen/Größe.txt')?.toString()).toBe('groß');
  });

  it('leaves an outside tool behind, and says so when the file is brought in', async () => {
    const tool = await seedLtiTool(w.db, w.org);
    const id = await seedCourse(w.db, w.org, {
      ...{ kind: 'lti', completionRule: 'tool_reports', published: false },
      ...{ contentUrl: tool.targetLinkUri, ltiToolId: tool.id },
    });
    const zip = await w.download(author, id);
    expect(jsonIn(await filesIn(zip)).content).toEqual({ kind: 'tool' });
    const made = await w.bringIn(author, zip);
    expect(made).toMatchObject({ toolLeftOut: true, course: { content: null } });
  });

  it('is for those who make courses, of the same company', async () => {
    const id = await w.wholeCourse(author);
    const learner = await w.actor([]);
    expect((await w.exported(learner, id)).status).toBe(403);
    expect((await w.send(learner, await w.download(author, id))).status).toBe(403);
    const outsider = await w.actor(['admin'], w.otherOrg);
    expect((await w.exported(outsider, id)).status).toBe(404);
    expect(await records(id)).toHaveLength(1);
  });
});

describe('a course that cannot be a file', () => {
  it('is refused before any of it is sent when it is too large', async () => {
    const id = await w.wholeCourse(author);
    const [{ packageId }] = await w.db
      .select({ packageId: scormPackages.id })
      .from(scormPackages)
      .where(eq(scormPackages.courseId, id))
      .limit(1);
    const files = Array.from({ length: 3 }, (_, at) => ({
      ...{ packageId, path: `large-${at}.bin`, pathKey: `large-${at}.bin` },
      ...{ size: 200 * 1024 ** 2, contentType: 'application/octet-stream' },
    }));
    await w.db.insert(scormPackageFiles).values(files);
    const get = vi.spyOn(w.media, 'get');
    const res = await w.exported(author, id);
    expect(res.status).toBe(413);
    expect(JSON.parse(String(res.body)).error).toMatchObject({
      code: 'payload_too_large',
      message: 'This course is too large for one file: 512 MiB and 20,000 files at most',
    });
    expect(get).not.toHaveBeenCalled();
    expect(await records(id)).toEqual([]);
  });

  it('is refused where uploaded files are not set up, unless it has none', async () => {
    const off = await openWorld();
    const someone = await off.actor(['author']);
    const id = await seedCourse(off.db, off.org);
    expect((await someone.call('get', `/courses/${id}/export`)).status).toBe(200);
    await seedCourseFile(off.db, off.org, id);
    const { status, body } = await someone.call('get', `/courses/${id}/export`);
    expect([status, body.error.code]).toEqual([503, 'content_unavailable']);
    await off.close();
  });
});

describe('a download that ends early', () => {
  async function answered(id: string) {
    const server = w.server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    const headers = { authorization: `Bearer ${author.token}` };
    const asked = get({ host: '127.0.0.1', port, path: `/courses/${id}/export`, headers });
    const [res] = (await once(asked, 'response')) as [IncomingMessage];
    return { res, close: () => server.close() };
  }

  it('stops reading from storage as soon as whoever asked for it is gone', async () => {
    const id = await w.videoCourse();
    const body = new Readable({ read() {} });
    body.push(Buffer.from('the first bytes'));
    vi.spyOn(w.media, 'get').mockResolvedValue({
      ...{ body, length: 1, totalLength: 1, contentType: 'video/mp4' },
    });
    const { res, close } = await answered(id);
    await once(res, 'data');
    expect(body.destroyed).toBe(false);
    res.destroy();
    await once(body, 'close');
    expect(w.media.get).toHaveBeenCalledTimes(1);
    close();
  });

  it('is cut off, never ended as if it were whole, when a file is missing', async () => {
    const id = await w.videoCourse();
    vi.spyOn(w.media, 'get').mockResolvedValue(undefined);
    const { res, close } = await answered(id);
    res.resume();
    await expect(once(res, 'end')).rejects.toThrow('aborted');
    expect(res.complete).toBe(false);
    close();
  });
});
