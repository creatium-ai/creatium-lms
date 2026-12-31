import { request as httpRequest, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  COMPANY_HEADERS,
  CourseModules,
  LaunchResponse,
  LessonFile,
  LibraryItem,
  SavedPage,
} from '@open-lms/contracts';
import { findCourseModules, findLibraryItem, schema } from '@open-lms/db';
import { pageDoc, seedLessonFile } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import {
  docm,
  docx,
  oldOffice,
  pdf,
  PDF_TYPE,
  pptx,
  SLIDES_TYPE,
  WORD_TYPE,
} from '../../lesson-files/__tests__/file-bytes.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { STRETCH_BYTES } from '../../videos/range.js';
import { toCourseModules } from '../course-modules.js';
import { found } from '../library-shapes.js';

const { auditEvents, courseItems, courses, enrolments, lessonFiles, roleAssignments, users } =
  schema;
const MAX_BYTES = 200_000;
const MiB = 1024 ** 2;

const store = memoryMediaStore();
let w: World;
let author: Actor;
let stranger: Actor;

beforeAll(async () => {
  w = await openWorld({ media: store, lessonFileMaxBytes: MAX_BYTES });
  author = await w.actor(['author']);
  stranger = await w.actor(['author'], w.otherOrg);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
afterAll(() => w.close());

const upload = (bytes: Buffer, fileName = 'Safety rules.pdf', as = author) =>
  as.upload(
    `/lesson-files?${new URLSearchParams({ fileName })}`,
    bytes,
    'application/octet-stream',
    'post',
  );
const uploaded = async (bytes = pdf(), fileName?: string, as = author) => {
  const res = await upload(bytes, fileName, as);
  expect(res.status).toBe(201);
  return LessonFile.parse(res.body);
};
const codeOf = (res: { body: unknown }) => (res.body as { error?: { code: string } }).error?.code;
/** Everything that is left of uploads, in storage and in the database. */
const left = async () => [store.keys().length, await w.db.$count(lessonFiles)];

const get = (as: Actor, path: string, headers: Record<string, string> = {}) =>
  request(w.server)
    .get(path)
    .set({ authorization: `Bearer ${as.token}`, ...headers })
    .buffer(true)
    .parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });

/** A published course with the file as its one lesson, and someone who has it. */
async function readable(file: LessonFile) {
  const added = await author.call('post', '/courses', { title: 'Fire safety' });
  const { id: courseId } = added.body as { id: string };
  const item = { title: 'First', content: { kind: 'file', fileId: file.fileId.toUpperCase() } };
  const saved = await author.call('put', `/courses/${courseId}/modules`, {
    revision: 0,
    modules: [{ title: 'One', items: [item] }],
  });
  expect(saved.status).toBe(200);
  const [shown] = CourseModules.parse(saved.body).modules[0].items;
  expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBeLessThan(300);
  const learner = await w.actor();
  const [enrolment] = await w.db
    .insert(enrolments)
    .values({ organisationId: w.org, userId: learner.id, courseId })
    .returning();
  const at = `/me/courses/${courseId}/items/${shown.id}`;
  return { courseId, item: shown, learner, enrolmentId: enrolment.id, at };
}

