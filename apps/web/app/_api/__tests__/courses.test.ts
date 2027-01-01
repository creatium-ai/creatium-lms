// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { aCourse, aLearner, anEnrolment, COURSE_ID, LEARNER_ID } from '../../../test/courses';
import {
  changeCourseTool,
  createCourse,
  createToolCourse,
  enrolPerson,
  fetchCourse,
  fetchCourseLearners,
  deleteCourse,
  fetchCourses,
  fetchReportCourses,
  removeEnrolment,
  setCoursePublished,
  updateCourse,
} from '../courses';
import { saveCoursePicture } from '../course-pictures';
import { fetchLessonHistory } from '../lesson-history';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

function answering(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}
const session = (send: typeof fetch) => ({ token: 't', baseUrl: 'http://api.test', fetch: send });
const sent = (send: ReturnType<typeof answering>): [string, RequestInit] =>
  send.mock.calls[0] as unknown as [string, RequestInit];
const request = (send: ReturnType<typeof answering>) => {
  const [url, init] = sent(send);
  return [init.method, url];
};
const COURSE = aCourse();
const ONE = `http://api.test/courses/${COURSE_ID}`;

describe('the courses API: reading', () => {
  it('asks for a page of courses with the query it is given', async () => {
    const send = answering(200, { items: [COURSE], nextCursor: null });
    const result = await fetchCourses('search=price&limit=24', session(send));
    expect(request(send)).toEqual(['GET', 'http://api.test/courses?search=price&limit=24']);
    expect(result).toEqual({ ok: true, data: { items: [COURSE], nextCursor: null } });
  });

  it('reads a course with no content, as one from before courses had content', async () => {
    const legacy = aCourse({ content: null, published: false });
    const send = answering(200, legacy);
    expect(await fetchCourse(COURSE_ID, session(send))).toEqual({ ok: true, data: legacy });
  });

  it('keeps an id from reaching into another path', async () => {
    const send = answering(404, { error: { code: 'not_found', message: 'x', requestId: 'r' } });
    const result = await fetchCourse('../me', session(send));
    expect(sent(send)[0]).toBe('http://api.test/courses/..%2Fme');
    expect(result).toMatchObject({ ok: false, kind: 'not_found' });
  });

  it('reads a course of a type this build does not know, and the rest of its page', async () => {
    const odd = { ...COURSE, content: { kind: 'podcast', feed: 'https://x.example.org' } };
    const other = { kind: 'other' };
    expect(await fetchCourse(COURSE_ID, session(answering(200, odd)))).toMatchObject({
      ok: true,
      data: { title: COURSE.title, content: other },
    });
    const page = answering(200, { items: [odd, COURSE], nextCursor: null });
    expect(await fetchCourses('limit=24', session(page))).toMatchObject({
      ok: true,
      data: { items: [{ content: other }, { content: COURSE.content }] },
    });
  });

  it('does not take a known type with details missing for a new one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = { ...COURSE, content: { kind: 'link' } };
    const answer = await fetchCourse(COURSE_ID, session(answering(200, broken)));
    expect(answer).toMatchObject({ kind: 'unreadable' });
  });

  it('asks for the lesson history of just the selected learner and course', async () => {
    const data = { items: [{ id: COURSE_ID, title: 'Tour', attempt: null }] };
    const send = answering(200, data);
    const result = await fetchLessonHistory(COURSE_ID, LEARNER_ID, session(send));
    expect(request(send)).toEqual([
      'GET',
      `http://api.test/progress/courses/${COURSE_ID}/learners/${LEARNER_ID}/lessons`,
    ]);
    expect(result).toEqual({ ok: true, data });
  });

  it('asks the progress routes for the courses to report on and their learners', async () => {
    const cover = { coverPhoto: 'team-table', coverVersion: null };
    const course = { id: COURSE_ID, title: 'A', published: true, ...cover };
    const page = { items: [{ ...course, learners: 3, completed: 1 }], nextCursor: null };
    const list = answering(200, page);
    const listed = await fetchReportCourses('limit=24', session(list));
    expect(listed).toEqual({ ok: true, data: page });
    expect(request(list)).toEqual(['GET', 'http://api.test/progress/courses?limit=24']);
    const learners = answering(200, { items: [aLearner()], nextCursor: 'n' });
    const result = await fetchCourseLearners(COURSE_ID, 'limit=50', session(learners));
    expect(request(learners)).toEqual([
      'GET',
      `http://api.test/progress/courses/${COURSE_ID}/learners?limit=50`,
    ]);
    expect(result).toEqual({ ok: true, data: { items: [aLearner()], nextCursor: 'n' } });
  });
});

