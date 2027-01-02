import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { CoursesScreen } from '../../_list/CoursesScreen';
import { parseListState } from '../../_list/list-state';
import type { CourseSection, ListView } from '../../_list/load';

const { inUse, rename } = vi.hoisted(() => ({ inUse: vi.fn(), rename: vi.fn() }));
vi.mock('../actions', () => ({
  categoriesInUseAction: inUse,
  renameCategoryAction: rename,
  redrawCategoriesAction: vi.fn(async () => undefined),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/courses',
}));

const section = (category: string | null, count: number): CourseSection => ({
  category,
  count,
  courses: [],
});
const SECTIONS = [section('Marketing', 11), section('Sales', 4), section(null, 2)];
const view = (sections: CourseSection[] = SECTIONS): ListView => ({
  kind: 'courses',
  state: parseListState({}),
  courses: [
    {
      id: '22222222-2222-4222-8222-222222222201',
      title: 'Price talk',
      kind: 'link',
      state: 'published',
      changed: null,
      thumbnailUrl: null,
      coverPhoto: null,
      coverVersion: null,
    },
  ],
  next: null,
  recovered: false,
  categories: sections.flatMap(({ category }) => category ?? []),
  sections,
});

const open = async (name = 'Sales') =>
  userEvent.click(screen.getByRole('button', { name: `Rename ${name}` }));
const dialog = () => within(screen.getByRole('dialog'));
const name = () => dialog().getByRole<HTMLInputElement>('textbox', { name: 'Name' });
const type = async (text: string) => {
  await userEvent.clear(name());
  await userEvent.type(name(), text);
};
const press = (button: string) => userEvent.click(dialog().getByRole('button', { name: button }));
const RENAMED = { kind: 'renamed', category: 'Field sales', courses: 5, merged: false };

beforeEach(() => {
  // jsdom has no layout, so nothing to scroll.
  Element.prototype.scrollIntoView = vi.fn();
  vi.clearAllMocks();
  inUse.mockResolvedValue([
    { name: 'Marketing', count: 12 },
    { name: 'Safety', count: 1 },
    { name: 'Sales', count: 5 },
  ]);
  rename.mockResolvedValue(RENAMED);
});
afterEach(cleanup);

describe('the heading of a category', () => {
  it('has a way to rename it, but not for the courses without one', () => {
    renderInTheme(<CoursesScreen view={view()} />);
    const names = screen.getAllByRole('button', { name: /^Rename/ }).map((one) => one.ariaLabel);
    expect(names).toEqual(['Rename Marketing', 'Rename Sales']);
  });
});

