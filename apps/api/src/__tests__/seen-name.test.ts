import { expect, it } from 'vitest';
import { canBeSeen } from '@open-lms/contracts';
import { requireSeen, UnseenNameError } from '@open-lms/db';

const isTaken = (name: string): boolean => {
  try {
    requireSeen('name', name);
    return true;
  } catch (err) {
    if (err instanceof UnseenNameError) {
      return false;
    }
    throw err;
  }
};

// One rule in two packages, as neither uses the other.
it('is the same character by character for what is made and for what is changed', () => {
  const differing: string[] = [];
  for (let code = 0; code <= 0x10ffff; code += 1) {
    const name = String.fromCodePoint(code);
    if (isTaken(name) !== canBeSeen(name)) {
      differing.push(code.toString(16));
    }
  }
  expect(differing).toEqual([]);
});

it('is not asked of a name that stays, or of none', () => {
  expect(() => requireSeen('name', '\u200b', '\u200b')).not.toThrow();
  expect(() => requireSeen('name', undefined, 'Ada')).not.toThrow();
  expect(() => requireSeen('name', null, 'Ada')).not.toThrow();
  expect(() => requireSeen('name', '\u200b', null)).toThrow(UnseenNameError);
});
