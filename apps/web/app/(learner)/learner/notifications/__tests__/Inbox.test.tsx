import type { LearnerNotification } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { BarPhone } from '../../../_themes/_shared/BarPhone';
import { Frame as Atlas } from '../../../_themes/atlas/Frame';
import { Shell as Paper } from '../../../_themes/paper/Shell';
import { Shell as Studio } from '../../../_themes/studio/Shell';
import { Inbox, whenText } from '../Inbox';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);

const path = '/learner/notifications';
const name = 'Notifications';
const all = 'Mark all as read';
const unread = 'Unread';
const button = 'button';
const moreName = 'Show more';
const link = 'link';
const fetcher = vi.fn<typeof fetch>();
const api = '/learner-api/me/notifications';
const item: LearnerNotification = {
  id: '22222222-3333-4444-8555-666666666666',
  title: 'Fire safety',
  message: 'Finish this week.',
  when: new Date().toISOString(),
  opened: false,
};
const course = { ...item, courseId: 'abc' };
const props = {
  person: { name: 'Jo', hasAdminAccess: false },
  brand: { logo: 'Example', owner: 'Example', picture: null },
  look: null,
  background: null,
  signOutPath: null,
};
const bell = () => screen.getByRole(link, { name: /Notifications/ });
const press = (label: string | RegExp) =>
  fireEvent.click(screen.getByRole(button, { name: label }));
const show = (items: LearnerNotification[], nextCursor: string | null = null) =>
  renderInTheme(<Inbox first={{ items, nextCursor }} />);

