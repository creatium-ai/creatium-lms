import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { forgetOldPage, markOld } from '../../../../../_update/old-page';
import { UNSURE_MESSAGE } from '../../../../_ui/state-copy';
import { applyBulkDueAction, checkBulkDueAction } from '../../_actions/bulk-due-actions';
import { readCourseGroupsAction, saveCourseGroupAction } from '../../_groups/actions';
import { abilitiesOf } from '../../_course/abilities';
import { earlierText } from '../bulk-due-copy';
import { LearnersSection } from '../LearnersSection';
import { toRow } from '../model';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),

  useRouter: () => router,
  usePathname: () => '/admin/courses/c1',
}));
vi.mock('../../_actions/bulk-due-actions', () => ({
  applyBulkDueAction: vi.fn(),
  checkBulkDueAction: vi.fn(),
}));
vi.mock('../../_groups/actions', () => ({
  readCourseGroupsAction: vi.fn(),
  saveCourseGroupAction: vi.fn(),
}));

const course = { id: '11111111-1111-4111-8111-111111111101', title: 'First aid' };
const GROUP = '33333333-3333-4333-8333-333333333301';
const seen = '2990-02-01T23:59:59.000Z';
const due = { kind: 'fixed', at: '2990-06-01T23:59:59.000Z' };
const none = { kind: 'none' };
const id = (n: number) => `22222222-2222-4222-8222-22222222220${n}`;
const LEFT = {
  ...{ notEnrolled: 0, finished: 0, accessEnded: 0 },
  ...{ dueElsewhere: 0, alreadySo: 0, accessEndsBefore: 0 },
};

interface Shown {
  manage?: boolean;
  after?: string | null;
  next?: string | null;
}

function page({ manage = true, after = null, next = null }: Shown = {}) {
  const rows = ['Alex', 'Blair', 'Casey', 'Drew', 'Ellis'].map((displayName, i) =>
    toRow(
      aLearner({
        displayName,
        userId: id(i),
        enrolmentId: id(i),
        byHand: i !== 3,
        removedAt: i === 4 ? seen : null,
        ownDueAt: i === 1 ? seen : null,
        dueAt: i === 1 ? seen : null,
        endsAt: null,
      }),
    ),
  );
  const among = { kind: 'group', id: GROUP, name: 'Night shift' } as const;
  return (
    <LearnersSection
      course={course}
      base="/admin/courses/c1"
      abilities={abilitiesOf(manage ? ['enrolments.manage'] : [])}
      view={{ kind: 'learners', status: 'not_finished', among, rows, after, next }}
    />
  );
}

const check = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement;
const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => fireEvent.click(button(name));
/** The one of the dialog. The list under it has a "Next" too. */
const next = () =>
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Next' }));
const typed = () => screen.getByLabelText<HTMLInputElement>('Due date');
const look = vi.mocked(checkBulkDueAction);
const apply = vi.mocked(applyBulkDueAction);
const counts = (changes: number, left = {}, key = 'key', keepEarlier = 0) => ({
  kind: 'checked' as const,
  check: { changes, keepEarlier, left: { ...LEFT, ...left }, seen: key },
});
const done = (changed: number, keepEarlier = 0) => ({
  kind: 'done' as const,
  ...{ changed, keepEarlier, left: LEFT },
});

/** Alex chosen, and a date looked at by the server. */
async function toCounts(shown?: Shown) {
  renderInTheme(page(shown));
  fireEvent.click(check('Select Alex'));
  press('Change due date');
  fireEvent.change(typed(), { target: { value: '2990-06-01' } });
  next();
  await waitFor(() => expect(look).toHaveBeenCalled());
}

beforeEach(() => {
  vi.resetAllMocks();
  forgetOldPage();
  look.mockResolvedValue(counts(1));
  apply.mockResolvedValue(done(1));
});
afterEach(cleanup);

