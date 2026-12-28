import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { pageOf } from '../../__tests__/audit-log.js';
import { auditAbout, policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { countNotEmailed, emailFailed } from '../../mail-queue/index.js';
import { mailQueue } from '../../schema.js';
import { COURSE_ASSIGNED, courseEmailsOn, turnCourseEmails } from '../settings.js';
import { give, next, tenMinutesLater, waitingFor } from './world.js';

const access = policy('roles');
let t: OpenTestDb;
let org: string;
let admin: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
});
const turn = (on: boolean) => turnCourseEmails(t.db, admin, access, on);

it('is off until an admin turns it on, and the audit log says so', async () => {
  expect(await courseEmailsOn(t.db, org)).toBe(false);
  expect(await turn(true)).toBe('saved');
  expect(await courseEmailsOn(t.db, org)).toBe(true);
  expect(await courseEmailsOn(t.db, await seedOrganisation(t.db))).toBe(false);
  expect((await pageOf(t.db, org)).events).toMatchObject([
    { action: 'course_emails.changed', details: { courseEmails: 'on' } },
  ]);
  await turn(false);
  expect(await courseEmailsOn(t.db, org)).toBe(false);
});

it('records nothing when it was so already', async () => {
  await turn(false);
  await turn(true);
  await turn(true);
  expect(await auditAbout(t.db, org)).toHaveLength(1);
});

it('is not for somebody without the right', async () => {
  admin = await seedActor(t.db, org, 'author');
  expect(await turn(true)).toBe('not_allowed');
  expect(await courseEmailsOn(t.db, org)).toBe(false);
});

it('turned off, what waits is never sent, not even when it is on again', async () => {
  const someone = await seedPerson(t.db, org, { status: 'active' });
  await turn(true);
  await give(t.db, org, someone);
  expect(await waitingFor(t.db, someone)).toHaveLength(1);
  await turn(false);
  await turn(true);
  expect(await waitingFor(t.db, someone)).toEqual([]);
});

it('turned off while an email is on its way, it is not tried again', async () => {
  const someone = await seedPerson(t.db, org, { status: 'active' });
  await turn(true);
  await give(t.db, org, someone);
  await tenMinutesLater(t.db, org);
  const email = (await next(t.db))!;
  await turn(false);
  await turn(true);
  await emailFailed(t.db, email, { failure: 'EENVELOPE 451', is: 'later' });
  expect(await waitingFor(t.db, someone)).toEqual([]);
});

it('counts the people an email of the last week did not go out to, or may not have reached', async () => {
  const [one, two, three] = await Promise.all([1, 2, 3].map(() => seedPerson(t.db, org)));
  const row = (userId: string, values: Partial<typeof mailQueue.$inferInsert>) => ({
    ...{ organisationId: org, userId, kind: 'course_assigned', key: crypto.randomUUID() },
    ...values,
  });
  const endedAt = new Date();
  await t.db
    .insert(mailQueue)
    .values([
      row(one, { state: 'failed', endedAt }),
      row(one, { state: 'failed', endedAt }),
      row(two, { giveUpAt: new Date() }),
      ...[one, two, three].map((userId) => row(userId, { state: 'unsure', endedAt })),
      row(three, {}),
      row(three, { state: 'failed', failure: 'DEACTIVATED', endedAt }),
      row(three, { state: 'sent', endedAt }),
      row(three, { state: 'failed', kind: 'other', endedAt }),
      row(three, { state: 'failed', endedAt, createdAt: new Date(Date.now() - 8 * 86_400_000) }),
    ]);
  expect(await countNotEmailed(t.db, org, COURSE_ASSIGNED)).toEqual({ notSent: 2, unsure: 3 });
  const other = await seedOrganisation(t.db);
  expect(await countNotEmailed(t.db, other, COURSE_ASSIGNED)).toEqual({ notSent: 0, unsure: 0 });
});
