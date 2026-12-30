// The mock file of the learners has the columns of the real one, in the same order.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileOf, fileOfAll } from '../../mock-api/learner-file.ts';

const learner = (displayName, is = {}) => ({
  displayName,
  enrolledAt: '2026-03-01T10:00:00.000Z',
  completedAt: null,
  dueAt: null,
  overdue: false,
  ...is,
});
const completedAt = '2026-03-02T10:00:00.000Z';
const completionMark = { byName: 'Robin', reason: 'Attended the class', day: '2026-03-01' };
const LEARNERS = [
  learner('Marked', { completedAt, completionMark }),
  learner('Finished', { completedAt }),
  learner('Not yet'),
];
const FILES = {
  'one course': () => fileOf(LEARNERS),
  'every course': () => fileOfAll(LEARNERS, () => 'Fire safety'),
};

for (const [name, make] of Object.entries(FILES)) {
  test(`the file of ${name} ends with who was marked by hand, and not by whom or why`, () => {
    const { body } = make();
    const [header, ...lines] = body.trimEnd().split('\r\n');
    assert.match(header, /Finished \(UTC\),Score,Completed by hand$/);
    const last = lines.map((line) => line.slice(1, -1).split('","'));
    assert.deepEqual(Object.fromEntries(last.map((cells) => [cells[0], cells.at(-1)])), {
      Marked: 'Yes',
      Finished: 'No',
      'Not yet': 'No',
    });
    assert.doesNotMatch(body, /Robin|Attended/);
  });
}
