// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as C from '../../_ui/copy';
import { errorsOf, outcomeOf } from '../password-messages';

describe('what is said under each field', () => {
  it('says nothing when nothing is wrong', () => {
    expect(errorsOf({})).toEqual({});
  });

  it.each(['empty', 'short', 'long'] as const)('has words for a password that is %s', (problem) => {
    expect(errorsOf({ password: problem })).toEqual({ password: C.PASSWORD_PROBLEMS[problem] });
  });

  it.each(['empty', 'unusable'] as const)('has words for a name that is %s', (problem) => {
    expect(errorsOf({ name: problem })).toEqual({ name: C.NAME_PROBLEMS[problem] });
  });

  it('says the shortest length in numbers', () => {
    expect(C.PASSWORD_PROBLEMS.short).toContain('8');
    expect(C.PASSWORD_HINT).toContain('8');
  });
});

describe('what an answer about a first password means for the page', () => {
  it('goes on once they joined, with the pass if there is one', () => {
    expect(outcomeOf({ kind: 'set' })).toEqual({ kind: 'ended', ending: 'created' });
    const signInPass = ['one', 'use'].join('-');
    expect(outcomeOf({ kind: 'set', signInPass })).toMatchObject({ signInPass });
  });

  it('puts a refused name under the name', () => {
    expect(outcomeOf({ kind: 'refused_name' })).toEqual({
      kind: 'fields',
      errors: { name: C.NAME_PROBLEMS.unusable },
    });
  });

  it.each(['link_gone', 'joined', 'has_password', 'no_account'] as const)(
    'leaves the form when the answer is "%s"',
    (kind) => {
      expect(outcomeOf({ kind })).toEqual({ kind: 'ended', ending: kind });
    },
  );

  it("puts the server's own line under the password it refused", () => {
    expect(outcomeOf({ kind: 'refused', message: 'Use at least one number.' })).toEqual({
      kind: 'fields',
      errors: { password: 'Use at least one number.' },
    });
  });

  it('has a line of its own when the server gave none', () => {
    expect(outcomeOf({ kind: 'refused', message: null })).toEqual({
      kind: 'fields',
      errors: { password: C.NOT_ACCEPTED },
    });
  });

  it('says what the server-side length check found, in the same words as the page', () => {
    expect(outcomeOf({ kind: 'invalid', problem: 'short' })).toEqual({
      kind: 'fields',
      errors: { password: C.PASSWORD_PROBLEMS.short },
    });
  });

  it.each(['wait', 'unavailable'] as const)(
    'keeps the form, with a message above the button, for "%s"',
    (kind) => {
      expect(outcomeOf({ kind })).toEqual({ kind: 'problem', problem: kind });
      expect(C.FORM_PROBLEMS[kind]).toMatch(/\S/);
    },
  );
});
