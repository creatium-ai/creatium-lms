import assert from 'node:assert/strict';
import { test } from 'node:test';
import { awardFrom } from '../../mock-api/certificates.ts';
import { itemsOf } from '../../mock-api/courses.ts';
import { confirmCompletion, readCourse } from '../../mock-api/learning.ts';
import { MODULE_COURSES } from '../../mock-api/module-courses.ts';
import { launchItem, readOutline } from '../../mock-api/outline.ts';
import { certificateEnds, renewCourse } from '../../mock-api/renewals.ts';
import { sessionFor } from '../../mock-api/sessions.ts';

const COURSE = MODULE_COURSES.single;

function held(name, days) {
  const session = sessionFor(`modules-learner~${name}`);
  const course = session.enrolments.find((one) => one.course.id === COURSE);
  certificateEnds(course, days);
  return { session, course };
}

test('a course is taken again, and finishing it gives another certificate', () => {
  const { session, course } = held('renewal', 20);
  const old = awardFrom(session, COURSE);
  assert.equal(readCourse(session, COURSE).body.state, 'completed');
  assert.equal(renewCourse(session, COURSE).body.certificateId, old.certificateId);
  assert.equal(renewCourse(session, COURSE).failure.details[0].path, 'renewal.running');

  const { body } = readOutline(session, COURSE);
  assert.equal(body.state, 'in_progress');
  assert.equal(body.renewing, true);
  assert.equal(body.itemCounts.completed, 0);
  assert.deepEqual(awardFrom(session, COURSE), old);

  const launched = launchItem(session, COURSE, itemsOf(course)[0].course.id);
  confirmCompletion(session, launched.body.attempt.attemptId);
  assert.equal(readOutline(session, COURSE).body.state, 'completed');
  const next = awardFrom(session, COURSE);
  assert.notEqual(next.certificateId, old.certificateId);
  assert.ok(next.expiresOn > old.expiresOn);
});

test('one that ends later than 60 days from now is refused', () => {
  const { session } = held('far', 61);
  assert.equal(renewCourse(session, COURSE).failure.details[0].path, 'renewal.too_early');
});
