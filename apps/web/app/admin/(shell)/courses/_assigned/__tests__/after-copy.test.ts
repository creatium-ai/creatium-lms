import { describe, expect, it } from 'vitest';
import { afterCountText, circleText } from '../after-copy';

const counts = (people: number, alreadyEnrolled: number) =>
  afterCountText('Sales basics', {
    people,
    alreadyEnrolled,
    wouldEnrol: people - alreadyEnrolled,
  });
const LATER = 'Anyone who finishes it later gets it then.';

describe('what giving a course after another one would do', () => {
  it.each([
    [120, 25, `120 people have finished Sales basics. 95 of them get this course now. ${LATER}`],
    [2, 1, `2 people have finished Sales basics. 1 of them gets this course now. ${LATER}`],
    [12, 0, `12 people have finished Sales basics. All of them get this course now. ${LATER}`],
    [1, 0, `1 person has finished Sales basics and gets this course now. ${LATER}`],
    [
      12,
      12,
      `12 people have finished Sales basics. All of them have this course already. ${LATER}`,
    ],
    [1, 1, `1 person has finished Sales basics and has this course already. ${LATER}`],
    [0, 0, 'Nobody has finished Sales basics yet. Anyone who finishes it gets this course then.'],
  ])('for %i who finished it, %i with this course', (people, enrolled, text) => {
    expect(counts(people, enrolled)).toBe(text);
  });
});

describe('a circle', () => {
  it('names the courses in order, and says so when they are not known', () => {
    expect(circleText(['Sales basics', 'Objections', 'Sales basics'])).toBe(
      'This would go in a circle: Sales basics, Objections, Sales basics. Choose another course.',
    );
    expect(circleText([])).toBe(
      'This would go in a circle: that course already comes after this one. Choose another course.',
    );
  });

  it('keeps the full message for a circle of five entries', () => {
    expect(circleText(['First', 'Second', 'Third', 'Fourth', 'First'])).toBe(
      'This would go in a circle: First, Second, Third, Fourth, First. Choose another course.',
    );
  });

  it('names the first three entries and counts the remaining steps in longer circles', () => {
    expect(circleText(['First', 'Second', 'Third', 'Fourth', 'Fifth', 'First'])).toBe(
      'This would go in a circle: First, Second, Third, and 3 more steps. Choose another course.',
    );
  });
});
