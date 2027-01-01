import { describe, expect, it } from 'vitest';
import { BADGE_LIMITS, BadgeChangesBody, BadgeSeen, NewBadgeBody } from '../badges.js';

const ID = '11111111-1111-4111-8111-111111111111';
const GIVEN = {
  name: 'First aid',
  about: 'Finished the training.',
  shape: 'star',
  goal: { kind: 'course', id: ID },
};
const takes = (more: object) =>
  NewBadgeBody.safeParse({ ...GIVEN, key: crypto.randomUUID(), ...more }).success;

describe('a new badge', () => {
  it('has a name and says what it is for, each on one line', () => {
    expect(takes({})).toBe(true);
    for (const part of ['name', 'about'] as const) {
      expect(takes({ [part]: '  ' })).toBe(false);
      expect(takes({ [part]: '\u200b' })).toBe(false);
      expect(takes({ [part]: 'a\nb' })).toBe(false);
      expect(takes({ [part]: 'a'.repeat(BADGE_LIMITS[part]) })).toBe(true);
      expect(takes({ [part]: 'a'.repeat(BADGE_LIMITS[part] + 1) })).toBe(false);
    }
  });

  it('is given for a course, a path or by hand, and for nothing else', () => {
    expect(takes({ goal: { kind: 'path', id: ID } })).toBe(true);
    expect(takes({ goal: { kind: 'hand' } })).toBe(true);
    expect(takes({ goal: { kind: 'course' } })).toBe(false);
    expect(takes({ goal: { kind: 'skill', id: ID } })).toBe(false);
  });

  it('has one of the shapes there are', () => {
    expect(takes({ shape: 'hexagon' })).toBe(true);
    expect(takes({ shape: 'heart' })).toBe(false);
  });
});

it('a change says which version its sender saw', () => {
  const change = { ...GIVEN, active: true };
  expect(BadgeChangesBody.safeParse(change).success).toBe(false);
  expect(BadgeChangesBody.safeParse({ ...change, revision: 2 }).success).toBe(true);
  expect(BadgeSeen.parse({ revision: '3' })).toEqual({ revision: 3 });
  expect(BadgeSeen.safeParse({ revision: '-1' }).success).toBe(false);
});
