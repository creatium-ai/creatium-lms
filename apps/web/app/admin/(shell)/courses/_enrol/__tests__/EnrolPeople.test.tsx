import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectAssignmentReview } from '../../../../../../test/assignment-review';
import { renderInTheme } from '../../../../../../test/render';
import {
  assignCourseAction,
  countAssignmentAction,
  enrolRoundAction,
  findCoursesAction,
  searchPeopleAction,
} from '../../_actions/actions';
import { EnrolPeople } from '../EnrolPeople';

const said = vi.fn();
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => router,
}));
vi.mock('../../_actions/actions', () => ({
  assignCourseAction: vi.fn(),
  countAssignmentAction: vi.fn(),
  enrolRoundAction: vi.fn(),
  findCoursesAction: vi.fn(),
  searchPeopleAction: vi.fn(),
}));

const person = (id: string, name: string, canEnrol = true) => ({
  id,
  name,
  email: `${id}@example.org`,
  canEnrol,
});
const FIRST = [
  person('p1', 'Grace Mbeki'),
  person('p2', 'Tomas Lind'),
  person('p3', 'Old Hand', false),
];

async function open() {
  renderInTheme(<EnrolPeople course={{ id: 'c1', title: 'Price talk' }} onSaid={said} />);
  fireEvent.click(screen.getByRole('button', { name: 'Enroll people' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Enroll people in Price talk' }));
  await dialog.findByRole('checkbox', { name: /Grace Mbeki/ });
  return dialog;
}

beforeEach(() => {
  router.refresh.mockReset();
  vi.mocked(searchPeopleAction)
    .mockReset()
    .mockResolvedValue({ kind: 'people', people: FIRST, next: null });
  vi.mocked(enrolRoundAction).mockReset();
});
afterEach(cleanup);

it('tries the same search from the beginning after a rejected cursor', async () => {
  const dialog = await open();
  vi.mocked(searchPeopleAction)
    .mockResolvedValueOnce({ kind: 'people', people: [person('p4', 'Alex Lee')], next: 'old' })
    .mockResolvedValueOnce({ kind: 'failed', requestId: null, restart: true });
  fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'lee' } });
  fireEvent.click(await dialog.findByRole('button', { name: 'Show more people' }));
  fireEvent.click(await dialog.findByRole('button', { name: 'Try again' }));
  await dialog.findByRole('checkbox', { name: /Grace Mbeki/ });
  expect(searchPeopleAction).toHaveBeenNthCalledWith(3, { q: 'lee', after: 'old' });
  expect(searchPeopleAction).toHaveBeenLastCalledWith({ q: 'lee' });
});

it('says the email of someone without a name once', async () => {
  const nameless = { ...person('p5', 'p5@example.org'), email: 'p5@example.org' };
  const away = { ...person('p6', 'p6@example.org', false), email: 'p6@example.org' };
  vi.mocked(searchPeopleAction).mockResolvedValue({
    kind: 'people',
    people: [...FIRST, nameless, away],
    next: null,
  });
  const dialog = await open();
  expect(dialog.getAllByText(/p5@example\.org/)).toHaveLength(1);
  expect(dialog.getAllByText(/p6@example\.org/)).toHaveLength(1);
  expect(dialog.getByText('Deactivated, so cannot be enrolled')).toBeTruthy();
  expect(dialog.getByText('p1@example.org')).toBeTruthy();
});

