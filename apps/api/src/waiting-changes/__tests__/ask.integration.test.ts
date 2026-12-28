import { MAX_WAITING_CHANGES, schema } from '@open-lms/db';
import { seedOrganisation } from '@open-lms/db/testing';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Assistant, WEB } from '../../mcp/__tests__/draft-world.js';
import { openWaitingWorld, type WaitingWorld } from './world.js';

const { auditEvents, waitingCourseChanges } = schema;

let w: WaitingWorld;
let author: Assistant;
beforeAll(async () => {
  w = await openWaitingWorld();
  author = await w.assistantOf();
});
afterAll(() => w.close());

type Live = Awaited<ReturnType<WaitingWorld['live']>>;

/** One call of each tool, from what was just read. */
async function callsOn({ courseId, second, link, pageId }: Live): Promise<[string, object][]> {
  const { revision, detailsRevision } = await author.read(courseId);
  const lesson = { courseId, revision, moduleId: second, title: 'New' };
  const part = { pageRevision: 1, from: 0, nextBlock: null };
  return [
    ['update_course_details', { courseId, detailsRevision, title: 'New' }],
    ['add_module', { courseId, revision, title: 'New' }],
    ['rename_or_move_module', { courseId, revision, moduleId: second, title: 'New' }],
    ['add_page_lesson', { ...lesson, markdown: 'New' }],
    ['update_page_lesson', { courseId, pageId, ...part, markdown: 'New' }],
    ['add_link_lesson', { ...lesson, url: 'https://example.test/exits' }],
    ['rename_or_move_lesson', { courseId, revision, lessonId: link, title: 'New' }],
  ];
}

const waitingIn = (courseId: string) =>
  w.db.select().from(waitingCourseChanges).where(eq(waitingCourseChanges.courseId, courseId));

describe('an assistant that changes a published course', () => {
  it('is told by every tool that the change waits, and the course stays as it was', async () => {
    const tools = (await callsOn(await w.live())).map(([name]) => name);
    for (const [at, name] of tools.entries()) {
      const course = await w.live();
      const before = await author.read(course.courseId);
      const [, args] = (await callsOn(course))[at];

      const { failed, body, text } = await author.call(name, args);

      expect(failed, `${name}: ${text}`).toBe(false);
      expect(body, name).toEqual({
        courseId: course.courseId,
        link: `${WEB}/admin/courses/${course.courseId}`,
        waiting: {
          id: expect.any(String),
          message: expect.stringMatching(/nothing has changed yet/),
        },
      });
      expect(await author.read(course.courseId), name).toEqual(before);
      expect(await waitingIn(course.courseId), name).toHaveLength(1);
    }
  });

  it('asks once when it asks for the same again, as after a lost answer', async () => {
    const [[name, args]] = await callsOn(await w.live());
    const first = await author.call(name, args);
    expect((await author.call(name, args)).body).toEqual(first.body);
  });

  it('still changes a draft at once', async () => {
    const { courseId } = await w.draft();
    const { revision } = await author.read(courseId);
    const { body } = await author.call('add_module', { courseId, revision, title: 'New' });
    expect(body).toMatchObject({ courseId, moduleId: expect.any(String) });
    expect(await waitingIn(courseId)).toEqual([]);
  });

  it('is recorded and logged by its ids, and never with a word of it', async () => {
    const { courseId } = await w.live();
    const { detailsRevision } = await author.read(courseId);
    const before = w.logLines().length;
    const args = { courseId, detailsRevision, title: 'Secret title' };
    const { waiting } = (await author.call('update_course_details', args)).body as {
      waiting: { id: string };
    };

    const lines = w.logLines().slice(before);
    expect(lines).toContainEqual(
      expect.objectContaining({
        msg: 'course change waits',
        change: 'details',
        courseId,
        changeId: waiting.id,
        assistant: 'claude',
      }),
    );
    expect(JSON.stringify(lines)).not.toMatch(/Secret|Fire safety/);
    const about = and(eq(auditEvents.targetId, courseId), eq(auditEvents.actorId, author.id));
    expect(await w.db.select().from(auditEvents).where(about)).toMatchObject([
      { action: 'course.change_waiting', via: 'claude', details: { changeId: waiting.id } },
    ]);
  });
});

describe('a change that does not wait', () => {
  const refusal = async (name: string, args: object) => (await author.call(name, args)).body.error;

  it('was made from what is something else by now', async () => {
    const course = await w.live();
    const calls = await callsOn(course);
    await w.change(course.courseId, { title: 'Smoke', modulesRevision: 7 });
    for (const [name, args] of calls.filter(([name]) => name !== 'update_page_lesson')) {
      expect((await refusal(name, args))?.message, name).toMatch(/Someone changed/);
    }
    const [, args] = calls.find(([name]) => name === 'update_page_lesson') ?? [];
    const old = await refusal('update_page_lesson', { ...args, pageRevision: 2 });
    expect(old?.code).toBe('page_changed');
    expect(await waitingIn(course.courseId)).toEqual([]);
  });

  it('names what is not there, or has text that no page takes', async () => {
    const { courseId, second: moduleId } = await w.live();
    const { revision } = await author.read(courseId);
    const at = { courseId, revision, title: 'New' };
    const gone = { ...at, moduleId: crypto.randomUUID() };
    expect((await refusal('rename_or_move_module', gone))?.code).toBe('not_found');
    const table = { ...at, moduleId, markdown: '| a | b |\n|---|---|\n| 1 | 2 |' };
    expect((await refusal('add_page_lesson', table))?.code).toBe('validation_failed');
    expect(await waitingIn(courseId)).toEqual([]);
  });

  it('asks for what the course is already', async () => {
    const { courseId } = await w.live();
    const { detailsRevision, title } = await author.read(courseId);
    const same = await refusal('update_course_details', { courseId, detailsRevision, title });
    expect(same?.message).toMatch(/nothing to change/);
  });

  it('comes while another one of the same thing waits, or while many wait', async () => {
    const course = await w.live();
    const { courseId } = course;
    const calls = await callsOn(course);
    await author.call(...calls[1]);
    expect((await refusal(...calls[2]))?.message).toMatch(/already waits/);

    const row = { organisationId: w.org, courseId, change: {}, via: 'claude' as const };
    const others = Array.from({ length: MAX_WAITING_CHANGES - 1 }, () => ({
      ...row,
      about: `page:${crypto.randomUUID()}`,
    }));
    await w.db.insert(waitingCourseChanges).values(others);
    expect((await refusal(...calls[0]))?.message).toMatch(/20 changes already wait/);
  });

  it('comes from a person and not through an assistant: they change it in the LMS', async () => {
    const { courseId } = await w.live();
    const { revision } = await author.read(courseId);
    const { app } = await w.personOf();
    const answer = await request(app)
      .post(`/courses/${courseId}/draft/modules`)
      .send({ revision, title: 'New' });
    expect(answer.status).toBe(409);
    expect(await waitingIn(courseId)).toEqual([]);
  });

  it('is for a course of another company', async () => {
    const theirs = await w.live(await seedOrganisation(w.db));
    const args = { courseId: theirs.courseId, revision: 0, title: 'New' };
    expect((await refusal('add_module', args))?.code).toBe('not_found');
    expect(await waitingIn(theirs.courseId)).toEqual([]);
  });
});
