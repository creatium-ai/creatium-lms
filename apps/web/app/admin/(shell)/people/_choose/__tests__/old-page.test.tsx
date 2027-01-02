import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error';
import { GROUP_LIMITS } from '@open-lms/contracts';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { giveCounted } from '../../../../../../test/give-courses';
import { renderInTheme } from '../../../../../../test/render';
import { forgetOldPage, markOld } from '../../../../../_update/old-page';
import { GiveDialog } from '../../../courses/_give/GiveDialog';
import { AddChosenToGroup } from '../AddChosenToGroup';
import type { Chosen } from '../choice';

const refresh = vi.fn();
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh }),
}));
const actions = vi.hoisted(() => ({
  enrol: vi.fn(),
  courses: vi.fn(),
  count: vi.fn(),
  add: vi.fn(),
  groups: vi.fn(),
}));
vi.mock('../../../courses/_actions/actions', () => ({
  enrolRoundAction: actions.enrol,
  findCoursesAction: actions.courses,
}));
vi.mock('../../../courses/_give/actions', () => ({ countChoiceAction: actions.count }));
vi.mock('../../groups/_actions/actions', () => ({
  addMembersAction: actions.add,
  findHandGroupsAction: actions.groups,
}));

const people = (count: number): Chosen =>
  new Map(Array.from({ length: count }, (_, at) => [`p${at}`, `Person ${at}`]));

/** As a page from before an update hears it: the notice opens, and no answer comes. */
const refusedAsOld = async (): Promise<never> => {
  markOld();
  throw new UnrecognizedActionError('no such action');
};
const lost = async (): Promise<never> => {
  throw new Error('network');
};
const added = async (_group: string, ids: string[]) => ({
  kind: 'added',
  outcome: { added: ids, alreadyMembers: [], notAdded: [] },
});

const button = (name: string | RegExp) => screen.getByRole('button', { name });
async function pick(field: RegExp, option: RegExp, send: string): Promise<void> {
  await userEvent.click(button(field));
  await userEvent.click(await screen.findByRole('option', { name: option }));
  await userEvent.click(button(send));
}
async function addToSales(count: number): Promise<void> {
  renderInTheme(<AddChosenToGroup chosen={people(count)} onClose={vi.fn()} />);
  await pick(/^Group/, /Sales/, 'Add to group');
}
async function enrolInFireSafety(): Promise<void> {
  renderInTheme(<GiveDialog people={people(2)} onClose={vi.fn()} />);
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Fire safety' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Set a due date' }));
  await userEvent.type(screen.getByLabelText('Due date'), '2999-01-12');
  await userEvent.click(button('Continue'));
  await userEvent.click(await screen.findByRole('checkbox', { name: /^Give the new date/ }));
  await userEvent.click(button('Give courses'));
}

beforeEach(() => {
  vi.resetAllMocks();
  forgetOldPage();
  const course = { id: 'fire', title: 'Fire safety', published: true };
  actions.courses.mockResolvedValue({ kind: 'found', items: [course], next: null });
  actions.count.mockResolvedValue(giveCounted({ courses: 1, new: 1, haveIt: ['p0'] }));
  const group = { id: 'sales', name: 'Sales', memberCount: 2 };
  actions.groups.mockResolvedValue({ kind: 'found', items: [group], next: null });
});
afterEach(cleanup);

describe('several people chosen on a page from before an update', () => {
  it('keeps the course and the date that was typed', async () => {
    actions.enrol.mockImplementation(refusedAsOld);
    await enrolInFireSafety();
    await waitFor(() => expect(button('Give courses')).toHaveProperty('disabled', false));
    expect(actions.enrol).toHaveBeenCalledTimes(1);
    await userEvent.click(button('Back'));
    const course = await screen.findByRole('checkbox', { name: 'Fire safety' });
    expect(course).toHaveProperty('checked', true);
    expect(screen.getByLabelText<HTMLInputElement>('Due date').value).toBe('2999-01-12');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('keeps the group', async () => {
    actions.add.mockImplementation(refusedAsOld);
    await addToSales(2);
    await waitFor(() => expect(button('Add to group')).toBeTruthy());
    expect(actions.add).toHaveBeenCalledTimes(1);
    expect(button(/^Group/).textContent).toContain('Sales');
  });

  it('says who is in the group when the update came between two calls', async () => {
    actions.add.mockImplementation(refusedAsOld).mockImplementationOnce(added);
    await addToSales(GROUP_LIMITS.batch * 2 + 1);
    const [{ batch }, left] = [GROUP_LIMITS, GROUP_LIMITS.batch + 1];
    const told = `${batch} added to Sales, ${left} could not be added.`;
    expect(await screen.findByText(told)).toBeTruthy();
    expect(button('Try again')).toBeTruthy();
    expect(actions.add).toHaveBeenCalledTimes(2);
  });
});

describe('no answer for another reason', () => {
  it('says so of an enrolment', async () => {
    actions.enrol.mockImplementation(lost);
    await enrolInFireSafety();
    expect(await screen.findByText('2 enrollments in Fire safety not confirmed.')).toBeTruthy();
  });

  it('says so of a group', async () => {
    actions.add.mockImplementation(lost);
    await addToSales(2);
    expect(await screen.findByText('2 memberships in Sales not confirmed.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
