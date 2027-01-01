import { eq } from 'drizzle-orm';
import { afterAll, assert, beforeAll, expect, it } from 'vitest';
import { MyCourse } from '@open-lms/contracts';
import {
  COURSE_DUE,
  dropEmail,
  queueReminders,
  readDueLetter,
  schema,
  takeEmail,
} from '@open-lms/db';
import { pathCalls, toPerson } from '../../__tests__/learning-paths.js';
import { sure } from '../../__tests__/same-counts/doings.js';
import { againNow } from '../../__tests__/same-day/clock.js';
import {
  assignToGroup,
  type Company,
  fixed,
  join,
  newCourse,
  newGroup,
  openCompany,
} from '../../__tests__/same-day/company.js';

const today = '2030-01-10T12:00:00.000Z';
const pathDue = fixed('2030-01-11T23:59:59.000Z');
const groupDue = fixed('2030-01-17T23:59:59.000Z');
let company: Company;

beforeAll(async () => {
  company = await openCompany(today, ['Ana']);
  await company.db.insert(schema.dueReminderSettings).values({
    organisationId: company.org,
    enabled: true,
    daysBefore: [7, 1],
    daysAfter: [],
    lookedAt: new Date(today),
  });
});

afterAll(async () => {
  againNow();
  await company.close();
});

async function giveBothDeadlines() {
  const learner = company.person('Ana');
  const course = await newCourse(company, 'Safety');
  const group = await newGroup(company, 'Sales');
  await join(company, group, learner);
  await assignToGroup(company, course, group, groupDue);
  const paths = pathCalls(company, company.admin);
  const path = await paths.path([course]);
  const id = await paths.give(path, toPerson(learner.id), pathDue);
  const query = new URLSearchParams({ dueWas: JSON.stringify(pathDue) });
  const assignment = `/learning-paths/${path}/assignments/${id}?${query}`;
  const read = async () => MyCourse.parse(await sure(learner, 'get', `/me/courses/${course}`));
  return { course, read, assignment };
}

it('drops a claimed path reminder and queues the remaining group deadline exactly once', async () => {
  const { db, org, admin } = company;
  const { course, read, assignment } = await giveBothDeadlines();
  const plan = () => queueReminders(db, org, 0);
  const next = () => takeEmail(db, { kinds: [COURSE_DUE] });
  const queue = () =>
    db.select().from(schema.mailQueue).where(eq(schema.mailQueue.kind, COURSE_DUE));
  expect(await read()).toMatchObject({ dueAt: groupDue.at, pathDueAt: pathDue.at });
  expect(await plan()).toBe(1);
  const original = await next();
  assert(original);
  expect((await readDueLetter(db, original))?.courses).toMatchObject([{ id: course, inDays: 1 }]);

  await sure(admin, 'delete', assignment);
  const remaining = await read();
  expect(remaining).toMatchObject({ available: true, dueAt: groupDue.at });
  expect(remaining.pathDueAt).toBeUndefined();
  expect(await readDueLetter(db, original)).toBeUndefined();
  await dropEmail(db, original);
  expect(await queue()).toHaveLength(0);

  expect(await plan()).toBe(1);
  expect(await plan()).toBe(0);
  expect(await queue()).toHaveLength(1);
  const replacement = await next();
  assert(replacement);
  expect((await readDueLetter(db, replacement))?.courses).toMatchObject([
    { id: course, inDays: 7, dueAt: new Date(groupDue.at) },
  ]);
  expect(await next()).toBeUndefined();
});