describe('uploading a file for a lesson', () => {
  it.each([
    ['a PDF', pdf(), PDF_TYPE, 'Safety rules.pdf'],
    ['a Word file', docx(), WORD_TYPE, 'Größe.docx'],
    ['a slide deck', pptx(), SLIDES_TYPE, 'Deck.pptx'],
    // The name and what the sender calls it say nothing.
    ['a PDF under another name', pdf(), PDF_TYPE, 'notes.txt'],
  ])('keeps %s', async (_, bytes, contentType, fileName) => {
    const file = await uploaded(bytes, fileName);
    expect(file).toMatchObject({ fileName, byteSize: bytes.length, contentType });
    expect(store.keys()).toContain(`lesson-files/${w.org}/${file.fileId}`);
    const records = await w.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.targetId, file.fileId));
    expect(records).toMatchObject([{ action: 'lesson_file.uploaded', actorId: author.id }]);
  });

  it.each([
    ['a web page', Buffer.from('<!doctype html><script>alert(1)</script>')],
    ['a picture with scripts', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['a program', Buffer.concat([Buffer.from('MZ'), Buffer.alloc(4096)])],
    ['a plain zip', buildZip([{ name: 'a.txt', data: 'a' }])],
    ['a Word file with macros', docm()],
    ['an old Word file', oldOffice()],
    ['a PDF that was cut off', pdf().subarray(0, 40)],
    ['a Word file that was cut off', docx().subarray(0, 200)],
  ])('refuses %s called .pdf, and leaves nothing', async (_, bytes) => {
    const before = await left();
    const res = await upload(bytes);
    expect([res.status, codeOf(res)]).toEqual([415, 'unsupported_file']);
    const { message } = (res.body as { error: { message: string } }).error;
    expect(message).toMatch(/PDF.*Word.*\.docx.*PowerPoint.*\.pptx/);
    expect(await left()).toEqual(before);
  });

  it('refuses one that is empty, over the limit or without a name', async () => {
    const before = await left();
    const put = vi.spyOn(store, 'put');
    expect(codeOf(await upload(Buffer.alloc(0)))).toBe('unsupported_file');
    const large = await upload(Buffer.alloc(MAX_BYTES + 1));
    expect([large.status, codeOf(large)]).toEqual([413, 'payload_too_large']);
    expect(codeOf(await upload(pdf(), ' '))).toBe('validation_failed');
    expect(codeOf(await upload(pdf(), '../a.pdf'))).toBe('validation_failed');
    expect(put).not.toHaveBeenCalled();
    expect(await left()).toEqual(before);
  });

  it('refuses one that does not fit in what the company may store', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const before = await left();
    const full = await w.actor(['author']);
    const waiting = await seedLessonFile(w.db, w.org, { byteSize: MiB });
    const res = await upload(pdf(), undefined, full);
    expect([res.status, codeOf(res)]).toEqual([409, 'company_storage_limit']);
    await w.db.delete(lessonFiles).where(eq(lessonFiles.id, waiting));
    expect(await left()).toEqual(before);
  });

  it('is only for those who make courses', async () => {
    expect((await upload(pdf(), 'a.pdf', await w.actor(['learner']))).status).toBe(403);
  });

  it('keeps no file when an upload from an old tab is signed in to another company', async () => {
    const before = await left();
    const bytes = pdf('x'.repeat(128 * 1024));
    const res = await request(w.server)
      .post('/lesson-files?fileName=test.pdf')
      .set('authorization', `Bearer ${stranger.token}`)
      .set(COMPANY_HEADERS.page, w.org)
      .set('content-type', 'application/octet-stream')
      .send(bytes);

    expect([res.status, codeOf(res)]).toEqual([409, 'company_changed']);
    expect(await left()).toEqual(before);
  });

  it.each(['put', 'get'] as const)(
    'leaves nothing in use when storage fails to %s',
    async (part) => {
      const [objects, rows] = await left();
      vi.spyOn(store, part).mockRejectedValueOnce(new Error('down'));
      const res = await upload(pdf());
      expect([res.status, codeOf(res)]).toEqual([503, 'storage_unavailable']);
      const waiting = await w.db
        .delete(lessonFiles)
        .where(eq(lessonFiles.state, 'deleting'))
        .returning();
      // Bytes of a failed `put` may still appear, so its row waits for them.
      expect(waiting).toHaveLength(part === 'put' ? 1 : 0);
      expect(await left()).toEqual([objects, rows]);
    },
  );
});

