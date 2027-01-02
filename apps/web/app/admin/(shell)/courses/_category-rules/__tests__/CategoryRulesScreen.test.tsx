import type { CategoryRule } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RULE_ID } from '../../../../../../test/enrolment-rules';
import { aGroup, GROUP_ID } from '../../../../../../test/groups';
import { renderInTheme } from '../../../../../../test/render';
import {
  countCategoryRule,
  createCategoryRule,
  deleteCategoryRule,
  fetchCategoryRules,
} from '../../../../../_api/category-rules';
import { fetchGroups } from '../../../../../_api/groups';
import { fetchUnits } from '../../../../../_api/org-units';
import { CategoryRulesScreen } from '../CategoryRulesScreen';
import { loadCategoryRules } from '../load';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../../../../_api/category-rules', () => ({
  countCategoryRule: vi.fn(),
  createCategoryRule: vi.fn(),
  deleteCategoryRule: vi.fn(),
  fetchCategoryRules: vi.fn(),
}));
vi.mock('../../../../../_api/enrolment-rules', () => ({}));
vi.mock('../../../../../_api/groups', () => ({ fetchGroups: vi.fn() }));
vi.mock('../../../../../_api/org-units', () => ({ fetchUnits: vi.fn() }));
vi.mock('../../../../../_api/people', () => ({ fetchPeople: vi.fn() }));
vi.mock('../../../../../_api/courses', () => ({ fetchCourses: vi.fn() }));

const RULE: CategoryRule = {
  id: RULE_ID,
  category: 'Safety',
  target: { kind: 'group', groupId: GROUP_ID, name: 'Field sales' },
  due: { kind: 'relative', days: 7 },
  courses: 2,
  createdAt: '2026-12-01T09:00:00.000Z',
};
const BODY = { category: 'Safety', target: { kind: 'group', groupId: GROUP_ID } };
const answer = (data: unknown) => ({ ok: true, data }) as never;
const page = (...items: unknown[]) => answer({ items, nextCursor: null });
const dialog = () => within(screen.getByRole('dialog', { name: 'Assign a category' }));
const save = () => dialog().getByRole<HTMLButtonElement>('button', { name: 'Assign' });

async function show(opened?: string, categories = ['Safety', 'Sales']) {
  const view = await loadCategoryRules();
  renderInTheme(<CategoryRulesScreen view={view} categories={categories} opened={opened} />);
}
async function pickGroup() {
  fireEvent.click(dialog().getByRole('button', { name: /^Group or team/ }));
  fireEvent.click(await screen.findByRole('option', { name: /Field sales/ }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchCategoryRules).mockResolvedValue(page(RULE));
  vi.mocked(fetchGroups).mockResolvedValue(page(aGroup()));
  vi.mocked(fetchUnits).mockResolvedValue(page());
  vi.mocked(countCategoryRule).mockResolvedValue(answer({ courses: 2, people: 3 }));
  vi.mocked(createCategoryRule).mockResolvedValue(answer({ ...RULE, created: true }));
  vi.mocked(deleteCategoryRule).mockResolvedValue(answer(null));
});
afterEach(cleanup);

describe('assigning a category', () => {
  it('counts first, then saves and says so', async () => {
    await show('Safety');
    expect(save().disabled).toBe(true);
    await pickGroup();
    await dialog().findByText('2 courses for 3 people.');
    expect(countCategoryRule).toHaveBeenCalledWith(BODY);
    expect(createCategoryRule).not.toHaveBeenCalled();
    fireEvent.click(save());
    await screen.findByText('Field sales now has Safety.');
    expect(createCategoryRule).toHaveBeenCalledWith(BODY);
    expect(router.refresh).toHaveBeenCalled();
  });

  it('says that they have it already, and cannot be saved again', async () => {
    const assigned = { due: { kind: 'none' } };
    vi.mocked(countCategoryRule).mockResolvedValue(answer({ courses: 2, people: 3, assigned }));
    await show('Safety');
    await pickGroup();
    await dialog().findByText('They have this category already.');
    expect(save().disabled).toBe(true);
  });

  it('says why it was not saved, and stays open', async () => {
    vi.mocked(createCategoryRule).mockResolvedValue({ ok: false, kind: 'not_found' });
    await show('Safety');
    await pickGroup();
    await dialog().findByText('2 courses for 3 people.');
    fireEvent.click(save());
    const text = 'This category, group or team is no longer there. Choose again.';
    expect((await dialog().findByText(text)).closest('[role="alert"]')).toBeTruthy();
  });

  it('is not offered while no course has a category', async () => {
    await show(undefined, []);
    expect(screen.queryByRole('button', { name: 'Assign a category' })).toBeNull();
    expect(screen.getByText(/No course has a category yet/)).toBeTruthy();
  });
});

describe('the list', () => {
  it('says who gets which category, and when it is due', async () => {
    await show();
    const list = screen.getByRole('list', { name: 'Categories and who gets them' });
    expect(list.textContent).toContain('Safety');
    expect(list.textContent).toContain(
      'Field sales • 2 courses • Due 7 days after each person gets it',
    );
  });

  it('removes one only after a question', async () => {
    await show();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Safety from Field sales' }));
    const question = within(
      screen.getByRole('alertdialog', { name: 'Take Safety from Field sales?' }),
    );
    expect(deleteCategoryRule).not.toHaveBeenCalled();
    fireEvent.click(question.getByRole('button', { name: 'Remove' }));
    await screen.findByText('Field sales no longer has Safety.');
    expect(deleteCategoryRule).toHaveBeenCalledWith(RULE_ID);
  });

  it('says that nothing is assigned, or that it cannot be shown', async () => {
    vi.mocked(fetchCategoryRules).mockResolvedValue(page());
    await show();
    expect(screen.getByText('No category is assigned yet.')).toBeTruthy();
    cleanup();
    vi.mocked(fetchCategoryRules).mockResolvedValue({ ok: false, kind: 'forbidden' } as never);
    await show();
    expect(screen.getByText(/You can no longer see/)).toBeTruthy();
  });
});
