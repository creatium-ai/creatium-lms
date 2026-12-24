import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { only, outline, ITEMS } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyOutline } from '../../../_api/my-outline';
import { toCourse } from '../../_learning/from-outline';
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

describe.each(THEMES)('the modules of a course, in $name', ({ id, Course }) => {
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

  it('stand beside what the learner can do after it, when the course says it', () => {
    show(outline({ objectives: ['Agree on the next step'] }));
    const outcomes = screen.getByRole('region', { name: 'After this course you can' });
    expect(outcomes.textContent).toContain('Agree on the next step');
    cleanup();
    show(outline());
    expect(screen.queryByText('After this course you can')).toBeNull();
  });

  it('start open when there is only one', () => {
    show(only(ITEMS.pricing));
    expect(lessons()).toHaveLength(1);
  });

  it.runIf(id === 'studio')('open when picked above the list', () => {
    show(outline());
    fireEvent.click(screen.getByRole('button', { name: 'Practice' }));
    expect(isOpen('Practice')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(MODULES.map(isOpen)).toEqual([false, false]);
  });
});
