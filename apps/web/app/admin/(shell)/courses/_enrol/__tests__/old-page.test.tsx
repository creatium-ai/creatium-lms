import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { forgetOldPage, markOld } from '../../../../../_update/old-page';
import { enrolRoundAction, searchPeopleAction } from '../../_actions/actions';
import { EnrolPeople } from '../EnrolPeople';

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

const PEOPLE = Array.from({ length: 12 }, (_, at) => ({
  id: `p${at}`,
  name: `Person ${at}`,
  email: `p${at}@example.org`,
  canEnrol: true,
}));
const DATE = '2999-01-12';

/** As a page from before an update hears it: the notice opens, and no answer comes. */
const refusedAsOld = async (): Promise<never> => {
  markOld();
  throw new UnrecognizedActionError('no such action');
};

/** Everyone ticked and a date typed, then sent. */
async function enrolEveryone() {
  renderInTheme(<EnrolPeople course={{ id: 'c1', title: 'Price talk' }} onSaid={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Enroll people' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Enroll people in Price talk' }));
  await dialog.findByRole('checkbox', { name: /Person 11/ });
  fireEvent.click(dialog.getByRole('button', { name: 'Choose everyone shown' }));
  fireEvent.click(dialog.getByRole('checkbox', { name: 'Set a due date' }));
  fireEvent.change(dialog.getByLabelText('Due date'), { target: { value: DATE } });
  fireEvent.click(dialog.getByRole('button', { name: 'Enroll 12 people' }));
  return dialog;
}

beforeEach(() => {
  vi.resetAllMocks();
  forgetOldPage();
  vi.mocked(searchPeopleAction).mockResolvedValue({ kind: 'people', people: PEOPLE, next: null });
});
afterEach(cleanup);

describe('enrolling from a page from before an update', () => {
  it('keeps who was ticked and the date, as nobody was enrolled', async () => {
    vi.mocked(enrolRoundAction).mockImplementation(refusedAsOld);
    const dialog = await enrolEveryone();
    await waitFor(() => expect(dialog.queryByText(/^Enrolling/)).toBeNull());
    expect(dialog.getByLabelText<HTMLInputElement>('Due date').value).toBe(DATE);
    expect(dialog.getByRole<HTMLInputElement>('checkbox', { name: /Person 11/ }).checked).toBe(
      true,
    );
    expect(dialog.getByRole('button', { name: 'Enroll 12 people' })).toBeTruthy();
    // Asked again, the server would refuse that too, and the names would be gone.
    expect(searchPeopleAction).toHaveBeenCalledTimes(1);
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('says who is in when the update came between two rounds, also after another try', async () => {
    vi.mocked(enrolRoundAction)
      .mockImplementation(refusedAsOld)
      .mockImplementationOnce(async (_, ids) =>
        ids.map((userId) => ({ userId, outcome: 'enrolled' as const })),
      );
    const dialog = await enrolEveryone();
    const told = '10 of 12 people enrolled. 2 not enrolled.';
    expect(await dialog.findByText(told)).toBeTruthy();
    expect(dialog.getAllByText(/not enrolled because the LMS was updated/)).toHaveLength(2);
    fireEvent.click(dialog.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(enrolRoundAction).toHaveBeenCalledTimes(3));
    expect(await dialog.findByText(told)).toBeTruthy();
    expect(searchPeopleAction).toHaveBeenCalledTimes(1);
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

it('lists everyone when no answer came for another reason', async () => {
  vi.mocked(enrolRoundAction).mockRejectedValue(new Error('network'));
  const dialog = await enrolEveryone();
  expect(await dialog.findByText('Enrollment not confirmed.')).toBeTruthy();
  expect(dialog.getAllByText(/the enrollment and due date may have been saved/)).toHaveLength(12);
  expect(dialog.queryByRole('button', { name: 'Try again' })).toBeNull();
  expect(router.refresh).toHaveBeenCalledTimes(1);
});
