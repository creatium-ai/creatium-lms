// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadCourseCategories, renameCourseCategory } from '../../../../../_api/courses';
import { categoriesInUse, renameCategory } from '../rename';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/courses', () => ({
  loadCourseCategories: vi.fn(),
  renameCourseCategory: vi.fn(),
}));

const IN_USE = [
  { category: 'Marketing', count: 12, courses: [] },
  { category: 'Sales', count: 5, courses: [] },
  { category: null, count: 3, courses: [] },
];
const NAMED = [
  { name: 'Marketing', count: 12 },
  { name: 'Sales', count: 5 },
];
const ASKED = { from: 'Sales', to: ' Field sales ' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(loadCourseCategories).mockResolvedValue(IN_USE);
});

describe('the categories in use', () => {
  it('are asked for over every course, also those the page leaves out', async () => {
    expect(await categoriesInUse()).toEqual(NAMED);
    expect(loadCourseCategories).toHaveBeenCalledWith();
  });

  it('are null when they could not be read', async () => {
    vi.mocked(loadCourseCategories).mockResolvedValue(null);
    expect(await categoriesInUse()).toBeNull();
  });
});

describe('renaming a category', () => {
  it('sends both names and draws the lists anew', async () => {
    const data = { category: 'Field sales', courses: 5, merged: false };
    vi.mocked(renameCourseCategory).mockResolvedValue({ ok: true, data });
    expect(await renameCategory(ASKED)).toEqual({ kind: 'renamed', ...data });
    expect(renameCourseCategory).toHaveBeenCalledWith({ from: 'Sales', to: 'Field sales' });
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([
      ['/admin/courses'],
      ['/admin/courses/library/own'],
    ]);
  });

  it('answers what is in use now when the name was taken meanwhile', async () => {
    vi.mocked(renameCourseCategory).mockResolvedValue({ ok: false, kind: 'conflict' });
    expect(await renameCategory({ from: 'Sales', to: 'marketing' })).toEqual({
      kind: 'in_use',
      inUse: NAMED,
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('knows the one in use also when it is typed with another space', async () => {
    const inUse = [{ category: 'Field  sales', count: 2, courses: [] }];
    vi.mocked(loadCourseCategories).mockResolvedValue(inUse);
    vi.mocked(renameCourseCategory).mockResolvedValue({ ok: false, kind: 'conflict' });
    expect(await renameCategory(ASKED)).toMatchObject({ kind: 'in_use' });
  });

  it('does not say that when it cannot tell which one has the name', async () => {
    vi.mocked(renameCourseCategory).mockResolvedValue({ ok: false, kind: 'conflict' });
    expect(await renameCategory({ from: 'Sales', to: 'Growth' })).toEqual({ kind: 'conflict' });
    vi.mocked(loadCourseCategories).mockResolvedValue(null);
    expect(await renameCategory({ from: 'Sales', to: 'Marketing' })).toEqual({
      kind: 'unreachable',
    });
  });

  it('draws the lists anew when the category is gone', async () => {
    vi.mocked(renameCourseCategory).mockResolvedValue({ ok: false, kind: 'not_found' });
    expect(await renameCategory(ASKED)).toEqual({ kind: 'gone' });
    expect(revalidatePath).toHaveBeenCalledTimes(2);
  });

  it('says that a name the API refuses is wrong', async () => {
    const paths = ['body.to'];
    vi.mocked(renameCourseCategory).mockResolvedValue({ ok: false, kind: 'invalid', paths });
    expect(await renameCategory(ASKED)).toEqual({ kind: 'invalid' });
  });

  it.each([{ to: '' }, { to: 'x'.repeat(61) }])('sends nothing for %j', async (wrong) => {
    expect(await renameCategory({ from: 'Sales', ...wrong })).toEqual({ kind: 'invalid' });
    expect(renameCourseCategory).not.toHaveBeenCalled();
  });

  it.each([null, 'Sales', { from: 1, to: 'a' }, { ...ASKED, more: 1 }])(
    'reads what arrives as untrusted: %j',
    async (input) => {
      expect(await renameCategory(input)).toMatchObject({ kind: 'failed' });
      expect(renameCourseCategory).not.toHaveBeenCalled();
    },
  );
});
