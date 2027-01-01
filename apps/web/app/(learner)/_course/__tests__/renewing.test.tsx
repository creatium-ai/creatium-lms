import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { attemptProgress, linkCourse } from '../../../../test/learning';
import { changed, done, ITEMS, only, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import { toCourseRow } from '../../_courses/course-row';
import { toCourse } from '../../_learning/from-outline';
import { THEMES } from '../../_themes';
import { Lesson } from '../../_themes/studio/Lesson';
import { CourseView } from '../CourseView';
import { ItemView } from '../ItemView';
import { LessonsIn } from '../look';
import { useCourse } from '../use-course';

vi.mock('next/navigation', async () => {
  const { navigation, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => navigation };
});

const PATHS = { signInPath: null, signOutPath: null };
const LINE = 'Renewing your certificate';
// Done a year ago, and due before that. The lessons of the new round have not been opened.
const RENEWING = {
  state: 'in_progress',
  renewing: true,
  completedAt: '2026-01-31T09:00:00.000Z',
  dueAt: '2026-01-15T23:59:59.000Z',
  attempt: null,
} as const;
const award = {
  certificateId: '180235fc-0193-4916-b8d9-9e99f4720ee7',
  company: 'Northwind',
  recipient: 'Amelia Rose',
  course: 'Listening and feedback',
  completedOn: '2026-01-31',
  expiresOn: null,
  status: 'valid',
};

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  vi.stubGlobal('fetch', async (url: string) =>
    url.endsWith('/certificate') ? Response.json(award) : new Response(null, { status: 404 }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function expectRenewing(page: React.JSX.Element) {
  const { container } = await act(async () => renderInTheme(page));
  expect(screen.getAllByText(LINE)).toHaveLength(1);
  expect(await screen.findAllByRole('button', { name: 'Certificate' })).toHaveLength(1);
  expect(container.textContent).not.toMatch(/Completed|completed|added since|Overdue|Due/);
}

it.each(THEMES.flatMap((theme) => [false, true].map((phone) => ({ ...theme, phone }))))(
  'the course is to do again in $name, on a phone: $phone',
  async ({ Course, phone }) => {
    vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: phone }));
    await expectRenewing(<Course course={toCourse(outline(RENEWING), null)} />);
  },
);

const item = (
  <ItemView outline={only(ITEMS.pricing, outline(RENEWING))} itemId={ITEMS.pricing} paths={PATHS} />
);
const whole = <CourseView course={linkCourse('on_confirm', RENEWING)} paths={PATHS} />;
it.each([
  ['the only lesson', item],
  ['the only lesson, in a frame', <LessonsIn frame={Lesson}>{item}</LessonsIn>],
  ['a course that was never divided', whole],
  ['such a course in a frame', <LessonsIn frame={Lesson}>{whole}</LessonsIn>],
])('says so on the page of %s', async (_what, page) => {
  await expectRenewing(page);
});

it('is not said again on each lesson of a longer course', async () => {
  const page = <ItemView outline={outline(RENEWING)} itemId={ITEMS.pricing} paths={PATHS} />;
  await act(async () => renderInTheme(page));
  expect(screen.queryByText(LINE)).toBeNull();
});

it('says that the course is completed again after the last lesson', async () => {
  const finished = { ...changed(only(ITEMS.pricing), done), ...RENEWING };
  const source = { ...finished, state: 'completed', renewing: undefined } as const;
  await act(async () =>
    renderInTheme(<ItemView outline={source} itemId={ITEMS.pricing} paths={PATHS} />),
  );
  expect(screen.getByText('Course completed')).toBeTruthy();
  expect(await screen.findByRole('button', { name: 'Certificate' })).toBeTruthy();
});

it('is in progress until this round is finished, not by the day of the first', async () => {
  let live: ReturnType<typeof useCourse> | undefined;
  const source = linkCourse('on_confirm', RENEWING);
  function Probe() {
    live = useCourse(source);
    return null;
  }
  renderInTheme(<Probe />);
  act(() => live?.took(attemptProgress()));
  expect(live?.course).toMatchObject({ state: 'in_progress', renewing: true });
  act(() => live?.took(attemptProgress({ completedAt: '2027-01-05T10:00:00.000Z' })));
  expect(live?.course.state).toBe('completed');
  expect(live?.course.renewing).toBeFalsy();
});

it('is never late in the list: it was done in time', () => {
  const row = toCourseRow(linkCourse('on_confirm', RENEWING));
  expect(row).toMatchObject({ state: 'in_progress', completedAt: null, dueAt: null });
});
