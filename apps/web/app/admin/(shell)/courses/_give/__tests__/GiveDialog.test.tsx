import type { GiveCoursesCheckResponse } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { forgetOldPage, markOld } from '../../../../../_update/old-page';
import { GiveDialog } from '../GiveDialog';
import { GiveEveryone } from '../GiveEveryone';

const actions = vi.hoisted(() => ({
  countChoiceAction: vi.fn(),
  saveChoiceAction: vi.fn(),
  findPublishedAction: vi.fn(),
  findEveryoneAction: vi.fn(),
}));
vi.mock('../actions', () => actions);

const PEOPLE = new Map([
  ['ana', 'Ana Lind'],
  ['ben', 'Ben Okafor'],
]);
const SEEN = 'a'.repeat(64);
const counts = (change: Partial<GiveCoursesCheckResponse> = {}): GiveCoursesCheckResponse => ({
  ...{ people: 2, courses: 2, new: 3, returns: 0, existing: 1 },
  ...{ peopleLeftOut: [], coursesLeftOut: [], courseEmails: false, seen: SEEN },
  ...change,
});
const counted = (change?: Partial<GiveCoursesCheckResponse>) => ({
  kind: 'counted',
  counts: counts(change),
});
const course = (id: string, title: string) => ({ id, title, published: true });
const found = (items: object[], next: string | null = null) => ({ kind: 'found', items, next });

const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => userEvent.click(button(name));
const box = (name: string) => screen.findByRole<HTMLInputElement>('checkbox', { name });
const onClose = vi.fn();

async function choose(...titles: string[]): Promise<void> {
  renderInTheme(<GiveDialog people={PEOPLE} onClose={onClose} />);
  for (const title of titles) {
    await userEvent.click(await box(title));
  }
}
async function preview(): Promise<void> {
  await choose('Fire', 'Water');
  await press('Continue');
  await screen.findByText('2 people, 2 courses');
}

beforeEach(() => {
  vi.resetAllMocks();
  forgetOldPage();
  actions.findPublishedAction.mockResolvedValue(
    found([course('fire', 'Fire'), course('water', 'Water')]),
  );
  actions.countChoiceAction.mockResolvedValue(counted());
  actions.saveChoiceAction.mockResolvedValue({ kind: 'saved', saved: { given: 3, existing: 1 } });
});
afterEach(cleanup);

