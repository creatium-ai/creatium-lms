import type { CourseGroups as Lists } from '@open-lms/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import {
  deleteCourseGroupAction,
  findCoursePeopleAction,
  previewSplitAction,
  readCourseGroupsAction,
  saveCourseGroupAction,
  saveGroupSetAction,
  saveSplitAction,
} from '../actions';
import { CourseGroups } from '../CourseGroups';

const router = { refresh: vi.fn() };
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => router,
}));
vi.mock('../actions');

const COURSE = 'c1';
const MORNING = { id: 'g1', name: 'Morning class', people: 1 };
const EVENING = { id: 'g2', name: 'Evening class', people: 2 };
const ADA = { id: 'p1', name: 'Ada', email: 'ada@example.test', inGroup: true };
const BO = { id: 'p2', name: 'Bo', email: 'bo@example.test', inGroup: false };
const done = { kind: 'ok', data: null } as const;

const lists = (data: Partial<Lists>) =>
  vi
    .mocked(readCourseGroupsAction)
    .mockResolvedValue({ kind: 'ok', data: { groups: [], sets: [], ...data } });
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const press = async (name: string | RegExp) => userEvent.click(await button(name));
const open = async (data: Partial<Lists> = {}) => {
  lists(data);
  renderInTheme(<CourseGroups courseId={COURSE} />);
  await press('Groups');
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(findCoursePeopleAction).mockResolvedValue({
    kind: 'ok',
    data: { people: [ADA, BO], next: null },
  });
});
afterEach(cleanup);

describe('the groups of a course', () => {
  it('say what they are for while there are none, and offer no sets', async () => {
    await open();
    expect(await screen.findByText(/^No groups yet/)).toBeTruthy();
    expect(screen.queryByText('Sets of groups')).toBeNull();
  });

  it('offer sets from two groups on', async () => {
    await open({ groups: [MORNING] });
    expect(await button(/^Morning class/)).toBeTruthy();
    expect(screen.queryByText('Sets of groups')).toBeNull();
    cleanup();
    await open({ groups: [MORNING, EVENING] });
    expect(await screen.findByText('Sets of groups')).toBeTruthy();
  });

  it('can be read again after a failure', async () => {
    vi.mocked(readCourseGroupsAction).mockResolvedValue({ kind: 'refused', why: 'unreachable' });
    renderInTheme(<CourseGroups courseId={COURSE} />);
    await press('Groups');
    await screen.findByText(/^No answer came/);
    lists({ groups: [MORNING] });
    await press('Try again');
    expect(await button(/^Morning class/)).toBeTruthy();
  });
});

