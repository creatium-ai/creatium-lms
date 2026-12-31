import type { Person, Role } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { aPerson, held, PERSON_ID } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { BLOCK_COPY } from '../../../roles/_copy/screen';
import { changePersonAction } from '../../_actions/actions';
import { PersonScreen } from '../PersonScreen';
import type { Viewer } from '../rules';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../_actions/actions', () => ({ changePersonAction: vi.fn() }));

const action = vi.mocked(changePersonAction);
const viewerWith = (...roles: Role[]): Viewer => {
  const me = personWith(...roles);
  return { id: me.id, permissions: me.permissions };
};
const screenOf = (person: Person, viewer: Viewer) => (
  <PersonScreen view={{ kind: 'person', person }} viewer={viewer} added={false} />
);
const show = (person: Person, viewer: Viewer) => renderInTheme(screenOf(person, viewer));
/** The switches are behind "Change roles", unless they are already open. */
const roles = () => {
  if (screen.queryByRole('dialog', { hidden: true }) === null) {
    fireEvent.click(screen.getByRole('button', { name: 'Change roles' }));
  }
  return within(screen.getByRole('dialog', { hidden: true }));
};
const roleSwitch = (name: string) =>
  roles().getByRole<HTMLButtonElement>('switch', { name: new RegExp(`^${name}`), hidden: true });

/** The switch as a screen reader finds it: by its name and by what describes it. */
const describedSwitch = (name: string, saying: string) =>
  roles().queryByRole('switch', {
    name: new RegExp(`^${name}`),
    description: (described) => described.includes(saying),
  });

const sayYes = () =>
  userEvent.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove role' }),
  );

beforeEach(() => {
  action.mockReset();
  router.refresh.mockReset();
});
afterEach(cleanup);

describe('the switch of your own last role that manages roles', () => {
  const ADMIN = viewerWith('admin');
  const myself = (...mine: ReturnType<typeof held>[]) => aPerson({ id: ADMIN.id, roles: mine });

  it('is off before any click, with the reason the Roles page gives', () => {
    show(myself(held('admin'), held('author')), ADMIN);

    expect(roleSwitch('Admin').disabled).toBe(true);
    expect(roles().getByText(BLOCK_COPY.own_last_manager)).toBeTruthy();
  });

  it('reads the reason out with the switch, as part of what describes it', () => {
    show(myself(held('admin'), held('author')), ADMIN);

    expect(describedSwitch('Admin', BLOCK_COPY.own_last_manager)).not.toBeNull();
    expect(describedSwitch('Admin', 'Can do everything in')).not.toBeNull();
    expect(describedSwitch('Creator', BLOCK_COPY.own_last_manager)).toBeNull();
  });

  it('leaves your other roles to be switched', () => {
    show(myself(held('admin'), held('author')), ADMIN);

    expect(roleSwitch('Creator').disabled).toBe(false);
    expect(roleSwitch('Manager').disabled).toBe(false);
  });

  it('can be used while another of your roles still manages roles', () => {
    const both = viewerWith('it_admin', 'admin');
    const adminGrantReview = { admin: PERSON_ID, itAdmin: both.id };
    show(
      aPerson({ id: both.id, roles: [held('it_admin'), held('admin')], adminGrantReview }),
      both,
    );

    expect(roleSwitch('Admin').disabled).toBe(false);
    expect(roles().queryByText(BLOCK_COPY.own_last_manager)).toBeNull();
  });

  it('can be used on the same role of another person', () => {
    show(
      aPerson({ roles: [held('admin')], adminGrantReview: { admin: PERSON_ID, itAdmin: null } }),
      ADMIN,
    );

    expect(roleSwitch('Admin').disabled).toBe(false);
  });
});

