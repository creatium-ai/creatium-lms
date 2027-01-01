import { describe, expect, it } from 'vitest';
import { LtiToolChange } from '../lti.js';

const custom = (value: unknown) => LtiToolChange.safeParse({ custom: value });

describe('the custom parameters of an outside tool', () => {
  it('may have capital letters in their names, which tell two names apart', () => {
    const both = { courseId: '1', courseid: '2', UNIT_3: '3' };
    expect(custom(both).data).toEqual({ custom: both });
  });

  it('may have an empty value', () => {
    expect(custom({ level: '' }).success).toBe(true);
  });

  it.each(['', 'my-unit', 'my unit', 'unit.id', 'größe', 'a'.repeat(65)])(
    'may not be named %j',
    (name) => {
      expect(custom({ [name]: '1' }).success).toBe(false);
    },
  );
});

describe('what an admin saw before changing an outside tool', () => {
  const was = { allowedFields: ['email'] };

  it('go with a change', () => {
    const change = { allowedFields: [], was };
    expect(LtiToolChange.parse(change)).toEqual(change);
  });

  it.each([
    {},
    { was: { name: 'Earlier' } },
    { was: { redirectUris: ['https://example.test/launch'] } },
    { was: { custom: {} } },
  ])('accepts a change without was or with one previously seen value: %j', (seen) => {
    const change = { name: 'x', ...seen };
    expect(LtiToolChange.parse(change)).toEqual(change);
  });

  it.each([[{ was }], [{ name: 'x', was: {} }], [{ name: 'x', was: { ...was, unknown: 'y' } }]])(
    'are no change of their own, and nothing else: %j',
    (body) => {
      expect(LtiToolChange.safeParse(body).success).toBe(false);
    },
  );
});
