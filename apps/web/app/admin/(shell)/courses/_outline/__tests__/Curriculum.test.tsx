import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Course } from '../../../../../_api/course-shape';
import {
  aCoach,
  aCourse,
  anUploadedVideo,
  aPackageCourse,
  aToolCourse,
  aVideo,
} from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { theModules } from '../../../../../../test/modules';
import { draftOf } from '../../_modules/draft';
import { curriculumOf, curriculumOfModules } from '../course-modules';
import { Curriculum } from '../Curriculum';
import { factsOf } from '../DetailsCard';

function rowOf(course: Course) {
  renderInTheme(
    <>
      <h2 id="curriculum">Curriculum</h2>
      <Curriculum modules={curriculumOf(course)} labelledBy="curriculum" />
    </>,
  );
  return screen.getByRole('listitem');
}
const iconIn = (row: HTMLElement) => row.querySelector('[data-icon="newTab"]');

afterEach(cleanup);

it('counts all lessons among the facts, and says how many are optional', () => {
  const data = theModules();
  const lessons = () =>
    factsOf({ modules: curriculumOfModules(draftOf(data)), status: null }).find(
      ([name]) => name === 'Lessons',
    )?.[1];
  const total = data.modules.flatMap(({ items }) => items).length;
  expect(lessons()).toBe(String(total));
  data.modules[0]!.items[1]!.optional = true;
  expect(lessons()).toBe(`${total}, 1 optional`);
});

it('shows optional lessons when only the counts are available', () => {
  const counts = { modules: 1, items: 1, optional: 2 };
  expect(factsOf({ modules: [], counts, status: null })).toContainEqual([
    'Lessons',
    '3, 2 optional',
  ]);
});

it('marks an optional lesson, and says how many there are', () => {
  const data = theModules();
  data.modules[0]!.items[1]!.optional = true;
  const modules = curriculumOfModules(draftOf(data));
  renderInTheme(<Curriculum modules={modules} labelledBy="curriculum" />);
  const basics = screen.getByRole('button', { name: /The basics/ });
  expect(basics.textContent).toContain('2 lessons, 1 optional');
  fireEvent.click(basics);
  expect(screen.getByText(/Optional/)).toBeTruthy();
});

it('marks what is hidden, in its place', () => {
  const data = theModules();
  data.modules[0]!.items[1]!.hidden = true;
  data.modules[1]!.hidden = true;
  const modules = curriculumOfModules(draftOf(data));
  renderInTheme(<Curriculum modules={modules} labelledBy="curriculum" />);
  const [first, second] = screen.getAllByRole('button');
  expect(first!.textContent).not.toContain('Hidden');
  expect(second!.textContent).toContain('Hidden');
  fireEvent.click(first!);
  const rows = screen
    .getAllByRole('listitem')
    .filter(({ textContent }) => /Hidden/.test(textContent));
  expect(rows).toHaveLength(1);
  expect(rows[0]!.textContent).toContain(data.modules[0]!.items[1]!.title);
});

it.each([
  [2, '2 optional lessons'],
  [1, '1 optional lesson'],
])('says of a module with only optional lessons: %i', (count, text) => {
  const data = theModules();
  data.modules[0]!.items = data.modules[0]!.items.slice(0, count);
  data.modules[0]!.items.forEach((item) => (item.optional = true));
  const modules = curriculumOfModules(draftOf(data));
  renderInTheme(<Curriculum modules={modules} labelledBy="curriculum" />);
  expect(screen.getByRole('button', { name: /The basics/ }).textContent).toContain(text);
});

