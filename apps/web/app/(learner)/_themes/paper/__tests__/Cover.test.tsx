import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { myCourse } from '../../../../../test/learning';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { defaultPictureOf } from '../../../../admin/(shell)/courses/_cover/picture';
import { courseCards } from '../../../_home/course-cards';
import { ChangeCourse } from '../ChangeCourse';
import { CourseAbout } from '../CourseAbout';
import { Courses } from '../Courses';
import { Cover } from '../Cover';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../../admin/(shell)/courses/_cover/defaults', () => ({
  DEFAULT_PICTURES: ['team-table', 'desk-forest', 'phone-notes'].map((name) => ({
    name,
    src: `/${name}.webp`,
    shows: name,
  })),
}));
afterEach(cleanup);

const ID = '00000000-0000-4000-8000-00000000000a';
const TITLE = 'Fire safety at work';
const NONE = { coverPhoto: null, coverVersion: null };
const CASES = [
  ['chosen', { ...NONE, coverPhoto: 'phone-notes' }, '/phone-notes.webp'],
  ['uploaded', { ...NONE, coverVersion: 'v1' }, `/learner-api/me/courses/${ID}/picture?v=v1`],
  ['default, when none was chosen', NONE, defaultPictureOf(TITLE)],
] as const;
const courseWith = (cover: (typeof CASES)[number][1]) =>
  myCourse({ course: { ...myCourse().course, id: ID, title: TITLE, ...cover } });
const pictures = (root: ParentNode) =>
  [...root.querySelectorAll('img[data-cover]')].map((image) => image.getAttribute('src'));

describe('the picture of a course', () => {
  it.each(CASES)('is the %s one in My courses', (_, cover, address) => {
    resetNavigation('/courses');
    const first = { items: [courseWith(cover)], nextCursor: null };
    const { container } = renderInTheme(<Courses first={first} />);
    expect(new Set(pictures(container))).toEqual(new Set([address]));
  });

  it.each(CASES)('is the %s one where the course is changed', (_, cover, address) => {
    const courses = courseCards([courseWith(cover)]);
    const { container } = renderInTheme(
      <ChangeCourse courses={courses} hasMore activeId={ID} onPick={vi.fn()} />,
    );
    screen.getByRole('button', { name: 'Change course' }).click();
    return vi.waitFor(() => expect(pictures(container)).toEqual([address]));
  });

  it('is the one the course page is given', () => {
    const course = { id: ID, title: TITLE, summary: null, due: null, finishedOn: null };
    const about = { ...course, certificateAt: null, modules: [], cover: '/own.webp' };
    const { container } = renderInTheme(<CourseAbout course={about} />);
    expect(pictures(container)).toEqual(['/own.webp']);
  });

  it('says nothing itself, because the name stands next to it', () => {
    const { container } = renderInTheme(<Cover title={TITLE} />);
    expect(container.querySelector('img')?.getAttribute('alt')).toBe('');
    expect(pictures(container)).toEqual([defaultPictureOf(TITLE)]);
  });
});
