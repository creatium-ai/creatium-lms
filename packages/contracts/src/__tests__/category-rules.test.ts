import { describe, expect, it } from 'vitest';
import { NewCategoryRuleBody } from '../category-rules.js';
import { NewEnrolmentRuleBody } from '../enrolment-rules.js';

const ID = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const isOk = (body: unknown) => NewCategoryRuleBody.safeParse(body).success;

describe('a new rule for a category', () => {
  it.each([
    { kind: 'group', groupId: ID },
    { kind: 'unit', orgUnitId: ID, includeDescendants: true },
    { kind: 'organisation' },
  ])('can be for $kind', (target) => {
    expect(isOk({ category: 'Safety', target })).toBe(true);
  });

  it('is never for a course, without a category, or with more than it has', () => {
    const target = { kind: 'organisation' };
    expect(isOk({ category: 'Safety', target: { kind: 'course', afterCourseId: ID } })).toBe(false);
    expect(isOk({ category: '', target })).toBe(false);
    expect(isOk({ category: 'Safety', target, organisationId: ID })).toBe(false);
  });
});

describe('a rule for the people in a course', () => {
  it('says so with true, or leaves it out', () => {
    const saved = (enrolled: unknown) =>
      NewEnrolmentRuleBody.safeParse({ target: { kind: 'course', afterCourseId: ID, enrolled } });
    expect(saved(true).success).toBe(true);
    expect(saved(false).success).toBe(false);
    expect(saved('yes').success).toBe(false);
  });
});