describe('an upload that does not end well', () => {
  let server: Server;
  beforeAll(async () => {
    server = await new Promise<Server>((resolve) => {
      const listening = w.server.listen(0, '127.0.0.1', () => resolve(listening));
    });
  });
  afterAll(() => new Promise((done) => server.close(done)));

  const send = (headers: Record<string, string>) =>
    httpRequest({
      port: (server.address() as AddressInfo).port,
      host: '127.0.0.1',
      method: 'POST',
      path: '/lesson-files?fileName=a.pdf',
      headers: {
        authorization: `Bearer ${author.token}`,
        'content-type': 'application/octet-stream',
        ...headers,
      },
    });

  it('leaves nothing when the sender breaks off', async () => {
    const before = await left();
    const sent = send({ 'content-length': '5000' });
    sent.on('error', () => undefined);
    sent.write(pdf());
    await vi.waitFor(async () => {
      expect(await w.db.$count(lessonFiles, eq(lessonFiles.state, 'storing'))).toBe(1);
    });
    sent.destroy();
    await vi.waitFor(async () => expect(await left()).toEqual(before));
  });

  it('is refused when it does not say its size', async () => {
    const before = await left();
    const status = await new Promise((resolve) => {
      const sent = send({ 'transfer-encoding': 'chunked' });
      sent.on('response', (res) => resolve(res.resume().statusCode));
      sent.end(pdf());
    });
    expect(status).toBe(400);
    expect(await left()).toEqual(before);
  });
});

describe('a lesson that is a file', () => {
  it('is saved by its id, opened, and done only when the learner says so', async () => {
    const file = await uploaded(docx(), 'Rules.docx');
    const { courseId, item, learner, enrolmentId, at } = await readable(file);
    expect(item.content).toEqual({ kind: 'file', file });
    const read = await author.call('get', `/courses/${courseId}/modules`);
    expect(CourseModules.parse(read.body).modules[0].items).toEqual([item]);

    const launched = LaunchResponse.parse((await learner.call('post', `${at}/launch`)).body);
    expect(launched).toMatchObject({ content: { kind: 'file', file }, playback: null });
    const finished = async () => {
      const [row] = await w.db.select().from(enrolments).where(eq(enrolments.id, enrolmentId));
      return row.completedAt !== null;
    };
    expect((await get(learner, `${at}/file`)).status).toBe(200);
    expect(await finished()).toBe(false);
    const { attemptId } = launched.attempt;
    const { launchId } = launched;
    const done = await learner.call('post', `/me/attempts/${attemptId}/complete`, { launchId });
    expect(done.status).toBe(200);
    expect(await finished()).toBe(true);
  });

  it('is in the library too, and a course takes it from there', async () => {
    const file = await uploaded();
    const content = { kind: 'file', fileId: file.fileId };
    const added = await author.call('post', '/library-items', { title: 'Rules', content });
    expect(added.status).toBe(201);
    const item = LibraryItem.parse(added.body);
    expect(item.content).toEqual({ kind: 'file', file });
    const listed = await author.call('get', '/library-items?kind=file&forCourse=true');
    expect((listed.body as { items: object[] }).items).toEqual([item]);

    const course = await author.call('post', '/courses', { title: 'Another' });
    const { id } = course.body as { id: string };
    const saved = await author.call('put', `/courses/${id}/modules`, {
      revision: 0,
      modules: [{ title: 'One', items: [{ libraryItemId: item.id }] }],
    });
    expect(CourseModules.parse(saved.body).modules[0].items[0].content).toEqual(item.content);
    const read = await author.call('get', `/courses/${id}/content`);
    expect(read.body).toMatchObject({
      modules: [{ lessons: [{ kind: 'file', fileName: file.fileName }] }],
    });

    const newer = await uploaded(pptx(), 'Deck.pptx');
    const changed = await author.call('patch', `/library-items/${item.id}`, {
      content: { kind: 'file', fileId: newer.fileId },
    });
    expect(LibraryItem.parse(changed.body).content).toEqual({ kind: 'file', file: newer });
  });

  it('cannot be a file of another company, and says which lesson named it', async () => {
    const theirs = await uploaded(pdf(), 'theirs.pdf', stranger);
    const content = { kind: 'file', fileId: theirs.fileId };
    const course = await author.call('post', '/courses', { title: 'Mine' });
    const { id } = course.body as { id: string };
    const link = { title: 'A', content: { kind: 'link', url: 'https://example.test/a' } };
    const saved = await author.call('put', `/courses/${id}/modules`, {
      revision: 0,
      modules: [
        { title: 'One', items: [link] },
        { title: 'Two', items: [link, { title: 'B', content }] },
      ],
    });
    expect([saved.status, codeOf(saved)]).toEqual([404, 'not_found']);
    expect(saved.body).toMatchObject({
      error: { details: [{ path: 'modules.1.items.1.content.fileId' }] },
    });
    const added = await author.call('post', '/library-items', { title: 'B', content });
    expect(added).toMatchObject({
      status: 404,
      body: { error: { details: [{ path: 'content.fileId' }] } },
    });
    expect((await get(author, `/lesson-files/${theirs.fileId}/file`)).status).toBe(404);
  });
});