describe('one item of the curriculum', () => {
  it.each([
    ['web page', aCourse(), 'learn.example.org/price', 'https://learn.example.org/price'],
    ['video', aVideo(), 'media.example.org/renewal.mp4', 'https://media.example.org/renewal.mp4'],
    ['coach', aCoach(), 'coach.example.org', 'https://coach.example.org/'],
  ])('shows on a %s that its name opens in a new tab', (_kind, course, name, href) => {
    const row = rowOf(course);
    const link = within(row).getByRole('link', { name: `${name} (opens in a new tab)` });
    expect(link.getAttribute('href')).toBe(href);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.textContent).toBe(name);
    expect(link.contains(iconIn(row))).toBe(true);
    expect(iconIn(row)?.getAttribute('aria-hidden')).toBe('true');
  });

  it.each([
    ['package', aPackageCourse('scorm'), 'SCORM package'],
    ['uploaded video', anUploadedVideo(), 'renewal-call.mp4'],
    ['outside tool', aToolCourse(), 'tool.example.org/launch'],
  ])('has no icon on a %s, which has no address to open', (_kind, course, name) => {
    const row = rowOf(course);
    expect(within(row).getAllByText(name).length).toBeGreaterThan(0);
    expect(within(row).queryByRole('link')).toBeNull();
    expect(iconIn(row)).toBeNull();
  });

  it('has a sign for its kind and no picture: only a course has one', () => {
    const row = rowOf(aVideo());
    expect(row.querySelector('img')).toBeNull();
    expect(row.querySelector('svg')).toBeTruthy();
  });

  it('calls a page a web page, and says when it is done in a full thought', () => {
    const row = rowOf(aCourse());
    expect(within(row).getByText('Web page')).toBeTruthy();
    expect(within(row).getByText(/Done when the learner says they have finished$/)).toBeTruthy();
  });
});

describe('the modules of a course', () => {
  const moduleOf = (title: string) => ({
    key: title,
    title,
    items: curriculumOf(aCourse()).flatMap(({ items }) => items),
  });
  const show = (...titles: string[]) =>
    renderInTheme(
      <>
        <h2 id="curriculum">Curriculum</h2>
        <Curriculum modules={titles.map(moduleOf)} labelledBy="curriculum" />
      </>,
    );

  it('start closed, and open one at a time as they are asked for', () => {
    show('The basics', 'Practice');
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    const basics = screen.getByRole('button', { name: /The basics/ });
    expect(basics.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(basics);
    expect(basics.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(basics);
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  it('start open when there is only one', () => {
    show('The basics');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });
});

describe('the heading of a module', () => {
  const headingsOf = (look: 'cards' | 'rows', ...titles: string[]) => {
    const modules = theModules().modules.map((module, at) => ({ ...module, title: titles[at]! }));
    renderInTheme(
      <>
        <h2 id="curriculum">Curriculum</h2>
        <Curriculum
          modules={curriculumOfModules(draftOf({ modules }))}
          labelledBy="curriculum"
          look={look}
        />
      </>,
    );
    return screen.getAllByRole('button', { name: /^Module/ }).map(({ textContent }) => textContent);
  };

  it('says its place, and then its name', () => {
    expect(headingsOf('cards', 'The basics', 'Practice')).toEqual([
      'Module 1The basics2 lessons',
      'Module 2Practice0 lessons',
    ]);
  });

  it('says only its place, once, where it has no name', () => {
    expect(headingsOf('cards', 'Untitled', 'Module 2')).toEqual([
      'Module 12 lessons',
      'Module 20 lessons',
    ]);
  });

  it('has a name to read beside its number on the page of a course', () => {
    const [basics, practice] = headingsOf('rows', 'The basics', 'Untitled');
    expect(basics).toMatch(/^1Module 1. The basics/);
    expect(practice).toBe('2Module 20 lessons');
  });
});

it('shows the texts between the lessons, without counting them', () => {
  const data = theModules();
  const [basics] = data.modules;
  basics!.items[1]!.textAbove = 'Read on.';
  basics!.textBelow = 'Well done.';
  const modules = curriculumOfModules(draftOf(data));
  renderInTheme(<Curriculum modules={modules} labelledBy="curriculum" />);
  const head = screen.getByRole('button', { name: /The basics/ });
  expect(head.textContent).toContain('2 lessons');
  fireEvent.click(head);
  expect(screen.getByText('Read on.')).toBeTruthy();
  expect(screen.getByText('Well done.')).toBeTruthy();
});
