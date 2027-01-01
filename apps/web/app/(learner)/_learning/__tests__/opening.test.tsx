import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, done, inOrder, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem, MyOutline } from '../../../_api/my-outline';
import { itemsOf, openNext, withAttemptAt } from '../../_course/outline-model';
import { LockedLesson } from '../../_course/LockedLesson';
import { homeModules } from '../../_home/home-modules';
import { Course as Atlas } from '../../_themes/atlas/Course';
import { Course as Paper } from '../../_themes/paper/Course';
import { Course as Room } from '../../_themes/studio/Course';
import { attemptProgress } from '../../../../test/learning';
import { toCourse } from '../from-outline';
import { nextItemOf, nextOpening } from '../model';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const FIFTH = '2095-01-05T14:00:00.000Z';
const NINTH = '2095-01-09T14:00:00.000Z';
/** As the server says it of a lesson with a day to come. */
const closed = (item: MyItem, opensAt = FIFTH): MyItem => ({
  ...item,
  opensAfter: { id: item.id, title: item.title, alternatives: [], opensAt },
});
const course = (data: MyOutline) => toCourse(data, null);
/** The lesson that is to be done next is closed, and so is everything after it. */
const allClosed = () =>
  changed(outline(), (item) =>
    item.id === ITEMS.welcome ? item : closed(item, item.id === ITEMS.game ? FIFTH : NINTH),
  );

beforeEach(() => {
  resetNavigation('/courses');
  vi.stubGlobal('matchMedia', () => new EventTarget());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a course with closed lessons', () => {
  it('goes on with the next open one', () => {
    const data = changed(outline(), (item) => (item.id === ITEMS.objections ? closed(item) : item));
    expect([openNext(data)?.id, nextItemOf(course(data))?.id]).toEqual([
      ITEMS.pricing,
      ITEMS.pricing,
    ]);
    expect(nextOpening(course(data))).toBeUndefined();
  });

  it('says the first day one opens when nothing else can be done', () => {
    expect(nextItemOf(course(allClosed()))).toBeUndefined();
    expect(nextOpening(course(allClosed()))).toBe(FIFTH);
  });

  it('says no day when it is finished, or when the access has ended', () => {
    expect(nextOpening(course(changed(outline(), done)))).toBeUndefined();
    expect(
      nextOpening({ ...course(allClosed()), access: { endsAt: FIFTH, ended: true } }),
    ).toBeUndefined();
  });

  it('gives the cards of the home no way into a closed lesson', () => {
    const { modules } = homeModules(course(allClosed()));
    expect(modules?.[1]?.href).toMatch(/\/courses\/[\w-]+$/);
  });

  it('moves the day on when the lesson before it is finished', () => {
    // Price objections is open, then comes one with a day, and one that waits for both.
    const data = changed(inOrder(), (item) => (item.id === ITEMS.pricing ? closed(item) : item));
    const finished = attemptProgress({ progress: 1, completedAt: '2026-12-06T10:00:00.000Z' });
    const now = itemsOf(withAttemptAt(data, ITEMS.objections, finished));
    expect(now[2]?.opensAfter?.opensAt).toBe(FIFTH);
    expect(now[3]?.opensAfter).toMatchObject({ id: ITEMS.pricing });
  });
});

describe.each([
  ['Atlas', Atlas],
  ['Paper', Paper],
  ['Room', Room],
])('the course page in %s', (_look, Course) => {
  const openAll = () =>
    screen.queryAllByRole('button', { expanded: false }).forEach((button) => button.click());

  it('has the day in place of the button, and no link to a closed lesson', async () => {
    renderInTheme(<Course course={course(allClosed())} />);
    expect(screen.getAllByText(/Next lesson opens/)[0]?.textContent).toBe(
      'Next lesson opens Jan 5, 2095',
    );
    expect(screen.queryByRole('link', { name: /^(Start|Continue)/ })).toBeNull();
    openAll();
    expect((await screen.findAllByText(/Opens/))[0]).toBeTruthy();
    expect(document.body.textContent).toContain('Opens Jan 9, 2095');
    expect(document.querySelector(`a[href*="${ITEMS.pricing}"]`)).toBeNull();
  });

  it('closes one that was done as well, when its author moved the day', () => {
    const data = changed(outline(), (item) => (item.id === ITEMS.welcome ? closed(item) : item));
    renderInTheme(<Course course={course(data)} />);
    openAll();
    expect(document.querySelector(`a[href*="${ITEMS.welcome}"]`)).toBeNull();
  });
});

describe('the page of a closed lesson', () => {
  const show = (data: MyOutline, opensAfter: NonNullable<MyItem['opensAfter']>) => {
    const { title: after, alternatives, opensAt } = opensAfter;
    renderInTheme(
      <LockedLesson outline={data} after={after} alternatives={alternatives} opensAt={opensAt} />,
    );
  };

  it('says its own day, and leads to what can be done meanwhile', () => {
    const data = changed(outline(), (item) => (item.id === ITEMS.game ? closed(item) : item));
    show(data, itemsOf(data)[3]!.opensAfter!);
    expect(screen.getByText(/^Opens/).textContent).toMatch(/yetOpens Jan 5, 2095\.$/);
    const main = within(document.body);
    expect(main.getByRole('link').getAttribute('href')).toContain(ITEMS.objections);
  });

  it('says the day of the lesson before it, not to finish that one', () => {
    show(allClosed(), { id: ITEMS.pricing, title: 'Our pricing page', opensAt: NINTH });
    expect(screen.getByText(/^Opens/).textContent).toMatch(/yetOpens after Jan 9, 2095\.$/);
    expect(document.body.textContent).not.toContain('Our pricing page');
    expect(screen.queryByRole('link')).toBeNull();
  });
});
