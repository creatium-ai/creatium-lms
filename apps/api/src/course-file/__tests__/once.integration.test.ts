import { randomUUID } from 'node:crypto';
import { ErrorBody, ImportedCourse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedLtiTool } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ltiOptions } from '../../__tests__/lti-tool.js';
import { type Actor } from '../../__tests__/world.js';
import { type CourseWorld, openCourseWorld } from './course-world.js';

const { auditEvents, courses, scormPackages } = schema;

let w: CourseWorld;
let author: Actor;
let zip: Buffer;

beforeAll(async () => {
  w = await openCourseWorld({ lti: ltiOptions() });
  author = await w.actor(['author']);
  zip = await w.download(author, await w.wholeCourse(author));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
afterAll(() => w.close());

const send = (who: Actor, key: string, file = zip) =>
  who.upload(`/courses/import?key=${key}`, file, 'application/zip', 'post');
const idIn = ({ body }: { body: unknown }) => ImportedCourse.parse(body).course.id;
const stored = async () => [await w.db.$count(courses), w.media.keys().length];

describe('a course from a file, asked for with a key', () => {
  it('is made once: asking again answers with it, and stores and records nothing more', async () => {
    const key = randomUUID();
    const id = idIn(await send(author, key));
    const before = await stored();
    // Nor does the room of the company matter for a course that is there.
    const full = { totalBytes: 2 * 1024 ** 2 };
    await w.db.update(scormPackages).set(full).where(eq(scormPackages.courseId, id));
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    expect((await w.send(author, zip)).status).toBe(409);
    const again = await send(author, key);
    expect([again.status, idIn(again)]).toEqual([201, id]);
    expect(await stored()).toEqual(before);
    expect(await w.db.$count(auditEvents, eq(auditEvents.targetId, id))).toBe(1);
    const said = w.logLines().filter(({ courseId }) => courseId === id);
    expect(said.map(({ msg }) => msg)).toEqual(['course made from a file']);
  });

  it('is the same one when its key comes in capitals', async () => {
    const key = randomUUID();
    const id = idIn(await send(author, key));
    expect(idIn(await send(author, key.toUpperCase()))).toBe(id);
  });

  it('is another one for another person, another key and no key', async () => {
    const key = randomUUID();
    const other = await w.actor(['author']);
    const all = [await send(author, key), await send(other, key), await send(author, randomUUID())];
    const none = [await w.send(author, zip), await w.send(author, zip)];
    expect(new Set([...all, ...none].map(idIn)).size).toBe(5);
  });

  it('restores the sealed choice only with its tool in this company', async () => {
    const tool = await seedLtiTool(w.db, w.org);
    const url = tool.targetLinkUri;
    const custom = Object.fromEntries(
      Array.from({ length: 50 }, (_, i) => [String(i), '课'.repeat(1024)]),
    );
    const choice = { toolId: tool.id, url, toolAddress: true, custom, choiceId: randomUUID() };
    const params = JSON.stringify(choice);
    const values = { kind: 'lti', completionRule: 'tool_reports', published: false } as const;
    const about = { contentUrl: url, ltiToolId: tool.id };
    const id = await seedCourse(w.db, w.org, { ...values, ...about });
    await w.db.update(courses).set({ ltiParams: params }).where(eq(courses.id, id));
    const file = await w.download(author, id);
    const restored = ImportedCourse.parse((await send(author, randomUUID(), file)).body);
    expect(restored.toolsLeftOut).toEqual([]);
    const [copy] = await w.db.select().from(courses).where(eq(courses.id, restored.course.id));
    expect(copy.ltiParams).toBe(params);
    await w.db
      .update(courses)
      .set({ contentUrl: 'https://changed.example/' })
      .where(eq(courses.id, id));
    const edited = await w.download(author, id);
    const stale = ImportedCourse.parse((await send(author, randomUUID(), edited)).body);
    expect(stale.toolsLeftOut).toHaveLength(1);
    await w.db
      .update(schema.ltiTools)
      .set({ removedAt: new Date() })
      .where(eq(schema.ltiTools.id, tool.id));
    expect(
      ImportedCourse.parse((await send(author, randomUUID(), file)).body).toolsLeftOut,
    ).toHaveLength(1);
  });
  it('names again what was left behind', async () => {
    const tool = await seedLtiTool(w.db, w.org);
    const values = { kind: 'lti', completionRule: 'tool_reports', published: false } as const;
    const about = { contentUrl: tool.targetLinkUri, ltiToolId: tool.id };
    const file = await w.download(author, await seedCourse(w.db, w.org, { ...values, ...about }));
    const key = randomUUID();
    const first = ImportedCourse.parse((await send(author, key, file)).body);
    expect(first.toolsLeftOut).toHaveLength(1);
    expect(ImportedCourse.parse((await send(author, key, file)).body)).toEqual(first);
  });

  it('is not made again when it was deleted meanwhile', async () => {
    const key = randomUUID();
    const id = idIn(await send(author, key));
    expect((await author.call('delete', `/courses/${id}`)).status).toBe(200);
    const before = await stored();
    const again = await send(author, key);
    expect(again.status).toBe(409);
    expect(ErrorBody.parse(again.body).error).toMatchObject({
      code: 'conflict',
      details: [{ path: 'query.key' }],
    });
    expect(await stored()).toEqual(before);
    expect((await author.call('post', `/deleted-courses/${id}/restore`)).status).toBe(200);
    expect(idIn(await send(author, key))).toBe(id);
  });

  it('takes only an id for a key', async () => {
    expect((await send(author, 'once')).status).toBe(400);
  });
});

describe('a course that was made although the database did not say so', () => {
  /** Everything is saved, and then the connection breaks. `after`: how much is asked in vain then. */
  function loseAnswer(after = 0, meanwhile?: (courseId: string) => Promise<unknown>) {
    const real = w.db.transaction.bind(w.db);
    let lost = -1;
    vi.spyOn(w.db, 'transaction').mockImplementation(async (...given) => {
      if (lost >= 0 && lost < after) {
        lost += 1;
        throw new Error('the connection is closed');
      }
      const answer = await real(...given);
      if (lost < 0 && answer !== null && typeof answer === 'object' && 'hasModules' in answer) {
        lost = 0;
        await meanwhile?.((answer as { id: string }).id);
        throw new Error('the connection is closed');
      }
      return answer;
    });
  }

  it('is answered with, and keeps its files', async () => {
    loseAnswer();
    const res = await w.send(author, zip);
    expect(res.status).toBe(201);
    vi.restoreAllMocks();
    expect((await w.download(author, idIn(res))).equals(zip)).toBe(true);
  });

  it('keeps its files when it was deleted since, as it can come back', async () => {
    let id = '';
    loseAnswer(0, async (made) => {
      id = made;
      expect((await author.call('delete', `/courses/${id}`)).status).toBe(200);
    });
    const { status, body } = await w.send(author, zip);
    expect([status, body.error.code]).toEqual([409, 'conflict']);
    vi.restoreAllMocks();
    expect((await author.call('post', `/deleted-courses/${id}/restore`)).status).toBe(200);
    expect((await w.download(author, id)).equals(zip)).toBe(true);
  });

  it('keeps its files when nobody can say whether it is there', async () => {
    const key = randomUUID();
    loseAnswer(1);
    expect((await send(author, key)).status).toBe(500);
    vi.restoreAllMocks();
    const again = await send(author, key);
    expect(again.status).toBe(201);
    expect((await w.download(author, idIn(again))).equals(zip)).toBe(true);
  });
});
