import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import type { CourseOffer, Enroll } from '../../_courses/offers';
import { THEMES } from '../index';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', () => ({ fetchCourses: vi.fn() }));
vi.mock('../../_client/lesson-search', () => ({
  findLessons: async () => ({ ok: true, data: { items: [], nextCursor: null } }),
}));

const ID = '00000000-0000-4000-8000-000000000003';
const first = { items: [], nextCursor: null };
const way = () => document.querySelector<HTMLElement>(`[data-course="${ID}"] button`)!;
const press = () => fireEvent.click(way());
const says = (word: string) => waitFor(() => expect(way().textContent).toBe(word));

beforeEach(() => resetNavigation('/courses'));
afterEach(cleanup);

describe.each(THEMES)('a course to ask for, in $name', ({ Courses }) => {
  const show = (now: CourseOffer['way'], enroll: Enroll) => {
    const items = [{ id: ID, title: 'Listening', cover: '/a.jpg', way: now }];
    const offers = { items, nextCursor: null };
    renderInTheme(<Courses first={first} offers={offers} enroll={enroll} />);
  };

  it('asks with one press, and takes it back only with two', async () => {
    const enroll = vi.fn<Enroll>().mockResolvedValueOnce('requested').mockResolvedValueOnce('ask');
    show('ask', enroll);
    await says('Ask to join');
    press();
    await says('Requested');
    expect(enroll).toHaveBeenLastCalledWith(ID);
    await waitFor(() => expect(document.activeElement).toBe(way()));
    press();
    await says('Take back?');
    expect(enroll).toHaveBeenCalledTimes(1);
    press();
    await says('Ask to join');
    expect(enroll).toHaveBeenLastCalledWith(ID, true);
  });

  it('keeps the turn of somebody who moves on after one press', async () => {
    const enroll = vi.fn<Enroll>();
    show('waitlisted', enroll);
    press();
    await says('Leave?');
    fireEvent.blur(way());
    await says('On the waitlist');
    expect(enroll).not.toHaveBeenCalled();
  });

  it('puts them on the waitlist of a full course, and names the course to a reader', async () => {
    show('waitlist', vi.fn<Enroll>().mockResolvedValueOnce('waitlisted'));
    fireEvent.click(screen.getByRole('button', { name: 'Join the waitlist for Listening' }));
    await says('On the waitlist');
  });

  it('can just enroll once nobody has to say yes any more', async () => {
    show('requested', vi.fn<Enroll>().mockResolvedValueOnce('open'));
    press();
    press();
    await says('Enroll');
  });

  it('says so when it did not work, and keeps what they can do', async () => {
    show('ask', vi.fn<Enroll>().mockRejectedValueOnce(new Error('offline')));
    press();
    expect((await screen.findByRole('alert')).textContent).toContain('Try again.');
    expect(way().textContent).toBe('Ask to join');
  });
});