describe('one group', () => {
  it('sends its new name and only who was moved, then is back in the list', async () => {
    vi.mocked(saveCourseGroupAction).mockResolvedValue(done);
    await open({ groups: [MORNING] });
    await press(/^Morning class/);
    await userEvent.clear(await screen.findByLabelText('Name'));
    await userEvent.type(screen.getByLabelText('Name'), 'Early class');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Bo' }));
    expect(screen.getByText('2 people')).toBeTruthy();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Ada' }));
    await press('Save');
    expect(saveCourseGroupAction).toHaveBeenCalledWith(COURSE, 'g1', {
      name: 'Early class',
      was: 'Morning class',
      add: ['p2'],
      remove: ['p1'],
    });
    expect(await screen.findByText('Saved')).toBeTruthy();
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it('needs a name, and keeps what was typed when it is refused', async () => {
    vi.mocked(saveCourseGroupAction).mockResolvedValue({ kind: 'refused', why: 'name_taken' });
    await open();
    await press('New group');
    await press('Save');
    expect(await screen.findByText('Give it a name')).toBeTruthy();
    expect(saveCourseGroupAction).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Name'), 'Morning class');
    await press('Save');
    expect(await screen.findByText(/already has one with this name/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Morning class');
  });

  it('is deleted only after a second question, with the people that were seen', async () => {
    vi.mocked(deleteCourseGroupAction).mockResolvedValue(done);
    await open({ groups: [MORNING] });
    await press(/^Morning class/);
    await press('Delete group');
    expect(deleteCourseGroupAction).not.toHaveBeenCalled();
    const sure = await screen.findByRole('alertdialog');
    await userEvent.click(within(sure).getByRole('button', { name: 'Delete group' }));
    expect(deleteCourseGroupAction).toHaveBeenCalledWith(COURSE, MORNING);
    expect(await screen.findByText('Deleted')).toBeTruthy();
  });
});

describe('an even split', () => {
  const PARTS = [
    { name: 'Group 1', people: [{ id: 'p1', name: 'Ada' }] },
    { name: 'Group 2', people: [{ id: 'p2', name: 'Bo' }] },
  ];

  it('is shown before it is saved, and saved as it was shown', async () => {
    vi.mocked(previewSplitAction).mockResolvedValue({ kind: 'ok', data: PARTS });
    vi.mocked(saveSplitAction).mockResolvedValue(done);
    await open();
    await press('Split evenly');
    await userEvent.type(await screen.findByLabelText('How many groups'), '1');
    await press('Preview');
    expect(await screen.findByText('Type a number from 2 to 100')).toBeTruthy();
    await userEvent.clear(screen.getByLabelText('How many groups'));
    await userEvent.type(screen.getByLabelText('How many groups'), '2');
    await press('Preview');
    expect(await screen.findByText('Group 1, 1 person')).toBeTruthy();
    expect(saveSplitAction).not.toHaveBeenCalled();
    await press('Save');
    expect(saveSplitAction).toHaveBeenCalledWith(COURSE, [
      { name: 'Group 1', personIds: ['p1'] },
      { name: 'Group 2', personIds: ['p2'] },
    ]);
  });

  it('asks for a new preview once the number changes', async () => {
    vi.mocked(previewSplitAction).mockResolvedValue({ kind: 'ok', data: PARTS });
    await open();
    await press('Split evenly');
    await userEvent.type(await screen.findByLabelText('How many groups'), '2');
    await press('Preview');
    await screen.findByText('Group 1, 1 person');
    await userEvent.type(screen.getByLabelText('How many groups'), '0');
    expect(screen.queryByText('Group 1, 1 person')).toBeNull();
    expect(await button('Preview')).toBeTruthy();
  });
});

it('puts two groups or more in a set', async () => {
  vi.mocked(saveGroupSetAction).mockResolvedValue(done);
  await open({ groups: [MORNING, EVENING] });
  await press('New set');
  await userEvent.type(await screen.findByLabelText('Name'), 'Day classes');
  await userEvent.click(screen.getByRole('checkbox', { name: 'Morning class' }));
  await press('Save');
  expect(await screen.findByText('Choose at least two groups')).toBeTruthy();
  await userEvent.click(screen.getByRole('checkbox', { name: 'Evening class' }));
  await press('Save');
  await waitFor(() =>
    expect(saveGroupSetAction).toHaveBeenCalledWith(COURSE, null, {
      name: 'Day classes',
      groupIds: ['g1', 'g2'],
    }),
  );
});

it('gives another name to a set that has one group left', async () => {
  vi.mocked(saveGroupSetAction).mockResolvedValue(done);
  await open({
    groups: [MORNING, EVENING],
    sets: [{ id: 's1', name: 'Days', people: 1, groupIds: ['g1'] }],
  });
  await press(/Days/);
  const name = await screen.findByLabelText('Name');
  await userEvent.clear(name);
  await userEvent.type(name, 'Mornings');
  await press('Save');
  await waitFor(() =>
    expect(saveGroupSetAction).toHaveBeenCalledWith(COURSE, 's1', {
      name: 'Mornings',
      was: { name: 'Days', groupIds: ['g1'] },
    }),
  );
});
