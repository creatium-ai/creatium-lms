import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { aRule } from '../../../../../../test/enrolment-rules';
import { renderInTheme } from '../../../../../../test/render';
import { fetchCourses } from '../../../../../_api/courses';
import { createRule, dryRunRule } from '../../../../../_api/enrolment-rules';
import { AssignedSection } from '../AssignedSection';
import { toAssignedRow } from '../model';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../../../../_api/courses', () => ({ fetchCourses: vi.fn() }));
vi.mock('../../../../../_api/enrolment-rules', () => ({
  createRule: vi.fn(),
  deleteRule: vi.fn(),
  dryRunRule: vi.fn(),
}));
vi.mock('../../../../../_api/groups', () => ({ fetchGroups: vi.fn() }));
vi.mock('../../../../../_api/org-units', () => ({ fetchUnits: vi.fn() }));
vi.mock('../../../../../_api/people', () => ({ fetchPeople: vi.fn() }));

const FIRST = '33333333-3333-4333-8333-333333333309';
const TARGET = { kind: 'course', afterCourseId: FIRST, enrolled: true } as const;
const answer = (data: unknown) => ({ ok: true, data }) as never;
const show = (...rules: ReturnType<typeof aRule>[]) =>
  renderInTheme(
    <AssignedSection
      courseId={COURSE_ID}
      view={{ kind: 'assigned', rows: rules.map(toAssignedRow), more: false }}
      canAssign
    />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  const items = [aCourse({ id: FIRST, title: 'Sales basics', published: true })];
  vi.mocked(fetchCourses).mockResolvedValue(answer({ items, nextCursor: null }));
  const counts = { people: 3, alreadyEnrolled: 1, wouldEnrol: 2 };
  vi.mocked(dryRunRule).mockResolvedValue(answer(counts));
  vi.mocked(createRule).mockResolvedValue(answer({ ...aRule(), created: true }));
});
afterEach(cleanup);

it('gives a course to whoever is enrolled in another one', async () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Assign this course' }));
  fireEvent.click(dialog.getByRole('radio', { name: 'People enrolled in a course' }));
  fireEvent.click(dialog.getByRole('button', { name: /^The course they are in/ }));
  fireEvent.click(await screen.findByRole('option', { name: /Sales basics/ }));
  await dialog.findByText(/^3 people are enrolled in Sales basics\. 2 of them get this course now/);
  expect(dryRunRule).toHaveBeenCalledWith(COURSE_ID, TARGET);
  fireEvent.click(dialog.getByRole('button', { name: 'Assign' }));
  await screen.findByText('Everyone enrolled in Sales basics now gets this course.');
  expect(createRule).toHaveBeenCalledWith(COURSE_ID, { target: TARGET });
});

it('says in the list who it is for', () => {
  show(aRule({ target: { ...TARGET, name: 'Sales basics' } }));
  expect(screen.getByText('People enrolled in it')).toBeTruthy();
});

it('shows what comes with the category, without a way to change it here', () => {
  show(aRule({ category: 'Safety' }));
  expect(screen.getByText(/From the category Safety/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Actions for/ })).toBeNull();
});
