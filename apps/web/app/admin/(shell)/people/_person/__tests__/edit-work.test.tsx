import type { Person, WorkDetails } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { aPerson, PERSON_ID } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { changePersonAction } from '../../_actions/actions';
import { findPeopleAction } from '../../_pick/actions';
import { PersonScreen } from '../PersonScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../_actions/actions', () => ({ changePersonAction: vi.fn() }));
vi.mock('../../_pick/actions', () => ({ findPeopleAction: vi.fn() }));

const idAt = (n: number): string => `22222222-2222-4222-8222-22222222220${n}`;
const aColleague = (n: number, displayName: string, changes: Partial<Person> = {}): Person =>
  aPerson({ id: idAt(n), displayName, email: `colleague${n}@example.org`, ...changes });
const MONA = aColleague(1, 'Mona Reyes');
const OTTO = aColleague(2, 'Otto Lang');
const LEFT = aColleague(3, 'Lea Brandt', { status: 'deactivated' });
const NONE: WorkDetails = { directManager: null, startDate: null };
const under = ({ id, displayName, email, status }: Person, startDate: string | null = null) => ({
  directManager: { id, displayName, email, status },
  startDate,
});

const action = vi.mocked(changePersonAction);
const personOf = (work?: WorkDetails): Person => aPerson(work && { work });
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const field = () => screen.getByRole('button', { name: /^Direct manager/ });
const date = () => screen.getByLabelText<HTMLInputElement>('Start date');
const show = (work?: WorkDetails) =>
  renderInTheme(
    <PersonScreen
      view={{ kind: 'person', person: personOf(work) }}
      viewer={personWith('admin')}
      added={false}
      ownFields={{ kind: 'fields', fields: [] }}
    />,
  );
async function edit(work?: WorkDetails): Promise<void> {
  show(work);
  await click('Edit details');
}
async function choose(name: RegExp): Promise<void> {
  await userEvent.click(field());
  await userEvent.click(await screen.findByRole('option', { name }));
}

beforeEach(() => {
  action.mockReset();
  action.mockResolvedValue({ kind: 'done', person: personOf(under(OTTO)) });
  vi.mocked(findPeopleAction).mockResolvedValue({
    ...{ kind: 'found', items: [aPerson(), MONA, OTTO, LEFT], next: null },
  });
});
afterEach(cleanup);

describe('the page of a person', () => {
  it('says who they report to and since when they work here', () => {
    show(under(MONA, '2026-12-28'));
    const work = within(screen.getByRole('region', { name: 'Work' }));
    expect(work.getByRole('link', { name: 'Mona Reyes' }).getAttribute('href')).toContain(MONA.id);
    expect(work.getByText('28 Dec 2026')).toBeTruthy();
    expect(work.queryByText('Deactivated')).toBeNull();
  });

  it('says calmly that the manager left', () => {
    show(under(LEFT));
    const work = within(screen.getByRole('region', { name: 'Work' }));
    expect(work.getByText('Deactivated')).toBeTruthy();
  });

  it('has nothing of it when neither is known', () => {
    show(NONE);
    expect(screen.queryByRole('region', { name: 'Work' })).toBeNull();
  });
});

describe('the form of a person', () => {
  it('has neither for who is not told of them', async () => {
    await edit();
    expect(screen.queryByText('Direct manager')).toBeNull();
  });

  it('sends the colleague that was chosen and the day, and what was there', async () => {
    await edit(under(MONA));
    await choose(/Otto Lang/);
    fireEvent.change(date(), { target: { value: '2026-12-28' } });
    await click('Save');
    const was = { directManagerId: MONA.id, startDate: null };
    const changes = { directManagerId: OTTO.id, startDate: '2026-12-28', was };
    expect(action.mock.calls).toEqual([[PERSON_ID, { kind: 'edit', changes }]]);
  });

  it('offers neither the person nor who left, and can take the manager away', async () => {
    await edit(under(MONA));
    await userEvent.click(field());
    await screen.findByRole('option', { name: /Otto Lang/ });
    expect(screen.queryByRole('option', { name: /Farid Haddad/ })).toBeNull();
    const left = screen.getByRole('option', { name: /Lea Brandt/ });
    expect(left.getAttribute('aria-disabled')).toBe('true');
    await userEvent.click(screen.getByRole('option', { name: 'None' }));
    await click('Save');
    const changes = { directManagerId: null, was: { directManagerId: MONA.id } };
    expect(action.mock.calls[0]?.[1]).toEqual({ kind: 'edit', changes });
  });

  it.each([
    ['manager_self', /^Nobody can be their own direct manager/],
    ['manager_loop', /^They already report to this person/],
    ['manager_gone', /^This person was deactivated or removed/],
  ] as const)('says once, at the manager, why it was refused: %s', async (reason, said) => {
    action.mockResolvedValue({
      ...{ kind: 'refused', reason, person: personOf(NONE) },
      keys: ['directManagerId'],
    });
    await edit(NONE);
    await choose(/Otto Lang/);
    await click('Save');
    expect(screen.getAllByText(said)).toHaveLength(1);
    expect(screen.getByRole('button', { description: said })).toBe(field());
    expect(field().textContent).toContain('Otto Lang');
  });

  it('does not send a day before any year that makes sense', async () => {
    await edit(NONE);
    fireEvent.change(date(), { target: { value: '0026-12-28' } });
    await click('Save');
    expect(action).not.toHaveBeenCalled();
    expect(date().getAttribute('aria-invalid')).toBe('true');
  });
});
