import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectAssignmentReview } from '../../../../../../test/assignment-review';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { aRule, RULE_ID } from '../../../../../../test/enrolment-rules';
import { aGroup } from '../../../../../../test/groups';
import { renderInTheme } from '../../../../../../test/render';
import { fetchCourses } from '../../../../../_api/courses';
import { createRule, deleteRule, dryRunRule } from '../../../../../_api/enrolment-rules';
import { fetchGroups } from '../../../../../_api/groups';
import { fetchUnits } from '../../../../../_api/org-units';
import { AssignedSection } from '../AssignedSection';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => router,
}));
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
const TARGET = { kind: 'course', afterCourseId: FIRST };
const ROW = {
  id: RULE_ID,
  name: 'Sales basics',
  caption: 'People who finish it',
  due: { kind: 'none' },
  afterCourse: true,
} as const;
const answer = (data: unknown) => ({ ok: true, data }) as never;
const page = (...items: unknown[]) => answer({ items, nextCursor: null });
const counts = (people: number, alreadyEnrolled = 0) =>
  answer({ people, alreadyEnrolled, wouldEnrol: people - alreadyEnrolled });
const dialog = () => within(screen.getByRole('dialog', { name: 'Assign this course' }));
const save = () => dialog().getByRole<HTMLButtonElement>('button', { name: 'Assign' });
const say = (name: string) => dialog().getByRole('radio', { name });
const GONE = 'One of the two courses no longer exists. Choose another one.';
const COURSE_FIELD = { name: /^The course to finish first/ };

const show = () =>
  renderInTheme(
    <AssignedSection
      courseId={COURSE_ID}
      view={{ kind: 'assigned', rows: [ROW], more: false }}
      canAssign
    />,
  );

async function openOnCourses() {
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
  fireEvent.click(say('People who finish a course'));
  fireEvent.click(dialog().getByRole('button', COURSE_FIELD));
  return screen.findByRole('option', { name: /Sales basics/ });
}
const pickFirst = async () => fireEvent.click(await openOnCourses());
async function pickGroup() {
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
  fireEvent.click(dialog().getByRole('button', { name: /^Group or team/ }));
  fireEvent.click(await screen.findByRole('option', { name: /Field sales/ }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchCourses).mockResolvedValue(
    page(
      aCourse({ published: true }),
      aCourse({ id: FIRST, title: 'Sales basics', published: true }),
    ),
  );
  vi.mocked(fetchGroups).mockResolvedValue(page(aGroup()));
  vi.mocked(fetchUnits).mockResolvedValue(page());
  vi.mocked(dryRunRule).mockResolvedValue(counts(3, 1));
  vi.mocked(createRule).mockResolvedValue(answer({ ...aRule(), created: true }));
});
afterEach(cleanup);

