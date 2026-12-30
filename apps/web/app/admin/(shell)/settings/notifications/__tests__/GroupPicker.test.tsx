import { cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { groupsAction } from '../audience-actions';
import { Composer } from '../Composer';

vi.mock('../../../courses/_actions/actions', () => ({}));
vi.mock('../actions', () => ({ sendAction: vi.fn() }));
vi.mock('../audience-actions');

const group = { id: crypto.randomUUID(), name: 'Early shift' };
const button = (name: string) => screen.getByRole('button', { name });
const send = () => button('Send');
const disabled = () => send().hasAttribute('disabled');
const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function writeDraft() {
  renderInTheme(
    <Composer backLink={{ current: null }} blocked={false} review={false} finish={vi.fn()}>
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
  const saved = 'A saved group';
  const target = /Send to/;
  const load = Promise.withResolvers<Awaited<ReturnType<typeof groupsAction>>>();
  vi.mocked(groupsAction).mockResolvedValueOnce([group]).mockReturnValueOnce(load.promise);
  writeDraft();
  await selectOption(target, saved);
  await selectOption(/Group/, group.name);
  await selectOption(target, 'Everyone');
  await selectOption(target, saved);
  return load;
}

it('blocks Send until a retry checks the group and confirms its current name', async () => {
  const load = await reopen();
  expect(disabled()).toBe(true);
  fireEvent.submit(send().closest('form')!);
  expect(screen.queryByRole('alertdialog')).toBeNull();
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