describe('a file for the place of a page', () => {
  it('is refused once someone wrote on the page since, until it is uploaded again', async () => {
    const written = await author.call('post', '/lesson-pages', { doc: pageDoc('First words') });
    const page = SavedPage.parse(written.body);
    const added = await author.call('post', '/courses', { title: 'Fire safety' });
    const { id: courseId } = added.body as { id: string };
    const put = (revision: number, modules: unknown) =>
      author.call('put', `/courses/${courseId}/modules`, { revision, modules });
    const content = { kind: 'page', pageId: page.id };
    const first = await put(0, [{ title: 'One', items: [{ title: 'Rules', content }] }]);
    const { revision, modules } = CourseModules.parse(first.body);
    const replacing = async () => {
      const { fileId } = await uploaded();
      const item = {
        id: modules[0].items[0].id,
        title: 'Rules',
        content: { kind: 'file', fileId },
      };
      return () => put(revision, [{ id: modules[0].id, title: 'One', items: [item] }]);
    };
    const early = await replacing();
    const changed = { revision: page.revision, doc: pageDoc('What a colleague wrote since') };
    expect((await author.call('put', `/lesson-pages/${page.id}`, changed)).status).toBe(200);

    const refused = await early();
    expect([refused.status, codeOf(refused)]).toEqual([409, 'item_changed']);
    expect(refused.body).toMatchObject({
      error: { details: [{ path: 'modules.0.items.0.content.fileId' }] },
    });
    const kept = await author.call('get', `/lesson-pages/${page.id}`);
    expect(kept.body).toMatchObject({ doc: changed.doc });
    const late = await replacing();
    expect((await late()).status).toBe(200);
  });
});

