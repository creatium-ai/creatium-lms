import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { giveCounted } from '../../../../../../test/give-courses';
import { renderInTheme } from '../../../../../../test/render';
import { GiveDialog } from '../GiveDialog';

const actions = vi.hoisted(() => ({ countChoiceAction: vi.fn(), saveChoiceAction: vi.fn() }));
vi.mock('../actions', () => ({ ...actions, findEveryoneAction: vi.fn() }));
const old = vi.hoisted(() => ({ findCoursesAction: vi.fn(), enrolRoundAction: vi.fn() }));
vi.mock('../../_actions/actions', () => old);
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: vi.fn() }),
}));

const MOVE = 'Give the new date to the 1 person who has this course already, too';
const DRAFT = 'Draft (not published yet, by itself only)';
const people = (count: number) =>
  new Map(Array.from({ length: count }, (_, at) => [`p${at}`, `Person ${at}`]));
const course = (id: string, title: string, published = true) => ({ id, title, published });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const box = (name: string) => screen.findByRole<HTMLInputElement>('checkbox', { name });
const sentIds = () => old.enrolRoundAction.mock.calls.flatMap(([, ids]) => ids as string[]);
const onClose = vi.fn();

async function count(who: number, day?: string): Promise<void> {
  renderInTheme(<GiveDialog people={people(who)} onClose={onClose} />);
  await userEvent.click(await box('Fire'));
  if (day !== undefined) {
    await userEvent.click(await box('Set a due date'));
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: day } });
  }
  await press('Continue');
  await screen.findByText(/people, 1 course$/);
}

beforeEach(() => {
  vi.resetAllMocks();
  old.findCoursesAction.mockResolvedValue({
    kind: 'found',
    items: [course('fire', 'Fire'), course('water', 'Water'), course('draft', 'Draft', false)],
    next: null,
  });
  old.enrolRoundAction.mockImplementation(async (_course: string, ids: string[]) =>
    ids.map((userId) => ({ userId, outcome: 'enrolled' })),
  );
  actions.countChoiceAction.mockResolvedValue(giveCounted({ courses: 1, new: 1, haveIt: ['p0'] }));
  actions.saveChoiceAction.mockResolvedValue({ kind: 'saved', saved: { given: 1, existing: 1 } });
});
afterEach(cleanup);

describe('a new date for who has the one course already', () => {
  it('is asked, and is off: then only the new ones get it', async () => {
    await count(2, '2099-08-01');
    expect((await box(MOVE)).checked).toBe(false);
    expect(screen.getByText('Due 1 Aug 2099, for the new ones only.')).toBeTruthy();
    await press('Give courses');
    await screen.findByText('1 course was given.');
    expect(actions.saveChoiceAction).toHaveBeenCalledOnce();
    expect(old.enrolRoundAction).not.toHaveBeenCalled();
  });

  it('is given to everyone once it is ticked', async () => {
    await count(2, '2099-08-01');
    await userEvent.click(await box(MOVE));
    expect(screen.getByText(/^Due 1 Aug 2099, for everyone\./)).toBeTruthy();
    await press('Give courses');
    await screen.findByText('2 enrolled or given this date in Fire.');
    expect(old.enrolRoundAction).toHaveBeenCalledExactlyOnceWith('fire', ['p0', 'p1'], {
      ...{ kind: 'fixed', at: expect.stringMatching(/^2099-08-01T23:59:59/) as string },
    });
    expect(actions.saveChoiceAction).not.toHaveBeenCalled();
    await press('Done');
    expect(onClose).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('can be all there is to do', async () => {
    actions.countChoiceAction.mockResolvedValue(
      giveCounted({ courses: 1, new: 0, existing: 1, haveIt: ['p0'], seen: undefined }),
    );
    await count(1, '2099-08-01');
    await screen.findByText('Everyone has this course already.');
    expect(screen.queryByRole('button', { name: 'Give courses' })).toBeNull();
    await userEvent.click(await box(MOVE));
    await press('Give courses');
    await screen.findByText('1 enrolled or given this date in Fire.');
  });

  it('is not asked without a date, and is off again after going back', async () => {
    await count(2);
    expect(screen.queryByRole('checkbox', { name: MOVE })).toBeNull();
    await press('Back');
    await userEvent.click(await box('Set a due date'));
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2099-08-01' } });
    await press('Continue');
    await userEvent.click(await box(MOVE));
    await press('Back');
    await press('Continue');
    expect((await box(MOVE)).checked).toBe(false);
  });
});

describe('more than 500 people', () => {
  beforeEach(() => {
    actions.countChoiceAction.mockResolvedValue(
      giveCounted({
        ...{ people: 500, courses: 1, new: 499, existing: 1, seen: undefined },
        ...{ haveIt: ['p0'], peopleLeftOut: ['p1'] },
      }),
    );
  });

  it('says so before anything is chosen, and takes one course only', async () => {
    renderInTheme(<GiveDialog people={people(501)} onClose={onClose} />);
    expect(screen.getByText(/more than 500 people, so they can get one course/)).toBeTruthy();
    await userEvent.click(await box('Fire'));
    expect((await box('Water')).disabled).toBe(true);
    expect(screen.getByText('1 of 1 chosen')).toBeTruthy();
  });

  it('enrolls them ten at a time, without who has it and who cannot', async () => {
    await count(501, '2099-08-01');
    await press('Give courses');
    await screen.findByText('499 enrolled in Fire.');
    expect(sentIds()).toHaveLength(499);
    expect(sentIds()).not.toContain('p0');
    expect(sentIds()).not.toContain('p1');
    expect(actions.saveChoiceAction).not.toHaveBeenCalled();
  });

  it('reports lost replies as unconfirmed, and does not send them again', async () => {
    old.enrolRoundAction.mockRejectedValueOnce(new Error('lost reply'));
    await count(501);
    await press('Give courses');
    await screen.findByText('489 enrolled in Fire, 10 enrollments not confirmed.');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    await press('Done');
    expect(onClose).toHaveBeenCalledExactlyOnceWith(false);
  });
});

it('says for up to 500 people what the limits are, before anything is chosen', () => {
  renderInTheme(<GiveDialog people={people(2)} onClose={onClose} />);
  expect(screen.getByText(/^Up to 20 published courses at once\. For more than 500/)).toBeTruthy();
});

it('gives a course that is not published yet by itself only', async () => {
  renderInTheme(<GiveDialog people={people(2)} onClose={onClose} />);
  await userEvent.click(await box('Fire'));
  expect((await box(DRAFT)).disabled).toBe(true);
  await userEvent.click(await box('Fire'));
  await userEvent.click(await box(DRAFT));
  expect((await box('Fire')).disabled).toBe(true);
  actions.countChoiceAction.mockResolvedValue(giveCounted({ courses: 1, isDraft: true }));
  await press('Continue');
  await screen.findByText(/not published yet. People see it once it is/);
  expect(within(screen.getByRole('dialog')).getByText('Courses: Draft.')).toBeTruthy();
});