describe('the switch of the auditor role, which nobody is newly given', () => {
  const ADMIN = viewerWith('admin');

  it('is not there for a person who is no auditor', () => {
    show(aPerson({ roles: [held('manager')] }), ADMIN);
    expect(roles().queryByRole('switch', { name: /^Auditor/ })).toBeNull();
  });

  it('is there for an auditor, to be switched off', () => {
    show(aPerson({ roles: [held('auditor')] }), ADMIN);
    expect(roleSwitch('Auditor').disabled).toBe(false);
    expect(roleSwitch('Auditor').getAttribute('aria-checked')).toBe('true');
  });

  it('stays to show it was removed, but cannot be switched on again', async () => {
    const person = aPerson({ roles: [] });
    action.mockResolvedValue({ kind: 'done', person });
    const { rerender } = show(aPerson({ roles: [held('auditor')] }), ADMIN);

    await userEvent.click(roleSwitch('Auditor'));
    await sayYes();
    rerender(screenOf(person, ADMIN));

    expect(roleSwitch('Auditor').getAttribute('aria-checked')).toBe('false');
    expect(roleSwitch('Auditor').disabled).toBe(true);
    expect(roles().getByText(BLOCK_COPY.no_longer_given)).toBeTruthy();
  });
});

describe('the role switches of a deactivated person', () => {
  const ADMIN = viewerWith('admin');
  const gone = aPerson({ status: 'deactivated', roles: [held('author')] });

  it('give nothing new, and say why', () => {
    show(gone, ADMIN);

    expect(roleSwitch('Manager').disabled).toBe(true);
    expect(roleSwitch('Admin').disabled).toBe(true);
    expect(roles().getAllByText(BLOCK_COPY.deactivated)).toHaveLength(2);
  });

  it('read the reason out with each switch that is off', () => {
    show(gone, ADMIN);

    expect(describedSwitch('Manager', BLOCK_COPY.deactivated)).not.toBeNull();
    expect(describedSwitch('Admin', BLOCK_COPY.deactivated)).not.toBeNull();
    expect(describedSwitch('Creator', BLOCK_COPY.deactivated)).toBeNull();
  });

  it('still take away a role they hold', async () => {
    action.mockResolvedValue({ kind: 'done', person: aPerson({ status: 'deactivated' }) });
    show(gone, ADMIN);

    await userEvent.click(roleSwitch('Creator'));
    await sayYes();

    expect(action).toHaveBeenCalledWith(PERSON_ID, {
      kind: 'remove_role',
      role: 'author',
      mode: 'reviewed',
    });
  });

  it('say so when the API refuses a role for a person deactivated meanwhile', async () => {
    action.mockResolvedValue({ kind: 'refused', reason: 'deactivated', person: gone });
    show(aPerson(), ADMIN);

    await userEvent.click(roleSwitch('Manager'));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Give role' }),
    );

    expect((await roles().findByRole('alert')).textContent).toBe(BLOCK_COPY.deactivated);
  });
});

it('asks before a role is switched off, and keeps it after Cancel', async () => {
  show(
    aPerson({
      displayName: 'Grace Mbeki',
      roles: [held('admin')],
      adminGrantReview: { admin: PERSON_ID, itAdmin: null },
    }),
    viewerWith('admin'),
  );

  await userEvent.click(roleSwitch('Admin'));

  const dialog = screen.getByRole('alertdialog', { name: 'Take the Admin role from Grace Mbeki?' });
  expect(dialog.textContent).toContain('can no longer run the LMS');
  expect(action).not.toHaveBeenCalled();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(action).not.toHaveBeenCalled();
  expect(roleSwitch('Admin').getAttribute('aria-checked')).toBe('true');
});

it('says before giving a role that the open invite of the person ends', async () => {
  const at = '2026-12-24T00:00:00.000Z';
  const invite = { sentAt: at, expiresAt: at, sendCount: 1, mail: 'sent' } as const;
  show(aPerson({ status: 'invited', invite }), viewerWith('admin'));

  await userEvent.click(roleSwitch('Manager'));

  expect(screen.getByRole('alertdialog').textContent).toContain('Their open invite stops working.');
});

