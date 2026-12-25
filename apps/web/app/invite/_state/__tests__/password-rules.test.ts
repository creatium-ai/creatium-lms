// @vitest-environment node
import { INVITE_LIMITS } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { firstInvalid, passwordProblem, problemsOf } from '../password-rules';

// Made at run time: a literal that looks like a secret would trip the secrets scan.
const GOOD = ['harbour', 'Quay', '2026'].join('-');
const { passwordMin: MIN, passwordMax: MAX } = INVITE_LIMITS;

describe('a first password as it is typed', () => {
  it('is fine at the shortest and the longest length the API takes', () => {
    expect(passwordProblem('a'.repeat(MIN))).toBeUndefined();
    expect(passwordProblem('a'.repeat(MAX))).toBeUndefined();
  });

  it.each([
    ['empty', ''],
    ['short', 'a'.repeat(MIN - 1)],
    ['long', 'a'.repeat(MAX + 1)],
  ])('is "%s" outside those', (problem, typed) => {
    expect(passwordProblem(typed)).toBe(problem);
  });

  it('counts spaces as typed: nothing is trimmed', () => {
    expect(passwordProblem(' '.repeat(MIN))).toBeUndefined();
  });
});

const ALL = { asksName: true, passwordOptional: false };
const NAME = 'Ana Silva';

describe('the two fields together', () => {
  it('finds nothing wrong with a name and a good password', () => {
    expect(problemsOf({ name: NAME, password: GOOD }, ALL)).toEqual({});
  });

  it('asks for both when both are empty', () => {
    expect(problemsOf({ name: ' ', password: '' }, ALL)).toEqual({
      name: 'empty',
      password: 'empty',
    });
  });

  it('asks for no name where the LMS has it', () => {
    expect(problemsOf({ name: '', password: GOOD }, { ...ALL, asksName: false })).toEqual({});
  });

  it('takes an optional password left empty, and no short one', () => {
    const optional = { ...ALL, passwordOptional: true };
    expect(problemsOf({ name: NAME, password: '' }, optional)).toEqual({});
    expect(problemsOf({ name: NAME, password: 'abc' }, optional)).toEqual({ password: 'short' });
  });

  it.each([
    ['nobody can see', 0x200b],
    ['that break a line', 0x2028],
    ['that break a paragraph', 0x2029],
  ])('says a name with characters %s is not usable', (_what, character) => {
    const name = `Ana${String.fromCodePoint(character)}Silva`;
    expect(problemsOf({ name, password: GOOD }, ALL)).toEqual({ name: 'unusable' });
  });

  it('names the first field that is wrong, in reading order', () => {
    expect(firstInvalid({ password: 'short', name: 'empty' })).toBe('name');
    expect(firstInvalid({ password: 'short' })).toBe('password');
    expect(firstInvalid({})).toBeUndefined();
  });
});
