import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectAssignmentReview } from '../../../../../../test/assignment-review';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { aRule } from '../../../../../../test/enrolment-rules';
import { GROUP_ID } from '../../../../../../test/groups';
import { renderInTheme } from '../../../../../../test/render';
import { fetchCourses } from '../../../../../_api/courses';
import { createRule, dryRunRule } from '../../../../../_api/enrolment-rules';
import { GiveCourse } from '../GiveCourse';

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

const GROUP = { kind: 'group', id: GROUP_ID, name: 'Book club', memberCount: 3 } as const;
const TARGET = { kind: 'group', groupId: GROUP_ID };
const TITLE = aCourse().title;
const said = vi.fn();
const answer = (data: unknown) => ({ ok: true, data }) as never;
const counts = (people: number, alreadyEnrolled = 0) =>
  answer({ people, alreadyEnrolled, wouldEnrol: people - alreadyEnrolled });
const dialog = () => within(screen.getByRole('dialog', { name: 'Give a course to Book club' }));
const save = () => dialog().getByRole<HTMLButtonElement>('button', { name: 'Assign' });

async function openAndPick(option = new RegExp(TITLE)) {
  renderInTheme(<GiveCourse group={GROUP} onSaid={said} />);
  fireEvent.click(screen.getByRole('button', { name: 'Give a course' }));
  fireEvent.click(dialog().getByRole('button', { name: /^Course/ }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchCourses).mockResolvedValue(
    answer({ items: [aCourse({ published: true })], nextCursor: null }),
  );
  vi.mocked(dryRunRule).mockResolvedValue(counts(3, 1));
  vi.mocked(createRule).mockResolvedValue(answer({ ...aRule(), created: true }));
});
afterEach(cleanup);