it('submits the role grant from the confirmation and refreshes after a newer grant', async () => {
  const grant = '11111111-1111-4111-8111-111111111111';
  const prior = aPerson({ roles: [{ ...held('author'), manualGrant: grant }] });
  const nextGrant = '22222222-2222-4222-8222-222222222222';
  const current = aPerson({ roles: [{ ...held('author'), manualGrant: nextGrant }] });
  action
    .mockResolvedValueOnce({ kind: 'refused', reason: 'role_changed', person: current })
    .mockResolvedValueOnce({ kind: 'done', person: aPerson() });
  const admin = viewerWith('admin');
  const { rerender } = show(prior, admin);
  router.refresh.mockImplementationOnce(() => rerender(screenOf(current, admin)));
  await userEvent.click(roleSwitch('Creator'));
  await sayYes();

  expect(action).toHaveBeenCalledWith(PERSON_ID, {
    kind: 'remove_role',
    role: 'author',
    mode: 'reviewed',
    grant,
  });
  expect(await roles().findByText('Review the role again before removing it.')).toBeTruthy();
  expect(roleSwitch('Creator').getAttribute('aria-checked')).toBe('true');
  expect(router.refresh).toHaveBeenCalledTimes(1);

  await userEvent.click(roleSwitch('Creator'));
  await sayYes();
  expect(action).toHaveBeenLastCalledWith(PERSON_ID, {
    kind: 'remove_role',
    role: 'author',
    mode: 'reviewed',
    grant: nextGrant,
  });
});

it('keeps the Admin review from the original question and only resends after Reload and confirmation', async () => {
  const currentReview = { admin: '11111111-1111-4111-8111-111111111111', itAdmin: null };
  const nextReview = { admin: '22222222-2222-4222-8222-222222222222', itAdmin: null };
  const prior = aPerson({
    displayName: 'Grace Mbeki',
    roles: [held('admin')],
    adminGrantReview: currentReview,
  });
  const current = aPerson({ ...prior, displayName: 'Grace M.', adminGrantReview: nextReview });
  const viewer = viewerWith('admin');
  const { rerender } = show(prior, viewer);
  action
    .mockResolvedValueOnce({ kind: 'refused', reason: 'admin_review_needed', person: current })
    .mockResolvedValueOnce({ kind: 'done', person: aPerson() });
  router.refresh.mockImplementationOnce(() => rerender(screenOf(current, viewer)));

  await userEvent.click(roleSwitch('Admin'));
  rerender(screenOf(current, viewer));
  expect(
    screen.getByRole('alertdialog', { name: 'Take the Admin role from Grace Mbeki?' }),
  ).toBeTruthy();
  await sayYes();
  expect(action).toHaveBeenLastCalledWith(PERSON_ID, {
    kind: 'remove_role',
    role: 'admin',
    mode: 'reviewed',
    adminGrantReview: currentReview,
  });
  expect(router.refresh).not.toHaveBeenCalled();
  await userEvent.click(await roles().findByRole('button', { name: 'Reload' }));
  expect(action).toHaveBeenCalledTimes(1);
  expect(router.refresh).toHaveBeenCalledTimes(1);
  await userEvent.click(roleSwitch('Admin'));
  await sayYes();
  expect(action).toHaveBeenLastCalledWith(PERSON_ID, {
    kind: 'remove_role',
    role: 'admin',
    mode: 'reviewed',
    adminGrantReview: nextReview,
  });
});

it('offers Reload without a removal on an older server that sends no Admin review', async () => {
  show(aPerson({ roles: [held('admin')] }), viewerWith('admin'));
  expect(roleSwitch('Admin').disabled).toBe(true);
  await userEvent.click(roles().getByRole('button', { name: 'Reload' }));
  expect(router.refresh).toHaveBeenCalledTimes(1);
  expect(action).not.toHaveBeenCalled();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(roleSwitch('Admin').disabled).toBe(true);
});
