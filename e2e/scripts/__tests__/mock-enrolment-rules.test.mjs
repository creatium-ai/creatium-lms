// The mock's count before assigning must answer what the real API answers of a rule that is there.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRule, deleteRule, dryRun } from '../../mock-api/enrolment-rules.ts';

const COURSE = '33333333-3333-4333-8333-333333333301';
const EVERYONE = { target: { kind: 'organisation' } };
const DUE = { kind: 'fixed', at: '2999-01-12T23:59:59.000Z' };

const book = () => ({
  token: 'admin~mock-enrolment-rules',
  courses: [],
  rules: [],
  enrolments: [],
  byRule: new Set(),
});

test('the count says which due date the rule has that is there already, until it is gone', () => {
  const rules = book();
  assert.equal('assigned' in dryRun(rules, COURSE, EVERYONE).body, false);
  const saved = createRule(rules, COURSE, { ...EVERYONE, due: DUE });
  assert.equal(saved.status, 201);
  const { people, ...counted } = dryRun(rules, COURSE, EVERYONE).body;
  assert.ok(people > 0);
  assert.deepEqual(counted, { alreadyEnrolled: people, wouldEnrol: 0, assigned: { due: DUE } });
  deleteRule(rules, COURSE, saved.body.id);
  assert.equal('assigned' in dryRun(rules, COURSE, EVERYONE).body, false);
});

test('a rule of another course is not one of this course', () => {
  const rules = book();
  createRule(rules, COURSE.replace(/1$/, '2'), EVERYONE);
  assert.equal('assigned' in dryRun(rules, COURSE, EVERYONE).body, false);
});
