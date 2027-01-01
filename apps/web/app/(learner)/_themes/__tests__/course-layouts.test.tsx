import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyOutline } from '../../../_api/my-outline';
import { toCourse } from '../../_learning/from-outline';
import { Modules } from '../atlas/Modules';
import { Curriculum } from '../paper/Curriculum';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const course = (over: Partial<MyOutline>) => toCourse(outline(over), null);
const moduleNames = () =>
  screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
const lessons = () =>
  screen.getAllByRole('listitem').filter((row) => within(row).queryByRole('link'));

afterEach(cleanup);

describe.each([
  ['Paper', Curriculum],
  ['Atlas on a phone', Modules],
])('the lessons of a course in %s', (_look, Outline) => {
  it('stay folded into modules where nobody chose', () => {
    renderInTheme(<Outline course={course({})} />);
    expect(moduleNames()).toHaveLength(2);
    expect(screen.queryAllByRole('listitem')).toEqual([]);
    expect(screen.getAllByRole('button', { expanded: false })).toHaveLength(2);
  });

  it('are all in view in one list, with nothing to fold', () => {
    renderInTheme(<Outline course={course({ outlineLayout: 'lessons' })} />);
    expect(moduleNames()).toHaveLength(2);
    expect(lessons()).toHaveLength(4);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('come one module at a time, from the one with the next lesson', async () => {
    renderInTheme(<Outline course={course({ outlineLayout: 'one_module' })} />);
    expect(moduleNames()).toEqual([expect.stringContaining('The basics')]);
    expect(screen.getByRole('status').textContent).toBe('Module 1 of 2');
    expect(screen.queryByRole('button', { name: /^Previous module/ })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Next module: Practice' }));

    const [heading] = screen.getAllByRole('heading', { level: 3 });
    expect(heading!.textContent).toMatch(/Module 2.*Practice/);
    expect(document.activeElement).toBe(heading);
    expect(screen.queryByRole('button', { name: /^Next module/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Previous module: The basics' })).toBeTruthy();
  });

  it('start at the second module once the first is done', () => {
    const { modules } = outline();
    const items = modules[0]!.items.map((item) => ({ ...item, state: 'completed' as const }));
    const over = { outlineLayout: 'one_module' as const };
    const begun = [{ ...modules[0]!, items }, modules[1]!];
    renderInTheme(<Outline course={course({ ...over, modules: begun })} />);
    expect(screen.getByRole('status').textContent).toBe('Module 2 of 2');
  });
});
