import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { DraftItem, DraftModule } from '../../_modules/draft';
import { findQuestionsAction } from '../actions';
import { removeText, SET_COPY as C, SET_ERRORS as E } from '../copy';
import { QuestionSetDialog } from '../QuestionSetDialog';

vi.mock('../actions', () => ({ findQuestionsAction: vi.fn() }));

const LEAD = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', text: 'Who do you call first?' };
const NEXT = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', text: 'And then?' };
const item: DraftItem = {
  key: 'one',
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  title: 'Check what you know',
  description: null,
  content: {
    kind: 'questions',
    questionIds: [LEAD.id],
    category: null,
    count: null,
    passPercent: 80,
    tries: null,
    showAnswers: true,
  },
  started: false,
};
const module: DraftModule = { key: 'm', id: null, title: 'One', items: [item] };
const onSave = vi.fn();

const found = { kind: 'found', items: [LEAD, NEXT], total: 2, categories: ['Safety'] } as const;

beforeEach(async () => {
  onSave.mockReset();
  vi.mocked(findQuestionsAction)
    .mockReset()
    .mockResolvedValue({ ...found, items: [...found.items], categories: ['Safety'] });
  await act(async () => {
    renderInTheme(
      <QuestionSetDialog
        item={item}
        module={module}
        onSave={onSave}
        onClose={vi.fn()}
        returnFocus={{ current: null }}
      />,
    );
  });
});
afterEach(cleanup);

const save = () =>
  act(async () => void fireEvent.submit(screen.getByLabelText(C.title).closest('form')!));
const saved = () => onSave.mock.calls[0]?.[0] as DraftItem | undefined;

it('adds a question of the bank after those that are chosen', async () => {
  fireEvent.click(screen.getByRole('checkbox', { name: NEXT.text }));
  expect(screen.getByText('2 questions chosen')).toBeTruthy();
  await save();
  expect(saved()).toMatchObject({ key: 'one', content: { questionIds: [LEAD.id, NEXT.id] } });
});

it('says so when none is left, and saves nothing', async () => {
  fireEvent.click(screen.getByRole('button', { name: removeText(LEAD.text) }));
  await save();
  expect(screen.getByText(E.chosen)).toBeTruthy();
  expect(onSave).not.toHaveBeenCalled();
});

it('asks for a category and how many, once it takes some at random', async () => {
  fireEvent.click(screen.getByRole('radio', { name: C.category }));
  await save();
  expect(screen.getByText(E.category)).toBeTruthy();
  expect(screen.getByText(E.count)).toBeTruthy();
  expect(onSave).not.toHaveBeenCalled();
});
