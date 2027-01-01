import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CategoryRuleCount,
  CategoryRuleSaved,
  CategoryRulesPage,
  EnrolmentRulesPage,
  ErrorBody,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const UNKNOWN = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const RULES = '/category-rules';

let w: World;
let admin: Actor;
let course: string;
let target: { kind: 'group'; groupId: string };

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
  course = await seedCourse(w.db, w.org, { category: 'Safety' });
  const [group] = await w.db
    .insert(schema.groups)
    .values({ organisationId: w.org, name: 'Warehouse' })
    .returning();
  target = { kind: 'group', groupId: group.id };
});
afterAll(() => w.close());

const errorOf = (res: { body: unknown }) => ErrorBody.parse(res.body).error;

describe('the rules that give a category', () => {
  it('are counted, saved once, listed and removed', async () => {
    const body = { category: 'Safety', target };
    const counted = await admin.call('post', `${RULES}/dry-run`, body);
    expect(CategoryRuleCount.parse(counted.body)).toEqual({ courses: 1, people: 0 });

    const saved = await admin.call('post', RULES, body);
    expect(saved.status).toBe(201);
    const { id, created } = CategoryRuleSaved.parse(saved.body);
    expect(created).toBe(true);
    const again = await admin.call('post', RULES, body);
    expect([again.status, again.body]).toMatchObject([200, { id, created: false }]);

    const listed = await admin.call('get', RULES);
    expect(CategoryRulesPage.parse(listed.body).items).toMatchObject([
      { id, category: 'Safety', courses: 1, target: { name: 'Warehouse' } },
    ]);

    const onCourse = await admin.call('get', `/courses/${course}/enrolment-rules`);
    const [rule] = EnrolmentRulesPage.parse(onCourse.body).items;
    expect(rule.category).toBe('Safety');
    const refused = await admin.call('delete', `/courses/${course}/enrolment-rules/${rule.id}`);
    expect([refused.status, errorOf(refused).code]).toEqual([409, 'conflict']);

    expect((await admin.call('delete', `${RULES}/${id}`)).status).toBe(204);
    expect((await admin.call('delete', `${RULES}/${id}`)).status).toBe(404);
  });

  it.each([
    ['a category nobody uses', () => ({ category: 'Sales', target }), 404],
    [
      'an unknown group',
      () => ({ category: 'Safety', target: { ...target, groupId: UNKNOWN } }),
      404,
    ],
    [
      'a course as its people',
      () => ({ category: 'Safety', target: { kind: 'course', afterCourseId: course } }),
      400,
    ],
    [
      'a date that has passed',
      () => ({
        category: 'Safety',
        target,
        due: { kind: 'fixed', at: '2020-01-01T00:00:00.000Z' },
      }),
      400,
    ],
  ])('are refused for %s', async (_what, body, status) => {
    expect((await admin.call('post', RULES, body())).status).toBe(status);
  });
});

describe('a rule for the people in a course', () => {
  it('is saved, listed as such, and refused as a circle', async () => {
    const next = await seedCourse(w.db, w.org);
    const rule = (afterCourseId: string) => ({
      target: { kind: 'course', afterCourseId, enrolled: true },
    });
    const saved = await admin.call('post', `/courses/${next}/enrolment-rules`, rule(course));
    expect([saved.status, saved.body]).toMatchObject([201, rule(course)]);
    const back = await admin.call('post', `/courses/${course}/enrolment-rules`, rule(next));
    expect([back.status, errorOf(back).code]).toEqual([409, 'course_circle']);
  });
});