describe('a dialog that opened with the page', () => {
  const button = () => screen.getByRole('button', { name: 'Enroll people' });
  const openWithPage = () =>
    renderInTheme(
      <EnrolPeople course={{ id: 'c1', title: 'Price talk' }} startOpen onSaid={said} />,
    );

  it.each(['Escape', 'Cancel'])('gives the focus to its button after %s', async (way) => {
    openWithPage();
    const dialog = screen.getByRole('dialog', { name: 'Enroll people in Price talk' });
    if (way === 'Escape') {
      fireEvent.keyDown(document.activeElement ?? dialog, { key: 'Escape' });
    } else {
      fireEvent.click(within(dialog).getByRole('button', { name: way }));
    }
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(button());
  });

  it('gives it there from the dialog of groups too', async () => {
    openWithPage();
    fireEvent.click(screen.getByRole('button', { name: 'Assign to a group or team' }));
    const groups = await screen.findByRole('dialog', { name: 'Assign this course' });
    fireEvent.click(within(groups).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(button());
  });
});

describe('enrolling people', () => {
  it.each([
    { from: 'the course link', startOpen: true },
    { from: 'the button', startOpen: false },
  ])('returns focus after successful enrollment from $from', async ({ startOpen }) => {
    vi.mocked(enrolRoundAction).mockImplementation((_, ids) =>
      Promise.resolve(ids.map((userId) => ({ userId, outcome: 'enrolled' as const }))),
    );
    renderInTheme(
      <EnrolPeople
        course={{ id: 'c1', title: 'Price talk' }}
        startOpen={startOpen}
        onSaid={said}
      />,
    );
    const button = screen.getByRole('button', { name: 'Enroll people' });
    if (!startOpen) {
      button.focus();
      fireEvent.click(button);
    }
    const dialog = within(screen.getByRole('dialog', { name: 'Enroll people in Price talk' }));
    await dialog.findByRole('checkbox', { name: /Grace Mbeki/ });
    fireEvent.click(dialog.getByRole('button', { name: 'Choose everyone shown' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Enroll 2 people' }));
    await dialog.findByText('2 people enrolled.');
    const done = dialog.getByRole('button', { name: 'Done' });
    done.focus();
    expect(document.activeElement).toBe(done);
    fireEvent.click(done);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(button);
  });

  it('enrols everyone shown at once, but not a deactivated person', async () => {
    vi.mocked(enrolRoundAction).mockImplementation((_, ids) =>
      Promise.resolve(ids.map((userId) => ({ userId, outcome: 'enrolled' as const }))),
    );
    const dialog = await open();
    expect(dialog.getByRole<HTMLInputElement>('checkbox', { name: /Old Hand/ }).disabled).toBe(
      true,
    );
    fireEvent.click(dialog.getByRole('button', { name: 'Choose everyone shown' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Enroll 2 people' }));
    await waitFor(() => expect(dialog.getByText('2 people enrolled.')).toBeTruthy());
    expect(enrolRoundAction).toHaveBeenCalledWith('c1', ['p1', 'p2'], undefined);
    expect(router.refresh).toHaveBeenCalled();
  });

  it('gives everyone chosen the due date that is set', async () => {
    vi.mocked(enrolRoundAction).mockResolvedValue([]);
    const dialog = await open();
    fireEvent.click(dialog.getByRole('button', { name: 'Choose everyone shown' }));
    fireEvent.click(dialog.getByRole('checkbox', { name: 'Set a due date' }));
    expect(dialog.queryByRole('button', { name: 'After some days' })).toBeNull();
    fireEvent.click(dialog.getByRole('button', { name: 'Enroll 2 people' }));
    expect(dialog.getByText(/Choose a date from today on/)).toBeTruthy();
    expect(enrolRoundAction).not.toHaveBeenCalled();
    fireEvent.change(dialog.getByLabelText('Due date'), { target: { value: '2999-01-12' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Enroll 2 people' }));
    const due = { kind: 'fixed', at: '2999-01-12T23:59:59.000Z' };
    await waitFor(() => expect(enrolRoundAction).toHaveBeenCalledWith('c1', ['p1', 'p2'], due));
  });

  it('keeps the two buttons together, apart from the count', async () => {
    const dialog = await open();
    const together = dialog.getByRole('button', { name: 'Choose everyone shown' }).parentElement;
    expect(together?.contains(dialog.getByRole('button', { name: 'Clear choices' }))).toBe(true);
    expect(together?.contains(dialog.getByText('Nobody chosen yet'))).toBe(false);
  });

  it('names who was not enrolled and why, and sends only the ones worth trying again', async () => {
    vi.mocked(enrolRoundAction).mockResolvedValueOnce([
      { userId: 'p1', outcome: 'unreachable' },
      { userId: 'p2', outcome: 'gone' },
    ]);
    const dialog = await open();
    fireEvent.click(dialog.getByRole('button', { name: 'Choose everyone shown' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Enroll 2 people' }));
    await dialog.findByText('0 of 2 people enrolled. 2 not enrolled.');
    expect(dialog.getByText('Tomas Lind: the person or the course no longer exists.')).toBeTruthy();
    vi.mocked(enrolRoundAction).mockResolvedValueOnce([{ userId: 'p1', outcome: 'enrolled' }]);
    fireEvent.click(dialog.getByRole('button', { name: 'Try again' }));
    await dialog.findByText('1 of 2 people enrolled. 1 not enrolled.');
    expect(enrolRoundAction).toHaveBeenLastCalledWith('c1', ['p1'], undefined);
  });

  it('does not resend an uncertain dated enrollment when another person can be retried', async () => {
    vi.mocked(enrolRoundAction).mockImplementationOnce(async () => {
      return [{ userId: 'p2', outcome: 'deactivated' }];
    });
    const dialog = await open();
    fireEvent.click(dialog.getByRole('button', { name: 'Choose everyone shown' }));
    fireEvent.click(dialog.getByRole('checkbox', { name: 'Set a due date' }));
    fireEvent.change(dialog.getByLabelText('Due date'), { target: { value: '2999-01-12' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Enroll 2 people' }));
    const retry = await dialog.findByRole('button', { name: 'Try again' });
    expect(dialog.getByText(/Grace Mbeki:.*Check the learners list/i)).toBeTruthy();
    expect(dialog.getByText(/1 not confirmed/)).toBeTruthy();
    vi.mocked(enrolRoundAction).mockResolvedValueOnce([{ userId: 'p2', outcome: 'enrolled' }]);
    fireEvent.click(retry);
    await dialog.findByText(/1 enrolled\. 1 not confirmed/);
    expect(enrolRoundAction).toHaveBeenCalledTimes(2);
    expect(enrolRoundAction).toHaveBeenLastCalledWith('c1', ['p2'], {
      kind: 'fixed',
      at: '2999-01-12T23:59:59.000Z',
    });
  });

  it.each([true, false])('asks for review after a lost reply (dated: %s)', async (dated) => {
    vi.mocked(enrolRoundAction).mockRejectedValueOnce(new Error('Connection lost'));
    const dialog = await open();
    fireEvent.click(dialog.getByRole('checkbox', { name: /Grace Mbeki/ }));
    if (dated) {
      fireEvent.click(dialog.getByRole('checkbox', { name: 'Set a due date' }));
      fireEvent.change(dialog.getByLabelText('Due date'), { target: { value: '2999-01-12' } });
    }
    fireEvent.click(dialog.getByRole('button', { name: 'Enroll 1 person' }));
    await dialog.findByText(/Grace Mbeki:.*Check the learners list/i);
    expect(dialog.getByText('Enrollment not confirmed.')).toBeTruthy();
    expect(dialog.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(enrolRoundAction).toHaveBeenCalledOnce();
  });

  it('never chooses people of an earlier search after a search failed', async () => {
    vi.mocked(searchPeopleAction).mockResolvedValueOnce({
      kind: 'people',
      people: FIRST,
      next: 'old',
    });
    const dialog = await open();
    vi.mocked(searchPeopleAction).mockResolvedValueOnce({ kind: 'unreachable' });
    fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'sales' } });
    await dialog.findByText(/could not be reached, so nobody is shown/);
    fireEvent.click(dialog.getByRole('button', { name: 'Choose everyone shown' }));
    expect(dialog.queryByRole('button', { name: 'Enroll 2 people' })).toBeNull();
    const retry = dialog.getByRole('button', { name: 'Try again' });
    retry.focus();
    fireEvent.click(retry, { detail: 1 });
    await dialog.findByRole('checkbox', { name: /Grace Mbeki/ });
    expect(document.activeElement).not.toBe(dialog.getByRole('searchbox'));
    expect(searchPeopleAction).toHaveBeenLastCalledWith({ q: 'sales' });
  });

  it.each(['people', 'empty', 'offline', 'moved on'])(
    'keeps keyboard focus when retrying the first page: %s',
    async (outcome) => {
      const pending = Promise.withResolvers<Awaited<ReturnType<typeof searchPeopleAction>>>();
      vi.mocked(searchPeopleAction)
        .mockResolvedValueOnce({ kind: 'unreachable' })
        .mockReturnValueOnce(pending.promise);
      renderInTheme(
        <EnrolPeople course={{ id: 'c1', title: 'Price talk' }} startOpen onSaid={said} />,
      );
      const retry = await screen.findByRole('button', { name: 'Try again' });
      retry.focus();
      fireEvent.click(retry, { detail: 0 });
      const search = screen.getByRole('searchbox');
      expect(document.activeElement).toBe(search);
      const target =
        outcome === 'moved on' ? screen.getByRole('button', { name: 'Cancel' }) : search;
      if (outcome === 'moved on') {
        target.focus();
      }
      await act(() =>
        pending.resolve(
          outcome === 'offline'
            ? { kind: 'unreachable' }
            : { kind: 'people', people: outcome === 'empty' ? [] : FIRST, next: null },
        ),
      );
      expect(document.activeElement).toBe(target);
      expect(searchPeopleAction).toHaveBeenCalledTimes(2);
    },
  );

  it.each(['everyone', 'one person'])('does not add %s from a superseded search', async (who) => {
    const dialog = await open();
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof searchPeopleAction>>>();
    vi.mocked(searchPeopleAction).mockReturnValueOnce(pending.promise);
    vi.mocked(enrolRoundAction).mockResolvedValueOnce([{ userId: 'p9', outcome: 'enrolled' }]);
    fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'zoe' } });
    expect(searchPeopleAction).toHaveBeenCalledOnce();
    if (who === 'everyone') {
      fireEvent.click(dialog.getByRole('button', { name: 'Choose everyone shown' }));
    }
    await waitFor(() => expect(searchPeopleAction).toHaveBeenLastCalledWith({ q: 'zoe' }));
    if (who === 'one person') {
      expect(dialog.queryByRole('checkbox', { name: /Grace Mbeki/ })).toBeNull();
    }
    pending.resolve({ kind: 'people', people: [person('p9', 'Zoe Park')], next: null });
    fireEvent.click(await dialog.findByRole('checkbox', { name: /Zoe Park/ }));
    fireEvent.click(dialog.getByRole('button', { name: /^Enroll \d/ }));
    await waitFor(() => expect(enrolRoundAction).toHaveBeenCalledWith('c1', ['p9'], undefined));
  });

  it('drops the old cursor and ignores a late reply after clearing search', async () => {
    vi.mocked(searchPeopleAction).mockResolvedValueOnce({
      kind: 'people',
      people: FIRST,
      next: 'more',
    });
    const dialog = await open();
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof searchPeopleAction>>>();
    vi.mocked(searchPeopleAction).mockReturnValueOnce(pending.promise);
    fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'zoe' } });
    expect(dialog.queryByRole('button', { name: 'Show more people' })).toBeNull();
    await waitFor(() => expect(searchPeopleAction).toHaveBeenLastCalledWith({ q: 'zoe' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Clear search' }));
    await dialog.findByRole('checkbox', { name: /Grace Mbeki/ });
    expect(searchPeopleAction).toHaveBeenLastCalledWith({});
    fireEvent.click(dialog.getByRole('checkbox', { name: /Grace Mbeki/ }));
    await act(async () =>
      pending.resolve({ kind: 'people', people: [person('p1', 'Zoe Park', false)], next: null }),
    );
    expect(dialog.queryByRole('checkbox', { name: /Zoe Park/ })).toBeNull();
    expect(dialog.getByRole<HTMLInputElement>('checkbox', { name: /Grace Mbeki/ }).checked).toBe(
      true,
    );
  });

  it('keeps both pages and their choices when the third page fails and is retried', async () => {
    const dialog = await open();
    vi.mocked(searchPeopleAction)
      .mockResolvedValueOnce({ kind: 'people', people: [person('a', 'Alex Lee')], next: 'two' })
      .mockResolvedValueOnce({ kind: 'people', people: [person('b', 'Bo Lee')], next: 'three' })
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce({
        kind: 'people',
        people: [person('b', 'Bo Lee'), person('c', 'Cam Lee')],
        next: null,
      });
    fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'lee' } });
    fireEvent.click(await dialog.findByRole('checkbox', { name: /Alex Lee/ }));
    const more = dialog.getByRole('button', { name: 'Show more people' });
    fireEvent.click(more);
    fireEvent.click(await dialog.findByRole('checkbox', { name: /Bo Lee/ }));
    more.scrollIntoView = vi.fn();
    more.focus();
    fireEvent.click(more);

    const retry = await dialog.findByRole('button', { name: 'Try again' });
    const chosen = (name: RegExp) => dialog.getByRole('checkbox', { name, checked: true });
    expect(chosen(/Alex Lee/)).toBeTruthy();
    expect(chosen(/Bo Lee/)).toBeTruthy();
    expect(dialog.getByRole('alert').textContent).toContain('more people');
    expect(dialog.queryByRole('button', { name: 'Show more people' })).toBeNull();
    expect(document.activeElement).toBe(retry);
    await waitFor(() => expect(more.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' }));
    fireEvent.click(retry);

    await dialog.findByRole('checkbox', { name: /Cam Lee/ });
    expect(searchPeopleAction).toHaveBeenLastCalledWith({ q: 'lee', after: 'three' });
    expect(dialog.getAllByRole('listitem')).toHaveLength(3);
    expect(chosen(/Alex Lee/)).toBeTruthy();
    expect(chosen(/Bo Lee/)).toBeTruthy();
    expect(dialog.queryByRole('alert')).toBeNull();
  });

  it('hides earlier pages when access to people is lost', async () => {
    vi.mocked(searchPeopleAction)
      .mockResolvedValueOnce({ kind: 'people', people: FIRST, next: 'two' })
      .mockResolvedValueOnce({ kind: 'forbidden' });
    const dialog = await open();
    fireEvent.click(dialog.getByRole('button', { name: 'Show more people' }));
    await dialog.findByText(/You can no longer see people/);
    expect(dialog.queryByRole('checkbox', { name: /Grace Mbeki/ })).toBeNull();
    expect(dialog.queryByRole('button', { name: 'Show more people' })).toBeNull();
  });

  it('shows a person once who comes again after they were renamed between two pages', async () => {
    vi.mocked(searchPeopleAction)
      .mockResolvedValueOnce({ kind: 'people', people: FIRST, next: 'p2' })
      .mockResolvedValueOnce({
        kind: 'people',
        people: [person('p9', 'Zoe Park'), person('p1', 'Grace Zulu')],
        next: null,
      });
    const dialog = await open();
    fireEvent.click(dialog.getByRole('button', { name: 'Show more people' }));
    await dialog.findByRole('checkbox', { name: /Zoe Park/ });
    expect(dialog.getAllByRole('checkbox', { name: /Grace/ })).toHaveLength(1);
  });

  it('keeps who was chosen while the search changes', async () => {
    const dialog = await open();
    fireEvent.click(dialog.getByRole('checkbox', { name: /Grace Mbeki/ }));
    vi.mocked(searchPeopleAction).mockResolvedValue({
      kind: 'people',
      people: [person('p9', 'Zoe Park')],
      next: null,
    });
    fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'zoe' } });
    fireEvent.click(await dialog.findByRole('checkbox', { name: /Zoe Park/ }));
    expect(dialog.getByRole('button', { name: 'Enroll 2 people' })).toBeTruthy();
  });

  it('removes a deactivated choice on a new search and keeps the offscreen choice', async () => {
    vi.mocked(searchPeopleAction)
      .mockResolvedValueOnce({ kind: 'people', people: FIRST, next: 'p2' })
      .mockResolvedValueOnce({ kind: 'people', people: [person('p9', 'Zoe Park')], next: null })
      .mockResolvedValueOnce({
        kind: 'people',
        people: [person('p9', 'Zoe Park', false)],
        next: null,
      });
    vi.mocked(enrolRoundAction).mockResolvedValue([{ userId: 'p1', outcome: 'enrolled' }]);
    const dialog = await open();
    fireEvent.click(dialog.getByRole('checkbox', { name: /Grace/ }));
    fireEvent.click(dialog.getByRole('button', { name: 'Show more people' }));
    fireEvent.click(await dialog.findByRole('checkbox', { name: /Zoe/ }));
    expect(dialog.getByText('2 people chosen')).toBeTruthy();
    fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'zoe' } });
    const zoe = await dialog.findByRole<HTMLInputElement>('checkbox', { name: /Zoe/ });
    expect(zoe.disabled).toBe(true);
    expect(zoe.checked).toBe(false);
    expect(dialog.getByText('1 person chosen')).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: 'Enroll 1 person' }));
    await dialog.findByText('1 person enrolled.');
    expect(enrolRoundAction).toHaveBeenCalledExactlyOnceWith('c1', ['p1'], undefined);
  });

  it('unticks a repeated person deactivated on a later page until deliberately chosen again', async () => {
    vi.mocked(searchPeopleAction)
      .mockResolvedValueOnce({ kind: 'people', people: FIRST, next: 'p2' })
      .mockResolvedValueOnce({
        kind: 'people',
        people: [person('p1', 'Grace Zulu', false)],
        next: null,
      });
    const dialog = await open();
    fireEvent.click(dialog.getByRole('checkbox', { name: /Grace/ }));
    fireEvent.click(dialog.getByRole('button', { name: 'Show more people' }));
    await dialog.findByText('Nobody chosen yet');
    expect(dialog.getByRole<HTMLInputElement>('checkbox', { name: /Grace/ }).disabled).toBe(true);
    expect(dialog.getByRole<HTMLButtonElement>('button', { name: 'Enroll' }).disabled).toBe(true);
    fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'grace' } });
    const grace = await dialog.findByRole<HTMLInputElement>('checkbox', { name: /Grace/ });
    expect(grace.checked).toBe(false);
    fireEvent.click(grace);
    expect(dialog.getByText('1 person chosen')).toBeTruthy();
  });

  it('keeps the submitted name for a refusal and retry if search returns during enrollment', async () => {
    const dialog = await open();
    fireEvent.click(dialog.getByRole('checkbox', { name: /Grace/ }));
    const search = Promise.withResolvers<Awaited<ReturnType<typeof searchPeopleAction>>>();
    const sent = Promise.withResolvers<Awaited<ReturnType<typeof enrolRoundAction>>>();
    vi.mocked(searchPeopleAction).mockReturnValueOnce(search.promise);
    vi.mocked(enrolRoundAction)
      .mockReturnValueOnce(sent.promise)
      .mockResolvedValueOnce([{ userId: 'p1', outcome: 'enrolled' }]);
    fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'grace' } });
    await waitFor(() => expect(searchPeopleAction).toHaveBeenLastCalledWith({ q: 'grace' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Enroll 1 person' }));
    await act(async () =>
      search.resolve({ kind: 'people', people: [person('p1', 'Grace Mbeki', false)], next: null }),
    );
    await act(async () => sent.resolve([{ userId: 'p1', outcome: 'deactivated' }]));
    expect(dialog.getByText(/Grace Mbeki:.*deactivated/)).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: 'Try again' }));
    await dialog.findByText('1 person enrolled.');
    expect(enrolRoundAction).toHaveBeenLastCalledWith('c1', ['p1'], undefined);
  });
});

