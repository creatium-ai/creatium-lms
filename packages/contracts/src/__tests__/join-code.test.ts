import { describe, expect, it } from 'vitest';
import { attemptCap } from '../attempts.js';
import { CatalogEdit } from '../courses/catalog.js';
import { JOIN_CODE_LETTERS, joinCodeOf, shownJoinCode } from '../join-code.js';

const CODE = 'ABCD2345';

describe('a code to join a course', () => {
  it.each(['ABCD2345', 'abcd2345', 'ABCD 2345', ' aB cD-23 45\t'])(
    'is the same however it is typed: %o',
    (typed) => {
      expect(joinCodeOf(typed)).toBe(CODE);
    },
  );

  it.each(['', 'ABCD234', 'ABCD23456', 'ABCD234O', 'ABCD2341', 'ABCD234ß', 'ABCD 234%'])(
    'is not %o',
    (typed) => {
      expect(joinCodeOf(typed)).toBeNull();
    },
  );

  it('has no letters that look alike, and is shown in two groups', () => {
    expect(JOIN_CODE_LETTERS).not.toMatch(/[01OIL]/);
    expect(shownJoinCode(CODE)).toBe('ABCD 2345');
    expect(joinCodeOf(shownJoinCode(CODE))).toBe(CODE);
  });

  it('cannot stand beside a course that anyone may join', () => {
    const code = { until: null, listed: true };
    const ok = (edit: object) => CatalogEdit.safeParse(edit).success;
    expect(ok({ enabled: false, code, was: false })).toBe(true);
    expect(ok({ enabled: true, code, was: false })).toBe(false);
    expect(
      ok({ enabled: false, code: { ...code, until: '9999-01-01T00:00:00Z' }, was: false }),
    ).toBe(false);
    // An app from before there were codes sends only these two.
    expect(ok({ enabled: true, was: false })).toBe(true);
  });
});

describe('a try that is given back', () => {
  it('counts no more, and none below zero', () => {
    const cap = attemptCap({ most: 2, windowMs: 1000 }, () => 0);
    cap.giveBack('a');
    expect(cap.size()).toBe(0);
    expect(cap.take('a')).toBe(true);
    cap.giveBack('a');
    cap.giveBack('a');
    expect([cap.take('a'), cap.take('a'), cap.take('a')]).toEqual([true, true, false]);
  });
});
