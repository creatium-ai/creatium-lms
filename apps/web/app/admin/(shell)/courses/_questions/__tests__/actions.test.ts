// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, expect, it, vi } from 'vitest';
import { aQuestion, QUESTION_ID } from '../../../../../../test/questions';
import { addQuestion, saveQuestion, setQuestionArchived } from '../../../../../_api/questions';
import { addQuestionAction, archiveQuestionAction, saveQuestionAction } from '../actions';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/questions', () => ({
  addQuestion: vi.fn(),
  saveQuestion: vi.fn(),
  setQuestionArchived: vi.fn(),
}));

const BODY = { kind: 'text', text: 'Who?', accepted: ['Asha'] };
const saved = { ok: true, data: aQuestion() } as const;

beforeEach(() => void vi.resetAllMocks());

it('sends only what reads as a question', async () => {
  vi.mocked(addQuestion).mockResolvedValue(saved);
  expect(await addQuestionAction({ ...BODY, accepted: [] })).toEqual({ kind: 'invalid' });
  expect(await saveQuestionAction('1', BODY)).toEqual({ kind: 'invalid' });
  expect(await archiveQuestionAction(QUESTION_ID, 'yes' as never)).toEqual({ kind: 'invalid' });
  expect(
    [addQuestion, saveQuestion, setQuestionArchived].map((one) => vi.mocked(one).mock.calls.length),
  ).toEqual([0, 0, 0]);
  expect(await addQuestionAction(BODY)).toEqual({ kind: 'done' });
  expect(revalidatePath).toHaveBeenCalledWith('/admin/courses/library/questions');
});

it('draws the list again when someone else was first', async () => {
  vi.mocked(saveQuestion).mockResolvedValue({ ok: false, kind: 'conflict' });
  const body = { ...BODY, seenUpdatedAt: aQuestion().updatedAt };
  expect(await saveQuestionAction(QUESTION_ID, body)).toEqual({ kind: 'conflict' });
  expect(revalidatePath).toHaveBeenCalledOnce();
});