describe('leaving for a group or team', () => {
  it('closes the enrol dialog and opens the one that assigns', async () => {
    const dialog = await open();
    fireEvent.click(dialog.getByRole('button', { name: 'Assign to a group or team' }));
    const assign = within(screen.getByRole('dialog', { name: 'Assign this course' }));
    expect(assign.getByRole('button', { name: /Group or team/ })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Enroll people in Price talk' })).toBeNull();
    expect(enrolRoundAction).not.toHaveBeenCalled();
  });

  it('says there too that it is given already, before the press', async () => {
    const first = { id: 'c2', title: 'Sales basics', published: true };
    vi.mocked(findCoursesAction).mockResolvedValue({ kind: 'found', items: [first], next: null });
    const assigned = { due: { kind: 'relative', days: 14 } } as const;
    const counts = { people: 3, alreadyEnrolled: 3, wouldEnrol: 0, assigned };
    vi.mocked(countAssignmentAction).mockResolvedValue({ kind: 'counted', ...counts });
    const dialog = await open();
    fireEvent.click(dialog.getByRole('button', { name: 'Assign to a group or team' }));
    const assign = within(screen.getByRole('dialog', { name: 'Assign this course' }));
    fireEvent.click(assign.getByRole('radio', { name: 'People who finish a course' }));
    fireEvent.click(assign.getByRole('button', { name: /^The course to finish first/ }));
    fireEvent.click(await screen.findByRole('option', { name: /Sales basics/ }));
    await assign.findByText(/already, due 14 days after each person gets it\./);
    expect(assign.getByText(/open the Details tab/)).toBeTruthy();
  });

  async function chooseFinishers() {
    const first = { id: 'c2', title: 'Sales basics', published: true };
    vi.mocked(findCoursesAction).mockResolvedValue({ kind: 'found', items: [first], next: null });
    const counts = { people: 3, alreadyEnrolled: 0, wouldEnrol: 3 };
    vi.mocked(countAssignmentAction).mockResolvedValue({ kind: 'counted', ...counts });
    const dialog = await open();
    fireEvent.click(dialog.getByRole('button', { name: 'Assign to a group or team' }));
    const assign = within(screen.getByRole('dialog', { name: 'Assign this course' }));
    fireEvent.click(assign.getByRole('radio', { name: 'People who finish a course' }));
    fireEvent.click(assign.getByRole('button', { name: /^The course to finish first/ }));
    fireEvent.click(await screen.findByRole('option', { name: /Sales basics/ }));
    await assign.findByText(/3 people have finished Sales basics/);
    return assign;
  }

  it('waits for one assignment and focuses Done after a lost reply from Enroll people', async () => {
    await chooseFinishers();
    await expectAssignmentReview(vi.mocked(assignCourseAction), router.refresh);
    expect(enrolRoundAction).not.toHaveBeenCalled();
  });

  it('says on the page what came of giving it to whoever finishes another course', async () => {
    vi.mocked(assignCourseAction).mockResolvedValue({ kind: 'assigned', created: true });
    const assign = await chooseFinishers();
    fireEvent.click(assign.getByRole('button', { name: 'Assign' }));
    const text = 'Everyone who finishes Sales basics now gets this course.';
    await waitFor(() => expect(said).toHaveBeenCalledWith(text));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
