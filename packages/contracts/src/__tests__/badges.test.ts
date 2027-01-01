import { describe, expect, it } from 'vitest';
import {
  BADGE_LIMITS,
  BadgeChangesBody,
  BadgePageKey,
  BadgeSeen,
  NewBadgeBody,
  PublicBadge,
} from '../badges.js';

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

describe('the public page of a badge', () => {
  it('has an address of 32 random bytes and nothing shorter or longer', () => {
    expect(BadgePageKey.safeParse('a-_Z'.repeat(10) + 'abc').success).toBe(true);
    for (const key of ['', 'a'.repeat(42), 'a'.repeat(44), `${'a'.repeat(42)}/`, ID]) {
      expect(BadgePageKey.safeParse(key).success).toBe(false);
    }
  });

  it('says only what its visitors may know', () => {
    const { name, about, shape } = GIVEN;
    const who = { person: 'Riya Kept', company: null, givenOn: '2026-12-31' };
    const said = { name, about, shape, ...who, look: null, logo: null };
    const more = { email: 'riya@example.test', organisationId: ID, id: ID };
    expect(PublicBadge.parse({ ...said, ...more })).toEqual(said);
  });
});
