import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import {
  auditEvents,
  courseCatalogSettings,
  courses,
  enrolments,
  organisations,
} from '../../schema.js';
import { hasCatalog, isOffered, joinListedCourse, myCatalog } from '../catalog-settings.js';
import type { CourseListKey } from '../course-list.js';
import { catalogCourses, joinCatalogCourse, type CatalogLearner } from '../catalog.js';

let t: OpenTestDb;
let org: string;
let course: string;
let person: CatalogLearner;
const selection = () => ({ organisationId: org, courseIds: [course] });
const join = () => joinCatalogCourse(t.db, person, course, selection());
const listed = (after?: CourseListKey, limit = 10) => myCatalog(t.db, person, { after, limit });
const offer = (courseId = course) =>
  t.db.insert(courseCatalogSettings).values({ courseId, organisationId: org, enabled: true });
const rows = () => t.db.select().from(enrolments).where(eq(enrolments.userId, person.id));

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  person = {
    organisationId: org,
    id: await seedPerson(t.db, org, { status: 'active' }),
    requestId: 'r1',
  };
  course = await seedCourse(t.db, org, { title: 'Customer conversations' });
});

describe('a company catalog for self-enrollment', () => {
  it('keeps the menu after the last enrollment and hides it when the company closes', async () => {
    const visible = () => hasCatalog(t.db, person);
    expect(await visible()).toBe(false);
    await offer();
    expect(await visible()).toBe(true);
    expect(await joinListedCourse(t.db, person, course)).toBe('joined');
    expect(await listed()).toEqual({ items: [], next: null });
    expect(await visible()).toBe(true);
    await t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org));
    expect(await visible()).toBe(false);
  });

  it('requires an enabled setting from the same company, even after a stale read', async () => {
    const key = { courseId: course, organisationId: org };
    const enroll = () => joinListedCourse(t.db, person, course);
    const hidden = { items: [], next: null };
    await expect(
      t.db.insert(courseCatalogSettings).values({
        ...key,
        organisationId: await seedOrganisation(t.db),
      }),
    ).rejects.toThrow();
    await t.db.insert(courseCatalogSettings).values(key);
    expect(await listed()).toEqual(hidden);
    expect(await enroll()).toBe('unavailable');
    await t.db
      .update(courseCatalogSettings)
      .set({ enabled: true })
      .where(eq(courseCatalogSettings.courseId, course));
    expect(await listed()).toMatchObject({ items: [{ id: course }], next: null });
    await t.db
      .update(courses)
      .set({ deletedAt: new Date(), published: false })
      .where(eq(courses.id, course));
    expect(await listed()).toEqual(hidden);
    expect(await enroll()).toBe('unavailable');
    expect(await rows()).toEqual([]);
  });

  it('offers a course to nobody else than its list does', async () => {
    const offered = (who = person, id = course) => isOffered(t.db, who, id);
    expect(await offered()).toBe(false);
    await offer();
    expect(await offered()).toBe(true);
    expect(await offered(person, await seedCourse(t.db, org))).toBe(false);
    const elsewhere = await seedOrganisation(t.db);
    const stranger = await seedPerson(t.db, elsewhere, { status: 'active' });
    expect(await offered({ ...person, id: stranger, organisationId: elsewhere })).toBe(false);
    const publish = (published: boolean) =>
      t.db.update(courses).set({ published }).where(eq(courses.id, course));
    await publish(false);
    expect(await offered()).toBe(false);
    await publish(true);
    await joinListedCourse(t.db, person, course);
    expect(await offered()).toBe(false);
    // Taken away again, it stays away: the list does not offer it a second time.
    await t.db
      .update(enrolments)
      .set({ removedAt: new Date() })
      .where(eq(enrolments.userId, person.id));
    expect(await offered()).toBe(false);
  });

  it.each(['invited', 'deactivated'] as const)('lists nothing for %s accounts', async (status) => {
    await offer();
    const deactivatedAt = status === 'deactivated' ? new Date() : null;
    person.id = await seedPerson(t.db, org, { status, deactivatedAt });
    expect(await listed()).toEqual({ items: [], next: null });
    expect(await hasCatalog(t.db, person)).toBe(false);
    expect(await isOffered(t.db, person, course)).toBe(false);
  });

  it('gives a page at a time by title, without what the list does not show', async () => {
    const second = await seedCourse(t.db, org, { title: 'customer care', description: 'Long.' });
    const third = await seedCourse(t.db, org, { title: 'Delegating' });
    const joined = await seedCourse(t.db, org, { title: 'Coaching' });
    for (const id of [third, second, joined, course]) {
      await offer(id);
    }
    await joinListedCourse(t.db, person, joined);
    const first = await listed(undefined, 2);
    expect(first.items.map(({ id }) => id)).toEqual([second, course]);
    expect(first.items[0]).toEqual({
      id: second,
      title: 'customer care',
      category: null,
      coverPhoto: null,
      coverVersion: null,
    });
    const rest = await listed(first.next ?? undefined, 2);
    expect(rest).toMatchObject({ items: [{ id: third }], next: null });
  });

  it('has no courses and accepts no request by default', async () => {
    expect(await catalogCourses(t.db, person)).toEqual([]);
    expect(await joinCatalogCourse(t.db, person, course)).toBe('unavailable');
    const hidden = await seedCourse(t.db, org);
    expect(await joinCatalogCourse(t.db, person, hidden, selection())).toBe('unavailable');
    expect(await rows()).toEqual([]);
  });

  it('shows selected, published courses with no launch details, in title order', async () => {
    const first = await seedCourse(t.db, org, { title: 'active listening' });
    const draft = await seedCourse(t.db, org, { published: false });
    const other = await seedCourse(t.db, await seedOrganisation(t.db));
    await seedCourse(t.db, org);
    const visible = await catalogCourses(t.db, person, {
      organisationId: org,
      courseIds: [course, first, draft, other],
    });
    expect(visible.map((row) => row.id)).toEqual([first, course]);
    expect(visible[1]).toEqual({
      id: course,
      title: 'Customer conversations',
      category: null,
      description: null,
      coverPhoto: null,
      coverVersion: null,
    });
  });

  it('writes exactly one enrollment and audit entry, including after a retry', async () => {
    expect(await join()).toBe('joined');
    expect(await join()).toBe('already_enrolled');
    expect(await catalogCourses(t.db, person, selection())).toEqual([]);
    expect(await rows()).toMatchObject([{ courseId: course, byHand: true, removedAt: null }]);
    const events = await t.db.select().from(auditEvents).where(eq(auditEvents.organisationId, org));
    expect(events).toMatchObject([
      {
        action: 'enrolment.added',
        actorId: person.id,
        targetId: person.id,
        requestId: 'r1',
        details: { courseId: course },
      },
    ]);
  });

  it('checks publication again when joining', async () => {
    expect(await catalogCourses(t.db, person, selection())).toHaveLength(1);
    await t.db.update(courses).set({ published: false }).where(eq(courses.id, course));
    expect(await join()).toBe('unavailable');
    expect(await rows()).toEqual([]);
  });

  it('refuses a closed company, even with a previously loaded selection', async () => {
    await t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org));
    expect(await catalogCourses(t.db, person, selection())).toEqual([]);
    expect(await join()).toBe('unavailable');
    expect(await rows()).toEqual([]);
  });

  it('refuses a foreign course, person or selection', async () => {
    const other = await seedOrganisation(t.db);
    const outsider = await seedPerson(t.db, other, { status: 'active' });
    const policy = { ...selection(), organisationId: other };
    expect(await joinCatalogCourse(t.db, person, course, policy)).toBe('unavailable');
    expect(await joinCatalogCourse(t.db, { ...person, id: outsider }, course, selection())).toBe(
      'unavailable',
    );
    course = await seedCourse(t.db, other);
    expect(await join()).toBe('unavailable');
    expect(await rows()).toEqual([]);
  });

  it.each(['invited', 'deactivated'] as const)(
    'hides the catalog for %s accounts',
    async (status) => {
      const deactivatedAt = status === 'deactivated' ? new Date() : null;
      person.id = await seedPerson(t.db, org, { status, deactivatedAt });
      expect(await catalogCourses(t.db, person, selection())).toEqual([]);
      expect(await join()).toBe('unavailable');
      expect(await rows()).toEqual([]);
    },
  );

  it.each([
    [{ byHand: false }, 'already_enrolled'],
    [{ removedAt: new Date() }, 'unavailable'],
    [{ endsAt: new Date('2024-01-01') }, 'unavailable'],
  ] as const)('preserves existing access %o', async (access, answer) => {
    await t.db
      .insert(enrolments)
      .values({ organisationId: org, courseId: course, userId: person.id, ...access });
    const original = await rows();
    expect(await catalogCourses(t.db, person, selection())).toEqual([]);
    expect(await join()).toBe(answer);
    expect(await rows()).toEqual(original);
  });
});
