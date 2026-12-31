import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { navigation } from '../../../../../../test/next-navigation';
import { Notifications } from '../Notifications';
import * as audience from '../audience-actions';
import { listAction, sendAction } from '../actions';
import { choose, how, save, write } from '../copy';
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  ...(await import('../../../../../../test/next-navigation')).navigationMock,
}));
vi.mock('../../../courses/_actions/actions', () => ({}));
vi.mock('../actions', () => ({ sendAction: vi.fn(), cancelAction: vi.fn(), listAction: vi.fn() }));
vi.mock('../audience-actions');
const { peopleAction, groupAction, groupsAction, resultAction, remindAction } = audience;
const id = crypto.randomUUID();
const person = { id, name: 'Rin Vale', email: 'rin@example.test', team: 'West' };
const row = {
  id,
  title: 'Discovery calls',
  sendAt: new Date().toISOString(),
  state: 'sent',
  audience: { kind: 'everyone', name: 'Everyone' },
  recipients: 24,
  opened: 17,
} as const;
const state = { q: null, after: null };
const view = { kind: 'rows' as const, state, rows: [row], next: null, recovered: false };
const show = () => renderInTheme(<Notifications view={view} />);
const button = (name: string) => screen.getByRole('button', { name });
const focus = async (el: HTMLElement) => waitFor(() => expect(document.activeElement).toBe(el));
const press = async (el: HTMLElement) => {
  el.focus();
  await userEvent.keyboard(enter);
};
const use = 'Use 1 person';
const remind = 'Remind them';
const ready = 'ready' as const;
const enter = '{Enter}';
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

async function select(label: RegExp, option: string) {
  await userEvent.click(screen.getByRole('combobox', { name: label }));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

async function pick() {
  show();
  await userEvent.click(button(write));
  await select(/Send to/, choose);
  const item = await screen.findByRole('checkbox', { name: /Rin Vale/ });
  await focus(screen.getByLabelText('Search people'));
  expect(screen.getByRole('combobox', { name: 'Progress' }).hasAttribute('disabled')).toBe(true);
  await userEvent.keyboard('{Tab}{Tab}{Tab}{Tab}');
  await focus(item);
  await userEvent.keyboard(' ');
}

it('keeps keyboard choices across pages and returns focus to the draft', async () => {
  const page = { items: [person], nextCursor: 'more', total: 2 };
  vi.mocked(peopleAction)
    .mockResolvedValue(page)
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce({
      items: [{ ...person, id: crypto.randomUUID(), name: 'Sol Day', email: 'sol@example.test' }],
      nextCursor: null,
    });
  await pick();
  await userEvent.tab();
  await focus(button('Next'));
  await userEvent.keyboard(enter);
  const result = await screen.findByRole('checkbox', { name: /Sol Day/ });
  await focus(screen.getByRole('region', { name: 'People' }));
  await userEvent.tab();
  await focus(result);
  expect(peopleAction).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'more' }));
  await userEvent.tab();
  await focus(button('Previous'));
  await userEvent.keyboard(enter);
  await screen.findByText(person.name);
  await focus(screen.getByRole('region', { name: 'People' }));
  await userEvent.keyboard('{Tab}{Tab}{Tab}{Tab}{Tab}');
  await focus(button(use));
  await userEvent.keyboard(enter);
  await focus(button('1 person'));
});

it('saves a named group and restores focus after the dialog', async () => {
  vi.mocked(peopleAction).mockResolvedValue({ items: [person], nextCursor: null, total: 1 });
  const name = 'Monday crew';
  vi.mocked(groupAction).mockResolvedValue({ ok: true, data: { id, name } });
  await pick();
  await press(button(save));
  const input = await screen.findByLabelText(/Group name/);
  await focus(input);
  fireEvent.change(input, { target: { value: name } });
  await userEvent.keyboard(enter);
  await screen.findByText('Saved Monday crew.');
  expect(groupAction).toHaveBeenCalledWith({ ids: [id], name }, undefined);
  await focus(button(save));
});

