import { expect, it } from 'vitest';
import {
  parseQuestionState,
  questionsApiQuery,
  questionsHref,
  withFilters,
} from '../question-state';

const PATH = '/admin/courses/library/questions';

it('reads its address, and writes it again', () => {
  const state = parseQuestionState({ q: 'lead', category: 'Safety', archived: '1', after: 'x' });
  expect(questionsHref(state)).toBe(`${PATH}?q=lead&category=Safety&archived=1&after=x`);
  expect(questionsApiQuery(state)).toBe(
    'search=lead&category=Safety&archived=true&cursor=x&limit=25',
  );
  expect(questionsHref(withFilters(state, { category: null }))).toBe(`${PATH}?q=lead&archived=1`);
});

it('shows every question for an address the API would refuse', () => {
  const state = parseQuestionState({ q: 'a'.repeat(101), category: 'b'.repeat(61) });
  expect(questionsHref(state)).toBe(PATH);
});