describe('reading the file', () => {
  it('is sent whole or by range, and shown in this LMS alone', async () => {
    const bytes = pdf('a'.repeat(300));
    const { learner, at } = await readable(await uploaded(bytes, 'Größe.pdf'));
    const whole = await get(learner, `${at}/file`);
    expect(whole.status).toBe(200);
    expect(bytes.equals(whole.body as Buffer)).toBe(true);
    expect(whole.headers).toMatchObject({
      'accept-ranges': 'bytes',
      'cache-control': 'private, no-store',
      'content-disposition': `inline; filename="Gr__e.pdf"; filename*=UTF-8''Gr%C3%B6%C3%9Fe.pdf`,
      'content-length': String(bytes.length),
      'content-type': PDF_TYPE,
      'cross-origin-resource-policy': 'same-origin',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
    });
    expect(whole.headers['content-security-policy']).toMatch(/^default-src 'none'; /);

    const part = await get(learner, `${at}/file`, { range: 'bytes=0-7' });
    expect([part.status, (part.body as Buffer).toString()]).toEqual([206, '%PDF-1.7']);
    expect(part.headers['content-range']).toBe(`bytes 0-7/${bytes.length}`);
    const past = await get(learner, `${at}/file`, { range: 'bytes=99999-' });
    expect(past.status).toBe(416);
    const saved = await get(learner, `${at}/file?download=true`);
    expect(saved.headers['content-disposition']).toMatch(/^attachment; /);
  });

  it('is sent to its author to save, when a browser cannot show it', async () => {
    const { fileId } = await uploaded(pptx(), 'Deck.pptx');
    const res = await get(author, `/lesson-files/${fileId}/file`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe(SLIDES_TYPE);
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="Deck.pptx"/);
    expect((await get(await w.actor(['learner']), `/lesson-files/${fileId}/file`)).status).toBe(
      403,
    );
    expect((await get(stranger, `/lesson-files/${fileId}/file`)).status).toBe(404);
  });

  it('says so when it is not the file the page was opened with', async () => {
    const file = await uploaded();
    const { learner, at } = await readable(file);
    const other = await uploaded();
    expect((await get(learner, `${at}/file?fileId=${file.fileId.toUpperCase()}`)).status).toBe(200);
    const changed = await get(learner, `${at}/file?fileId=${other.fileId}`);
    expect(changed.status).toBe(409);
    expect(JSON.parse((changed.body as Buffer).toString())).toMatchObject({
      error: { code: 'conflict' },
    });
    // Whoever may not open the lesson learns nothing of it.
    const outside = await get(await w.actor(), `${at}/file?fileId=${other.fileId}`);
    expect(outside.status).toBe(404);
    expect((await get(learner, `${at}/file?fileId=nothing`)).status).toBe(400);
  });

  describe('that is large', () => {
    /** A file of two stretches. Once the first is read, `change` happens. */
    async function whileReading(change: () => Promise<unknown>) {
      const byteSize = STRETCH_BYTES + 1000;
      const fileId = await seedLessonFile(w.db, w.org, { byteSize });
      const kept = await uploaded();
      const key = `lesson-files/${w.org}/${fileId}`;
      const contentType = PDF_TYPE;
      await store.put(key, Readable.from([Buffer.alloc(byteSize)]), {
        length: byteSize,
        contentType,
      });
      const { get: read } = store;
      const asked = vi.spyOn(store, 'get').mockImplementationOnce(async (...args) => {
        const found = await read(...args);
        await change();
        return found;
      });
      return { file: { ...kept, fileId }, asked };
    }
    const brokenOff = (as: Actor, path: string) =>
      expect(get(as, path).then(({ status }) => status)).rejects.toThrow(/aborted|hang up/);

    it('ends for a learner once the lesson has another file', async () => {
      const other = await uploaded();
      let itemId = '';
      const { file, asked } = await whileReading(() =>
        w.db.update(courseItems).set({ fileId: other.fileId }).where(eq(courseItems.id, itemId)),
      );
      const { learner, at, item } = await readable(file);
      itemId = item.id;
      await brokenOff(learner, `${at}/file`);
      expect(asked).toHaveBeenCalledTimes(1);
    });

    it('ends for a learner once the lesson waits for another', async () => {
      let courseId = '';
      let itemId = '';
      const { file, asked } = await whileReading(async () => {
        const [{ moduleId }] = await w.db
          .update(courseItems)
          .set({ position: 1 })
          .where(eq(courseItems.id, itemId))
          .returning();
        await w.db.insert(courseItems).values({
          organisationId: w.org,
          courseId,
          moduleId,
          position: 0,
          kind: 'link',
          title: 'First',
          contentUrl: 'https://example.test/first',
          completionRule: 'on_confirm',
        });
        await w.db.update(courses).set({ inOrder: true }).where(eq(courses.id, courseId));
      });
      const { learner, at, ...made } = await readable(file);
      courseId = made.courseId;
      itemId = made.item.id;
      await brokenOff(learner, `${at}/file`);
      expect(asked).toHaveBeenCalledTimes(1);
      // From the start it is refused too, and once the lesson was launched it stays open.
      expect((await get(learner, `${at}/file`)).status).toBe(404);
      expect((await learner.call('post', `${at}/launch`)).status).toBe(409);
      await w.db.update(courses).set({ inOrder: false }).where(eq(courses.id, courseId));
      expect((await learner.call('post', `${at}/launch`)).status).toBe(200);
      await w.db.update(courses).set({ inOrder: true }).where(eq(courses.id, courseId));
      expect((await get(learner, `${at}/file`)).status).toBe(200);
    });

    it.each([
      [
        'may not make courses any more',
        (id: string) => w.db.delete(roleAssignments).where(eq(roleAssignments.userId, id)),
      ],
      [
        'is deactivated',
        (id: string) => {
          const gone = { status: 'deactivated', deactivatedAt: new Date() } as const;
          return w.db.update(users).set(gone).where(eq(users.id, id));
        },
      ],
    ])('ends for an author who %s', async (_, change) => {
      const reader = await w.actor(['author']);
      const { file, asked } = await whileReading(() => change(reader.id));
      await brokenOff(reader, `/lesson-files/${file.fileId}/file`);
      expect(asked).toHaveBeenCalledTimes(1);
    });

    it('ends for an admin without a code who is an author no more', async () => {
      vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
      const reader = await w.actor(['admin', 'author']);
      const { file, asked } = await whileReading(() =>
        w.db
          .delete(roleAssignments)
          .where(and(eq(roleAssignments.userId, reader.id), eq(roleAssignments.role, 'author'))),
      );
      await brokenOff(reader, `/lesson-files/${file.fileId}/file`);
      expect(asked).toHaveBeenCalledTimes(1);
    });

    it('goes on to the end when nothing changed', async () => {
      const { file, asked } = await whileReading(() => Promise.resolve());
      const res = await get(author, `/lesson-files/${file.fileId}/file`);
      expect((res.body as Buffer).length).toBe(STRETCH_BYTES + 1000);
      expect(asked).toHaveBeenCalledTimes(2);
    });
  });

  it('is told of as it was when the lessons were read, though the clean-up took it since', async () => {
    const file = await uploaded();
    const { courseId } = await readable(file);
    const content = { kind: 'file', fileId: file.fileId };
    const added = await author.call('post', '/library-items', { title: 'Rules', content });
    const { id } = LibraryItem.parse(added.body);
    const course = await findCourseModules(w.db, w.org, courseId);
    const item = await findLibraryItem(w.db, w.org, id);
    const mine = eq(lessonFiles.id, file.fileId);
    await w.db.update(lessonFiles).set({ state: 'deleting' }).where(mine);
    const shown = await toCourseModules(w.db, w.org, course!);
    expect(shown.modules[0].items[0].content).toMatchObject({ file });
    expect(found(item).content).toMatchObject({ file });
  });

  it('is not there while the only course that has it is deleted, and is when it comes back', async () => {
    const file = await uploaded();
    const content = { kind: 'file', fileId: file.fileId };
    const items = [{ title: 'First', content }];
    const added = await author.call('post', '/courses', { title: 'Fire safety' });
    const { id: courseId } = added.body as { id: string };
    const saveIn = (id: string) =>
      author.call('put', `/courses/${id}/modules`, {
        revision: 0,
        modules: [{ title: 'One', items }],
      });
    expect((await saveIn(courseId)).status).toBe(200);
    const read = async () => (await get(author, `/lesson-files/${file.fileId}/file`)).status;
    expect(await read()).toBe(200);

    expect((await author.call('delete', `/courses/${courseId}`)).status).toBe(200);
    expect(await read()).toBe(404);
    expect((await saveIn(courseId)).status).toBe(404);
    const second = await author.call('post', '/courses', { title: 'Another' });
    const refused = await saveIn((second.body as { id: string }).id);
    expect([refused.status, codeOf(refused)]).toEqual([404, 'not_found']);
    const inLibrary = await author.call('post', '/library-items', { title: 'Rules', content });
    expect([inLibrary.status, codeOf(inLibrary)]).toEqual([404, 'not_found']);

    expect((await author.call('post', `/deleted-courses/${courseId}/restore`)).status).toBe(200);
    expect(await read()).toBe(200);
    const modules = await author.call('get', `/courses/${courseId}/modules`);
    expect(CourseModules.parse(modules.body).modules[0].items[0].content).toMatchObject({ file });
  });

  it('is not there for anyone who does not have the course right now', async () => {
    const { courseId, learner, enrolmentId, at } = await readable(await uploaded());
    const notFound = async (as: Actor) => {
      const res = await get(as, `${at}/file`);
      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toContain('application/json');
    };
    await notFound(await w.actor());
    await notFound(author);
    await notFound(stranger);
    const change = (values: Partial<typeof enrolments.$inferInsert>) =>
      w.db.update(enrolments).set(values).where(eq(enrolments.id, enrolmentId));
    await change({ removedAt: new Date() });
    await notFound(learner);
    await change({ removedAt: null });
    expect((await get(learner, `${at}/file`)).status).toBe(200);
    await author.call('post', `/courses/${courseId}/unpublish`);
    await notFound(learner);
  });
});
