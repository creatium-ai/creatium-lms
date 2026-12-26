import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { enrolRoundAction, searchPeopleAction } from '../../_actions/actions';
import { EnrolPeople } from '../EnrolPeople';

const said = vi.fn();
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../_actions/actions', () => ({
  enrolRoundAction: vi.fn(),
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
    const groups = await screen.findByRole('dialog', { name: 'Assign to a group or team' });
    fireEvent.click(within(groups).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(button());
  });
});

describe('enrolling people', () => {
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

  it('never chooses people of an earlier search after a search failed', async () => {
    const dialog = await open();
    vi.mocked(searchPeopleAction).mockResolvedValueOnce({ kind: 'unreachable' });
    fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'sales' } });
    await dialog.findByText(/could not be reached, so nobody is shown/);
    fireEvent.click(dialog.getByRole('button', { name: 'Choose everyone shown' }));
    expect(dialog.queryByRole('button', { name: 'Enroll 2 people' })).toBeNull();
    fireEvent.click(dialog.getByRole('button', { name: 'Try again' }));
    await dialog.findByRole('checkbox', { name: /Grace Mbeki/ });
    expect(searchPeopleAction).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'sales' }));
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
});

describe('leaving for a group or team', () => {
  it('closes the enrol dialog and opens the one that assigns', async () => {
    const dialog = await open();
    fireEvent.click(dialog.getByRole('button', { name: 'Assign to a group or team' }));
    const assign = within(screen.getByRole('dialog', { name: 'Assign to a group or team' }));
    expect(assign.getByRole('button', { name: /Group or team/ })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Enroll people in Price talk' })).toBeNull();
    expect(enrolRoundAction).not.toHaveBeenCalled();
  });
});
