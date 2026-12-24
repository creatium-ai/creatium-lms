import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Course, ErrorBody, MyCourse, MyCourseList, MyOutline } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, stored as rows } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const OBJECTIVES = ['Open with a question that matters', 'End with a clear next step'];
const TOO_MANY = Array.from({ length: 9 }, (_, at) => `Objective ${at + 1}`);

let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
});

afterAll(async () => {
  await w.close();
});

const objectivesOf = async (id: string) => (await rows.course(w.db, id)).objectives;
const taught = (over = {}) => seedCourse(w.db, w.org, { objectives: OBJECTIVES, ...over });

describe('POST /courses with learning objectives', () => {
  it('stores them trimmed and in order, without the empty lines', async () => {
    const sent = [` ${OBJECTIVES[0]} `, '', OBJECTIVES[1]];
    const res = await author.call('post', '/courses', { title: 'New', objectives: sent });

    expect(res.status).toBe(201);
    expect(Course.parse(res.body).objectives).toEqual(OBJECTIVES);
    expect(await objectivesOf(res.body.id)).toEqual(OBJECTIVES);
  });

  it('answers a course made without them as having none', async () => {
    const res = await author.call('post', '/courses', { title: 'Plain' });
    expect(Course.parse(res.body).objectives).toEqual([]);
  });

  it.each([
    ['too many', TOO_MANY],
    ['a line that is too long', ['a'.repeat(161)]],
  ])('refuses %s, and stores nothing', async (_, objectives) => {
    const title = `Refused ${crypto.randomUUID()}`;
    const res = await author.call('post', '/courses', { title, objectives });

    expect(res.status).toBe(400);
    expect(ErrorBody.parse(res.body).error.code).toBe('validation_failed');
    expect(await rows.coursesTitled(w.db, title)).toEqual([]);
  });
});

describe('PATCH /courses/:courseId with learning objectives', () => {
  it('replaces them, and leaves the rest as it was', async () => {
    const id = await taught({ description: 'About' });
    const res = await author.call('patch', `/courses/${id}`, { objectives: ['One thing'] });

    expect(res.status).toBe(200);
    expect(Course.parse(res.body)).toMatchObject({
      objectives: ['One thing'],
      description: 'About',
    });
    const read = await author.call('get', `/courses/${id}`);
    expect(Course.parse(read.body).objectives).toEqual(['One thing']);
  });

  it('takes them away with an empty list, and keeps them when they are not mentioned', async () => {
    const id = await taught();
    await author.call('patch', `/courses/${id}`, { title: 'Renamed' });
    expect(await objectivesOf(id)).toEqual(OBJECTIVES);

    await author.call('patch', `/courses/${id}`, { objectives: [] });
    expect(await objectivesOf(id)).toEqual([]);
  });

  it('refuses too many, and keeps what it had', async () => {
    const id = await taught();
    const res = await author.call('patch', `/courses/${id}`, { objectives: TOO_MANY });
    expect(res.status).toBe(400);
    expect(await objectivesOf(id)).toEqual(OBJECTIVES);
  });

  it('is for whoever may change the course, in their own organisation', async () => {
    const id = await taught();
    const other = await seedCourse(w.db, w.otherOrg);
    const reader = await w.actor(['manager']);
    const change = { objectives: ['Changed'] };

    expect((await reader.call('patch', `/courses/${id}`, change)).status).toBe(403);
    expect((await author.call('patch', `/courses/${other}`, change)).status).toBe(404);
    expect(await objectivesOf(id)).toEqual(OBJECTIVES);
    expect(await objectivesOf(other)).toEqual([]);
  });
});

describe('what a learner is told they will learn', () => {
  async function enrol(courseId: string): Promise<Actor> {
    const learner = await w.actor();
    const { organisationId, id: userId } = learner;
    await w.db.insert(schema.enrolments).values({ organisationId, userId, courseId });
    return learner;
  }

  it('is in the course, in the list and in the outline', async () => {
    const id = await taught();
    const learner = await enrol(id);

    const course = await learner.call('get', `/me/courses/${id}`);
    const list = await learner.call('get', '/me/courses');
    const outline = await learner.call('get', `/me/courses/${id}/outline`);

    expect(MyCourse.parse(course.body).course.objectives).toEqual(OBJECTIVES);
    expect(MyCourseList.parse(list.body).items[0].course.objectives).toEqual(OBJECTIVES);
    expect(MyOutline.parse(outline.body).objectives).toEqual(OBJECTIVES);
  });

  it('is not told of a draft, nor to someone who is not enrolled', async () => {
    const draft = await taught({ published: false });
    const learner = await enrol(draft);
    const open = await taught();

    for (const id of [draft, open]) {
      for (const path of [`/me/courses/${id}`, `/me/courses/${id}/outline`]) {
        const res = await learner.call('get', path);
        expect(res.status).toBeGreaterThanOrEqual(400);
        expect(JSON.stringify(res.body)).not.toContain(OBJECTIVES[0]);
      }
    }
  });
});
