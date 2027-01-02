import { beforeEach, expect, it, vi } from 'vitest';
import { aQuestion, QUESTION_ID } from '../../../../../../test/questions';
import { fetchQuestions } from '../../../../../_api/questions';
import { findQuestions } from '../find';

vi.mock('../../../../../_api/questions', () => ({ fetchQuestions: vi.fn() }));

const data = { items: [aQuestion()], nextCursor: null, total: 31, categories: ['Safety'] };
const asked = () =>
  Object.fromEntries(new URLSearchParams(vi.mocked(fetchQuestions).mock.calls[0]?.[0]));

beforeEach(() => {
  vi.mocked(fetchQuestions).mockReset().mockResolvedValue({ ok: true, data });
});

it('brings the words of the questions, and not what is right', async () => {
  expect(await findQuestions({ search: 'call', category: 'Safety' })).toEqual({
    kind: 'found',
    items: [{ id: QUESTION_ID, text: 'Who do you call first?' }],
    total: 31,
    categories: ['Safety'],
  });
  expect(asked()).toEqual({ search: 'call', category: 'Safety', limit: '20' });
});

it('finds those that are chosen by their ids', async () => {
  await findQuestions({ ids: QUESTION_ID });
  expect(asked()).toEqual({ ids: QUESTION_ID, limit: '50' });
});

it('asks nothing for an id that is none', async () => {
  expect(await findQuestions({ ids: 'x' })).toEqual({ kind: 'failed', requestId: null });
  expect(fetchQuestions).not.toHaveBeenCalled();
});
