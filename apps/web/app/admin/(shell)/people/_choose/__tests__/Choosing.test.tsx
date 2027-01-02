import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { giveCounted } from '../../../../../../test/give-courses';
import { NO_FACTS } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import type { ListState } from '../../_list/list-state';
import type { PersonRow } from '../../_list/load';
import { PeopleList } from '../../_list/PeopleList';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/people',
  unstable_isUnrecognizedActionError: () => false,
}));
const actions = vi.hoisted(() => ({
  enrol: vi.fn(),
  count: vi.fn(),
  save: vi.fn(),
  courses: vi.fn(),
  everyone: vi.fn(),
  add: vi.fn(),
  groups: vi.fn(),
}));
vi.mock('../../../courses/_give/actions', () => ({
  countChoiceAction: actions.count,
  saveChoiceAction: actions.save,
  findEveryoneAction: actions.everyone,
}));
vi.mock('../../../courses/_actions/actions', () => ({
  enrolRoundAction: actions.enrol,
  findCoursesAction: actions.courses,
}));
vi.mock('../../groups/_actions/actions', () => ({
  addMembersAction: actions.add,
  findHandGroupsAction: actions.groups,
}));

const FIRST: ListState = { q: null, status: null, role: null, after: null };
const person = (id: string, name: string, more: Partial<PersonRow> = {}): PersonRow => ({
  id,
  name,
  email: `${id}@example.org`,
  status: 'active',
  roles: [],
  invite: null,
  ...NO_FACTS,
  ...more,
});
const MAYA = person('maya', 'Maya Ruiz');
const ARI = person('ari', 'Ari Chen');
const LEO = person('leo', 'Leo Park', { status: 'deactivated' });
const MAY = { enrol: true, group: true };

const listOf = (people: PersonRow[], state = FIRST, may = MAY, next: string | null = null) => (
  <PeopleList view={{ kind: 'people', state, people, next, recovered: false }} may={may} />
);
const table = () => within(screen.getByRole('table', { name: 'People' }));
const tick = (name: string) => table().getByRole('checkbox', { name: `Select ${name}` });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const bar = () => screen.getByRole('region', { name: 'Chosen people' });

async function giveFire(names: string[]): Promise<void> {
  for (const name of names) {
    await userEvent.click(tick(name));
  }
  await userEvent.click(button('Give courses'));
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Fire safety' }));
  await userEvent.click(button('Continue'));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.click(await dialog.findByRole('button', { name: 'Give courses' }));
  await dialog.findByText('1 course was given.');
}

