import { expect, it } from 'vitest';
import {
  COVER_NOTE,
  DONE_BY_TOOL,
  NOT_DONE_YET,
  HOW_IT_COUNTS,
  LAUNCH_PROBLEM,
  STAGE_NOTE,
  START_LABEL,
} from '../package-copy';
import { inWordsOf } from '../words';

it('leaves every sentence about a course as it is', () => {
  expect(inWordsOf('course', HOW_IT_COUNTS)).toBe(HOW_IT_COUNTS);
});

it('says lesson in place of course, and keeps the person who runs your courses', () => {
  expect(inWordsOf('item', LAUNCH_PROBLEM.not_set_up)).toBe(
    'This server cannot play this kind of lesson yet. Tell the person who runs your courses.',
  );
});

it('reads as good English in every sentence it changes', () => {
  const texts = [START_LABEL, LAUNCH_PROBLEM, STAGE_NOTE].flatMap((group) => Object.values(group));
  const notes = Object.values(COVER_NOTE).map(({ text }) => text);
  for (const text of [...texts, ...notes, HOW_IT_COUNTS, DONE_BY_TOOL, NOT_DONE_YET]) {
    expect(inWordsOf('item', text)).not.toMatch(/\bcourse\b|\bitem\b/i);
  }
});
