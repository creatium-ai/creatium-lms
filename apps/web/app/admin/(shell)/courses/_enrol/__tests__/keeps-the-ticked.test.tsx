import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import {
  assignCourseAction,
  countAssignmentAction,
  enrolRoundAction,
  findAudiencesAction,
  searchPeopleAction,
} from '../../_actions/actions';
import { EnrolPeople } from '../EnrolPeople';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../_actions/actions', () => ({
  assignCourseAction: vi.fn(),
  countAssignmentAction: vi.fn(),
  enrolRoundAction: vi.fn(),
  findAudiencesAction: vi.fn(),
  searchPeopleAction: vi.fn(),
}));

const person = (id: string, name: string) => ({
  id,
  name,
  email: `${id}@example.org`,
  canEnrol: true,
});
const GROUP = { kind: 'group', id: 'g1', name: 'Book club', memberCount: 3 } as const;
const said = vi.fn();
const people = () => within(screen.getByRole('dialog', { name: 'Enroll people in Price talk' }));
const assign = () => within(screen.getByRole('dialog', { name: 'Assign to a group or team' }));

async function openPeople() {
  fireEvent.click(screen.getByRole('button', { name: 'Enroll people' }));
  await people().findByRole('checkbox', { name: /Grace Mbeki/ });
}

const ticked = (name: RegExp) =>
  people().getByRole<HTMLInputElement>('checkbox', { name }).checked;

/** Ticks one of two people, sets a due date, and leaves for the dialog of groups and teams. */
async function tickAndGoToGroups() {
  renderInTheme(<EnrolPeople course={{ id: 'c1', title: 'Price talk' }} onSaid={said} />);
  await openPeople();
  fireEvent.click(people().getByRole('checkbox', { name: /Grace Mbeki/ }));
  fireEvent.click(people().getByRole('checkbox', { name: 'Set a due date' }));
  fireEvent.change(people().getByLabelText('Due date'), { target: { value: '2999-01-12' } });
  fireEvent.click(people().getByRole('button', { name: 'Assign to a group or team' }));
}

async function saveForTheGroup() {
  fireEvent.click(assign().getByRole('button', { name: /Group or team/ }));
  fireEvent.click(await screen.findByRole('option', { name: /Book club/ }));
  await assign().findByText(/3 people will get this course/);
  fireEvent.click(assign().getByRole('button', { name: 'Assign' }));
}

async function expectStillTicked() {
  expect(screen.queryByRole('dialog')).toBeNull();
  await openPeople();
  expect(ticked(/Grace Mbeki/)).toBe(true);
  expect(ticked(/Tomas Lind/)).toBe(false);
  expect(people().getByLabelText<HTMLInputElement>('Due date').value).toBe('2999-01-12');
  expect(people().getByRole('button', { name: 'Enroll 1 person' })).toBeTruthy();
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(searchPeopleAction).mockResolvedValue({
    kind: 'people',
    people: [person('p1', 'Grace Mbeki'), person('p2', 'Tomas Lind')],
    next: null,
  });
  vi.mocked(findAudiencesAction).mockResolvedValue({
    kind: 'found',
    groups: { items: [GROUP], next: null },
    units: { items: [], next: null },
  });
  vi.mocked(countAssignmentAction).mockResolvedValue({
    kind: 'counted',
    people: 3,
    alreadyEnrolled: 0,
    wouldEnrol: 3,
  });
});
afterEach(cleanup);

describe('people who were ticked before the course went to a group', () => {
  it('are still ticked when the dialog of groups is closed', async () => {
    await tickAndGoToGroups();
    fireEvent.click(assign().getByRole('button', { name: 'Cancel' }));
    await expectStillTicked();
  });

  it('are still ticked when giving it to the group failed', async () => {
    vi.mocked(assignCourseAction).mockResolvedValue({ kind: 'failed', requestId: null });
    await tickAndGoToGroups();
    await saveForTheGroup();
    await assign().findByRole('button', { name: 'Assign' });
    await waitFor(() => expect(assignCourseAction).toHaveBeenCalled());
    fireEvent.click(assign().getByRole('button', { name: 'Cancel' }));
    await expectStillTicked();
  });

  it('are still ticked after the group got the course', async () => {
    vi.mocked(assignCourseAction).mockResolvedValue({ kind: 'assigned', created: true });
    await tickAndGoToGroups();
    await saveForTheGroup();
    await waitFor(() => expect(said).toHaveBeenCalledWith('Book club now has this course.'));
    await expectStillTicked();
  });
});

describe('people who were ticked, and then', () => {
  it('are forgotten when enrolling them is canceled', async () => {
    await tickAndGoToGroups();
    fireEvent.click(assign().getByRole('button', { name: 'Cancel' }));
    await openPeople();
    fireEvent.click(people().getByRole('button', { name: 'Cancel' }));
    await openPeople();
    expect(ticked(/Grace Mbeki/)).toBe(false);
    expect(people().queryByLabelText('Due date')).toBeNull();
  });

  it('are forgotten once they are enrolled', async () => {
    vi.mocked(enrolRoundAction).mockResolvedValue([{ userId: 'p1', outcome: 'enrolled' }]);
    await tickAndGoToGroups();
    fireEvent.click(assign().getByRole('button', { name: 'Cancel' }));
    await openPeople();
    fireEvent.click(people().getByRole('button', { name: 'Enroll 1 person' }));
    await people().findByText('1 person enrolled.');
    fireEvent.click(people().getByRole('button', { name: 'Done' }));
    await openPeople();
    expect(ticked(/Grace Mbeki/)).toBe(false);
  });
});
