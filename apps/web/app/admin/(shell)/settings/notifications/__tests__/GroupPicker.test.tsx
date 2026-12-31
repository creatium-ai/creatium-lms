import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { groupsAction } from '../audience-actions';
import { sendAction } from '../actions';
import { Composer } from '../Composer';

vi.mock('../../../courses/_actions/actions', () => ({}));
vi.mock('../actions', () => ({ sendAction: vi.fn() }));
vi.mock('../audience-actions');

const group = { id: crypto.randomUUID(), name: 'Early shift' };
const role = 'button';
const dialog = 'alertdialog';
const button = (name: string) => screen.getByRole(role, { name });
const send = () => button('Send');
const disabled = () => send().hasAttribute('disabled');
const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function writeDraft(review = false) {
  renderInTheme(
    <Composer backLink={{ current: null }} blocked={false} review={review} finish={vi.fn()}>
      {null}
    </Composer>,
  );
  fill(/Title/, 'Practice');
  fill(/Message/, 'Meet at noon.');
}
async function selectOption(label: RegExp, option: string) {
  await userEvent.click(screen.getByRole('combobox', { name: label }));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

async function reopen() {
  const target = /Send to/;
  const load = Promise.withResolvers<Awaited<ReturnType<typeof groupsAction>>>();
  vi.mocked(groupsAction).mockResolvedValueOnce([group]).mockReturnValueOnce(load.promise);
  writeDraft();
  await selectOption(target, savedGroup);
  await selectOption(/Group/, group.name);
  await selectOption(target, 'Everyone');
  await selectOption(target, savedGroup);
  return load;
}

const savedGroup = 'A saved group';
async function chooseGroup(review = false) {
  vi.mocked(groupsAction).mockResolvedValue([group]);
  writeDraft(review);
  await selectOption(/Send to/, savedGroup);
  await selectOption(/Group/, group.name);
}

it('asks whether to schedule again when retrying a timed group message', async () => {
  await chooseGroup(true);
  const schedule = 'Schedule';
  await selectOption(/When/, schedule);
  const later = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  fill(/Date and time/, later + 'T12:00');
  await userEvent.click(button(schedule));
  await userEvent.click(within(screen.getByRole(dialog)).getByRole(role, { name: schedule }));
  const name = 'Check the list first. Schedule again?';
  const retry = await screen.findByRole(dialog, { name });
  expect(within(retry).getByRole(role, { name: schedule })).toBeTruthy();
});

it('explains when the group has no active members', async () => {
  vi.mocked(sendAction).mockResolvedValue({ kind: 'not_found', paths: ['body.audience.members'] });
  await chooseGroup();
  await userEvent.click(send());
  await userEvent.click(screen.getAllByRole(role, { name: 'Send' }).at(-1)!);
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Nobody in this group is active anymore.',
  );
});

it('refuses an old group name and asks again with the new one', async () => {
  const paths = ['body.audience.name'];
  vi.mocked(sendAction).mockResolvedValueOnce({ kind: 'not_found', paths });
  await chooseGroup();
  vi.mocked(groupsAction).mockResolvedValue([{ ...group, name: 'Day shift' }]);
  await userEvent.click(send());
  await userEvent.click(screen.getAllByRole(role, { name: 'Send' }).at(-1)!);
  await screen.findByText('Day shift');
  await waitFor(() => expect(screen.queryByRole(dialog)).toBeNull());
  expect(screen.getByRole('alert').textContent).toContain('This group has a new name.');
  const audience = { kind: 'group', id: group.id, name: group.name };
  expect(sendAction).toHaveBeenLastCalledWith(expect.objectContaining({ audience }));
  await userEvent.click(send());
  expect(screen.getByText('Send to Day shift?')).toBeTruthy();
});

it('takes no other group while the names are read again', async () => {
  const other = { id: crypto.randomUUID(), name: 'Night shift' };
  const load = Promise.withResolvers<(typeof group)[]>();
  vi.mocked(groupsAction).mockResolvedValueOnce([group, other]).mockReturnValueOnce(load.promise);
  vi.mocked(sendAction).mockResolvedValueOnce({ kind: 'not_found', paths: ['body.audience.name'] });
  writeDraft();
  await selectOption(/Send to/, savedGroup);
  await selectOption(/Group/, group.name);
  await userEvent.click(send());
  await userEvent.click(screen.getAllByRole(role, { name: 'Send' }).at(-1)!);
  await screen.findByRole('alert');
  await waitFor(() => expect(screen.queryByRole(dialog)).toBeNull());
  const field = screen.getByRole<HTMLButtonElement>('combobox', { name: /Group/ });
  expect(field.disabled || field.getAttribute('aria-disabled') === 'true').toBe(true);
  await userEvent.click(field);
  expect(screen.queryByRole('option', { name: other.name })).toBeNull();
  load.resolve([{ ...group, name: 'Day shift' }, other]);
  await screen.findByText('Day shift');
  await selectOption(/Group/, other.name);
  await userEvent.click(send());
  expect(screen.getByText('Send to Night shift?')).toBeTruthy();
});

it('blocks Send until a retry checks the group and confirms its current name', async () => {
  const load = await reopen();
  expect(disabled()).toBe(true);
  fireEvent.submit(send().closest('form')!);
  expect(screen.queryByRole(dialog)).toBeNull();
  load.resolve(null);
  await screen.findByText('Could not load groups.');
  expect(disabled()).toBe(true);
  const retry = Promise.withResolvers<(typeof group)[]>();
  vi.mocked(groupsAction).mockReturnValueOnce(retry.promise);
  await userEvent.click(button('Try again'));
  expect(disabled()).toBe(true);
  retry.resolve([{ ...group, name: 'Day shift' }]);
  await screen.findByText('Day shift');
  expect(disabled()).toBe(false);
  await userEvent.click(send());
  expect(screen.getByText('Send to Day shift?')).toBeTruthy();
});

it('keeps Send off when another group has the old name', async () => {
  const load = await reopen();
  load.resolve([{ ...group, id: crypto.randomUUID() }]);
  await screen.findByText('Choose a group');
  expect(disabled()).toBe(true);
  await selectOption(/Group/, group.name);
  expect(disabled()).toBe(false);
});