describe('changing the due date of the learners who are chosen', () => {
  it('says how many it changes and who keeps theirs, and only then saves', async () => {
    const user = userEvent.setup();
    look.mockResolvedValue(counts(2, { finished: 1, accessEnded: 3 }));
    apply.mockResolvedValue(done(2));
    renderInTheme(page());
    expect(check('Select Drew').disabled).toBe(false);
    expect(check('Select Ellis').disabled).toBe(true);
    check('Select all rows').focus();
    await user.keyboard(' ');
    expect(screen.getAllByText('4 selected')).toHaveLength(1);
    await user.click(button('Change due date'));
    fireEvent.change(typed(), { target: { value: '2990-06-01' } });
    await user.click(button('Next'));
    const who = { people: [id(0), id(1), id(2), id(3)] };
    expect(look).toHaveBeenCalledWith(course.id, { due, who });
    const words = await screen.findByText(/^2 people will have .*2990 as their due date\.$/);
    expect(document.activeElement).toBe(words);
    const kept = screen.getByRole('list', { name: 'These keep the date they have:' });
    expect(
      within(kept)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['1 completed the course', '3 no longer have access']);
    expect(apply).not.toHaveBeenCalled();
    await user.click(button('Change 2 due dates'));
    expect(apply).toHaveBeenCalledWith(course.id, { due, who, seen: 'key' });
    expect(await screen.findByText(/^The due date of 2 people is .*2990 now\.$/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(check('Select Alex').checked).toBe(false);
  });

  it('takes a date away, and asks for one before anything is sent', async () => {
    renderInTheme(page());
    fireEvent.click(check('Select Blair'));
    press('Change due date');
    next();
    expect(screen.getByText(/Choose a date from today/)).toBeTruthy();
    expect(look).not.toHaveBeenCalled();
    fireEvent.click(check('Set a due date'));
    next();
    expect(await screen.findByText('1 person will have no due date of their own.')).toBeTruthy();
    press('Remove 1 due date');
    await waitFor(() => expect(apply).toHaveBeenCalled());
    expect(apply.mock.calls[0]?.[1]).toMatchObject({ due: none, who: { people: [id(1)] } });
  });

  it('says before and after saving who keeps an earlier date from a group or team', async () => {
    look.mockResolvedValue(counts(40, {}, 'key', 3));
    apply.mockResolvedValue(done(40, 3));
    await toCounts();
    expect(
      await screen.findByText(/^40 people will have .* as their own due date\.$/),
    ).toBeTruthy();
    const kept = '3 of them keep an earlier date from a group, team or finished course.';
    const note = `${kept} The earliest date counts.`;
    expect(screen.getByText(note)).toBeTruthy();
    press('Change 40 due dates');
    const said = await screen.findByText(/^The own due date of 40 people is saved as .*2990\./);
    expect(said.textContent).toContain(note);
  });

  it('can only be closed when nobody’s date would change', async () => {
    look.mockResolvedValue(counts(0, { alreadySo: 1 }));
    await toCounts();
    expect(await screen.findByText('Nobody’s due date would change.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Change 0/ })).toBeNull();
    // The last one: the cross of the dialog has the same name.
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1) as HTMLElement);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(check('Select Alex').checked).toBe(true);
  });
});

describe('putting the chosen people in a group of the course', () => {
  const MORNING = { id: id(8), name: 'Morning class', people: 2 };
  const groups = (...all: (typeof MORNING)[]) =>
    vi
      .mocked(readCourseGroupsAction)
      .mockResolvedValue({ kind: 'ok', data: { groups: all, sets: [] } });

  it('also takes who has a due date from elsewhere, and says who was added', async () => {
    groups(MORNING);
    vi.mocked(saveCourseGroupAction).mockResolvedValue({ kind: 'ok', data: null });
    const user = userEvent.setup();
    renderInTheme(page());
    await user.click(check('Select Drew'));
    expect(screen.queryByRole('button', { name: 'Change due date' })).toBeNull();
    await user.click(check('Select Alex'));
    await user.click(button('Add to group'));
    await user.click(await screen.findByRole('button', { name: /^Group/ }));
    await user.click(await screen.findByRole('option', { name: /^Morning class/ }));
    await user.click(button('Add'));
    expect(await screen.findByText('2 people added to Morning class.')).toBeTruthy();
    const added = { add: [id(0), id(3)] };
    expect(saveCourseGroupAction).toHaveBeenCalledWith(course.id, MORNING.id, added);
    expect(check('Select Alex').checked).toBe(false);
  });

  it('makes the first group of a course, and says why it was refused', async () => {
    groups();
    vi.mocked(saveCourseGroupAction).mockResolvedValue({ kind: 'refused', why: 'people_gone' });
    const user = userEvent.setup();
    renderInTheme(page());
    await user.click(check('Select Alex'));
    await user.click(button('Add to group'));
    await user.type(await screen.findByLabelText('Name'), 'Evening class');
    await user.click(button('Add'));
    expect(await screen.findByText(/is not in this course any more/)).toBeTruthy();
    const made = { name: 'Evening class', add: [id(0)] };
    expect(saveCourseGroupAction).toHaveBeenCalledWith(course.id, null, made);
    await user.click(button('Cancel'));
    expect(check('Select Alex').checked).toBe(true);
  });
});

describe('the words for who keeps an earlier date', () => {
  const fixed = { kind: 'fixed', at: due.at } as const;
  it.each([
    [1, 1, fixed, /^They keep an earlier date from a group/],
    [5, 1, fixed, /^1 of them keeps an earlier date/],
    [5, 5, fixed, /^They keep an earlier date/],
    [
      5,
      2,
      { kind: 'none' } as const,
      /^2 of them keep a date from a group, team or finished course\.$/,
    ],
  ])('of %i people, %i', (count, keep, date, words) => {
    expect(earlierText(count, keep, date)).toMatch(words);
  });

  it('are left out when it is nobody', () => {
    expect(earlierText(5, 0, fixed)).toBeNull();
  });
});

describe('choosing everyone in the list', () => {
  it('sends the filter, and only where the list has more pages', async () => {
    renderInTheme(page({ next: 'more' }));
    fireEvent.click(check('Select Alex'));
    press('Choose everyone in this list');
    expect(screen.getByText('Everyone in this list')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add to group' })).toBeNull();
    press('Change due date');
    fireEvent.click(check('Set a due date'));
    next();
    const who = { status: 'not_finished', groupId: GROUP };
    await waitFor(() => expect(look).toHaveBeenCalledWith(course.id, { due: none, who }));
    cleanup();
    renderInTheme(page());
    fireEvent.click(check('Select Alex'));
    expect(screen.queryByRole('button', { name: 'Choose everyone in this list' })).toBeNull();
  });

  it('is over once other rows are chosen', () => {
    renderInTheme(page({ next: 'more' }));
    fireEvent.click(check('Select Alex'));
    press('Choose everyone in this list');
    fireEvent.click(check('Select Blair'));
    expect(screen.getByText('2 selected')).toBeTruthy();
  });

  it('is not there without permission, and is forgotten on another page', () => {
    const view = renderInTheme(page({ manage: false, next: 'more' }));
    expect(screen.queryByRole('checkbox', { hidden: true })).toBeNull();
    view.rerender(page({ next: 'more' }));
    fireEvent.click(check('Select Alex'));
    view.rerender(page({ after: 'more' }));
    expect(check('Select Alex').checked).toBe(false);
    expect(screen.queryByRole('button', { name: 'Change due date' })).toBeNull();
  });
});

describe('a change of due dates that is not saved', () => {
  it('counts again when the people changed after the look', async () => {
    look.mockResolvedValueOnce(counts(3)).mockResolvedValueOnce(counts(2, {}, 'newer'));
    apply.mockResolvedValueOnce({ kind: 'moved' });
    await toCounts();
    fireEvent.click(await screen.findByRole('button', { name: 'Change 3 due dates' }));
    expect(await screen.findByText(/^Something changed after you looked/)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Change 2 due dates' }));
    await waitFor(() => expect(apply).toHaveBeenCalledTimes(2));
    expect(apply.mock.calls[1]?.[1]).toMatchObject({ seen: 'newer' });
  });

  it('stays to be pressed once more when no answer came', async () => {
    await toCounts();
    apply.mockRejectedValueOnce(new Error('no answer'));
    fireEvent.click(await screen.findByRole('button', { name: 'Change 1 due date' }));
    expect(await screen.findByText(UNSURE_MESSAGE)).toBeTruthy();
    apply.mockResolvedValueOnce(done(0));
    press('Change 1 due date');
    expect(await screen.findByText(/^There was nothing left to change/)).toBeTruthy();
  });

  it('keeps the date that was typed when the page is from before an update', async () => {
    look.mockImplementation(() => {
      markOld();
      return Promise.reject(new UnrecognizedActionError('no such action'));
    });
    await toCounts();
    await waitFor(() => expect(button('Next').getAttribute('aria-busy')).not.toBe('true'));
    expect(typed().value).toBe('2990-06-01');
    press('Cancel');
    expect(check('Select Alex').checked).toBe(true);
  });
});
