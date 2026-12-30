import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { navigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { Inbox } from '../Inbox';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);

const item = {
  id: '22222222-3333-4444-8555-666666666666',
  title: 'Fire safety',
  message: 'Finish this week.',
  when: new Date().toISOString(),
  opened: false,
  courseId: '33333333-3333-4444-8555-666666666666',
};
const fresh = { ...item, id: '44444444-3333-4444-8555-666666666666', title: 'First aid' };
const all = 'Mark all as read';
const more = 'Show more';
const button = (name: string | RegExp) => screen.getByRole('button', { name });

function start() {
  const reply = Promise.withResolvers<Response>();
  vi.stubGlobal('fetch', vi.fn().mockReturnValue(reply.promise));
  const { rerender, unmount } = renderInTheme(
    <Inbox first={{ items: [item], nextCursor: 'older' }} />,
  );
  const refresh = () => {
    const items = [fresh, { ...item, opened: true }];
    rerender(<Inbox first={{ items, nextCursor: null }} />);
  };
  const finish = (data: unknown) => act(async () => reply.resolve(Response.json(data)));
  return { refresh, finish, reply, unmount };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('shows fresh messages and read states and ignores an older page', async () => {
  const { refresh, finish } = start();
  fireEvent.click(button(more));
  refresh();
  expect(screen.getByText(fresh.title)).toBeTruthy();
  expect(button(/Fire safety/).textContent).not.toContain('Unread');
  expect(screen.queryByText(more)).toBeNull();
  expect(button(all).getAttribute('aria-disabled')).toBe('false');
  const late = { ...item, id: '55555555-3333-4444-8555-666666666666', title: 'Late reply' };
  await finish({ items: [late], nextCursor: null });
  expect(screen.queryByText('Late reply')).toBeNull();
  expect(screen.getByText(fresh.title)).toBeTruthy();
  expect(screen.getByRole('status').textContent).toBe('');
});

it('drops the cached unread row when leaving for the course', async () => {
  const { finish, unmount } = start();
  fireEvent.click(button(/Open course/));
  await finish(null);
  expect(navigation.push).toHaveBeenCalledWith('/courses/' + item.courseId);
  expect(navigation.refresh).not.toHaveBeenCalled();
  unmount();
  expect(navigation.refresh).toHaveBeenCalledOnce();
});

it('drops the cached unread row when the answer comes after leaving', async () => {
  const { finish, unmount } = start();
  fireEvent.click(button(/Open course/));
  unmount();
  expect(navigation.refresh).not.toHaveBeenCalled();
  await finish(null);
  expect(navigation.refresh).toHaveBeenCalledOnce();
  expect(navigation.push).not.toHaveBeenCalled();
});

it('ignores a course read that finishes after the refresh', async () => {
  const { refresh, finish } = start();
  fireEvent.click(button(/Fire safety/));
  refresh();
  await finish(null);
  expect(navigation.push).not.toHaveBeenCalled();
  expect(screen.getByText(fresh.title)).toBeTruthy();
});

it('leaves focus on Mark all when the request fails', async () => {
  const { reply } = start();
  const mark = button(all);
  mark.focus();
  fireEvent.click(mark);
  reply.reject(new Error());
  await screen.findByRole('alert');
  expect(document.activeElement).toBe(mark);
});

it('keeps focus where the learner moved it during Mark all', async () => {
  const { finish } = start();
  const mark = button(all);
  mark.focus();
  fireEvent.click(mark);
  const back = screen.getByRole('link');
  back.focus();
  await finish(null);
  expect(screen.queryByText(all)).toBeNull();
  expect(document.activeElement).toBe(back);
});
