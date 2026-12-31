import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  courses: vi.fn(),
  add: vi.fn(),
  groups: vi.fn(),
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

const listOf = (people: PersonRow[], state = FIRST, may = MAY) => (
  <PeopleList view={{ kind: 'people', state, people, next: null, recovered: false }} may={may} />
);
const table = () => within(screen.getByRole('table', { name: 'People' }));
const tick = (name: string) => table().getByRole('checkbox', { name: `Select ${name}` });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const bar = () => screen.getByRole('region', { name: 'Chosen people' });

async function enrolThe(names: string[], dated = false): Promise<void> {
  for (const name of names) {
    await userEvent.click(tick(name));
  }
  await userEvent.click(button('Enroll in a course'));
  await userEvent.click(screen.getByRole('button', { name: /^Course/ }));
  await userEvent.click(await screen.findByRole('option', { name: /Fire safety/ }));
  if (dated) {
    await userEvent.click(screen.getByLabelText('Set a due date'));
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2099-08-01' } });
  }
  await userEvent.click(button('Enroll'));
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
  actions.enrol.mockImplementation(async (_course: string, ids: string[]) =>
    ids.map((userId) => ({ userId, outcome: userId === 'ari' ? 'unreachable' : 'enrolled' })),
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('choosing several people', () => {
  it('retries only the known retryable enrollment and keeps the uncertain result', async () => {
    actions.enrol
      .mockResolvedValueOnce([
        { userId: MAYA.id, outcome: 'enrolment_unconfirmed' },
        { userId: ARI.id, outcome: 'unreachable' },
      ])
      .mockResolvedValueOnce([{ userId: ARI.id, outcome: 'enrolled' }]);
    renderInTheme(listOf([MAYA, ARI]));
    await enrolThe(['Maya Ruiz', 'Ari Chen']);
    const dialog = within(screen.getByRole('dialog'));
    await userEvent.click(await dialog.findByRole('button', { name: 'Try again' }));
    await dialog.findByText('1 enrolled in Fire safety, 1 enrollment not confirmed.');
    expect(dialog.getByRole('list', { name: 'Enrollment results' })).toBeTruthy();
    expect(dialog.getByText(/Maya Ruiz: the enrollment may have been saved/)).toBeTruthy();
    expect(dialog.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(actions.enrol.mock.calls.map(([, ids]) => ids)).toEqual([[MAYA.id, ARI.id], [ARI.id]]);
  });

  it.each([false, true])(
    'reports lost enrollment replies as unconfirmed (dated: %s)',
    async (dated) => {
      actions.enrol.mockRejectedValueOnce(new Error('lost reply'));
      renderInTheme(listOf([MAYA, ARI]));
      await enrolThe(['Maya Ruiz', 'Ari Chen'], dated);
      const dialog = within(screen.getByRole('dialog'));
      await dialog.findByText('2 enrollments in Fire safety not confirmed.');
      const what = dated ? 'the enrollment and due date' : 'the enrollment';
      expect(dialog.getAllByText(new RegExp(what + ' may have been saved'))).toHaveLength(2);
      expect(dialog.queryByRole('button', { name: 'Try again' })).toBeNull();
      expect(actions.enrol).toHaveBeenCalledTimes(1);
      await userEvent.click(dialog.getByRole('button', { name: 'Done' }));
      expect(tick('Maya Ruiz')).toHaveProperty('checked', true);
      expect(tick('Ari Chen')).toHaveProperty('checked', true);
    },
  );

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
    expect(screen.queryByRole('button', { name: 'Enroll in a course' })).toBeNull();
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

  it('says what became of each, and tries only the failed again', async () => {
    renderInTheme(listOf([MAYA, ARI]));
    await enrolThe(['Maya Ruiz', 'Ari Chen']);
    const dialog = within(await screen.findByRole('dialog'));
    await dialog.findByText('1 enrolled in Fire safety, 1 could not be enrolled.');
    expect(dialog.getByRole('list').textContent).toContain('Ari Chen');
    actions.enrol.mockResolvedValue([{ userId: 'ari', outcome: 'enrolled' }]);
    await userEvent.click(dialog.getByRole('button', { name: 'Try again' }));
    await dialog.findByText('2 enrolled in Fire safety.');
    expect(actions.enrol.mock.calls[1]?.[1]).toEqual(['ari']);
  });

  const peopleList = () => screen.getByRole('region', { name: 'People list' });

  it('puts the focus on the list after Clear, as the bar is gone', async () => {
    renderInTheme(listOf([MAYA]));
    await userEvent.click(tick('Maya Ruiz'));
    await userEvent.click(within(bar()).getByRole('button', { name: 'Clear' }));
    expect(document.activeElement).toBe(peopleList());
  });

  it.each(['Done', 'Close', 'Escape'])(
    'drops the choice on %s when nobody was left out, and focuses the list',
    async (way) => {
      renderInTheme(listOf([MAYA]));
      await enrolThe(['Maya Ruiz']);
      const dialog = within(await screen.findByRole('dialog'));
      await dialog.findByText('1 enrolled in Fire safety.');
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

  it('keeps the choice when somebody was left out, or nothing was sent', async () => {
    renderInTheme(listOf([MAYA, ARI]));
    await enrolThe(['Maya Ruiz', 'Ari Chen']);
    await within(await screen.findByRole('dialog')).findByRole('list');
    await userEvent.keyboard('{Escape}');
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