describe('the dialog', () => {
  beforeEach(() => {
    renderInTheme(<CoursesScreen view={view()} />);
  });

  it('starts with the name, and says how many courses change as the server counts them', async () => {
    await open();
    expect(name().value).toBe('Sales');
    expect(document.activeElement).toBe(name());
    expect(dialog().getByText('Subcategories keep their current names and paths.')).toBeTruthy();
    expect(await dialog().findByText(/^This changes 5 courses/)).toBeTruthy();
  });

  it('renames it, closes and says so where focus goes', async () => {
    await open();
    await type(' Field sales ');
    await press('Rename');
    expect(rename).toHaveBeenCalledWith({ from: 'Sales', to: 'Field sales' });
    const said = await screen.findByText('Sales is now Field sales. 5 courses changed.');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement?.contains(said)).toBe(true);
  });

  it.each([
    ['marketing', 'Marketing is in use. Its 12 courses and these 5 become one category.'],
    [' SAFETY ', 'Safety is in use. Its 1 course and these 5 become one category.'],
  ])('says before saving that %j makes one of two', async (typed, sentence) => {
    await open();
    await type(typed);
    expect(await dialog().findByText(sentence)).toBeTruthy();
    expect(dialog().queryByRole('button', { name: 'Rename' })).toBeNull();
    rename.mockResolvedValue({ kind: 'renamed', category: 'Marketing', courses: 5, merged: true });
    await press('Merge');
    expect(rename).toHaveBeenCalledWith({ from: 'Sales', to: typed.trim(), merge: true });
    expect(
      await screen.findByText('Sales is now part of Marketing. 5 courses changed.'),
    ).toBeTruthy();
  });

  it('says whom the courses go to, and which due date counts for both', async () => {
    await open();
    expect(dialog().getByText(/they get these courses too/)).toBeTruthy();
    await type('marketing');
    expect(await dialog().findByText(/the due date of Marketing counts/)).toBeTruthy();
  });

  it('counts one course as one', async () => {
    inUse.mockResolvedValue([
      { name: 'Marketing', count: 1 },
      { name: 'Sales', count: 1 },
    ]);
    await open();
    expect(await dialog().findByText(/^This changes 1 course\b/)).toBeTruthy();
    await type('Marketing');
    expect(
      await dialog().findByText(
        'Marketing is in use. Its 1 course and this 1 course become one category.',
      ),
    ).toBeTruthy();
    rename.mockResolvedValue({ kind: 'renamed', category: 'Marketing', courses: 1, merged: true });
    await press('Merge');
    expect(await screen.findByText(/1 course changed\.$/)).toBeTruthy();
  });

  it('takes another capital letter for the same category, and asks nothing', async () => {
    await open();
    await type('SALES');
    expect(dialog().queryByText(/in use/)).toBeNull();
    await press('Rename');
    expect(rename).toHaveBeenCalledWith({ from: 'Sales', to: 'SALES' });
  });

  it('says at once that it is one in use when only the spaces are others', async () => {
    inUse.mockResolvedValue([
      { name: 'Field  sales', count: 2 },
      { name: 'Sales', count: 5 },
    ]);
    await open();
    await type('Field sales');
    expect(await dialog().findByRole('button', { name: 'Merge' })).toBeTruthy();
  });

  it('takes one space for two in the name it has, and asks nothing', async () => {
    const both = [section('Field  sales', 1), section('Sales', 4)];
    inUse.mockResolvedValue([
      { name: 'Field  sales', count: 1 },
      { name: 'Sales', count: 4 },
    ]);
    renderInTheme(<CoursesScreen view={view(both)} />);
    await userEvent.click(screen.getByRole('button', { name: 'Rename Field sales' }));
    await type('Field sales');
    expect(dialog().queryByText(/in use/)).toBeNull();
    await press('Rename');
    expect(rename).toHaveBeenCalledWith({ from: 'Field  sales', to: 'Field sales' });
  });

  it('hears that the name was taken meanwhile, and asks before the two become one', async () => {
    rename.mockResolvedValueOnce({
      kind: 'in_use',
      inUse: [
        { name: 'Growth', count: 2 },
        { name: 'Sales', count: 6 },
      ],
    });
    await open();
    await type('Growth');
    await press('Rename');
    expect(
      await dialog().findByText('Growth is in use. Its 2 courses and these 6 become one category.'),
    ).toBeTruthy();
    expect(name().value).toBe('Growth');
    await press('Merge');
    expect(rename).toHaveBeenLastCalledWith({ from: 'Sales', to: 'Growth', merge: true });
  });

  it('says that the category is gone, over the list as it is now', async () => {
    rename.mockResolvedValue({ kind: 'gone' });
    await open();
    await type('Growth');
    await press('Rename');
    expect(await screen.findByText(/^No course is in Sales any more\./)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks for a name, and goes back to the field', async () => {
    await open();
    await userEvent.clear(name());
    await press('Rename');
    expect(dialog().getByText('Give the category a name.')).toBeTruthy();
    expect(document.activeElement).toBe(name());
    expect(rename).not.toHaveBeenCalled();
    await userEvent.type(name(), 'G');
    expect(dialog().queryByText('Give the category a name.')).toBeNull();
  });

  it('closes when the name is the same, and leaves focus on its button', async () => {
    await open();
    await press('Rename');
    expect(rename).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rename Sales' }));
  });

  it('works without the counts, as the API asks too', async () => {
    inUse.mockResolvedValue(null);
    await open();
    await type('Field sales');
    expect(dialog().queryByText(/This changes/)).toBeNull();
    await press('Rename');
    expect(await screen.findByText(/^Sales is now Field sales/)).toBeTruthy();
  });

  it('keeps the name when the LMS did not answer', async () => {
    rename.mockRejectedValueOnce(new Error('offline'));
    await open();
    await type('Growth');
    await press('Rename');
    expect((await dialog().findByRole('alert')).textContent).toMatch(/could not be reached/);
    expect(name().value).toBe('Growth');
  });

  it('is sent once, takes no letters meanwhile and tells a screen reader', async () => {
    const saving = Promise.withResolvers<unknown>();
    rename.mockReturnValueOnce(saving.promise);
    await open();
    await userEvent.clear(name());
    await userEvent.type(name(), 'Growth{Enter}{Enter}more');
    expect(rename).toHaveBeenCalledTimes(1);
    expect(name().value).toBe('Growth');
    expect(document.activeElement).toBe(name());
    expect(
      dialog()
        .getAllByRole('status')
        .map((one) => one.textContent),
    ).toContain('Renaming…');
    saving.resolve(RENAMED);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
