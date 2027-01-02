import type { QuestionSetContent } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import type { DraftItem } from '../../_modules/draft';
import { SET_ERRORS as E } from '../copy';
import { checkSet, EMPTY_SET, setValuesOf, type SetValues } from '../set-lesson';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CHOSEN: SetValues = { ...EMPTY_SET, title: ' Check  ', chosen: [ID] };
const DRAWN: SetValues = {
  ...EMPTY_SET,
  title: 'Check',
  source: 'category',
  category: 'Safety',
  count: '5',
};
const content: QuestionSetContent = {
  kind: 'questions',
  questionIds: [],
  category: 'Safety',
  count: 5,
  passPercent: 80,
  tries: null,
  showAnswers: true,
};
const KEPT: DraftItem = {
  key: 'kept',
  id: ID,
  title: 'Check',
  description: 'As it was.',
  content,
  started: true,
};

const check = (values: SetValues, inCategory: number | null = null, was: DraftItem | null = null) =>
  checkSet({ values, inCategory, was, key: 'new-2' });
const errorsOf = (values: SetValues, inCategory: number | null = null) => {
  const checked = check(values, inCategory);
  return checked.ok ? null : checked.errors;
};

describe('a lesson of questions, as it is typed', () => {
  it('has the chosen questions, and nothing of a category that was looked at', () => {
    expect(check({ ...CHOSEN, category: 'Safety', count: '5' })).toMatchObject({
      ok: true,
      item: {
        key: 'new-2',
        id: null,
        title: 'Check',
        content: { ...content, questionIds: [ID], category: null, count: null },
      },
    });
  });

  it('has a category, and none of the questions that were chosen before', () => {
    expect(check({ ...DRAWN, chosen: [ID] })).toMatchObject({ ok: true, item: { content } });
  });

  it.each([
    ['a title', { ...CHOSEN, title: ' ' }, { title: E.title }],
    ['a question', { ...CHOSEN, chosen: [] }, { chosen: E.chosen }],
    ['a category', { ...DRAWN, category: null }, { category: E.category }],
    ['how many', { ...DRAWN, count: '' }, { count: E.count }],
    ['a number that fits', { ...DRAWN, count: '51' }, { count: E.count }],
    ['a pass mark', { ...CHOSEN, passPercent: '8x' }, { passPercent: E.passPercent }],
    ['a pass mark up to 100', { ...CHOSEN, passPercent: '101' }, { passPercent: E.passPercent }],
  ])('asks for %s', (_what, values, errors) => {
    expect(errorsOf(values)).toEqual(errors);
  });

  it('refuses a category that has no question, and leaves one alone that was kept', () => {
    expect(errorsOf(DRAWN, 0)).toEqual({ category: E.category });
    expect(errorsOf(DRAWN, 3)).toBeNull();
    expect(check({ ...setValuesOf(KEPT), passPercent: '60' }, 0, KEPT)).toMatchObject({
      ok: true,
      item: { key: 'kept', id: ID, description: 'As it was.', content: { passPercent: 60 } },
    });
  });

  it('reads back as it was saved', () => {
    expect(setValuesOf(KEPT)).toEqual({ ...DRAWN, title: 'Check' });
  });
});