describe('giving a course to whoever finishes another one', () => {
  it('waits for one assignment and focuses Done after a lost reply from the course page', async () => {
    await pickFirst();
    await dialog().findByText(/3 people have finished/);
    await expectAssignmentReview(vi.mocked(createRule), router.refresh);
  });

  it('counts who finished it first, then saves the rule and says so', async () => {
    await pickFirst();
    await dialog().findByText(/3 people have finished Sales basics. 2 of them get this course now/);
    expect(dryRunRule).toHaveBeenCalledWith(COURSE_ID, TARGET);
    expect(createRule).not.toHaveBeenCalled();
    fireEvent.click(save());
    await screen.findByText('Everyone who finishes Sales basics now gets this course.');
    expect(createRule).toHaveBeenCalledWith(COURSE_ID, { target: TARGET });
  });

  it('starts on a group or team, and forgets the choice when the other one is taken', async () => {
    await pickFirst();
    await dialog().findByText(/3 people have finished/);
    fireEvent.click(say('A group or team'));
    expect(dialog().queryByText(/have finished/)).toBeNull();
    expect(dialog().getByRole('button', { name: /^Group or team/ })).toBeTruthy();
    expect(save().disabled).toBe(true);
  });

  it.each([
    ['People who finish a course', pickFirst, /3 people have finished/, /Sales basics/],
    ['A group or team', pickGroup, /2 people will get/, /Field sales/],
  ])('keeps what is chosen when “%s” is pressed again', async (way, pick, count, picked) => {
    await pick();
    await dialog().findByText(count);
    fireEvent.click(say(way));
    expect(dialog().getByText(count)).toBeTruthy();
    expect(dialog().getByRole('button', { name: picked })).toBeTruthy();
    expect(save().disabled).toBe(false);
    expect(dryRunRule).toHaveBeenCalledTimes(1);
  });

  it('does not offer the course itself', async () => {
    await openOnCourses();
    expect(screen.getAllByRole('option')).toHaveLength(1);
  });

  it('goes on to the next page when the course itself was all there was on this one', async () => {
    const [own, first] = [aCourse(), aCourse({ id: FIRST, title: 'Sales basics' })];
    vi.mocked(fetchCourses)
      .mockResolvedValueOnce(answer({ items: [own], nextCursor: 'more' }))
      .mockResolvedValueOnce(page(first));
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    fireEvent.click(say('People who finish a course'));
    fireEvent.click(dialog().getByRole('button', COURSE_FIELD));
    await screen.findByText('No matches');
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByRole('option', { name: /Sales basics/ })).toBeTruthy();
    expect(fetchCourses).toHaveBeenLastCalledWith('cursor=more&limit=20');
  });

  it('names the circle while counting, and cannot be saved', async () => {
    const circle = ['Sales basics', 'Objections', 'Sales basics'];
    vi.mocked(dryRunRule).mockResolvedValue({ ok: false, kind: 'conflict', circle });
    await pickFirst();
    const text =
      'This would go in a circle: Sales basics, Objections, Sales basics. Choose another course.';
    expect((await dialog().findByText(text)).closest('[role="alert"]')).toBeTruthy();
    expect(dialog().queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(save().disabled).toBe(true);
  });

  it('names the circle when only saving finds it', async () => {
    const circle = ['Sales basics', 'Objections', 'Sales basics'];
    vi.mocked(createRule).mockResolvedValue({ ok: false, kind: 'conflict', circle });
    await pickFirst();
    await dialog().findByText(/3 people have finished/);
    fireEvent.click(save());
    const text = /^This would go in a circle: Sales basics, Objections, Sales basics\./;
    expect((await dialog().findByText(text)).closest('[role="alert"]')).toBeTruthy();
  });

  it('says that one of the two courses is gone when counting', async () => {
    vi.mocked(dryRunRule).mockResolvedValue({ ok: false, kind: 'not_found' });
    await pickFirst();
    await dialog().findByText(GONE);
    expect(save().disabled).toBe(true);
  });

  it('says that one of the two courses is gone when saving', async () => {
    vi.mocked(createRule).mockResolvedValue({ ok: false, kind: 'not_found' });
    await pickFirst();
    await dialog().findByText(/3 people have finished/);
    fireEvent.click(save());
    await dialog().findByText(GONE);
  });

  it('says where to change the date when the rule is there with another one', async () => {
    vi.mocked(createRule).mockResolvedValue({ ok: false, kind: 'conflict' });
    await pickFirst();
    await dialog().findByText(/3 people have finished/);
    fireEvent.click(save());
    await dialog().findByText(/or that course gives this one already with another due date/);
  });

  it('says before the press that it is given after that course already', async () => {
    const assigned = { due: { kind: 'none' } };
    const counts = { people: 3, alreadyEnrolled: 3, wouldEnrol: 0, assigned };
    vi.mocked(dryRunRule).mockResolvedValue(answer(counts));
    await pickFirst();
    await dialog().findByText('That course gives this one already, without a due date.');
    expect(dialog().getByText(/To set a due date, open the Details tab/)).toBeTruthy();
    fireEvent.click(dialog().getByRole('checkbox', { name: 'Set a due date' }));
    fireEvent.change(dialog().getByLabelText('Due date'), { target: { value: '2999-05-12' } });
    expect(save().disabled).toBe(true);
  });

  it('says so when it was given after that course already', async () => {
    vi.mocked(createRule).mockResolvedValue(answer({ ...aRule(), created: false }));
    await pickFirst();
    await dialog().findByText(/3 people have finished/);
    fireEvent.click(save());
    await screen.findByText(
      'Everyone who finishes Sales basics got this course already, so nothing changed.',
    );
  });
});

describe('the row of such a rule', () => {
  const choose = (item: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Sales basics' }));
    fireEvent.click(screen.getByRole('menuitem', { name: item }));
  };

  it('asks before it goes, and says who loses the course', async () => {
    vi.mocked(deleteRule).mockResolvedValue(answer(null));
    show();
    choose('Remove');
    const question = within(
      screen.getByRole('alertdialog', { name: 'Stop giving this course after Sales basics?' }),
    );
    expect(
      question.getByText(
        'People who got this course only from this rule lose it, and what they did is kept. People who finished it keep it.',
      ),
    ).toBeTruthy();
    fireEvent.click(question.getByRole('button', { name: 'Remove' }));
    await screen.findByText('Finishing Sales basics no longer gives this course.');
    await waitFor(() => expect(deleteRule).toHaveBeenCalledWith(COURSE_ID, RULE_ID, ROW.due));
  });

  it('names the people, not the other course, when the due date is changed', () => {
    show();
    choose('Change due date');
    expect(
      screen.getByRole('dialog', { name: 'Due date for people who finish Sales basics' }),
    ).toBeTruthy();
  });
});
