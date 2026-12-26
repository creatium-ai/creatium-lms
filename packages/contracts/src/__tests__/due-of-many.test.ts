import { describe, expect, it } from 'vitest';
import { ChangeEnrolmentRuleBody } from '../enrolment-rules.js';
import { ChangeAssignmentBody } from '../learning-paths/assignment.js';

const NONE = { kind: 'none' };
const FIXED = { kind: 'fixed', at: '2999-01-12T23:59:59.000Z' };
const DAYS = { kind: 'relative', days: 14 };

describe.each([
  ['a group or team', ChangeEnrolmentRuleBody],
  ['a learning path', ChangeAssignmentBody],
])('the due date the sender saw, for %s', (_what, body) => {
  it.each([
    ['a day', FIXED],
    ['a number of days', DAYS],
    ['none', NONE],
  ])('can be %s', (_case, dueWas) => {
    expect(body.parse({ due: FIXED, dueWas })).toEqual({ due: FIXED, dueWas });
  });

  it('may be left out, as before', () => {
    expect(body.parse({ due: DAYS })).toEqual({ due: DAYS });
  });

  it('comes only with one to save', () => {
    expect(body.safeParse({ dueWas: NONE }).success).toBe(false);
  });
});
