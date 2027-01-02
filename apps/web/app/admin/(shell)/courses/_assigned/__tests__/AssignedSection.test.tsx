import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import {
  assignCourseAction,
  changeRuleDueAction,
  countAssignmentAction,
  findAudiencesAction,
  unassignCourseAction,
} from '../../_actions/actions';
import type { CountResult } from '../../_actions/assign';
import { AssignedSection, type AssignedSectionProps } from '../AssignedSection';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => router,
}));
vi.mock('../../_actions/actions', () => ({
  assignCourseAction: vi.fn(),
  changeRuleDueAction: vi.fn(),
  countAssignmentAction: vi.fn(),
  findAudiencesAction: vi.fn(),
  unassignCourseAction: vi.fn(),
}));

const CLUB = { kind: 'group', id: 'g1', name: 'Book club', memberCount: 3 } as const;
const SALES = { kind: 'unit', id: 'u1', name: 'Sales', unitKind: 'division', path: '' } as const;
const NO_DUE = { kind: 'none' } as const;
const row = (n: number) => ({ id: `r${n}`, name: `Group ${n}`, caption: 'Group', due: NO_DUE });
const counted = (people: number, alreadyEnrolled = 0): CountResult => ({
  kind: 'counted',
  people,
  alreadyEnrolled,
  wouldEnrol: people - alreadyEnrolled,
});
const OPEN = 'Assign';
const HEADING = 'Assign this course';

const show = (changes: Partial<AssignedSectionProps> = {}) =>
  renderInTheme(
    <AssignedSection
      courseId="c1"
      view={{ kind: 'assigned', rows: [row(1)], more: false }}
      canAssign
      {...changes}
    />,
  );
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const choose = (item: string) => {
  click('Actions for Group 1');
  fireEvent.click(screen.getByRole('menuitem', { name: item }));
};
const dialog = () => within(screen.getByRole('dialog', { name: HEADING }));
const save = () => dialog().getByRole<HTMLButtonElement>('button', { name: 'Assign' });

async function pick(name: RegExp) {
  fireEvent.click(dialog().getByRole('button', { name: /Group or team/ }));
  fireEvent.click(await screen.findByRole('option', { name }));
}
async function openAndPick(name: RegExp) {
  show();
  click(OPEN);
  await pick(name);
}

beforeEach(() => {
  router.refresh.mockReset();
  vi.mocked(assignCourseAction).mockReset().mockResolvedValue({ kind: 'assigned', created: true });
  vi.mocked(countAssignmentAction).mockReset().mockResolvedValue(counted(3, 1));
  vi.mocked(findAudiencesAction).mockReset();
  vi.mocked(findAudiencesAction).mockResolvedValue({
    kind: 'found',
    groups: { items: [CLUB], next: null },
    units: { items: [SALES], next: null },
  });
  vi.mocked(unassignCourseAction).mockReset().mockResolvedValue({ kind: 'done' });
});
afterEach(cleanup);