beforeEach(() => {
  resetNavigation(path);
  fetcher.mockReset();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([Paper, Studio, Atlas])('links to the inbox beside the account in %s', async (Shell) => {
  fetcher.mockResolvedValue(Response.json({ count: 3 }));
  renderInTheme(<Shell {...props}>Home</Shell>);
  const control = await screen.findByRole(link, { name: 'Notifications, 3 unread' });
  expect(control.getAttribute('href')).toBe(path);
  expect(control.getAttribute('aria-current')).toBe('page');
  expect(screen.getByRole(link, { name: 'Home' }).hasAttribute('aria-current')).toBe(false);
  expect(control.nextElementSibling?.tagName).toBe('DETAILS');
  expect(fetcher.mock.calls[0]?.[0]).toBe(api + '/unopened');
});

it.each([Paper, Studio, Atlas])(
  'names the phone button even with its label hidden in %s',
  (Shell) => {
    resetNavigation('/learner');
    fetcher.mockResolvedValue(Response.json({ count: 0 }));
    const phone = <BarPhone>{null}</BarPhone>;
    renderInTheme(
      <Shell {...props} phone={phone}>
        Home
      </Shell>,
    );
    const control = screen.getByRole(button, { name: 'Mobile app' });
    expect(control.getAttribute('aria-label')).toBe('Mobile app');
    expect(control.parentElement?.nextElementSibling).toBe(bell());
  },
);

it('leaves the shell usable before the count arrives and after failure', async () => {
  fetcher.mockRejectedValue(new Error());
  const { rerender } = renderInTheme(<Paper {...props}>Ready</Paper>);
  expect(screen.getByText('Ready')).toBeTruthy();
  await waitFor(() => expect(bell().getAttribute('aria-label')).toBe(name));
  expect(bell().querySelector('span')).toBeNull();
  rerender(
    <Paper {...props} person={null}>
      Signed out
    </Paper>,
  );
  expect(screen.queryByLabelText(name)).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('shows the message and marks one read before opening its course', async () => {
  fetcher.mockResolvedValue(Response.json(null));
  show([course]);
  expect(screen.getByText(item.message)).toBeTruthy();
  expect(screen.getByText(unread)).toBeTruthy();
  press(/Fire safety/);
  await waitFor(() => expect(navigation.push).toHaveBeenCalledWith('/courses/abc'));
  expect(fetcher).toHaveBeenCalledWith(
    api + '/opened',
    expect.objectContaining({ body: JSON.stringify({ id: item.id }) }),
  );
  expect(screen.queryByText(unread)).toBeNull();
  expect(screen.queryByText(all)).toBeNull();
});

it('leads from a message about requests to the people of that course', async () => {
  // They have the course themselves too: the message is about those who ask for it.
  show([{ ...course, opened: true, requestsOf: 'abc' }]);
  expect(screen.getByText('See requests')).toBeTruthy();
  expect(screen.queryByText('Open course')).toBeNull();
  press(/Fire safety/);
  await waitFor(() =>
    expect(navigation.push).toHaveBeenCalledWith('/admin/courses/abc?tab=people'),
  );
});

it('ignores a course link if the inbox closed during the read', async () => {
  const reply = Promise.withResolvers<Response>();
  fetcher.mockReturnValue(reply.promise);
  const { unmount } = show([course]);
  press(/Finish this week/);
  expect(fetcher).toHaveBeenCalledOnce();
  unmount();
  await act(async () => reply.resolve(Response.json(null)));
  expect(navigation.push).not.toHaveBeenCalled();
});

it('leaves failed reads unread and retries without leaving the list', async () => {
  fetcher.mockRejectedValueOnce(new Error()).mockResolvedValue(Response.json(null));
  show([item]);
  press(/Fire safety/);
  await screen.findByRole('alert');
  expect(screen.getByText(unread)).toBeTruthy();
  press(/Finish this week/);
  await screen.findByText('Marked as read.');
  expect(navigation.push).not.toHaveBeenCalled();
});

it('clears the bell and every row, then returns focus to the heading', async () => {
  fetcher
    .mockResolvedValueOnce(Response.json({ count: 2 }))
    .mockResolvedValueOnce(Response.json(null))
    .mockResolvedValueOnce(Response.json({ count: 0 }));
  const items = [item, { ...item, id: 'b' }];
  renderInTheme(
    <Paper {...props}>
      <Inbox first={{ items, nextCursor: null }} />
    </Paper>,
  );
  await screen.findByLabelText(/2 unread/);
  screen.getByRole(button, { name: all }).focus();
  press(all);
  await screen.findByText('All notifications marked as read.');
  expect(fetcher.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ all: true }));
  expect(screen.queryAllByText(unread)).toHaveLength(0);
  expect(document.activeElement?.textContent).toBe(name);
  expect(bell().querySelector('span')).toBeNull();
});

it('focuses the first added message even when Show more disappears', async () => {
  const last = { ...item, id: '33333333-3333-4444-8555-666666666666', title: 'Last' };
  fetcher.mockResolvedValue(Response.json({ items: [item, last], nextCursor: null }));
  show([{ ...item, id: 'a', title: 'Welcome', opened: true }], 'older+1');
  const more = screen.getByRole(button, { name: moreName });
  more.focus();
  fireEvent.click(more);
  await screen.findByText(item.title);
  expect(document.activeElement).toBe(screen.getByRole(button, { name: /Fire safety/ }));
  expect(screen.getByText('Welcome')).toBeTruthy();
  expect(fetcher.mock.calls[0]?.[0]).toBe(api + '?cursor=older%2B1');
});

it('keeps focus where the learner moved it while waiting for more', async () => {
  const reply = Promise.withResolvers<Response>();
  fetcher.mockReturnValue(reply.promise);
  show([{ ...item, id: 'first', title: 'Start' }], 'older');
  const more = screen.getByRole(button, { name: moreName });
  more.focus();
  fireEvent.click(more);
  const previous = screen.getByRole(button, { name: /Start/ });
  previous.focus();
  reply.resolve(Response.json({ items: [item], nextCursor: null }));
  await screen.findByText(item.title);
  expect(document.activeElement).toBe(previous);
});

const deactivated = () => Response.json({ error: { code: 'deactivated' } }, { status: 403 });

it('refreshes an inbox when loading more finds the account turned off', async () => {
  fetcher.mockResolvedValue(deactivated());
  show([item], 'older');
  press(moreName);
  await waitFor(() => expect(navigation.refresh).toHaveBeenCalledOnce());
  expect(screen.queryByRole('alert')).toBeNull();
});

it('ignores deactivation reported by an obsolete inbox page', async () => {
  const reply = Promise.withResolvers<Response>();
  fetcher.mockReturnValue(reply.promise);
  const { rerender } = show([item], 'older');
  press(moreName);
  rerender(<Inbox first={{ items: [], nextCursor: null }} />);
  await act(async () => reply.resolve(deactivated()));
  expect(navigation.refresh).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('Nothing new')).toBeTruthy();
});

it('keeps the inbox and retries the same cursor after a temporary failure', async () => {
  fetcher
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
  show([item], 'older');
  const more = screen.getByRole(button, { name: moreName });
  more.scrollIntoView = vi.fn();
  more.focus();
  press(moreName);
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toBe('Could not load more notifications. Try again.');
  expect(more.previousElementSibling).toBe(alert);
  expect(document.activeElement).toBe(more);
  expect(more.scrollIntoView).toHaveBeenCalledOnce();
  expect(screen.getByText(item.title)).toBeTruthy();
  press(moreName);
  await screen.findByText('0 more loaded.');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    api + '?cursor=older',
    api + '?cursor=older',
  ]);
  expect(navigation.refresh).not.toHaveBeenCalled();
});

it('does not scroll back to a failed page request after focus moved away', async () => {
  const reply = Promise.withResolvers<Response>();
  fetcher.mockReturnValue(reply.promise);
  show([item], 'older');
  const more = screen.getByRole(button, { name: moreName });
  more.scrollIntoView = vi.fn();
  more.focus();
  press(moreName);
  const row = screen.getByRole(button, { name: /Fire safety/ });
  row.focus();
  await act(async () => reply.reject(new Error()));
  expect(more.previousElementSibling).toBe(screen.getByRole('alert'));
  expect(document.activeElement).toBe(row);
  expect(more.scrollIntoView).not.toHaveBeenCalled();
});

it('has a quiet empty state', () => {
  show([]);
  expect(screen.getByText('Nothing new')).toBeTruthy();
  expect(screen.queryByText(all)).toBeNull();
});

it('uses local calendar days and the first minute', () => {
  const now = new Date(2026, 11, 30, 9, 41);
  const label = (day: number, minute: number) =>
    whenText(new Date(2026, 11, day, 9, minute).toISOString(), now);
  expect(label(30, 41)).toBe('Now');
  expect(label(30, 1)).toBe('Today');
  expect(label(28, 41)).toBe('December 28');
});
