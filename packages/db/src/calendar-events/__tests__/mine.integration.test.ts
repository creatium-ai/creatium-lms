import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCalendarEvent } from '../../__tests__/calendar-event-seeds.js';
import { seedEnrolment } from '../../__tests__/course-seeds.js';
import { seedGroup, seedMember } from '../../__tests__/groups.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { courses, enrolments, groups, orgUnitMembers } from '../../schema.js';
import { eventsForCalendar, myComingEvents } from '../mine.js';
import { at } from './seeds.js';

let t: OpenTestDb;
let org: string;
let userId: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  userId = await seedPerson(t.db, org, { status: 'active' });
});

const seen = async (who = userId) =>
  (await myComingEvents(t.db, { organisationId: org, userId: who })).map(({ id }) => id);

describe('a person sees', () => {
  it('what is for everybody in their own company, in order', async () => {
    const later = await seedCalendarEvent(t.db, org, { startsAt: at(9) });
    const sooner = await seedCalendarEvent(t.db, org, { startsAt: at(3) });
    await seedCalendarEvent(t.db, await seedOrganisation(t.db));
    expect(await seen()).toEqual([sooner, later]);
  });

  it('what is for a group of theirs, and no longer once it is deleted', async () => {
    const [mine, other] = [await seedGroup(t.db, org), await seedGroup(t.db, org)];
    await seedMember(t.db, { organisationId: org, groupId: mine, userId });
    const event = await seedCalendarEvent(t.db, org, { groupIds: [mine, other] });
    await seedCalendarEvent(t.db, org, { groupIds: [other] });
    expect(await seen()).toEqual([event]);
    await t.db.delete(groups).where(eq(groups.id, mine));
    expect(await seen()).toEqual([]);
  });

  it('what is for their team or a division above it, and nothing for a team beside it', async () => {
    const division = await seedUnit(t.db, org, { kind: 'division' });
    const team = await seedUnit(t.db, org, { parentId: division });
    const beside = await seedUnit(t.db, org, { parentId: division });
    await t.db.insert(orgUnitMembers).values({ organisationId: org, orgUnitId: team, userId });
    const own = await seedCalendarEvent(t.db, org, { unitIds: [team], startsAt: at(3) });
    const above = await seedCalendarEvent(t.db, org, { unitIds: [division], startsAt: at(4) });
    await seedCalendarEvent(t.db, org, { unitIds: [beside] });
    expect(await seen()).toEqual([own, above]);
  });

  it('what is for a course they can open', async () => {
    const enrolled = await seedEnrolment(t.db, org);
    const { courseId } = enrolled;
    const event = await seedCalendarEvent(t.db, org, { courseId });
    expect(await seen()).toEqual([]);
    expect(await seen(enrolled.userId)).toEqual([event]);
    const changes = [
      () => t.db.update(courses).set({ published: false }).where(eq(courses.id, courseId)),
      () => t.db.update(courses).set({ published: true }).where(eq(courses.id, courseId)),
      () =>
        t.db
          .update(enrolments)
          .set({ endsAt: at(-1) })
          .where(eq(enrolments.id, enrolled.id)),
    ];
    const counts: number[] = [];
    for (const change of changes) {
      await change();
      counts.push((await seen(enrolled.userId)).length);
    }
    expect(counts).toEqual([0, 1, 0]);
  });
});

it('their calendar app is also told of what was over lately, so that it stays there', async () => {
  const lately = await seedCalendarEvent(t.db, org, { startsAt: at(-20) });
  await seedCalendarEvent(t.db, org, { startsAt: at(-200) });
  expect(await seen()).toEqual([]);
  const told = await eventsForCalendar(t.db, { organisationId: org, userId });
  expect(told.map(({ id }) => id)).toEqual([lately]);
});