describe('giving courses', () => {
  it('counts before it saves, then saves what was counted', async () => {
    await preview();
    expect(screen.getByText('3 new, 1 is there already')).toBeTruthy();
    expect(screen.getByText('Courses: Fire, Water.')).toBeTruthy();
    expect(screen.getByText(/keeps it as it is/)).toBeTruthy();
    expect(document.activeElement?.textContent).toContain('2 people, 2 courses');
    expect(actions.saveChoiceAction).not.toHaveBeenCalled();
    await press('Give courses');
    await screen.findByText('3 courses were given.');
    const choice = { userIds: ['ana', 'ben'], courseIds: ['fire', 'water'] };
    expect(actions.countChoiceAction).toHaveBeenCalledExactlyOnceWith(choice);
    expect(actions.saveChoiceAction).toHaveBeenCalledExactlyOnceWith({ ...choice, seen: SEEN });
    await press('Done');
    expect(onClose).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('sends one due date for all, and not one that cannot be', async () => {
    await choose('Fire');
    await userEvent.click(await box('Set a due date'));
    await press('Continue');
    expect(actions.countChoiceAction).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2099-08-01' } });
    await press('Continue');
    await screen.findByText('Due 1 Aug 2099, for the new ones only.');
    expect(actions.countChoiceAction.mock.calls[0]?.[0]).toMatchObject({
      due: { kind: 'fixed', at: expect.stringMatching(/^2099-08-01T23:59:59/) as string },
    });
  });

  it('keeps the ticks over a search and when it goes back', async () => {
    await choose('Fire');
    actions.findPublishedAction.mockResolvedValue(found([course('air', 'Air')]));
    await userEvent.type(screen.getByRole('searchbox'), 'air');
    await userEvent.click(await box('Air'));
    expect(actions.findPublishedAction).toHaveBeenLastCalledWith('air', null);
    expect(screen.getByText('2 of 20 chosen')).toBeTruthy();
    await press('Continue');
    await screen.findByText('Courses: Fire, Air.');
    await press('Back');
    expect((await box('Air')).checked).toBe(true);
  });

  it('takes no more than 20 courses, and still lets go of one', async () => {
    const many = Array.from({ length: 21 }, (_, n) => course(`c${n}`, `Course ${n}`));
    actions.findPublishedAction.mockResolvedValue(found(many));
    await choose(...many.slice(0, 20).map(({ title }) => title));
    expect((await box('Course 20')).disabled).toBe(true);
    await userEvent.click(await box('Course 0'));
    expect((await box('Course 20')).disabled).toBe(false);
  });

  it('names who and what is left out, and says what comes back', async () => {
    actions.countChoiceAction.mockResolvedValue(
      counted({ peopleLeftOut: ['ben'], coursesLeftOut: ['water'], returns: 1 }),
    );
    await preview();
    expect(screen.getByText(/deactivated or gone: Ben Okafor\./)).toBeTruthy();
    expect(screen.getByText(/not published: Water\./)).toBeTruthy();
    expect(screen.getByText('Courses: Fire.')).toBeTruthy();
    expect(screen.getByText('Given back after it was taken away: 1.')).toBeTruthy();
  });

  it('has nothing to save when everyone has them', async () => {
    actions.countChoiceAction.mockResolvedValue(counted({ new: 0, existing: 4, seen: undefined }));
    await preview();
    expect(screen.getByText(/Everyone has these courses already/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Give courses' })).toBeNull();
  });
});

describe('when it does not go through', () => {
  it('counts again when something changed, and saves the new count', async () => {
    const newer = 'b'.repeat(64);
    actions.saveChoiceAction.mockResolvedValueOnce({ kind: 'changed_since' });
    await preview();
    actions.countChoiceAction.mockResolvedValue(counted({ new: 2, existing: 2, seen: newer }));
    await press('Give courses');
    await screen.findByText('2 new, 2 are there already');
    expect(screen.getByText(/nothing was saved. This is the new count/)).toBeTruthy();
    await press('Give courses');
    await screen.findByText('3 courses were given.');
    expect(actions.saveChoiceAction.mock.lastCall?.[0]).toMatchObject({ seen: newer });
  });

  it('asks to count again after a lost answer, and does not offer to save blindly', async () => {
    actions.saveChoiceAction.mockRejectedValueOnce(new Error('network'));
    await preview();
    await press('Give courses');
    expect((await screen.findByRole('alert')).textContent).toMatch(/may have been saved or not/);
    expect(screen.queryByRole('button', { name: 'Give courses' })).toBeNull();
    actions.countChoiceAction.mockResolvedValue(counted({ new: 0, existing: 4, seen: undefined }));
    await press('Count again');
    await screen.findByText(/Everyone has these courses already/);
  });

  it('says that nothing was counted, and keeps the choice', async () => {
    actions.countChoiceAction.mockResolvedValue({ kind: 'unreachable' });
    await choose('Fire');
    await press('Continue');
    expect((await screen.findByRole('alert')).textContent).toMatch(/nothing was counted or saved/);
    expect((await box('Fire')).checked).toBe(true);
  });

  it('keeps everything on a page from before an update', async () => {
    actions.countChoiceAction.mockImplementation(async () => {
      markOld();
      throw new UnrecognizedActionError('no such action');
    });
    await choose('Fire');
    await press('Continue');
    await waitFor(() => expect(button('Continue')).toHaveProperty('disabled', false));
    expect(screen.queryByRole('alert')).toBeNull();
    expect((await box('Fire')).checked).toBe(true);
  });

  it('loads the courses again after it failed', async () => {
    actions.findPublishedAction.mockResolvedValueOnce({ kind: 'failed' });
    renderInTheme(<GiveDialog people={PEOPLE} onClose={onClose} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await box('Fire')).toBeTruthy();
  });

  it('takes no more than 500 people', () => {
    const many = new Map(Array.from({ length: 501 }, (_, n) => [`p${n}`, `Person ${n}`]));
    renderInTheme(<GiveDialog people={many} onClose={onClose} />);
    expect(screen.getByRole('alert').textContent).toContain('up to 500 people');
    expect(screen.queryByRole('searchbox')).toBeNull();
  });
});

describe('everyone of a team or a group', () => {
  const from = { kind: 'team', id: 'sales', below: true } as const;

  it('is looked up, then given the courses like any choice', async () => {
    const people = [...PEOPLE].map(([id, name]) => ({ id, name }));
    actions.findEveryoneAction.mockResolvedValue({ kind: 'people', people });
    renderInTheme(<GiveEveryone from={from} />);
    await press('Give several courses');
    await screen.findByRole('dialog', { name: 'Give courses to 2 people' });
    expect(screen.getByText(/Who joins later does not/)).toBeTruthy();
    expect(actions.findEveryoneAction).toHaveBeenCalledExactlyOnceWith(from);
  });

  it.each([
    [{ kind: 'too_many' }, /up to 500 people/],
    [{ kind: 'people', people: [] }, /Nobody here/],
    [{ kind: 'gone' }, /no longer here/],
  ])('says why not for %o', async (answer, text) => {
    actions.findEveryoneAction.mockResolvedValue(answer);
    renderInTheme(<GiveEveryone from={from} />);
    await press('Give several courses');
    expect((await screen.findByRole('alert')).textContent).toMatch(text);
  });
});
