import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { peopleAction } from '../audience-actions';
import { write } from '../copy';
import { People } from '../People';

vi.mock('../../../courses/_actions/actions', () => ({}));
vi.mock('../audience-actions');

const action = vi.mocked(peopleAction);
const people = Array.from({ length: 501 }, (_, i) => ({
  id: crypto.randomUUID(),
  name: 'Member ' + i,
  email: i + '@example.test',
  team: null,
}));
const outside = people[500]!;
const clear = 'Clear these';
const button = 'button';
const checked = 'checkbox';
const search = 'Search people';
const choose = (n: number) => 'Choose all ' + n;
const find = (name: string) => screen.findByRole(button, { name });
const click = async (name: string) => userEvent.click(await find(name));
const use = (n: number) => find('Use ' + n + ' people');
const one = 'Use 1 person';
const limit = /500 people in all. Narrow the filter/;
const page = (total: number, size = 25) => ({
  items: people.slice(0, Math.min(total, size)),
  total,
  nextCursor: total > size ? 'next' : null,
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function show(total: number, initial: typeof people = []) {
  const close = vi.fn();
  action.mockResolvedValue(page(total));
  renderInTheme(<People initial={initial} close={close} />);
  return close;
}

it('has no bulk action with no matches', async () => {
  show(0);
  await screen.findByText('No people found.');
  expect(screen.queryByRole(button, { name: /Choose all/ })).toBeNull();
});

it.each([25, 26, 500])('chooses all %i once and clears only those matches', async (total) => {
  const close = show(total, [people[0]!]);
  const all = await find(choose(total));
  action.mockResolvedValueOnce(page(total, 500));
  await userEvent.click(all);
  expect(await find(clear)).toBe(document.activeElement);
  expect(action).toHaveBeenCalledTimes(2);
  expect(action).toHaveBeenLastCalledWith({ matches: 'all' });
  expect(screen.getAllByRole(checked, { checked: true })).toHaveLength(25);
  await userEvent.click(await use(total));
  expect(close).toHaveBeenCalledWith(people.slice(0, total));
  await click(clear);
  expect((await use(0)).hasAttribute('disabled')).toBe(true);
});

it('keeps people outside the filter when adding and clearing across pages', async () => {
  const close = show(26, [outside]);
  await find(choose(26));
  fireEvent.change(screen.getByLabelText(search), { target: { value: 'member' } });
  await find(choose(26));
  action.mockResolvedValueOnce(page(26, 500));
  await click(choose(26));
  expect(action).toHaveBeenLastCalledWith({ search: 'member', matches: 'all' });
  await use(27);
  action.mockResolvedValueOnce({ items: [people[25]!], total: 26, nextCursor: null });
  await click('Next');
  expect(await screen.findByRole(checked, { checked: true })).toBeTruthy();
  await click(clear);
  await click(one);
  expect(close).toHaveBeenCalledWith([outside]);
});

it.each([500, 501])(
  'keeps prior choices when %i matches would put the total over 500',
  async (total) => {
    show(total, [outside]);
    await find(choose(total));
    action.mockResolvedValueOnce(page(total, 500));
    await click(choose(total));
    expect(await screen.findByText(limit)).toBeTruthy();
    expect(await find(one)).toBeTruthy();
    expect(screen.queryByRole(checked, { checked: true })).toBeNull();
  },
);

it('drops the pending selection as soon as the search changes', async () => {
  const pending = Promise.withResolvers<ReturnType<typeof page>>();
  show(26);
  await find(choose(26));
  action.mockReturnValueOnce(pending.promise).mockResolvedValue(page(0));
  await click(choose(26));
  fireEvent.change(screen.getByLabelText(search), { target: { value: 'none' } });
  await act(async () => pending.resolve(page(26, 500)));
  await screen.findByText('No people found.');
  expect(await use(0)).toBeTruthy();
});

it('uses and saves nothing until everyone is chosen', async () => {
  const pending = Promise.withResolvers<ReturnType<typeof page>>();
  const close = show(26, [outside]);
  await find(choose(26));
  action.mockReturnValueOnce(pending.promise);
  await click(choose(26));
  const off = async (name: string) => (await find(name)).hasAttribute('disabled');
  expect([await off(one), await off('Save as a group')]).toEqual([true, true]);
  await userEvent.click(screen.getByRole('link', { name: write }));
  expect(close).not.toHaveBeenCalled();
  await act(async () => pending.resolve(page(26, 500)));
  expect([await off('Use 27 people'), await off('Save as a group')]).toEqual([false, false]);
});

it('leaves somebody out who was taken out while everyone was being chosen', async () => {
  const pending = Promise.withResolvers<ReturnType<typeof page>>();
  const close = show(26, [people[0]!, outside]);
  await find(choose(26));
  action.mockReturnValueOnce(pending.promise);
  await click(choose(26));
  await userEvent.click(screen.getByRole(checked, { checked: true }));
  await act(async () => pending.resolve(page(26, 500)));
  await click(one);
  expect(close).toHaveBeenCalledWith([outside]);
});

it('takes the answer of the newest request, not of one that was given up', async () => {
  const old = Promise.withResolvers<ReturnType<typeof page>>();
  const pending = Promise.withResolvers<ReturnType<typeof page>>();
  show(26, [outside, people[0]!]);
  await find(choose(26));
  action.mockReturnValueOnce(old.promise).mockReturnValueOnce(pending.promise);
  await click(choose(26));
  await userEvent.click(screen.getByRole(checked, { checked: true }));
  await click(choose(26));
  await act(async () => old.resolve(page(3)));
  expect((await find(one)).hasAttribute('disabled')).toBe(true);
  await act(async () => pending.resolve(page(26, 500)));
  expect(await use(27)).toBeTruthy();
});

it('keeps somebody ticked while everyone was being chosen', async () => {
  const pending = Promise.withResolvers<ReturnType<typeof page>>();
  show(26);
  await find(choose(26));
  action.mockReturnValueOnce(pending.promise);
  await click(choose(26));
  await userEvent.click(screen.getAllByRole(checked)[0]!);
  await act(async () => pending.resolve(page(26, 500)));
  expect(await use(26)).toBeTruthy();
});

it.each([
  ['somebody new in place of another', { ...page(26, 500), items: people.slice(1, 27) }],
  ['one person fewer', page(25)],
])('chooses nobody and reads the list again after %s', async (_, now) => {
  show(26, [outside]);
  await find(choose(26));
  action.mockResolvedValueOnce(now);
  action.mockResolvedValue({ ...now, items: now.items.slice(0, 25) });
  await click(choose(26));
  await screen.findByText('The list has changed. Check it and choose again.');
  expect(await find(one)).toBeTruthy();
  expect(await find(choose(now.total))).toBeTruthy();
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'People' })),
  );
  action.mockResolvedValueOnce(now);
  await click(choose(now.total));
  expect(await use(now.total + 1)).toBeTruthy();
});