/** One course with a date, also for who has it: each person gets an answer. */
async function enrolThe(names: string[]): Promise<void> {
  const counts = { courses: 1, new: names.length - 1, haveIt: ['maya'] };
  actions.count.mockResolvedValue(giveCounted(counts));
  for (const name of names) {
    await userEvent.click(tick(name));
  }
  await userEvent.click(button('Give courses'));
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Fire safety' }));
  await userEvent.click(screen.getByLabelText('Set a due date'));
  fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2099-08-01' } });
  await userEvent.click(button('Continue'));
  await userEvent.click(await screen.findByRole('checkbox', { name: /^Give the new date/ }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.click(dialog.getByRole('button', { name: 'Give courses' }));
}

async function chooseSales(): Promise<void> {
  actions.groups.mockResolvedValue({
    kind: 'found',
    items: [{ id: 'sales', name: 'Sales', memberCount: 2 }],
    next: null,
  });
  renderInTheme(listOf([MAYA]));
  await userEvent.click(tick('Maya Ruiz'));
  await userEvent.click(button('Add to a group'));
  await userEvent.click(button(/^Group/));
  await userEvent.click(await screen.findByRole('option', { name: /Sales/ }));
}

beforeEach(() => {
  actions.courses.mockResolvedValue({
    kind: 'found',
    items: [{ id: 'fire', title: 'Fire safety', published: true }],
    next: null,
  });
  actions.count.mockResolvedValue(giveCounted({ people: 1, courses: 1, new: 1, existing: 0 }));
  actions.enrol.mockImplementation(async (_course: string, ids: string[]) =>
    ids.map((userId) => ({ userId, outcome: userId === 'ari' ? 'unreachable' : 'enrolled' })),
  );
  actions.save.mockResolvedValue({ kind: 'saved', saved: { given: 1, existing: 0 } });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('choosing several people', () => {
  it('retries only the known retryable enrollment and keeps the uncertain result', async () => {
    actions.enrol
      .mockResolvedValueOnce([
        { userId: MAYA.id, outcome: 'due_unconfirmed' },
        { userId: ARI.id, outcome: 'unreachable' },
      ])
      .mockResolvedValueOnce([{ userId: ARI.id, outcome: 'enrolled' }]);
    renderInTheme(listOf([MAYA, ARI]));
    await enrolThe(['Maya Ruiz', 'Ari Chen']);
    const dialog = within(screen.getByRole('dialog'));
    await userEvent.click(await dialog.findByRole('button', { name: 'Try again' }));
    await dialog.findByText(
      '1 enrolled or given this date in Fire safety, 1 enrollment not confirmed.',
    );
    expect(dialog.getByRole('list', { name: 'Enrollment results' })).toBeTruthy();
    expect(dialog.getByText(/Maya Ruiz: the enrollment and due date may have been/)).toBeTruthy();
    expect(dialog.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(actions.enrol.mock.calls.map(([, ids]) => ids)).toEqual([[MAYA.id, ARI.id], [ARI.id]]);
  });

  it('reports lost enrollment replies as unconfirmed, and keeps the choice', async () => {
    actions.enrol.mockRejectedValueOnce(new Error('lost reply'));
    renderInTheme(listOf([MAYA, ARI]));
    await enrolThe(['Maya Ruiz', 'Ari Chen']);
    const dialog = within(screen.getByRole('dialog'));
    await dialog.findByText('2 enrollments in Fire safety not confirmed.');
    expect(dialog.getAllByText(/the enrollment and due date may have been saved/)).toHaveLength(2);
    expect(dialog.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(actions.enrol).toHaveBeenCalledTimes(1);
    await userEvent.click(dialog.getByRole('button', { name: 'Done' }));
    expect(tick('Maya Ruiz')).toHaveProperty('checked', true);
    expect(tick('Ari Chen')).toHaveProperty('checked', true);
  });

  it('says what became of each, and tries only the failed again', async () => {
    renderInTheme(listOf([MAYA, ARI]));
    await enrolThe(['Maya Ruiz', 'Ari Chen']);
    const dialog = within(screen.getByRole('dialog'));
    await dialog.findByText(
      '1 enrolled or given this date in Fire safety, 1 could not be enrolled.',
    );
    expect(dialog.getByRole('list').textContent).toContain('Ari Chen');
    actions.enrol.mockResolvedValue([{ userId: 'ari', outcome: 'enrolled' }]);
    await userEvent.click(dialog.getByRole('button', { name: 'Try again' }));
    await dialog.findByText('2 enrolled or given this date in Fire safety.');
    expect(actions.enrol.mock.calls[1]?.[1]).toEqual(['ari']);
  });

  it('keeps the choice when somebody was left out', async () => {
    renderInTheme(listOf([MAYA, ARI]));
    await enrolThe(['Maya Ruiz', 'Ari Chen']);
    await within(screen.getByRole('dialog')).findByRole('list');
    await userEvent.keyboard('{Escape}');
    expect(bar().textContent).toContain('2 chosen');
  });

  it('has no bar until somebody is chosen, and clears', async () => {
    renderInTheme(listOf([MAYA, ARI]));
    expect(screen.queryByRole('region', { name: 'Chosen people' })).toBeNull();
    await userEvent.click(tick('Maya Ruiz'));
    expect(bar().textContent).toContain('1 chosen');
    await userEvent.click(within(bar()).getByRole('button', { name: 'Clear' }));
    expect((tick('Maya Ruiz') as HTMLInputElement).checked).toBe(false);
  });

  it('keeps the ticks on the next page, and drops them for a new search', async () => {
    const { rerender } = renderInTheme(listOf([MAYA]));
    await userEvent.click(tick('Maya Ruiz'));
    rerender(listOf([ARI], { ...FIRST, after: 'next' }));
    await userEvent.click(tick('Ari Chen'));
    expect(bar().textContent).toContain('2 chosen, 1 on other pages');
    rerender(listOf([ARI], { ...FIRST, q: 'ari' }));
    expect(screen.queryByRole('region', { name: 'Chosen people' })).toBeNull();
  });

  it('gives no ticks to who may do neither, and only what they may do', async () => {
    const { rerender } = renderInTheme(listOf([MAYA], FIRST, { enrol: false, group: false }));
    expect(screen.queryByRole('checkbox')).toBeNull();
    rerender(listOf([MAYA], FIRST, { enrol: false, group: true }));
    await userEvent.click(tick('Maya Ruiz'));
    expect(screen.queryByRole('button', { name: 'Give courses' })).toBeNull();
    expect(button('Add to a group')).toBeDefined();
  });

  it('cannot tick a deactivated person', () => {
    renderInTheme(listOf([LEO]));
    expect((tick('Leo Park') as HTMLInputElement).disabled).toBe(true);
  });

  it('keeps the tick of who was deactivated after being chosen, until it is taken off', async () => {
    const { rerender } = renderInTheme(listOf([MAYA, ARI]));
    await userEvent.click(tick('Maya Ruiz'));
    await userEvent.click(tick('Ari Chen'));
    rerender(listOf([{ ...MAYA, status: 'deactivated' }, ARI]));
    expect(bar().textContent).toContain('2 chosen');
    expect((tick('Maya Ruiz') as HTMLInputElement).checked).toBe(true);
    await userEvent.click(tick('Maya Ruiz'));
    expect(bar().textContent).toContain('1 chosen');
    expect((tick('Maya Ruiz') as HTMLInputElement).disabled).toBe(true);
  });

  it('takes in everyone of the filtered list, from all its pages', async () => {
    const state = { ...FIRST, q: 'a', role: 'manager' as const };
    renderInTheme(listOf([MAYA], state, MAY, 'next'));
    await userEvent.click(tick('Maya Ruiz'));
    actions.everyone.mockResolvedValue({
      kind: 'people',
      people: [
        { id: MAYA.id, name: 'Maya Ruiz' },
        { id: ARI.id, name: 'Ari Chen' },
      ],
    });
    await userEvent.click(button('Choose all'));
    await waitFor(() => expect(bar().textContent).toContain('2 chosen, 1 on other pages'));
    expect(actions.everyone).toHaveBeenCalledExactlyOnceWith({
      ...{ kind: 'list', q: 'a', status: null, role: 'manager' },
    });
  });

  it('says so when the list is too long for that, and keeps the choice', async () => {
    actions.everyone.mockResolvedValue({ kind: 'too_many' });
    renderInTheme(listOf([MAYA], FIRST, MAY, 'next'));
    await userEvent.click(tick('Maya Ruiz'));
    await userEvent.click(button('Choose all'));
    expect((await screen.findByRole('alert')).textContent).toContain('too many people here');
    await userEvent.click(within(screen.getByRole('dialog')).getByText('Close'));
    expect(bar().textContent).toContain('1 chosen');
  });

  it('offers everyone only when the page does not show them all', async () => {
    renderInTheme(listOf([MAYA]));
    await userEvent.click(tick('Maya Ruiz'));
    expect(screen.queryByRole('button', { name: 'Choose all' })).toBeNull();
  });

  const peopleList = () => screen.getByRole('region', { name: 'People list' });

  it('puts the focus on the list after Clear, as the bar is gone', async () => {
    renderInTheme(listOf([MAYA]));
    await userEvent.click(tick('Maya Ruiz'));
    await userEvent.click(within(bar()).getByRole('button', { name: 'Clear' }));
    expect(document.activeElement).toBe(peopleList());
  });

  it.each(['Done', 'Close', 'Escape'])(
    'drops the choice on %s once the courses are given, and focuses the list',
    async (way) => {
      renderInTheme(listOf([MAYA]));
      await giveFire(['Maya Ruiz']);
      const dialog = within(screen.getByRole('dialog'));
      if (way === 'Escape') {
        await userEvent.keyboard('{Escape}');
      } else {
        await userEvent.click(dialog.getByRole('button', { name: way }));
      }
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(screen.queryByRole('region', { name: 'Chosen people' })).toBeNull();
      await waitFor(() => expect(document.activeElement).toBe(peopleList()));
    },
  );

  it('keeps the choice when nothing was given', async () => {
    renderInTheme(listOf([MAYA, ARI]));
    await userEvent.click(tick('Maya Ruiz'));
    await userEvent.click(tick('Ari Chen'));
    await userEvent.click(button('Give courses'));
    await userEvent.click(button('Cancel'));
    expect(bar().textContent).toContain('2 chosen');
  });

  it('asks to check group membership after a lost reply, without offering to resend', async () => {
    actions.add.mockRejectedValueOnce(new Error('lost reply'));
    await chooseSales();
    await userEvent.click(button('Add to group'));
    const dialog = within(await screen.findByRole('dialog'));
    expect((await dialog.findByRole('listitem')).textContent).toMatch(
      /Maya Ruiz:.*may have been saved/,
    );
    expect(dialog.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(dialog.getByText('1 membership in Sales not confirmed.')).toBeTruthy();
    expect(actions.add).toHaveBeenCalledExactlyOnceWith('sales', [MAYA.id]);
  });

  it('labels uncertain group results as memberships for assistive technology', async () => {
    actions.add.mockResolvedValue({ kind: 'refused', reason: 'unconfirmed', requestId: null });
    await chooseSales();
    await userEvent.click(button('Add to group'));
    const list = await screen.findByRole('list');
    expect(list.getAttribute('aria-label')).toBe('Membership results');
  });

  it('sends once however often it is pressed', async () => {
    let answer: (value: unknown) => void = () => undefined;
    actions.add.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await chooseSales();
    const send = button('Add to group');
    await userEvent.dblClick(send);
    expect(actions.add).toHaveBeenCalledTimes(1);
    answer({ kind: 'added', outcome: { added: [], alreadyMembers: ['maya'], notAdded: [] } });
    await waitFor(() => expect(screen.getByText('1 was already in Sales.')).toBeDefined());
  });
});
