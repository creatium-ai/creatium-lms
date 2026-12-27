// An upload that says which package its page showed must be refused as the real API refuses it
// (packages/db/src/courses/modules/package-seen.ts), or the journeys prove nothing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isReplaced,
  putPlayed,
  replaceBehind,
  withPackages,
} from '../../mock-api/packages-played.ts';

const LAB = 'lesson-with-a-package';
const PAGE = 'lesson-with-a-link';
const lesson = (id, kind) => ({ id, title: id, description: null, content: { kind } });
const COURSE = {
  courseId: 'course',
  revision: 1,
  canChange: true,
  modules: [{ id: 'one', title: 'One', items: [lesson(LAB, 'scorm'), lesson(PAGE, 'link')] }],
};

const mine = (title) => ({ id: crypto.randomUUID(), title, createdAt: '2026-12-01T09:00:00.000Z' });
const shown = (token, at = 0) => withPackages(token, COURSE).modules[0].items[at].package;
const refused = (token, seen, id = LAB) => isReplaced(token, COURSE, id, seen);

test('each lesson says its package, the same at every read, and a link says it has none', () => {
  const token = crypto.randomUUID();
  assert.match(shown(token).id, /-/);
  assert.deepEqual(shown(token), shown(token));
  assert.equal(shown(token, 1), null);
  assert.notEqual(shown(crypto.randomUUID()).id, shown(token).id);
});

test('an upload from a page that shows an older package is refused, until it says the new one', () => {
  const token = crypto.randomUUID();
  const { id: first } = shown(token);
  assert.equal(refused(token, first), false);
  replaceBehind(token, LAB, 'Theirs');
  assert.equal(shown(token).title, 'Theirs');
  assert.equal(refused(token, first), true);
  assert.equal(refused(token, shown(token).id), false);
});

test('a page that says nothing is never refused', () => {
  const token = crypto.randomUUID();
  replaceBehind(token, LAB, 'Theirs');
  assert.equal(refused(token, null), false);
});

test('a package of their own is no reason to refuse, as its answer may have got lost', () => {
  const token = crypto.randomUUID();
  const { id: first } = shown(token);
  putPlayed(token, LAB, mine('Mine'));
  assert.equal(refused(token, first), false);
});

test('"none" holds for a lesson without a package only', () => {
  const token = crypto.randomUUID();
  assert.equal(refused(token, 'none', PAGE), false);
  assert.equal(refused(token, 'none'), true);
});
