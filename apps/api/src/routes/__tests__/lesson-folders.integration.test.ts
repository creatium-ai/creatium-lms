import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseContentForAssistant,
  CourseModules,
  LaunchResponse,
  LessonFile,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { docx, pdf, pptx } from '../../lesson-files/__tests__/file-bytes.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';

const { courseItems, enrolments } = schema;

let w: World;
let author: Actor;
let files: LessonFile[];

beforeAll(async () => {
  w = await openWorld({ media: memoryMediaStore() });
  author = await w.actor(['author']);
  files = [
    await uploaded(pdf(), 'Rules.pdf'),
    await uploaded(docx(), 'Notes.docx'),
    await uploaded(pptx(), 'Deck.pptx'),
  ];
});
afterAll(() => w.close());

async function uploaded(bytes: Buffer, fileName: string): Promise<LessonFile> {
  const query = new URLSearchParams({ fileName });
  const type = 'application/octet-stream';
  const res = await author.upload(`/lesson-files?${query}`, bytes, type, 'post');
  return LessonFile.parse(res.body);
}

/** A published course with these files as its one lesson, and someone who has it. */
async function readable([first, ...more]: LessonFile[]) {
  const added = await author.call('post', '/courses', { title: 'Fire safety' });
  const { id: courseId } = added.body as { id: string };
  const moreFileIds = more.map(({ fileId }) => fileId.toUpperCase());
  const content = { kind: 'file', fileId: first.fileId, moreFileIds };
  const saved = await author.call('put', `/courses/${courseId}/modules`, {
    revision: 0,
    modules: [{ title: 'One', items: [{ title: 'Papers', content }] }],
  });
  expect(saved.status).toBe(200);
  const [item] = CourseModules.parse(saved.body).modules[0].items;
  expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBeLessThan(300);
  const learner = await w.actor();
  await w.db.insert(enrolments).values({ organisationId: w.org, userId: learner.id, courseId });
  return { courseId, item, learner, at: `/me/courses/${courseId}/items/${item.id}` };
}

const isFinished = async (courseId: string, learner: Actor) => {
  const mine = and(eq(enrolments.courseId, courseId), eq(enrolments.userId, learner.id));
  const [row] = await w.db.select().from(enrolments).where(mine);
  return row.completedAt !== null;
};

describe('a lesson with several files', () => {
  it('tells them in order, and is done as soon as it is opened', async () => {
    const { courseId, item, learner, at } = await readable(files);
    const content = { kind: 'file', file: files[0], more: files.slice(1) };
    expect(item.content).toEqual(content);
    expect(await isFinished(courseId, learner)).toBe(false);
    const launched = LaunchResponse.parse((await learner.call('post', `${at}/launch`)).body);
    expect(launched.content).toEqual(content);
    expect(launched.attempt.completedAt).not.toBeNull();
    expect(await isFinished(courseId, learner)).toBe(true);
  });

  it('with one file left waits for the learner again', async () => {
    const { courseId, learner, at } = await readable([files[0]]);
    await learner.call('post', `${at}/launch`);
    expect(await isFinished(courseId, learner)).toBe(false);
  });

  it('is done when they say so for somebody who began it with one file', async () => {
    const { courseId, item, learner, at } = await readable([files[0]]);
    const { attempt } = LaunchResponse.parse((await learner.call('post', `${at}/launch`)).body);
    const more = { moreFileIds: [files[1].fileId], completionRule: 'on_open' } as const;
    await w.db.update(courseItems).set(more).where(eq(courseItems.id, item.id));
    const done = await learner.call('post', `/me/attempts/${attempt.attemptId}/complete`);
    expect(done.status).toBe(200);
    expect(await isFinished(courseId, learner)).toBe(true);
  });

  it('tells an assistant what each file is called', async () => {
    const { courseId } = await readable(files);
    const { body } = await author.call('get', `/courses/${courseId}/content`);
    const [lesson] = CourseContentForAssistant.parse(body).modules[0].lessons;
    const [fileName, ...moreFileNames] = files.map((file) => file.fileName);
    expect(lesson).toMatchObject({ fileName, moreFileNames });
  });

  it('gives each file to who is enrolled, and to nobody once they are not', async () => {
    const { courseId, learner, at } = await readable(files);
    const sent = async (query = '', who = learner) => {
      const { status, headers } = await who.call('get', `${at}/file${query}`);
      return [status, String(headers['content-disposition']).split("''")[1]];
    };
    expect(await sent()).toEqual([200, 'Rules.pdf']);
    for (const { fileId, fileName } of files) {
      expect(await sent(`?fileId=${fileId}`)).toEqual([200, fileName]);
    }
    const last = `?fileId=${files[2].fileId}`;
    expect((await sent(last, await w.actor()))[0]).toBe(404);
    const mine = and(eq(enrolments.courseId, courseId), eq(enrolments.userId, learner.id));
    await w.db.delete(enrolments).where(mine);
    expect((await sent(last))[0]).toBe(404);
  });

  it('does not give a file that was taken out of it', async () => {
    const { item, learner, at } = await readable(files);
    const change = { moreFileIds: [files[1].fileId] };
    await w.db.update(courseItems).set(change).where(eq(courseItems.id, item.id));
    const answer = await learner.call('get', `${at}/file?fileId=${files[2].fileId}`);
    expect(answer.status).toBe(409);
  });

  it('refuses a file that is not there, and says in which lesson', async () => {
    const added = await author.call('post', '/courses', { title: 'Another' });
    const { id } = added.body as { id: string };
    const moreFileIds = ['3f1c7a52-9d0e-4b8a-8c11-2a5b6c7d8e9f'];
    const content = { kind: 'file', fileId: files[0].fileId, moreFileIds };
    const refused = await author.call('put', `/courses/${id}/modules`, {
      revision: 0,
      modules: [{ title: 'One', items: [{ title: 'Papers', content }] }],
    });
    expect(refused.status).toBe(404);
    expect(refused.body).toMatchObject({
      error: { details: [{ path: 'modules.0.items.0.content.fileId' }] },
    });
  });
});
