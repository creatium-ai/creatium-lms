import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { Notifications } from '../Notifications';
import { peopleAction, groupAction, resultAction, remindAction } from '../audience-actions';
import { sendAction } from '../actions';
import { choose, how, save, write } from '../copy';
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../courses/_actions/actions', () => ({
  findAudiencesAction: vi.fn(),
  findCoursesAction: vi.fn(),
}));
vi.mock('../actions', () => ({ sendAction: vi.fn(), cancelAction: vi.fn() }));
vi.mock('../audience-actions', () => ({
  peopleAction: vi.fn(),
  groupAction: vi.fn(),
  resultAction: vi.fn(),
  remindAction: vi.fn(),
}));
const id = crypto.randomUUID();
const person = { id, name: 'Rin Vale', team: 'West' };
const row = {
  id,
  title: 'Discovery calls',
  sendAt: new Date().toISOString(),
  state: 'sent',
  audience: { kind: 'everyone', name: 'Everyone' },
  recipients: 24,
  opened: 17,
} as const;
const show = () =>
  renderInTheme(
    <Notifications
      view={{
        kind: 'rows',
        state: { q: null, after: null },
        rows: [row],
        next: null,
        recovered: false,
      }}
    />,
  );
const button = (name: string) => screen.getByRole('button', { name });
const focus = async (el: HTMLElement) => waitFor(() => expect(document.activeElement).toBe(el));
const press = async (el: HTMLElement) => {
  el.focus();
  await userEvent.keyboard('{Enter}');
};
const use = 'Use 1 person';
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

async function pick() {
  show();
  await press(button(write));
  await press(screen.getByRole('combobox', { name: /Send to/ }));
  await userEvent.click(await screen.findByRole('option', { name: choose }));
  const item = await screen.findByRole('checkbox', { name: person.name });
  await focus(screen.getByLabelText('Search people'));
  expect(screen.getByRole('combobox', { name: 'Progress' }).hasAttribute('disabled')).toBe(true);
  item.focus();
  await userEvent.keyboard(' ');
  return item;
}

it('keeps keyboard choices across pages and returns focus to the draft', async () => {
  vi.mocked(peopleAction)
    .mockResolvedValueOnce({ items: [person], nextCursor: 'more' })
    .mockResolvedValue({
      items: [{ ...person, id: crypto.randomUUID(), name: 'Sol Day' }],
      nextCursor: null,
    });
  await pick();
  await press(button('Next'));
  await screen.findByText('Sol Day');
  expect(peopleAction).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'more' }));
  await press(button(use));
  await focus(button('1 person'));
});

it('saves a named group and restores focus after the dialog', async () => {
  vi.mocked(peopleAction).mockResolvedValue({ items: [person], nextCursor: null });
  const name = 'Monday crew';
  vi.mocked(groupAction).mockResolvedValue({ ok: true, data: { id, name } });
  await pick();
  await press(button(save));
  const input = await screen.findByLabelText(/Group name/);
  await focus(input);
  fireEvent.change(input, { target: { value: name } });
  await userEvent.keyboard('{Enter}');
  await screen.findByText('Saved Monday crew.');
  expect(groupAction).toHaveBeenCalledWith({ ids: [id], name }, undefined);
  await focus(button(save));
});

it('reads only totals, sends one reminder and returns to the same row by keyboard', async () => {
  vi.mocked(resultAction).mockResolvedValue({
    ...row,
    started: 12,
    teams: [{ name: 'West', percent: 79 }],
    reminder: 'ready',
  });
  vi.mocked(remindAction).mockResolvedValue(null);
  show();
  await press(screen.getByText(row.title).closest('summary')!);
  await press(button(how));
  const back = screen.getByRole('link', { name: 'Notifications' });
  await focus(back);
  expect(await screen.findByText('79%')).toBeTruthy();
  expect(screen.getByText('Started the course')).toBeTruthy();
  expect(screen.getByText('7 have not opened it')).toBeTruthy();
  expect(screen.queryByText(person.name)).toBeNull();
  await press(button('Remind them'));
  await focus(await screen.findByText('Reminder sent.'));
  expect(remindAction).toHaveBeenCalledExactlyOnceWith(id);
  await press(back);
  await focus(button(how));
});

it('keeps the message while the admin checks a result after a lost answer', async () => {
  vi.mocked(sendAction).mockRejectedValueOnce(new Error());
  vi.mocked(resultAction).mockReturnValue(new Promise(() => {}));
  show();
  await press(button(write));
  const words = 'Finish this week.';
  fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Safety' } });
  fireEvent.change(screen.getByLabelText(/Message/), { target: { value: words } });
  await userEvent.click(button('Send'));
  await userEvent.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Send' }),
  );
  await press((await screen.findByText(row.title)).closest('summary')!);
  await press(button(how));
  await press(screen.getByRole('link', { name: 'Notifications' }));
  await focus(button(how));
  expect(screen.getByDisplayValue(words)).toBeTruthy();
});
