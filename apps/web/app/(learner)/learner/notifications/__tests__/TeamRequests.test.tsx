import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { TeamRequests } from '../TeamRequests';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const request = (n: number, name: string | null) => ({
  id: id(n),
  name,
  email: `person${n}@example.test`,
  course: 'Price objections',
  since: '2026-12-01T09:00:00.000Z',
});
const SAM = request(1, 'Sam Osei');
const TWO = [SAM, request(2, null)];
const fetcher = vi.fn<typeof fetch>();
const show = (requests = TWO, total = requests.length) =>
  renderInTheme(<TeamRequests waiting={{ total, requests }} />);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const answers = (status: string) => fetcher.mockResolvedValueOnce(Response.json({ status }));
const sent = () => fetcher.mock.calls.map(([url, init]) => [url, init?.body]);

beforeEach(() => {
  resetNavigation('/learner/notifications');
  fetcher.mockReset();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('is not there when nobody asks', () => {
  const { container } = show([]);
  expect(container.textContent).toBe('');
});

it('approves one, says so, and keeps the others', async () => {
  show();
  answers('enrolled');
  click('Approve Sam Osei');
  expect(await screen.findByText('Sam Osei is enrolled.')).toBeTruthy();
  expect(sent()).toEqual([[`/learner-api/me/team-requests/${id(1)}/answer`, '{"approve":true}']]);
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  expect(screen.getByText('person2@example.test')).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2 }));
  expect(navigation.refresh).toHaveBeenCalled();
});

it('declines with a reason, after one question', async () => {
  show([SAM]);
  click('Decline Sam Osei');
  expect(fetcher).not.toHaveBeenCalled();
  const field = screen.getByRole<HTMLInputElement>('textbox', { name: /Reason/ });
  expect(field.placeholder).toBe('Optional');
  fireEvent.change(field, { target: { value: ' Next month. ' } });
  answers('declined');
  click('Decline');
  expect(await screen.findByText('The request of Sam Osei was declined.')).toBeTruthy();
  expect(sent()[0]?.[1]).toBe('{"approve":false,"reason":"Next month."}');
  expect(screen.queryByRole('list')).toBeNull();
});

it('goes back from declining without an answer', () => {
  show([SAM]);
  click('Decline Sam Osei');
  click('Cancel');
  expect(screen.getByRole('button', { name: 'Approve Sam Osei' })).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
});

it('takes one off the list that somebody else answered', async () => {
  show();
  fetcher.mockResolvedValueOnce(Response.json({ error: { code: 'not_found' } }, { status: 404 }));
  click('Approve Sam Osei');
  expect(await screen.findByText(/does not wait for you any more/)).toBeTruthy();
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
});

it('keeps one that could not be answered, and says so', async () => {
  show();
  fetcher.mockResolvedValueOnce(Response.json({ error: { code: 'conflict' } }, { status: 409 }));
  click('Approve Sam Osei');
  expect((await screen.findByText(/could not confirm/)).getAttribute('role')).toBe('alert');
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
});

it('says that there are more', () => {
  show(TWO, 130);
  expect(screen.getByText(/The first 2 of 130/)).toBeTruthy();
});
