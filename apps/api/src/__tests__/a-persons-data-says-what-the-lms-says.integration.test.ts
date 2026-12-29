import { type MyCourse, type PersonCourse } from '@open-lms/contracts';
import { seedCourse } from '@open-lms/db/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asBytes, readZip } from './read-zip.js';
import { type Actor, openWorld, type World } from './world.js';

/*
 * Whoever asks what the LMS keeps about them reads it beside what the LMS shows them. The dates of
 * their courses are the same in both.
 */

const DAY_MS = 86_400_000;
const at = (days: number): string => new Date(Date.now() + days * DAY_MS).toISOString();
const fixed = (days: number) => ({ kind: 'fixed', at: at(days) });
const NONE = { kind: 'none' };

/** How a course is given: by hand with a day of its own, by the group with a day, or both. */
const GIVEN: Record<string, { own?: object; group?: object }> = {
  'no day': { own: NONE },
  'a day by hand': { own: fixed(5) },
  'a day from the group': { group: fixed(6) },
  'some days from the group': { group: { kind: 'relative', days: 7 } },
  'by hand sooner than from the group': { own: fixed(8), group: fixed(9) },
  'from the group sooner than by hand': { own: fixed(11), group: fixed(10) },
};

let w: World;
let admin: Actor;
let learner: Actor;
let groupId: string;
let page: string;
let kept: Record<string, Record<string, string | null>[]>;

const sure = async (method: 'post' | 'put', path: string, body: object = {}) => {
  const res = await admin.call(method, path, body);
  expect(res.status, `${path}: ${res.text}`).toBeLessThan(300);
  return res.body as { id: string };
};

beforeAll(async () => {
  w = await openWorld();
  [admin, learner] = [await w.actor(['admin']), await w.actor()];
  ({ id: groupId } = await sure('post', '/groups', { name: 'Newcomers' }));
  await sure('post', `/groups/${groupId}/members/add`, { personIds: [learner.id] });
  for (const [title, { own, group }] of Object.entries(GIVEN)) {
    const courseId = await seedCourse(w.db, w.org, { title });
    if (own) {
      await sure('put', `/courses/${courseId}/enrolments/${learner.id}`, { due: own });
    }
    if (group) {
      const rule = { target: { kind: 'group', groupId }, due: group };
      await sure('post', `/courses/${courseId}/enrolment-rules`, rule);
    }
  }
  const { body } = await request(w.server)
    .get('/me/data-export')
    .set('authorization', `Bearer ${learner.token}`)
    .buffer(true)
    .parse(asBytes);
  const files = await readZip(body as Buffer);
  page = files['index.html'];
  kept = JSON.parse(files['learning.json']);
});
afterAll(() => w.close());

const inData = (title: string) => kept.enrollments.find(({ course }) => course === title);
const timeOf = (text: string | null | undefined) => (text ? new Date(text).toISOString() : null);

/** When the LMS shows the learner that a course is due. */
async function dueOf(title: string): Promise<string | null> {
  const { items } = (await learner.call('get', '/me/courses')).body as { items: MyCourse[] };
  return items.find(({ course }) => course.title === title)?.dueAt ?? null;
}

describe.each(Object.keys(GIVEN))('a course with %s', (title) => {
  it('is due in the data of the person when the LMS says so', async () => {
    const due = await dueOf(title);
    expect(due === null).toBe(title === 'no day');
    expect(timeOf(inData(title)?.due_at)).toBe(due);

    const { body } = await admin.call('get', `/progress/people/${learner.id}/courses`);
    const { items } = body as { items: PersonCourse[] };
    expect(items.find(({ course }) => course.title === title)?.dueAt ?? null).toBe(due);
  });

  it('is due on the page in it too', async () => {
    const [, table] = page.split('<h2>Enrollments</h2>');
    const [, cells] = table.split(`<td>${title}</td>`);
    const shown = /^<td>[^<]*<\/td><td>([^<]*)<\/td>/.exec(cells)?.[1];
    const due = (await dueOf(title))?.slice(0, 'YYYY-MM-DDTHH:MM'.length);
    expect(shown).toBe(due ? `${due.replace('T', ' ')} UTC` : '–');
  });

  it('keeps the day that was given by hand, whichever counts', () => {
    const own = GIVEN[title].own as { at?: string } | undefined;
    expect(timeOf(inData(title)?.own_due_at)).toBe(own?.at ?? null);
  });
});
