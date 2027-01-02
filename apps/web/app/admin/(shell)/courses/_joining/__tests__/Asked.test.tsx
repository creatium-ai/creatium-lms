import type { AskedCourses } from '@open-lms/contracts';
import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { personWith } from '../../../../../../test/me';
import { renderInTheme } from '../../../../../../test/render';
import { callAdminApi } from '../../../../../_api/admin-call';
import { Asked } from '../Asked';
import { loadAsked } from '../load-asked';

vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));
const api = vi.mocked(callAdminApi);

const course = { id: COURSE_ID, title: 'Fire safety', requests: 1 };
const notice = () => screen.queryByRole('region', { name: 'People ask to join' });

async function show(role: 'admin' | 'author' = 'admin'): Promise<void> {
  await act(async () => {
    renderInTheme(<Asked asked={loadAsked(personWith(role))} />);
  });
}
const found = (data: AskedCourses) => api.mockResolvedValue({ ok: true, data });

beforeEach(() => void api.mockReset());
afterEach(cleanup);

it('names each course people ask for, with the way to its people', async () => {
  const other = { id: '22222222-2222-4222-8222-222222222202', title: 'First aid', requests: 12 };
  found({ courses: [course, other], more: 0 });
  await show();
  const inside = within(notice()!);
  const link = inside.getByRole('link', { name: 'Fire safety' });
  expect(link.getAttribute('href')).toBe(`/admin/courses/${COURSE_ID}?tab=people`);
  expect(inside.getByText('1 request')).toBeTruthy();
  expect(inside.getByText('12 requests')).toBeTruthy();
  expect(inside.queryByText(/more/)).toBeNull();
  expect(api.mock.lastCall?.[0].path).toBe('/courses/join-requests');
});

it.each([
  [1, 'And 1 more course. It shows here as you answer these.'],
  [4, 'And 4 more courses. They show here as you answer these.'],
])('says that there are %i more', async (more, words) => {
  found({ courses: [course], more });
  await show();
  const said = within(notice()!).getByText(words);
  // In an element of its own: the list pulls up what ends the box, and nothing else.
  expect(said.previousElementSibling?.tagName).toBe('UL');
});

it('is not there while nobody asks', async () => {
  found({ courses: [], more: 0 });
  await show();
  expect(notice()).toBeNull();
});

it('does not ask for someone who may not answer', async () => {
  await show('author');
  expect(api).not.toHaveBeenCalled();
  expect(notice()).toBeNull();
});

it.each([
  ['says no', () => api.mockResolvedValue({ ok: false, kind: 'forbidden' })],
  ['fails', () => api.mockRejectedValue(new Error('No answer'))],
  ['is slow', () => api.mockReturnValue(new Promise(() => undefined))],
])('leaves the rest of the page alone when the API %s', async (_how, answer) => {
  answer();
  await show();
  expect(notice()).toBeNull();
});