describe('the groups and teams of a course', () => {
  it('says so when there are none', () => {
    show({ view: { kind: 'assigned', rows: [], more: false } });
    expect(screen.getByText('No group or team has this course yet.')).toBeTruthy();
  });

  it('focuses the first new team action menu when Show all disappears', async () => {
    const user = userEvent.setup();
    const rows = Array.from({ length: 7 }, (_, i) => ({
      ...row(i + 1),
      name: `Team ${i + 1}`,
      caption: 'Team',
    }));
    show({ view: { kind: 'assigned', rows, more: false } });
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    screen.getByRole('button', { name: 'Show all 7' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getAllByRole('listitem')).toHaveLength(7);
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Actions for Team 6' }));
  });

  it('offers no assigning to someone who cannot search for groups', () => {
    show({ canAssign: false });
    expect(screen.queryByRole('button', { name: OPEN })).toBeNull();
    expect(screen.getByRole('button', { name: 'Actions for Group 1' })).toBeTruthy();
  });

  it('says why they cannot be shown, with a way to ask again', () => {
    show({ view: { kind: 'problem', problem: { kind: 'forbidden' } } });
    expect(screen.getByText(/You can no longer see which groups and teams/)).toBeTruthy();
    click('Reload');
    expect(router.refresh).toHaveBeenCalled();
  });
});

describe('assigning to a group or team', () => {
  it('says how many people get it before it saves, then says it is done', async () => {
    await openAndPick(/Book club/);
    await screen.findByText('2 people will get this course. 1 more has it already.');
    expect(assignCourseAction).not.toHaveBeenCalled();
    expect(dialog().queryByRole('checkbox', { name: /teams below/ })).toBeNull();
    fireEvent.click(save());
    await screen.findByText('Book club now has this course.');
    expect(assignCourseAction).toHaveBeenCalledWith('c1', { kind: 'group', groupId: 'g1' }, NO_DUE);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(router.refresh).toHaveBeenCalled();
  });

  it('counts a team again without the teams below it, and saves that choice', async () => {
    await openAndPick(/Sales/);
    await screen.findByText(/2 people will get/);
    vi.mocked(countAssignmentAction).mockResolvedValue(counted(0));
    fireEvent.click(dialog().getByRole('checkbox', { name: 'Include the teams below it' }));
    await screen.findByText(/Nobody is in it yet/);
    fireEvent.click(save());
    const alone = { kind: 'unit', orgUnitId: 'u1', includeDescendants: false };
    await waitFor(() => expect(assignCourseAction).toHaveBeenCalledWith('c1', alone, NO_DUE));
    expect(countAssignmentAction).toHaveBeenLastCalledWith('c1', alone);
  });

  it('cannot be saved while counting, and never shows the count of an earlier choice', async () => {
    const answers: ((result: CountResult) => void)[] = [];
    vi.mocked(countAssignmentAction).mockImplementation(
      () => new Promise((resolve) => answers.push(resolve)),
    );
    await openAndPick(/Sales/);
    expect(dialog().getByText('Counting people')).toBeTruthy();
    expect(save().disabled).toBe(true);
    fireEvent.click(dialog().getByRole('checkbox', { name: /teams below/ }));
    await act(async () => answers[1]?.(counted(7)));
    await act(async () => answers[0]?.(counted(99)));
    expect(screen.getByText('7 people will get this course.')).toBeTruthy();
    expect(save().disabled).toBe(false);
  });

  it('says when people could not be counted, and counts again when asked', async () => {
    vi.mocked(countAssignmentAction).mockRejectedValueOnce(new Error('network'));
    await openAndPick(/Book club/);
    await screen.findByText(/people could not be counted/);
    expect(save().disabled).toBe(true);
    fireEvent.click(dialog().getByRole('button', { name: 'Try again' }));
    await screen.findByText(/2 people will get/);
  });

  it.each([false, true])(
    'requires a new choice after an uncertain assignment (dated: %s)',
    async (dated) => {
      vi.mocked(assignCourseAction).mockResolvedValueOnce({ kind: 'unreachable' });
      await openAndPick(/Book club/);
      await screen.findByText(/2 people will get/);
      if (dated) {
        fireEvent.click(dialog().getByRole('checkbox', { name: 'Set a due date' }));
        fireEvent.change(dialog().getByLabelText('Due date'), { target: { value: '2999-01-12' } });
      }
      fireEvent.click(save());
      await screen.findByText(/check the current assignments/i);
      expect(dialog().queryByRole('button', { name: 'Assign' })).toBeNull();
      expect(assignCourseAction).toHaveBeenCalledOnce();
      expect(router.refresh).not.toHaveBeenCalled();

      const done = dialog().getByRole('button', { name: 'Done' });
      await waitFor(() => expect(document.activeElement).toBe(done));
      fireEvent.click(done);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      fireEvent.click(await screen.findByRole('button', { name: OPEN }));
      expect(save().disabled).toBe(true);
      await pick(/Book club/);
      await screen.findByText(/2 people will get/);
      fireEvent.click(save());
      await screen.findByText('Book club now has this course.');
      expect(assignCourseAction).toHaveBeenCalledTimes(2);
    },
  );

  it('lets the author retry a known authentication refusal without losing the choice', async () => {
    vi.mocked(assignCourseAction)
      .mockResolvedValueOnce({ kind: 'auth_unavailable' })
      .mockResolvedValueOnce({ kind: 'assigned', created: false });
    await openAndPick(/Book club/);
    await screen.findByText(/2 people will get/);
    fireEvent.click(save());
    await screen.findByText(/could not verify your sign-in/i);
    expect(save().disabled).toBe(false);
    fireEvent.click(save());
    await screen.findByText('Book club had this course already, so nothing changed.');
    expect(assignCourseAction).toHaveBeenCalledTimes(2);
  });

  it('keeps the unsent choice when an older page action is refused', async () => {
    vi.mocked(assignCourseAction).mockRejectedValueOnce(new UnrecognizedActionError('old action'));
    await openAndPick(/Book club/);
    await screen.findByText(/2 people will get/);
    fireEvent.click(dialog().getByRole('checkbox', { name: 'Set a due date' }));
    fireEvent.change(dialog().getByLabelText('Due date'), { target: { value: '2999-01-12' } });
    fireEvent.click(save());
    await waitFor(() => expect(save().disabled).toBe(false));
    expect(dialog().getByLabelText<HTMLInputElement>('Due date').value).toBe('2999-01-12');
    expect(dialog().queryByText(/check the current assignments/i)).toBeNull();
    expect(assignCourseAction).toHaveBeenCalledOnce();
    fireEvent.click(dialog().getByRole('button', { name: 'Cancel' }));
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('reads the page again on leaving when a save got no answer, and not otherwise', async () => {
    await openAndPick(/Book club/);
    await screen.findByText(/2 people will get/);
    fireEvent.click(dialog().getByRole('button', { name: 'Cancel' }));
    expect(router.refresh).not.toHaveBeenCalled();
    vi.mocked(assignCourseAction).mockRejectedValueOnce(new Error('network'));
    click(OPEN);
    await pick(/Book club/);
    await screen.findByText(/2 people will get/);
    fireEvent.click(save());
    await screen.findByText(/check the current assignments/i);
    expect(dialog().queryByRole('button', { name: 'Assign' })).toBeNull();
    fireEvent.click(dialog().getByRole('button', { name: 'Done' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['gone', /no longer exists/],
    ['forbidden', /You can no longer do this/],
    ['conflict', /Another change was being made/],
  ] as const)('says why it was not saved: %s', async (kind, text) => {
    vi.mocked(assignCourseAction).mockResolvedValue({ kind });
    await openAndPick(/Book club/);
    await screen.findByText(/2 people will get/);
    fireEvent.click(save());
    expect((await screen.findByText(text)).closest('[role="alert"]')).toBeTruthy();
  });
});

describe('the due date of a group or team', () => {
  it('is asked for only when wanted, and is not saved while it is wrong', async () => {
    await openAndPick(/Book club/);
    await screen.findByText(/2 people will get/);
    expect(dialog().queryByLabelText('Due date')).toBeNull();
    fireEvent.click(dialog().getByRole('checkbox', { name: 'Set a due date' }));
    fireEvent.click(save());
    expect(dialog().getByText(/Choose a date from today on/)).toBeTruthy();
    expect(assignCourseAction).not.toHaveBeenCalled();
    fireEvent.change(dialog().getByLabelText('Due date'), { target: { value: '2999-01-12' } });
    fireEvent.click(save());
    await screen.findByText('Book club now has this course.');
    expect(assignCourseAction).toHaveBeenCalledWith('c1', expect.anything(), {
      kind: 'fixed',
      at: '2999-01-12T23:59:59.000Z',
    });
  });

  it('can be changed to a number of days from its row', async () => {
    vi.mocked(changeRuleDueAction).mockResolvedValue({ kind: 'done' });
    show();
    choose('Change due date');
    const change = within(screen.getByRole('dialog', { name: 'Due date for Group 1' }));
    fireEvent.click(change.getByRole('checkbox', { name: 'Set a due date' }));
    fireEvent.click(change.getByRole('button', { name: 'After some days' }));
    const days = change.getByLabelText('Days after each person gets it');
    fireEvent.change(days, { target: { value: '14' } });
    fireEvent.click(change.getByRole('button', { name: 'Save' }));
    await screen.findByText('The due date for Group 1 is saved.');
    const days14 = { kind: 'relative', days: 14 };
    expect(changeRuleDueAction).toHaveBeenCalledWith('c1', 'r1', days14, NO_DUE);
    expect(router.refresh).toHaveBeenCalled();
  });

  it('says why it was not saved, and stays open', async () => {
    vi.mocked(changeRuleDueAction).mockResolvedValue({ kind: 'past' });
    show();
    choose('Change due date');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(/Choose a date from today on/);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('taking the course from a group or team', () => {
  const confirm = () =>
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
    );

  it('asks first, and says who loses it and what is kept', async () => {
    show();
    choose('Remove');
    expect(screen.getByText(/only through Group 1 can no longer open it/).textContent).toContain(
      'People who finished it keep it.',
    );
    expect(unassignCourseAction).not.toHaveBeenCalled();
    confirm();
    await screen.findByText('Group 1 no longer has this course.');
    expect(unassignCourseAction).toHaveBeenCalledWith('c1', 'r1', NO_DUE);
    expect(router.refresh).toHaveBeenCalled();
  });

  it('keeps the assignment and refreshes after a due-date conflict', async () => {
    const due = { kind: 'relative', days: 14 } as const;
    vi.mocked(unassignCourseAction).mockResolvedValue({ kind: 'due_moved' });
    show({ view: { kind: 'assigned', rows: [{ ...row(1), due }], more: false } });
    choose('Remove');
    confirm();
    await screen.findByText('The due date changed. Review the assignment before removing it.');
    expect(unassignCourseAction).toHaveBeenCalledWith('c1', 'r1', due);
    expect(screen.getByRole('button', { name: 'Actions for Group 1' })).toBeTruthy();
    expect(screen.queryByText(/no longer has this course/)).toBeNull();
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it('claims nothing when it was refused', async () => {
    vi.mocked(unassignCourseAction).mockResolvedValue({ kind: 'conflict' });
    show();
    choose('Remove');
    confirm();
    await screen.findByText(/Another change was being made/);
    expect(screen.queryByText(/no longer has this course/)).toBeNull();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