it('warns before deleting a group that scheduled messages will still go out', async () => {
  const name = 'Morning crew';
  vi.mocked(groupsAction).mockResolvedValue([{ id, name }]);
  show();
  await userEvent.click(button(write));
  await select(/Send to/, 'A saved group');
  await select(/Group/, name);
  await userEvent.click(button('Delete group'));
  const dialog = await screen.findByRole('alertdialog', { name: 'Delete Morning crew?' });
  expect(dialog.textContent).toContain('Scheduled messages will still go to active group members.');
});

async function openResult() {
  show();
  await press(screen.getByText(row.title).closest('summary')!);
  await press(button(how));
}

it('refreshes the list if the reminder action loses its response', async () => {
  vi.mocked(resultAction).mockResolvedValue({ ...row, waiting: 7, teams: [], reminder: ready });
  vi.mocked(remindAction).mockRejectedValue(new Error());
  await openResult();
  await screen.findByText(remind);
  await press(button(remind));
  expect((await screen.findByRole('alert')).textContent).toContain('Check the notification list');
  expect(navigation.refresh).toHaveBeenCalledOnce();
});

it('says why nothing was sent when the last person has just opened it', async () => {
  const answer = { ...row, teams: [], reminder: ready };
  vi.mocked(resultAction)
    .mockResolvedValueOnce({ ...answer, waiting: 1 })
    .mockResolvedValueOnce({ ...answer, waiting: 0 });
  vi.mocked(remindAction).mockResolvedValue('Could not send a reminder.');
  await openResult();
  await screen.findByText(remind);
  await press(button(remind));
  expect((await screen.findByRole('alert')).textContent).toContain('Nobody is left to remind.');
  expect(screen.queryByText(remind)).toBeNull();
  expect(screen.queryByText(/not opened it/)).toBeNull();
});

it('shows that another admin sent the reminder first', async () => {
  const answer = { ...row, waiting: 7, teams: [] };
  vi.mocked(resultAction)
    .mockResolvedValueOnce({ ...answer, reminder: ready })
    .mockResolvedValueOnce({ ...answer, reminder: 'sent' });
  vi.mocked(remindAction).mockResolvedValue('Already changed.');
  await openResult();
  await screen.findByText(remind);
  const note = 'Reminder opens count only in the Reminder row.';
  expect(screen.queryByText(note)).toBeNull();
  await press(button(remind));
  await screen.findByText('Reminder sent.');
  expect(screen.getByText(note)).toBeTruthy();
  expect(screen.queryByText(remind)).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('reads only totals, sends one reminder and returns to the same row by keyboard', async () => {
  vi.mocked(resultAction).mockResolvedValue({
    ...row,
    // One of the seven has left the company.
    waiting: 6,
    started: 12,
    teams: [
      { name: 'Sales', path: 'North', percent: 79 },
      { name: 'Sales', path: 'South', percent: 25 },
    ],
    reminder: ready,
  });
  vi.mocked(remindAction).mockResolvedValue(null);
  await openResult();
  const back = screen.getByRole('link', { name: 'Notifications' });
  await focus(back);
  expect((await screen.findByText('North / Sales')).parentElement?.textContent).toContain('79%');
  expect(screen.getByText('South / Sales').parentElement?.textContent).toContain('25%');
  expect(screen.getByText('Started the course')).toBeTruthy();
  expect(screen.getByText('6 active people have not opened it')).toBeTruthy();
  expect(screen.queryByText(person.name)).toBeNull();
  await press(button(remind));
  await focus(await screen.findByText('Reminder sent.'));
  expect(remindAction).toHaveBeenCalledExactlyOnceWith(id);
  await press(back);
  await focus(button(how));
});

it('keeps the message while the admin checks a result after a lost answer', async () => {
  vi.mocked(sendAction).mockRejectedValueOnce(new Error());
  vi.mocked(listAction).mockResolvedValue({ items: [row], nextCursor: null });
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