it('retains the selection and retries a failed bulk request', async () => {
  show(26, [outside]);
  await find(choose(26));
  action.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(page(26, 500));
  await click(choose(26));
  await screen.findByText(/Could not choose everyone/);
  await find(one);
  await click(choose(26));
  expect(await use(27)).toBeTruthy();
});

it.each(['results', 'search'])('keeps focus on %s when the next page arrives', async (target) => {
  const pending = Promise.withResolvers<ReturnType<typeof page>>();
  show(26);
  await find(choose(26));
  action.mockReturnValueOnce(pending.promise);
  await click('Next');
  const field = screen.getByLabelText(search);
  if (target === 'search') {
    await userEvent.click(field);
  }
  await act(async () => pending.resolve({ items: [people[25]!], total: 26, nextCursor: null }));
  expect(await screen.findByRole(checked, { name: /Member 25/ })).toBeTruthy();
  const results = screen.getByRole('region', { name: 'People' });
  expect(document.activeElement).toBe(target === 'search' ? field : results);
});

it('retries the same page and focuses its results', async () => {
  action.mockRejectedValueOnce(new Error());
  show(25);
  await click('Try again');
  await find(choose(25));
  expect(action.mock.calls[1]).toEqual(action.mock.calls[0]);
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'People' })),
  );
});

it('lists chosen people and moves focus on removal, including the last one', async () => {
  show(0, [outside, people[0]!]);
  const summary = await find('2 people chosen');
  summary.focus();
  await userEvent.keyboard('{Enter}');
  const remove = () => screen.getAllByRole(button, { name: /^Remove Member/ });
  expect(remove()).toHaveLength(2);
  await userEvent.click(remove()[0]!);
  await waitFor(() => expect(document.activeElement).toBe(remove()[0]));
  await userEvent.keyboard(' ');
  expect(document.activeElement).toBe(summary);
  expect(await use(0)).toBeTruthy();
});

it('returns the current choices through the back link', async () => {
  const close = show(1);
  await userEvent.click(await screen.findByRole(checked));
  await userEvent.click(screen.getByRole('link', { name: write }));
  expect(close).toHaveBeenCalledWith([people[0]!]);
});
