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

it('says that a course is not here any more, not that it was deleted', () => {
  expect(notDoneText({ kind: 'gone' })).toContain('Someone may have restored it');
  expect(notDoneText({ kind: 'conflict' })).toContain('Restore it instead');
});