describe('giving a group a course, down to the call the API gets', () => {
  it('waits for one assignment and focuses Done after a lost reply from the group page', async () => {
    await openAndPick();
    await dialog().findByText(/2 people will get/);
    await expectAssignmentReview(vi.mocked(createRule), router.refresh);
    expect(said).not.toHaveBeenCalled();
  });

  it('counts first, then makes the same rule the course page makes', async () => {
    await openAndPick();
    await dialog().findByText('2 people will get this course. 1 more has it already.');
    expect(dryRunRule).toHaveBeenCalledWith(COURSE_ID, TARGET);
    expect(createRule).not.toHaveBeenCalled();
    fireEvent.click(save());
    await waitFor(() => expect(said).toHaveBeenCalled());
    expect(createRule).toHaveBeenCalledWith(COURSE_ID, { target: TARGET });
    expect(said).toHaveBeenLastCalledWith(`Book club now has ${TITLE}.`);
    expect(router.refresh).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    ['2026-11-03T11:00:00.000Z', 'created Nov 3, 2026'],
    ['2026-11-02T11:00:00.000Z', 'ID 222202'],
  ])(
    'identifies a same-named course created at %s through confirmation',
    async (createdAt, hint) => {
      const id = '22222222-2222-4222-8222-222222222202';
      const items = [aCourse(), aCourse({ id, createdAt })];
      vi.mocked(fetchCourses).mockResolvedValue(answer({ items, nextCursor: null }));
      const label = `${TITLE} (${hint})`;
      await openAndPick(new RegExp(hint));
      await dialog().findByText(/2 people will get/);
      expect(dialog().getByRole('button', { name: /^Course/ }).textContent).toContain(label);
      expect(dryRunRule).toHaveBeenCalledWith(id, TARGET);
      fireEvent.click(save());
      await waitFor(() => expect(said).toHaveBeenCalledWith(`Book club now has ${label}.`));
      expect(createRule).toHaveBeenCalledWith(id, { target: TARGET });
    },
  );

  it('sends the due date that is set', async () => {
    await openAndPick();
    await dialog().findByText(/2 people will get/);
    fireEvent.click(dialog().getByRole('checkbox', { name: 'Set a due date' }));
    fireEvent.change(dialog().getByLabelText('Due date'), { target: { value: '2999-01-12' } });
    fireEvent.click(save());
    const due = { kind: 'fixed', at: '2999-01-12T23:59:59.000Z' };
    await waitFor(() =>
      expect(createRule).toHaveBeenCalledWith(COURSE_ID, { target: TARGET, due }),
    );
  });

  describe('and a due date for people who have it already', () => {
    const setDue = () =>
      fireEvent.click(dialog().getByRole('checkbox', { name: 'Set a due date' }));
    const fillDate = (value: string) =>
      fireEvent.change(dialog().getByLabelText('Due date'), { target: { value } });
    const also = () => dialog().queryByText(/^People who have it already get this due date too/);

    it('says that they get it too, only once a date is chosen', async () => {
      await openAndPick();
      await dialog().findByText(/2 people will get/);
      expect(also()).toBeNull();
      setDue();
      expect(also()).toBeNull();
      fillDate('2999-01-12');
      expect(also()?.closest('[role="status"]')).toBeTruthy();
      fillDate('2001-01-12');
      expect(also()).toBeNull();
      fillDate('2999-01-12');
      setDue();
      expect(also()).toBeNull();
    });

    it('says that their days start today', async () => {
      await openAndPick();
      await dialog().findByText(/2 people will get/);
      setDue();
      fireEvent.click(dialog().getByRole('button', { name: 'After some days' }));
      fireEvent.change(dialog().getByLabelText(/^Days after/), { target: { value: '14' } });
      expect(also()?.textContent).toContain('counted from today');
    });

    it('says nothing when nobody has it', async () => {
      vi.mocked(dryRunRule).mockResolvedValue(counts(3));
      await openAndPick();
      await dialog().findByText(/3 people will get/);
      setDue();
      fillDate('2999-01-12');
      expect(also()).toBeNull();
    });
  });

  describe('that the group has already', () => {
    const due = { kind: 'fixed', at: '2999-01-12T23:59:59.000Z' };
    const setDue = () =>
      fireEvent.click(dialog().getByRole('checkbox', { name: 'Set a due date' }));
    const fillDate = (value: string) =>
      fireEvent.change(dialog().getByLabelText('Due date'), { target: { value } });
    const OTHER = /^This group has this course already with another due date\./;
    beforeEach(() => {
      const counts = { people: 3, alreadyEnrolled: 3, wouldEnrol: 0, assigned: { due } };
      vi.mocked(dryRunRule).mockResolvedValue(answer(counts));
    });

    it('says so before the press, with the date and where to change it', async () => {
      await openAndPick();
      await dialog().findByText('This group has this course already, due 12 Jan 2999.');
      expect(
        dialog().getByText(/^Assigning it again changes nothing\. To change that/),
      ).toBeTruthy();
      expect(dialog().getByText(/open the course, go to Details, and choose/)).toBeTruthy();
      expect(dialog().queryByText(/people in it have this course/)).toBeNull();
      expect(save().disabled).toBe(false);
    });

    it('cannot be saved with another date, and says why instead of promising it', async () => {
      await openAndPick();
      await dialog().findByText(/due 12 Jan 2999/);
      setDue();
      fillDate('2999-05-12');
      expect(dialog().getByText(OTHER).closest('[role="status"]')).toBeTruthy();
      expect(dialog().queryByText(/get this due date too/)).toBeNull();
      expect(save().disabled).toBe(true);
      expect(createRule).not.toHaveBeenCalled();
    });

    it('can be saved again with the same date, which changes nothing', async () => {
      await openAndPick();
      await dialog().findByText(/due 12 Jan 2999/);
      setDue();
      fillDate('2999-05-12');
      fillDate('2999-01-12');
      expect(dialog().queryByText(OTHER)).toBeNull();
      expect(dialog().getByText('Assigning it again changes nothing.')).toBeTruthy();
      vi.mocked(createRule).mockResolvedValue(answer({ ...aRule(), created: false }));
      fireEvent.click(save());
      const text = `Book club had ${TITLE} already, so nothing changed.`;
      await waitFor(() => expect(said).toHaveBeenLastCalledWith(text));
      expect(createRule).toHaveBeenCalledWith(COURSE_ID, { target: TARGET, due });
    });
  });

  it('says so when the group had the course already', async () => {
    vi.mocked(createRule).mockResolvedValue(answer({ ...aRule(), created: false }));
    await openAndPick();
    await dialog().findByText(/2 people will get/);
    fireEvent.click(save());
    const text = `Book club had ${TITLE} already, so nothing changed.`;
    await waitFor(() => expect(said).toHaveBeenLastCalledWith(text));
  });

  it('tells how to change the date when the group has another one', async () => {
    vi.mocked(createRule).mockResolvedValue({ ok: false, kind: 'conflict' } as never);
    await openAndPick();
    await dialog().findByText(/2 people will get/);
    fireEvent.click(save());
    await dialog().findByText(/open the course, go to Details, and choose “Change due date”/);
    expect(said).not.toHaveBeenCalled();
  });

  it('can give a group with nobody in it a course, saying what that means', async () => {
    vi.mocked(dryRunRule).mockResolvedValue(counts(0));
    await openAndPick();
    await dialog().findByText('Nobody is in it yet. People get this course when they join.');
    expect(save().disabled).toBe(false);
  });

  it('marks a draft, which can be given as on the course page', async () => {
    vi.mocked(fetchCourses).mockResolvedValue(
      answer({ items: [aCourse({ published: false })], nextCursor: null }),
    );
    await openAndPick(/Draft/);
    await dialog().findByText(/2 people will get/);
    expect(save().disabled).toBe(false);
  });

  it('says when courses could not be searched', async () => {
    vi.mocked(fetchCourses).mockResolvedValue({ ok: false, kind: 'unreachable' } as never);
    renderInTheme(<GiveCourse group={GROUP} onSaid={said} />);
    fireEvent.click(screen.getByRole('button', { name: 'Give a course' }));
    fireEvent.click(dialog().getByRole('button', { name: /^Course/ }));
    await screen.findByText('Courses could not be searched just now. Try again.');
  });
});
