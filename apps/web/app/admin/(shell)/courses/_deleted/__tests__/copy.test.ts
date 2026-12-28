import { describe, expect, it } from 'vitest';
import { notDoneText, restoredText } from '../copy';

const lost = (enrolmentRules: number, learningPaths: number) => ({ enrolmentRules, learningPaths });

describe('what is said of a restored course', () => {
  it.each([
    [lost(0, 0), '“Fire” is back as a draft.'],
    [
      lost(1, 0),
      '“Fire” is back as a draft. It lost 1 assignment: set that up again when it is ready.',
    ],
    [
      lost(2, 3),
      '“Fire” is back as a draft. It lost 2 assignments and its place in 3 learning paths: set that up again when it is ready.',
    ],
  ])('names what did not come back (%j)', (gone, text) => {
    expect(restoredText('Fire', { lost: gone })).toBe(text);
  });

  it('says what may be missing when nobody knows any more', () => {
    expect(restoredText('Fire', {})).toContain('If it was assigned to a group');
  });

  it('says that it is empty when its tool was removed', () => {
    expect(restoredText('Fire', { lost: lost(1, 0), toolRemoved: true })).toBe(
      '“Fire” is back as a draft. Its outside tool was removed, so it is empty: add content before you publish it. It lost 1 assignment: set that up again when it is ready.',
    );
  });
});

describe('what is said of lessons whose tool was removed', () => {
  const said = (titles: string[], count = titles.length) =>
    restoredText('Fire', { lost: lost(1, 0), lessonsWithoutTool: { titles, count } });

  it.each([
    [said(['Practice']), 'The outside tool of “Practice” was removed. Choose another one before'],
    [
      said(['Practice', 'Quiz']),
      'The outside tool of “Practice” and “Quiz” was removed. Choose another one for each before',
    ],
    [
      said(['Practice', 'Quiz', 'Drill']),
      'The outside tool of “Practice”, “Quiz” and “Drill” was removed. Choose another one for each before',
    ],
    [
      said(['Practice', 'Quiz', 'Drill'], 4),
      'The outside tool of “Practice”, “Quiz”, “Drill” and 1 more lesson was removed. Choose another one for each before',
    ],
    [
      said(['Practice', 'Quiz', 'Drill'], 5),
      'The outside tool of “Practice”, “Quiz”, “Drill” and 2 more lessons was removed. Choose another one for each before',
    ],
  ])('names them between the draft and what it lost', (text, sentence) => {
    expect(text).toBe(
      `“Fire” is back as a draft. ${sentence} you publish the course. It lost 1 assignment: set that up again when it is ready.`,
    );
  });

  it('calls a lesson without a title as the outline does', () => {
    expect(said([' '])).toContain('The outside tool of “Untitled” was removed.');
  });
});

it('says that a course is not here any more, not that it was deleted', () => {
  expect(notDoneText({ kind: 'gone' })).toContain('Someone may have restored it');
  expect(notDoneText({ kind: 'conflict' })).toContain('Restore it instead');
});
