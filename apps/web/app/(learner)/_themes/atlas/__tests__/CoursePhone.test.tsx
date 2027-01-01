import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { changed, inOrder, ITEMS, outline } from '../../../../../test/outline';
import { renderInTheme } from '../../../../../test/render';
import { toCourse } from '../../../_learning/from-outline';
import { Course } from '../Course';
import { PHONE } from '../CourseSearch';

const SUMMARY = 'Learn to listen first.';
const ABOUT = 'What you will learn';
const BASICS = /The basics/;
const PRACTICE = /Practice/;
const GO = 'Continue';
const DATE = '2027-01-18';
const course = toCourse(outline({ dueAt: DATE }), SUMMARY);
const moduleButton = (name: RegExp) => screen.getByRole('button', { name });
const toggle = (name: RegExp) => fireEvent.click(moduleButton(name));
const link = (name: string | RegExp) => screen.getByRole('link', { name });

function viewport(phone: boolean) {
  vi.stubGlobal('matchMedia', (media: string) =>
    Object.assign(new EventTarget(), { media, matches: phone && media === PHONE }),
  );
}

beforeEach(() => viewport(true));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('names the back icon, reports progress and continues with the first open lesson', () => {
  renderInTheme(<Course course={course} />);
  const back = link('Back to Courses');
  expect(back.textContent).toBe('');
  expect(back.getAttribute('href')).toBe('/courses');
  expect(screen.getByText('1 of 4 lessons, due January 18')).toBeTruthy();
  expect(link(GO).getAttribute('href')).toContain(ITEMS.objections);
  expect(screen.getByRole('heading', { name: 'Curriculum' })).toBeTruthy();
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(course.title);
});

it('opens a single collapsed module with done, current and later rows', () => {
  const items = course.modules.flatMap((module) => module.items);
  const module = { ...course.modules[0]!, items };
  renderInTheme(<Course course={{ ...course, modules: [module] }} />);
  expect(moduleButton(BASICS).getAttribute('aria-expanded')).toBe('false');
  expect(screen.getByText('1 of 4')).toBeTruthy();
  toggle(BASICS);
  const rows = within(screen.getByRole('list')).getAllByRole('link');
  expect(rows).toHaveLength(4);
  expect(rows[0]?.textContent).toContain('Done');
  expect(rows[1]?.getAttribute('aria-current')).toBe('step');
  expect(rows[1]?.textContent).toContain('Video, 12 min');
  expect(rows[2]?.hasAttribute('aria-current')).toBe(false);
  for (const row of rows) {
    expect(row.querySelector('button')).toBeNull();
    expect(row.parentElement?.textContent).toBe(row.textContent);
  }
  toggle(BASICS);
  expect(screen.queryByRole('list')).toBeNull();
});

it('opens the description and all outcomes together', () => {
  const objectives = ['Ask', 'Listen', 'Think', 'Reply'];
  renderInTheme(<Course course={{ ...course, objectives }} />);
  const toggleAbout = screen.getByText(ABOUT);
  const details = toggleAbout.closest('details');
  expect(details?.open).toBe(false);
  fireEvent.click(toggleAbout);
  expect(details?.open).toBe(true);
  expect(details?.contains(screen.getByText(SUMMARY))).toBe(true);
  fireEvent.click(screen.getByText('Show all'));
  expect(details?.contains(screen.getByText('Reply'))).toBe(true);
});

it('explains locked lessons and never links to them', () => {
  renderInTheme(<Course course={toCourse(inOrder(), null)} />);
  toggle(PRACTICE);
  expect(screen.getByText(/Opens after Price objections/)).toBeTruthy();
  expect(within(screen.getByRole('list')).queryByRole('link')).toBeNull();
  expect(screen.queryByText(ABOUT)).toBeNull();
});

it('says the rule of a lesson that never opens', () => {
  const condition = 'Not available after you complete Warm-up';
  const [first, ...others] = course.modules;
  const items = first!.items.map((item) => ({
    ...item,
    done: false,
    opensAfter: 'Warm-up',
    condition,
  }));
  renderInTheme(<Course course={{ ...course, modules: [{ ...first!, items }, ...others] }} />);
  toggle(BASICS);
  expect(screen.getAllByText(`Locked. ${condition}`)).toHaveLength(items.length);
  expect(screen.queryByText(/Opens after/)).toBeNull();
});

it('shows completion, required lessons left, certificate and expired access', () => {
  const access = { endsAt: DATE, ended: true };
  renderInTheme(<Course course={{ ...course, access, finishedOn: DATE, certificateAt: 80 }} />);
  expect(screen.getByText(/Your access ended/)).toBeTruthy();
  expect(screen.getByText('3 required lessons left. The course stays completed.')).toBeTruthy();
  expect(screen.getByText('Certificate at 80%')).toBeTruthy();
  toggle(BASICS);
  expect(screen.getAllByRole('link')).toHaveLength(1);
});

it('counts only the lesson that became required after completion', () => {
  const source = outline({ state: 'completed', completedAt: DATE });
  const data = changed(source, (item) => ({ ...item, optional: item.id !== ITEMS.welcome }));
  const { rerender } = renderInTheme(<Course course={toCourse(data, null)} />);
  expect(screen.queryByText(/required lessons? left/)).toBeNull();
  const updated = changed(data, (item) =>
    item.id === ITEMS.pricing ? { ...item, optional: false } : item,
  );
  rerender(<Course course={toCourse(updated, null)} />);
  expect(screen.getByText('1 required lesson left. The course stays completed.')).toBeTruthy();
});

it('uses the existing Paper overview on a wider screen', () => {
  viewport(false);
  renderInTheme(<Course course={course} />);
  expect(screen.getByText('Curriculum')).toBeTruthy();
  expect(screen.queryByText(ABOUT)).toBeNull();
  expect(link(GO)).toBeTruthy();
});
