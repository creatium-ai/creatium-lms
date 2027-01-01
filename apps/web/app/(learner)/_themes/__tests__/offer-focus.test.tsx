import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { legacyCourse, myCourse } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { toCourseRow } from '../../_courses/course-row';
import { THEMES } from '../index';
import { Courses as Room } from '../studio/Courses';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const first = { items: [], nextCursor: null };
const { id, title } = myCourse().course;
const offer = { id, title, cover: '/cover.jpg' };
const offers = () => ({ items: [offer], nextCursor: null });
const enroll = () => {
  const button = screen.getByRole('button', { name: `Enroll in ${title}` });
  button.focus();
  fireEvent.click(button);
};

beforeEach(() => resetNavigation('/courses'));
afterEach(cleanup);

it('focuses the first active heading in Room only when the learner picks it', async () => {
  renderInTheme(<Room first={first} offers={offers()} enroll={async () => 'enrolled'} />);
  enroll();
  const pick = await screen.findByRole('button', { name: `Make active: ${title}` });
  pick.focus();
  fireEvent.click(pick);
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: title }));
});

it.each(THEMES)(
  'keeps the row and the focus of the course named in the address in $name',
  async ({ Courses }) => {
    renderInTheme(
      <Courses first={first} offers={offers()} asked={id} enroll={async () => 'enrolled'} />,
    );
    enroll();
    await waitFor(() =>
      expect(document.activeElement?.closest('[data-course]')?.getAttribute('data-course')).toBe(
        id,
      ),
    );
    expect(screen.queryByRole('region', { name: 'Active course' })).toBeNull();
  },
);

it('says what the list in Room is about', () => {
  renderInTheme(<Room first={first} offers={offers()} />);
  expect(screen.getByRole('heading', { name: 'Courses you can join' })).toBeTruthy();
  expect(screen.queryByText('Assigned to you')).toBeNull();
});

it('leaves focus alone when Room opens with a saved choice', () => {
  renderInTheme(<Room first={{ items: [myCourse()], nextCursor: null }} asked={id} />);
  expect(screen.getByRole('heading', { name: title })).toBeTruthy();
  expect(document.activeElement).toBe(document.body);
});

it.each(THEMES)('focuses a completed course without a link in $name', async ({ Courses }) => {
  const row = toCourseRow(legacyCourse());
  renderInTheme(<Courses first={first} offers={offers()} enroll={async () => row} />);
  enroll();
  await waitFor(() => expect(document.activeElement?.getAttribute('data-course')).toBe(row.key));
});
