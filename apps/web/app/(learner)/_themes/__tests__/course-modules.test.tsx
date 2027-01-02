import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changed, coached, only, outline, ITEMS } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyOutline } from '../../../_api/my-outline';
import { progressOf } from '../../_learning/model';
import { toCourse } from '../../_learning/from-outline';
import { SAMPLE_COURSES } from '../../_learning/sample-courses';
import { THEMES } from '../index';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const MODULES = ['The basics', 'Practice'];
const module = (title: string) =>
  screen.getByRole('button', { name: new RegExp(`^(\\d )?${title}.+`) });
const isOpen = (title: string) => module(title).getAttribute('aria-expanded') === 'true';
const lessons = () => screen.queryAllByRole('listitem').filter((row) => row.closest('ul[id]'));

afterEach(cleanup);

it.each(THEMES)('shows optional lessons outside the required count in $name', ({ Course, id }) => {
  const data = changed(outline(), (item) => ({ ...item, optional: item.id === ITEMS.welcome }));
  const course = toCourse(data, null);
  expect(progressOf(course)).toMatchObject({ done: 0, total: 3 });
  renderInTheme(<Course course={course} />);
  if (id !== 'studio') {
    expect(document.body.textContent).toContain('3 required lessons');
  }
  if (id === 'paper') {
    expect(module(MODULES[0]!).textContent).toContain('Module 1');
    expect(module(MODULES[0]!).textContent).toContain('1 required lesson');
    expect(module(MODULES[1]!).textContent).toContain('2 lessons');
  }
  if (id !== 'studio') {
    fireEvent.click(module(MODULES[0]!));
  }
  expect(screen.getByText(/Optional/)).toBeTruthy();
  expect(screen.getByText('Welcome')).toBeTruthy();
});

describe.each(THEMES)('a finished course in $name', ({ Course, id }) => {
  const remaining =
    id === 'studio'
      ? /^Completed on Dec 8, 2026 · \d+ of \d+ done$/
      : /^3 required lessons left\. The course stays completed\.$/;

  it('keeps a course completed when more lessons are required', () => {
    const [course] = SAMPLE_COURSES;
    const { rerender } = renderInTheme(
      <Course course={{ ...course!, finishedOn: '2026-12-08T12:00:00.000Z' }} />,
    );
    expect(screen.getByText('Dec 8, 2026')).toBeTruthy();
    const said = (_: string, node: Element | null) =>
      node?.tagName === 'P' && remaining.test(node.textContent);
    expect(screen.getByText(said)).toBeTruthy();
    rerender(<Course course={SAMPLE_COURSES.at(-1)!} />);
    expect(screen.queryByText(said)).toBeNull();
  });

  it('shows no lessons left when someone marked the course as completed', () => {
    const marked = { finishedOn: '2026-12-08', marked: true };
    renderInTheme(<Course course={{ ...SAMPLE_COURSES[0]!, ...marked }} />);
    expect(screen.getByText('Dec 8, 2026')).toBeTruthy();
    expect(screen.queryByText(/required lessons? left|\d+ of \d+ done/)).toBeNull();
  });
});

const FOLDS = THEMES.filter(({ id }) => id !== 'studio');
const ROOM = THEMES.filter(({ id }) => id === 'studio');

describe.each(FOLDS)('the modules of a course, in $name', ({ Course }) => {
  const show = (data: MyOutline) => renderInTheme(<Course course={toCourse(data, null)} />);

  it('start closed, and the main button still goes to the next lesson', () => {
    show(outline());
    expect(MODULES.map(isOpen)).toEqual([false, false]);
    expect(lessons()).toEqual([]);
    const go = screen.getByRole('link', { name: /^(Start|Continue)/ });
    expect(go.getAttribute('href')).toContain(ITEMS.objections);
  });

  it('open and close one by one', () => {
    show(outline());
    fireEvent.click(module('Practice'));
    expect(MODULES.map(isOpen)).toEqual([false, true]);
    expect(lessons().length).toBeGreaterThan(0);
    fireEvent.click(module('Practice'));
    expect(lessons()).toEqual([]);
  });

  it('stand beside what the learner can do after it', () => {
    show(outline({ objectives: ['Agree on the next step'] }));
    expect(screen.getAllByRole('region', { name: 'After this course you can' })).toHaveLength(1);
    cleanup();
    show(outline());
    expect(screen.queryByText('After this course you can')).toBeNull();
  });

  it('start open when there is only one', () => {
    show(only(ITEMS.pricing));
    expect(lessons()).toHaveLength(1);
  });
});

describe.each(ROOM)('the lessons of a course, in $name', ({ Course }) => {
  const show = (data: MyOutline) => renderInTheme(<Course course={toCourse(data, null)} />);
  const names = () => screen.queryAllByRole('heading', { level: 2 }).map((h) => h.textContent);

  it('are one list, with the name of a module over its first lesson', () => {
    show(outline());
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(names()).toEqual(MODULES);
    expect(screen.getByText('1 of 4 done')).toBeTruthy();
    const next = screen.getByRole('link', { name: 'Start Price objections' });
    expect(next.getAttribute('href')).toContain(ITEMS.objections);
    expect(screen.getByRole('link', { name: 'Open Welcome again' })).toBeTruthy();
  });

  it('have no module name where there is only one', () => {
    show(only(ITEMS.pricing));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(names()).toEqual([]);
  });

  it('are those of one kind when its tab is picked, and keep their number', () => {
    show(changed(outline(), (item) => (item.id === ITEMS.game ? coached(item) : item)));
    fireEvent.click(screen.getByRole('button', { name: 'Coaches' }));
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      '4Pricing game',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Roleplay' }));
    expect(screen.getByText('No roleplays available for this course yet')).toBeTruthy();
  });
});

it.each(THEMES)('shows the texts between lessons in $name, and counts none', ({ Course, id }) => {
  const data = changed(outline(), (item) =>
    item.id === ITEMS.objections ? { ...item, textAbove: 'Read on.' } : item,
  );
  data.modules[0]!.textBelow = 'Well done.';
  const course = toCourse(data, null);
  expect(progressOf(course).total).toBe(4);
  renderInTheme(<Course course={course} />);
  if (id !== 'studio') {
    fireEvent.click(module(MODULES[0]!));
  }
  const text = document.body.textContent;
  const places = ['Read on.', 'Well done.'].map((one) => text.indexOf(one));
  expect(text.lastIndexOf('Welcome', places[0])).toBeGreaterThan(-1);
  expect(places[1]).toBeGreaterThan(places[0]!);
  expect(screen.getByText('Read on.').closest('a')).toBeNull();
  if (id === 'studio') {
    fireEvent.click(screen.getByRole('button', { name: 'Coaches' }));
    expect(screen.queryByText('Read on.')).toBeNull();
  }
});
