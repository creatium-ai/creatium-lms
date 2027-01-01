import type { LearnerNotification, MyCompanyPolicy } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { myCourse } from '../../../../../test/learning';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { readPolicyAction } from '../../../../_policies/accept-action';
import { findElsewhere } from '../../../_client/found-elsewhere';
import { findLessons } from '../../../_client/lesson-search';
import { Courses as AtlasCourses } from '../../atlas/Courses';
import { Courses as PaperCourses } from '../../paper/Courses';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/learner-api', () => ({ fetchCourses: vi.fn() }));
vi.mock('../../../_client/lesson-search', () => ({ findLessons: vi.fn() }));
vi.mock('../../../_client/found-elsewhere', () => ({ findElsewhere: vi.fn() }));
vi.mock('../../../../_policies/accept-action', () => ({ readPolicyAction: vi.fn() }));

const COURSE = '00000000-0000-4000-8000-000000000001';
const note = (changes: Partial<LearnerNotification> = {}): LearnerNotification => ({
  ...{ id: 'n1', title: 'Box week', message: 'Lift with care.' },
  ...{ when: '2026-12-20T10:00:00.000Z', opened: true },
  ...changes,
});
const policy = (changes: Partial<MyCompanyPolicy> = {}): MyCompanyPolicy => ({
  ...{ id: 'p1', title: 'Lifting rules', url: null },
  ...{ acceptedAt: null, acceptedVersion: null, version: 1 },
  ...changes,
});
const find = vi.mocked(findElsewhere);
const answer = (notifications: LearnerNotification[], policies: MyCompanyPolicy[] = []) =>
  ({ ok: true, data: { notifications, policies } }) as const;
const type = (value: string) =>
  fireEvent.change(screen.getByRole('searchbox'), { target: { value } });
const wait = (ms = 300) => act(() => vi.advanceTimersByTimeAsync(ms));
const group = (name: string) => screen.queryByRole('region', { name });
const FAILED = 'Notifications and policies could not be searched.';

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(findLessons)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { items: [], nextCursor: null } });
  find.mockReset().mockResolvedValue(answer([]));
  vi.mocked(readPolicyAction).mockReset();
  resetNavigation('/courses');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe.each([
  ['Atlas', AtlasCourses],
  ['Paper', PaperCourses],
])('what else has the words in %s', (_theme, Courses) => {
  const show = () => renderInTheme(<Courses first={{ items: [myCourse()], nextCursor: null }} />);
  const search = async (words = 'box') => {
    type(words);
    await wait();
  };

  it('are notifications, which open their course or the inbox', async () => {
    find.mockResolvedValue(
      answer([note({ courseId: COURSE }), note({ id: 'n2', title: 'Boxes' })]),
    );
    show();
    await search();
    const links = within(group('Notifications') as HTMLElement).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      `/courses/${COURSE}`,
      '/learner/notifications',
    ]);
    expect(screen.getAllByText('Lift with care.')).toHaveLength(2);
    expect(group('Policies')).toBeNull();
    expect(find.mock.calls).toEqual([['box']]);
  });

  it('are policies, read here or on the page of the company', async () => {
    const url = 'https://example.test/privacy';
    find.mockResolvedValue(answer([], [policy(), policy({ id: 'p2', title: 'Privacy', url })]));
    vi.mocked(readPolicyAction).mockResolvedValue({ kind: 'text', text: 'Bend your knees.' });
    show();
    await search();
    const link = screen.getByRole('link', { name: /^Privacy/ });
    expect([link.getAttribute('href'), link.getAttribute('rel')]).toEqual([
      url,
      'noopener noreferrer',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Lifting rules' }));
    await wait();
    expect(readPolicyAction).toHaveBeenCalledWith('p1');
    expect(screen.getByRole('dialog', { name: 'Lifting rules' }).textContent).toContain(
      'Bend your knees.',
    );
  });

  it('say nothing of their own when there are none', async () => {
    show();
    await search();
    expect(group('Notifications')).toBeNull();
    expect(group('Policies')).toBeNull();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('are not looked for with one letter, nor under a state', async () => {
    show();
    await search('b');
    fireEvent.click(screen.getByRole('button', { name: 'In progress' }));
    await search();
    expect(find).not.toHaveBeenCalled();
  });

  it('stay while the next words are looked for, and go with an emptied field', async () => {
    find.mockResolvedValueOnce(answer([note()]));
    show();
    await search();
    type('boxes');
    expect(group('Notifications')).not.toBeNull();
    await wait();
    expect(group('Notifications')).toBeNull();
    find.mockResolvedValueOnce(answer([note()]));
    await search();
    expect(group('Notifications')).not.toBeNull();
    type('');
    expect(group('Notifications')).toBeNull();
    type('bo');
    expect(group('Notifications')).toBeNull();
  });

  it('say so in one line when they could not be searched', async () => {
    find.mockRejectedValueOnce(new Error('offline'));
    show();
    await search();
    expect(screen.getByText(FAILED)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