describe('the courses API: changes', () => {
  it('creates a course with its content', async () => {
    const send = answering(201, COURSE);
    const body = {
      title: 'Handling price objections',
      content: {
        kind: 'link' as const,
        url: 'https://learn.example.org/price',
        completionRule: 'on_confirm' as const,
      },
    };
    await createCourse(body, session(send));
    expect(request(send)).toEqual(['POST', 'http://api.test/courses']);
    expect(sent(send)[1].body).toBe(JSON.stringify(body));
  });

  it('changes only what it is given', async () => {
    const send = answering(200, COURSE);
    await updateCourse(COURSE_ID, { title: 'New title' }, session(send));
    expect(request(send)).toEqual(['PATCH', ONE]);
    expect(sent(send)[1].body).toBe('{"title":"New title"}');
  });

  it('publishes and unpublishes', async () => {
    const on = answering(200, COURSE);
    await setCoursePublished(COURSE_ID, true, 4, session(on));
    expect(request(on)).toEqual(['POST', `${ONE}/publish`]);
    expect(sent(on)[1].body).toBe('{"revision":4}');
    const off = answering(200, aCourse({ published: false }));
    await setCoursePublished(COURSE_ID, false, undefined, session(off));
    expect(request(off)).toEqual(['POST', `${ONE}/unpublish`]);
    expect(sent(off)[1].body).toBeUndefined();
  });

  it.each(['conflict', 'modules_changed'])('says why a publish was refused: %s', async (code) => {
    const send = answering(409, { error: { code, message: 'x', requestId: 'r' } });
    expect(await setCoursePublished(COURSE_ID, true, 4, session(send))).toMatchObject({
      ok: false,
      kind: code,
    });
  });

  it('deletes a course, and says a refused delete is a conflict', async () => {
    const gone = answering(200, { id: COURSE_ID });
    expect(await deleteCourse(COURSE_ID, false, session(gone))).toMatchObject({ ok: true });
    expect(request(gone)).toEqual(['DELETE', `${ONE}?wasPublished=false`]);
    const kept = answering(409, { error: { code: 'conflict', message: 'x', requestId: 'r' } });
    expect(await deleteCourse(COURSE_ID, true, session(kept))).toMatchObject({ kind: 'conflict' });
  });

  it('sends a picture, with whether the page showed a published course when it knows', async () => {
    const picture = { contentType: 'image/png', data: 'eA==' } as const;
    const send = answering(200, COURSE);
    await saveCoursePicture(COURSE_ID, picture, false, session(send));
    expect(request(send)).toEqual(['PUT', `${ONE}/picture?wasPublished=false`]);
    expect(JSON.parse(String(sent(send)[1].body))).toEqual(picture);
    const silent = answering(200, COURSE);
    await saveCoursePicture(COURSE_ID, picture, undefined, session(silent));
    expect(request(silent)).toEqual(['PUT', `${ONE}/picture`]);
  });

  it('enrols and removes one person', async () => {
    const put = answering(200, anEnrolment());
    await enrolPerson(COURSE_ID, LEARNER_ID, undefined, session(put));
    expect(request(put)).toEqual(['PUT', `${ONE}/enrolments/${LEARNER_ID}`]);
    const del = answering(200, anEnrolment({ removedAt: '2026-11-04T00:00:00.000Z' }));
    await removeEnrolment(COURSE_ID, LEARNER_ID, session(del));
    expect(request(del)).toEqual(['DELETE', `${ONE}/enrolments/${LEARNER_ID}`]);
    const reviewed = answering(200, anEnrolment());
    const review = 'a'.repeat(64);
    await removeEnrolment(COURSE_ID, LEARNER_ID, session(reviewed), review);
    expect(request(reviewed)).toEqual([
      'DELETE',
      `${ONE}/enrolments/${LEARNER_ID}?review=${review}`,
    ]);
  });
});

describe('the courses API: a course that is an outside tool', () => {
  const content = { kind: 'lti' as const, toolId: COURSE_ID };

  it('is added, and gets another tool', async () => {
    const add = answering(201, COURSE);
    expect((await createToolCourse({ title: 'Call', content }, session(add))).ok).toBe(true);
    expect(request(add)).toEqual(['POST', 'http://api.test/courses']);
    const change = answering(200, COURSE);
    expect((await changeCourseTool(COURSE_ID, { content }, session(change))).ok).toBe(true);
    expect(request(change)).toEqual(['PATCH', ONE]);
    expect(JSON.parse(String(sent(change)[1].body))).toEqual({ content });
  });

  it('includes the original outside tool in the same PATCH', async () => {
    const change = answering(200, COURSE);
    const was = { content: { ...content, url: 'https://tool.example.org/first' } };
    const body = { content, was };
    await changeCourseTool(COURSE_ID, body, session(change));
    expect(JSON.parse(String(sent(change)[1].body))).toEqual(body);
  });

  it('tells a server that opens no tools from one that fails', async () => {
    const off = answering(503, { error: { code: 'lti_unavailable', message: 'x' } });
    const refused = { ok: false, kind: 'tools_off' };
    expect(await createToolCourse({ title: 'Call', content }, session(off))).toEqual(refused);
    expect(await changeCourseTool(COURSE_ID, { content }, session(off))).toEqual(refused);
  });
});
