import { expect, it } from 'vitest';
import { EMPTY_FORM } from '../../_form/course-form';
import { nextBaseline } from '../draft-retry';

const before = { ...EMPTY_FORM, title: 'Course', category: 'Sales' };
const edited = { ...before, category: 'Support' };

it('uses the category just shown, including when it was removed', () => {
  for (const category of ['Training', '']) {
    const failure = { kind: 'category_moved', category } as const;
    expect(nextBaseline(before, edited, failure)).toEqual({ ...before, category });
  }
});

it('keeps the original comparison when the current course could not be read', () => {
  expect(nextBaseline(before, edited, { kind: 'changed_meanwhile', now: null })).toBeUndefined();
});
