import type { AnswerQuestionResponse, MyQuestions, RunningTry } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ATTEMPT_ID, attemptProgress } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, itemAnswer, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem } from '../../../_api/my-outline';
import { launchItem, readOutline } from '../../_client/learner-api';
import { beginQuestions, readQuestions, sendAnswer } from '../../_client/questions';
import { ItemView } from '../../_course/ItemView';
import { QUESTIONS_COPY as C, TROUBLE, UNREAD } from '../copy';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readOutline: vi.fn(),
  launchItem: vi.fn(),
}));
vi.mock('../../_client/questions', () => ({
  readQuestions: vi.fn(),
  beginQuestions: vi.fn(),
  sendAnswer: vi.fn(),
}));

const TRY = '7e7e7e7e-0000-4000-8000-000000000001';
const LEAD = { id: '7e7e7e7e-0000-4000-8000-000000000011', text: 'The site lead' };
const PRESS = { id: '7e7e7e7e-0000-4000-8000-000000000012', text: 'The press' };
const WHY = 'The site lead knows who is on site.';
const content = {
  kind: 'questions',
  questionIds: [],
  category: 'Safety',
  count: 2,
  passPercent: 80,
  tries: 2,
  showAnswers: true,
} as const;

const mine = (changes: Partial<MyQuestions> = {}): MyQuestions => ({
  passPercent: 80,
  tries: 2,
  count: 2,
  triesUsed: 0,
  running: null,
  last: null,
  canBegin: true,
  ...changes,
});
const at = (place: number, question: Partial<RunningTry['question']> = {}) =>
  mine({
    triesUsed: 1,
    canBegin: false,
    running: {
      tryId: TRY,
      place,
      total: 2,
      question: {
        kind: 'single',
        text: `Question text ${place}`,
        options: [LEAD, PRESS],
        ...question,
      },
    },
  });
const over = (score: number, canBegin: boolean) =>
  mine({
    triesUsed: 1,
    canBegin,
    last: { score, right: score / 50, total: 2, passed: score >= 80 },
  });
