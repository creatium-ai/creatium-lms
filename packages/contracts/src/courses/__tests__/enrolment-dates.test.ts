import { describe, expect, it } from 'vitest';
import { ChangeEnrolmentBody, EnrolBody } from '../enrolment.js';

const NONE = { kind: 'none' };
const FIXED = { kind: 'fixed', at: '2999-01-12T23:59:59.000Z' };
const END = '2999-02-12T00:00:00.000Z';

describe.each([
  ['enrolling', EnrolBody],
  ['a change of the dates', ChangeEnrolmentBody],
])('the due date the sender saw, with %s', (_what, body) => {
  it.each([
    ['a day', FIXED],
    ['none', NONE],
  ])('can be %s', (_case, dueWas) => {
    expect(body.parse({ due: FIXED, dueWas })).toEqual({ due: FIXED, dueWas });
  });

  it('may be left out, as before', () => {
    expect(body.parse({ due: FIXED })).toEqual({ due: FIXED });
  });

  it.each([
    ['comes with one to save', { dueWas: NONE }],
    ['comes with one to save, also beside an end', { dueWas: NONE, endsAt: END, endsAtWas: null }],
  ])('%s', (_case, sent) => {
    const problems = body.safeParse(sent).error?.issues.map(({ path }) => path.join('.'));
    expect(problems).toContain('dueWas');
  });

  it('is no number of days', () => {
    expect(body.safeParse({ due: FIXED, dueWas: { kind: 'relative', days: 3 } }).success).toBe(
      false,
    );
  });
});
