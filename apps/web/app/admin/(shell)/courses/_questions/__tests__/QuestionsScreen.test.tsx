import type { Question } from '@open-lms/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { aQuestion, QUESTION_ID } from '../../../../../../test/questions';
import { renderInTheme } from '../../../../../../test/render';
import type { QuestionState } from '../question-state';
import { QuestionsScreen } from '../QuestionsScreen';

const actions = vi.hoisted(() => ({
  addQuestionAction: vi.fn(),
  saveQuestionAction: vi.fn(),
  archiveQuestionAction: vi.fn(),
}));
vi.mock('../actions', () => actions);
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);

const FIRST = { q: null, after: null, category: null, archived: false };
const show = (rows: Question[] = [aQuestion()], state: Partial<QuestionState> = {}) =>
  renderInTheme(
    <QuestionsScreen
      view={{
        kind: 'rows',
        state: { ...FIRST, ...state },
        rows,
        next: null,
        total: rows.length,
        recovered: false,
        categories: ['Safety'],
      }}
    />,
  );
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const choose = async (action: string) => {
  await press('Actions for Who do you call first?');
  await userEvent.click(screen.getByRole('menuitem', { name: action }));
};
const dialog = (name: string) => within(screen.getByRole('dialog', { name }));
const sent = (action: keyof typeof actions) => actions[action].mock.calls[0];

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  resetNavigation('/admin/courses/library/questions');
  Object.values(actions).forEach((action) =>
    action.mockReset().mockResolvedValue({ kind: 'done' }),
  );
});
afterEach(cleanup);

describe('the question bank', () => {
  it('shows each question with what it is', () => {
    show();
    const row = screen.getByRole('listitem');
    expect(within(row).getByRole('heading').textContent).toBe('Who do you call first?');
    expect(row.textContent).toContain('One right answer, Safety');
  });

  it('adds a question once its right answer is ticked', async () => {
    show([]);
    await press('New question');
    const form = dialog('New question');
    await userEvent.type(form.getByRole('textbox', { name: 'Question' }), 'Who first?');
    await userEvent.type(form.getByRole('textbox', { name: 'Answer 1' }), 'The lead');
    await userEvent.type(form.getByRole('textbox', { name: 'Answer 2' }), 'The press');
    await press('Save');
    expect(form.getByRole('alert').textContent).toContain('tick what is right');
    expect(actions.addQuestionAction).not.toHaveBeenCalled();

    await userEvent.click(form.getByRole('checkbox', { name: 'Answer 1 is right' }));
    await press('Save');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent('addQuestionAction')?.[0]).toMatchObject({
      kind: 'single',
      text: 'Who first?',
      options: [
        { text: 'The lead', right: true },
        { text: 'The press', right: false },
      ],
      key: expect.any(String) as string,
    });
    expect(screen.getByText('The question is in the bank.')).toBeTruthy();
  });

  it('changes one as it was seen, and keeps the form when someone was first', async () => {
    actions.saveQuestionAction.mockResolvedValueOnce({ kind: 'conflict' });
    show();
    await choose('Edit');
    const form = dialog('Edit question');
    const text = form.getByRole<HTMLTextAreaElement>('textbox', { name: 'Question' });
    await userEvent.type(text, ' Why?');
    await press('Save');
    expect((await form.findByRole('alert')).textContent).toContain('Someone else changed');
    expect(text.value).toBe('Who do you call first? Why?');
    expect(sent('saveQuestionAction')).toMatchObject([
      QUESTION_ID,
      { seenUpdatedAt: aQuestion().updatedAt, options: aQuestion().options },
    ]);
  });

  it('copies one into a new question', async () => {
    show();
    await choose('Copy');
    expect(dialog('New question').getByDisplayValue('The site lead')).toBeTruthy();
    await press('Save');
    await waitFor(() => expect(actions.addQuestionAction).toHaveBeenCalledOnce());
    expect(actions.saveQuestionAction).not.toHaveBeenCalled();
  });

  it('archives one, and restores it from the archive', async () => {
    show();
    await choose('Archive');
    expect(sent('archiveQuestionAction')).toEqual([QUESTION_ID, true]);
    expect(await screen.findByText(/^The question is archived/)).toBeTruthy();
    cleanup();
    actions.archiveQuestionAction.mockClear();
    show([aQuestion({ archivedAt: aQuestion().createdAt })], { archived: true });
    await choose('Restore');
    expect(sent('archiveQuestionAction')).toEqual([QUESTION_ID, false]);
  });

  it('says why there is nothing', () => {
    show([]);
    expect(screen.getByText('No questions yet')).toBeTruthy();
    cleanup();
    show([], { q: 'zebra' });
    expect(screen.getByText('Nothing matches')).toBeTruthy();
    cleanup();
    show([], { archived: true });
    expect(screen.getByText('Nothing is archived')).toBeTruthy();
  });
});