const ok = <T,>(data: T) => ({ ok: true, data }) as const;
const refused = (code: string, status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;
const said = (
  now: MyQuestions,
  right: boolean | null,
): { ok: true; data: AnswerQuestionResponse } =>
  ok({
    ...now,
    shown:
      right === null ? null : { right, rightOptionIds: [LEAD.id], accepted: [], explanation: WHY },
  });

const course = (attempt: MyItem['attempt'] = null) =>
  changed(outline(), (item) =>
    item.id === ITEMS.pricing
      ? ({ ...item, kind: 'questions', completion: { rule: 'on_result' }, attempt } as MyItem)
      : item,
  );
const show = async (now: MyQuestions) => {
  vi.mocked(readQuestions).mockResolvedValue(ok(now));
  const paths = { signInPath: null, signOutPath: null };
  await act(async () => {
    renderInTheme(<ItemView outline={course()} itemId={ITEMS.pricing} paths={paths} />);
  });
};
const press = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const pick = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
const heading = (name: string) => screen.findByRole('heading', { name });

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  resetNavigation('/');
  const begun = attemptProgress({ progress: 0 });
  const answer = itemAnswer({ content, attempt: begun } as never);
  vi.mocked(launchItem).mockReset().mockResolvedValue({ ok: true, data: answer });
  vi.mocked(readOutline)
    .mockReset()
    .mockResolvedValue({ ok: true, data: course(begun) });
  vi.mocked(readQuestions).mockReset();
  vi.mocked(beginQuestions)
    .mockReset()
    .mockResolvedValue(ok(at(1)));
  vi.mocked(sendAnswer).mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a lesson of questions', () => {
  it('asks one question at a time, and says what was right before the next', async () => {
    await show(mine());
    expect(await heading('2 questions')).toBeTruthy();
    expect(screen.getByText('80% right is enough. You have 2 tries.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'I have finished' })).toBeNull();
    await press(C.start);

    expect(await heading('Question text 1')).toBeTruthy();
    expect(screen.getByText('Question 1 of 2')).toBeTruthy();
    vi.mocked(sendAnswer).mockResolvedValue(said(at(2), false));
    pick(PRESS.text);
    await press(C.answer);
    expect(sendAnswer).toHaveBeenCalledWith(ATTEMPT_ID, TRY, {
      place: 1,
      answer: { optionIds: [PRESS.id] },
    });
    expect(screen.getByText(C.wrong)).toBeTruthy();
    expect(screen.getByText(WHY)).toBeTruthy();
    expect(screen.queryByText('Question text 2')).toBeNull();

    await press(C.next);
    expect(await heading('Question text 2')).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: PRESS.text }).checked).toBe(false);
  });

  it('goes to the result after the last one, and reads the course again', async () => {
    await show(at(2));
    vi.mocked(sendAnswer).mockResolvedValue(said(over(100, false), true));
    pick(LEAD.text);
    await press(C.answer);
    await press(C.result);
    expect(await heading(C.passed)).toBeTruthy();
    expect(screen.getByText('2 of 2 right, 100%.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.again })).toBeNull();
    expect(readOutline).toHaveBeenCalled();
  });

  it('goes straight on where the lesson does not show what is right', async () => {
    await show(at(1));
    vi.mocked(sendAnswer).mockResolvedValue(said(at(2), null));
    pick(LEAD.text);
    await press(C.answer);
    expect(await heading('Question text 2')).toBeTruthy();
    expect(screen.queryByText(C.right)).toBeNull();
  });

  it('takes several answers, and a short text', async () => {
    await show(at(1, { kind: 'multiple' }));
    vi.mocked(sendAnswer).mockResolvedValue(said(at(2, { kind: 'text', options: [] }), null));
    fireEvent.click(screen.getByRole('checkbox', { name: LEAD.text }));
    fireEvent.click(screen.getByRole('checkbox', { name: PRESS.text }));
    await press(C.answer);
    fireEvent.change(screen.getByLabelText(C.typed), { target: { value: ' Cold call ' } });
    await press(C.answer);
    expect(vi.mocked(sendAnswer).mock.calls.map(([, , body]) => body)).toEqual([
      { place: 1, answer: { optionIds: [LEAD.id, PRESS.id] } },
      { place: 2, answer: { text: 'Cold call' } },
    ]);
  });

  it('asks for an answer before it sends', async () => {
    await show(at(1));
    await press(C.answer);
    expect(screen.getByText(TROUBLE.nothing)).toBeTruthy();
    expect(sendAnswer).not.toHaveBeenCalled();
    pick(LEAD.text);
    expect(screen.queryByText(TROUBLE.nothing)).toBeNull();
  });

  it.each([
    [true, 'You have 1 try left'],
    [false, C.noTries],
  ])('says after a try that was not enough whether there is another: %s', async (left, text) => {
    await show(over(50, left));
    expect(await heading(C.notPassed)).toBeTruthy();
    expect(screen.getByText(new RegExp(text))).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: C.again })).toHaveLength(left ? 1 : 0);
  });

  it('keeps the answer when it did not get through', async () => {
    await show(at(1));
    vi.mocked(sendAnswer).mockResolvedValue(refused('offline', 0));
    pick(LEAD.text);
    await press(C.answer);
    expect(screen.getByText(TROUBLE.failed)).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: LEAD.text }).checked).toBe(true);
  });

  it('shows where the learner is when another window was first', async () => {
    await show(at(1));
    vi.mocked(sendAnswer).mockResolvedValue(refused('conflict', 409));
    vi.mocked(readQuestions).mockResolvedValue(ok(at(2)));
    pick(LEAD.text);
    await press(C.answer);
    expect(await heading('Question text 2')).toBeTruthy();
    expect(screen.getByText(TROUBLE.changed)).toBeTruthy();
  });

  it('can be read again when it did not load', async () => {
    vi.mocked(readQuestions).mockResolvedValueOnce(refused('offline', 0));
    await show(mine());
    // The first read is the one that failed.
    expect(await screen.findByText(UNREAD)).toBeTruthy();
    await press(C.again);
    expect(await heading('2 questions')).toBeTruthy();
  });
});
