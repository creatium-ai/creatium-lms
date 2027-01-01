import type { CourseSessions, SessionDate, SessionPerson } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { addDate, cancelDate, changeDate, markPeople, readPeople } from '../actions';
import { DATE_ERRORS, FIELD as F, PEOPLE_COPY as P, SESSIONS_COPY as C } from '../copy';
import type { SessionsView } from '../load';
import { SessionsSection } from '../SessionsSection';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('../actions', () => ({
  addDate: vi.fn(),
  cancelDate: vi.fn(),
  changeDate: vi.fn(),
  markPeople: vi.fn(),
  readPeople: vi.fn(),
}));

const id = (last: number): string => `6e6e6e6e-0000-4000-8000-${String(last).padStart(12, '0')}`;
const COURSE = id(1);
const ITEM = id(2);
const coming: SessionDate = {
  id: id(3),
  startsAt: '2090-05-04T08:00:00.000Z',
  endsAt: '2090-05-04T10:00:00.000Z',
  timeZone: 'UTC',
  place: 'Room 4',
  link: null,
  places: 8,
  leader: null,
  canceled: false,
  revision: 3,
  going: 2,
  waiting: 1,
};
const past = { ...coming, id: id(4), startsAt: '2020-05-04T08:00:00.000Z', place: 'Room 9' };
const view = (over: Partial<CourseSessions> = {}): CourseSessions => ({
  lessons: [{ id: ITEM, title: 'Meet the trainer', signedUp: 3, coming: [coming], past: [past] }],
  canPlan: true,
  canSeePeople: true,
  canMark: true,
  ...over,
});
const person = (last: number, over: Partial<SessionPerson> = {}): SessionPerson => ({
  signUpId: id(last),
  learner: { id: id(last + 50), name: `Ada ${last}`, email: null },
  state: 'going',
  mark: null,
  canMark: true,
  ...over,
});

const show = (shown: SessionsView = view()) =>
  act(async () => renderInTheme(<SessionsSection courseId={COURSE} view={shown} />));
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const open = (place: RegExp) => press(place);
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  refresh.mockReset();
  for (const action of [addDate, cancelDate, changeDate, markPeople]) {
    vi.mocked(action).mockReset().mockResolvedValue({ kind: 'saved' });
  }
  vi.mocked(readPeople)
    .mockReset()
    .mockResolvedValue({ items: [person(7), person(8)], nextCursor: null });
});
afterEach(cleanup);

describe('the dates of a classroom session', () => {
  it('say where they are and how many people come', async () => {
    await show();
    expect(screen.getByText('Room 4. 2 of 8 signed up, 1 waiting')).toBeTruthy();
    expect(screen.getByText(C.past)).toBeTruthy();
  });

  it('get another one, after everything that is missing was said', async () => {
    await show();
    await press(C.add);
    const dialog = within(screen.getByRole('dialog', { name: C.addTitle }));
    await userEvent.click(dialog.getByRole('button', { name: C.add }));
    expect(dialog.getByText(DATE_ERRORS.starts)).toBeTruthy();
    expect(dialog.getByText(DATE_ERRORS.place)).toBeTruthy();
    expect(addDate).not.toHaveBeenCalled();
    type(F.starts, '2090-06-01T10:00');
    type(F.place, 'Room 5');
    await userEvent.click(dialog.getByRole('button', { name: C.add }));
    expect(addDate).toHaveBeenCalledWith(
      { courseId: COURSE, itemId: ITEM },
      expect.objectContaining({ id: expect.any(String), place: 'Room 5', places: null }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('change with the revision that was open, and keep what was typed when refused', async () => {
    vi.mocked(changeDate).mockResolvedValue({ kind: 'conflict' });
    await show();
    await open(/Room 4/);
    await press(C.change);
    type(F.place, 'Room 6');
    await press(C.save);
    expect(changeDate).toHaveBeenCalledWith(
      { courseId: COURSE, dateId: coming.id },
      expect.objectContaining({ revision: 3, place: 'Room 6', startsAt: coming.startsAt }),
    );
    expect(screen.getByText(C.conflict)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(F.place).value).toBe('Room 6');
  });

  it('are canceled only after a second press', async () => {
    await show();
    await open(/Room 4/);
    await press(C.cancelDate);
    expect(cancelDate).not.toHaveBeenCalled();
    const asked = within(screen.getByRole('alertdialog', { name: C.cancelTitle }));
    await userEvent.click(asked.getByRole('button', { name: C.cancelDate }));
    expect(cancelDate).toHaveBeenCalledWith({ courseId: COURSE, dateId: coming.id });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('are planned by nobody who only sees progress', async () => {
    await show(view({ canPlan: false }));
    expect(screen.queryByRole('button', { name: C.add })).toBeNull();
    await open(/Room 4/);
    expect(screen.queryByRole('button', { name: C.change })).toBeNull();
    expect(screen.queryByRole('button', { name: C.cancelDate })).toBeNull();
  });

  it('show an author who sees no progress the numbers, and nobody by name', async () => {
    await show(view({ canSeePeople: false, canMark: false }));
    expect(screen.queryByRole('button', { name: /Room 9/ })).toBeNull();
    await open(/Room 4/);
    const dialog = within(screen.getByRole('dialog', { name: 'Meet the trainer' }));
    expect(dialog.getByText('2 of 8 signed up, 1 waiting')).toBeTruthy();
    expect(dialog.getByRole('button', { name: C.change })).toBeTruthy();
    expect(readPeople).not.toHaveBeenCalled();
  });

  it('can be read again when they did not load', async () => {
    await show(null);
    await press(C.retry);
    expect(refresh).toHaveBeenCalledOnce();
  });
});

describe('the people on a date', () => {
  const choiceOf = (name: string) => screen.getByRole('combobox', { name: P.attendance(name) });

  it('are marked one by one', async () => {
    await show();
    await open(/Room 9/);
    await userEvent.click(choiceOf('Ada 7'));
    await userEvent.click(screen.getByRole('option', { name: 'Absent' }));
    const date = { courseId: COURSE, dateId: past.id };
    expect(markPeople).toHaveBeenCalledWith(date, { signUpId: id(7), mark: 'absent' });
    expect(choiceOf('Ada 7').textContent).toContain('Absent');
    expect(choiceOf('Ada 8').textContent).toContain('Not marked');
  });

  it('are marked all at once, and read again', async () => {
    await show();
    await open(/Room 9/);
    const items = [person(7, { mark: 'present' }), person(8, { mark: 'present' })];
    vi.mocked(readPeople).mockResolvedValue({ items, nextCursor: null });
    await press(P.all);
    const date = { courseId: COURSE, dateId: past.id };
    expect(markPeople).toHaveBeenCalledWith(date, { mark: 'present' });
    expect(screen.queryByRole('button', { name: P.all })).toBeNull();
  });

  it('say how it is now when somebody else was first', async () => {
    vi.mocked(markPeople).mockResolvedValue({ kind: 'conflict' });
    await show();
    await open(/Room 9/);
    await press(P.all);
    expect(screen.getByText(P.changed)).toBeTruthy();
    expect(readPeople).toHaveBeenCalledTimes(2);
  });

  it('are only read where they cannot be marked', async () => {
    const items = [
      person(7, { canMark: false, mark: 'present' }),
      person(8, { canMark: false, state: 'waiting' }),
    ];
    vi.mocked(readPeople).mockResolvedValue({ items, nextCursor: null });
    await show();
    await open(/Room 9/);
    expect(screen.getByText('Present')).toBeTruthy();
    expect(screen.getByText(P.waiting)).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
