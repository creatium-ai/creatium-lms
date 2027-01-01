import type { Badge, BadgePerson } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../../test/render';
import { STANDARD_LOOK } from '../../../../../../_brand/palette';
import { shrink } from '../../../../brand/_screen/shrink';
import type { ShellEntry } from '../../../../../_ui/shell-model';
import { deleteBadgeAction, saveBadgeAction, takeBadgeBackAction } from '../../_actions';
import type { Finished } from '../../_state/draft';
import type { PeopleView } from '../../_state/people';
import { BadgeScreen } from '../BadgeScreen';
import { BadgesScreen } from '../BadgesScreen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../../brand/_screen/shrink', () => ({ shrink: vi.fn() }));
vi.mock('../../_actions', () => ({
  saveBadgeAction: vi.fn(),
  deleteBadgeAction: vi.fn(),
  giveBadgeAction: vi.fn(),
  takeBadgeBackAction: vi.fn(),
}));

const save = vi.mocked(saveBadgeAction);
const ID = '11111111-1111-4111-8111-111111111111';
const BADGE: Badge = {
  ...{ id: ID, name: 'First aid', about: 'Finished the training.', shape: 'shield' },
  ...{ goal: { kind: 'hand' }, active: true, revision: 4, people: 2 },
};
const UNUSED = { ...BADGE, people: 0 };
const PATH = { id: ID.replace('1', '5'), title: 'Safety' };
const person = (id: number, more: Partial<BadgePerson>): BadgePerson => ({
  ...{ id: `22222222-2222-4222-8222-00000000000${id}`, name: null },
  ...{ email: `p${id}@example.test`, givenAt: '2026-12-31T08:00:00.000Z', byHand: true },
  ...more,
});
const PEOPLE: PeopleView = {
  kind: 'rows',
  state: { after: null },
  rows: [person(1, { name: 'Asha' }), person(2, { byHand: false })],
  next: null,
  total: 2,
  recovered: false,
};
const actor = userEvent.setup();
const show = (badge: Badge | null, paths: readonly Finished[] = []) =>
  renderInTheme(
    <BadgeScreen badge={badge} people={badge && PEOPLE} colors={STANDARD_LOOK} paths={paths} />,
  );
const input = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const press = (name: string) => actor.click(screen.getByRole('button', { name }));
const choose = (name: string) => actor.click(screen.getByRole('radio', { name }));
const confirm = (name: string) =>
  actor.click(within(screen.getByRole('alertdialog')).getByRole('button', { name }));

beforeEach(() => {
  resetNavigation();
  Element.prototype.scrollIntoView = vi.fn();
  save.mockReset().mockResolvedValue({ kind: 'saved', badge: UNUSED });
});
afterEach(cleanup);

describe('a new badge', () => {
  it('is not sent before it has a name, a reason and a course', async () => {
    show(null);
    await press('Save');
    expect(screen.getByText('Give it a name.')).toBeTruthy();
    expect(screen.getByText('Say what it is for.')).toBeTruthy();
    expect(screen.getByText('Choose the course.')).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  it('is sent with its shape, and opens at its own address', async () => {
    show(null);
    await actor.type(input('Name'), 'Aid');
    await actor.type(input('What it is for'), 'Did it.');
    await choose('Star');
    await choose('Only from an admin');
    await press('Save');
    expect(save).toHaveBeenCalledWith(null, {
      ...{ name: 'Aid', about: 'Did it.', shape: 'star', goal: { kind: 'hand' } },
      key: expect.any(String),
    });
    expect(navigation.replace).toHaveBeenCalledWith(`/admin/settings/badges/${ID}`);
  });

  it('speaks of learning paths only where the company has one', () => {
    const name = 'When they finish a learning path';
    show(null);
    expect(screen.queryByRole('radio', { name })).toBeNull();
    cleanup();
    show(null, [PATH]);
    expect(screen.getByRole('radio', { name })).toBeTruthy();
  });
});

describe('the own picture of a badge', () => {
  const SENT = { contentType: 'image/png', data: btoa('small') } as const;
  const VERSION = '33333333-3333-4333-8333-333333333333';
  const file = () => new File(['x'], 'own.png', { type: 'image/png' });
  const pick = (given: File) => {
    const field = screen.getByRole('group', { name: 'Your own picture' });
    const files = field.querySelector<HTMLInputElement>('input[type="file"]');
    expect(files?.accept).toBe('image/png,image/jpeg');
    return userEvent.setup({ applyAccept: false }).upload(files as HTMLInputElement, given);
  };

  it('takes the place of the shape, and is sent once', async () => {
    vi.mocked(shrink).mockResolvedValue(SENT);
    save.mockResolvedValue({ kind: 'saved', badge: { ...BADGE, picture: { version: VERSION } } });
    show(BADGE);
    await pick(file());
    expect(await screen.findByRole('button', { name: 'Remove' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Star' })).toBeNull();
    await press('Save');
    expect(save).toHaveBeenLastCalledWith(ID, expect.objectContaining({ picture: SENT }));
    await press('Save');
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.lastCall?.[1]).not.toHaveProperty('picture');
  });

  it('can be taken away, for the shape', async () => {
    show({ ...BADGE, picture: { version: VERSION } });
    await press('Remove');
    expect(screen.getByRole('radio', { name: 'Star' })).toBeTruthy();
    await press('Save');
    expect(save).toHaveBeenCalledWith(ID, expect.objectContaining({ picture: null }));
  });

  it('is only a PNG or a JPG', async () => {
    show(BADGE);
    await pick(new File(['<svg/>'], 'own.svg', { type: 'image/svg+xml' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Choose a PNG or JPG file.');
    expect(screen.getByRole('radio', { name: 'Star' })).toBeTruthy();
  });
});

describe('a badge that is there', () => {
  it('is saved as it was seen', async () => {
    show({ ...BADGE, goal: { kind: 'path', ...PATH } });
    await actor.type(input('Name'), ' 2027');
    await press('Save');
    expect(save).toHaveBeenCalledWith(ID, {
      ...{ name: 'First aid 2027', about: BADGE.about, shape: 'shield' },
      ...{ goal: { kind: 'path', id: PATH.id }, active: true, revision: 4 },
    });
  });

  it('can be turned off though its course was deleted', async () => {
    const goal = { kind: 'course', id: PATH.id } as const;
    show({ ...BADGE, goal: { ...goal, title: null } });
    expect(screen.getByText('For finishing a deleted course')).toBeTruthy();
    expect(screen.getByText('A deleted course')).toBeTruthy();
    await actor.click(screen.getByRole('switch', { name: 'People can get this badge' }));
    await press('Save');
    expect(save).toHaveBeenCalledWith(ID, expect.objectContaining({ goal, active: false }));
  });

  it('keeps what was typed when someone else changed it', async () => {
    save.mockResolvedValue({ kind: 'refused', reason: 'moved', requestId: null });
    show(BADGE);
    await actor.type(input('Name'), ' 2027');
    await press('Save');
    expect(screen.getByRole('alert').textContent).toMatch(/Someone else changed this badge/);
    expect(input('Name').value).toBe('First aid 2027');
  });

  it('is deleted after one question, only while nobody has it', async () => {
    vi.mocked(deleteBadgeAction).mockReset().mockResolvedValue({ kind: 'done' });
    show(BADGE);
    expect(screen.queryByRole('button', { name: 'Delete badge' })).toBeNull();
    cleanup();
    show(UNUSED);
    await press('Delete badge');
    expect(deleteBadgeAction).not.toHaveBeenCalled();
    // Nobody has it now, but it may have been taken back from somebody, and then it stays.
    expect(screen.getByRole('alertdialog').textContent).toContain('only if nobody was ever given');
    await confirm('Delete badge');
    expect(deleteBadgeAction).toHaveBeenCalledWith(ID, 4);
    expect(navigation.replace).toHaveBeenCalledWith('/admin/settings/badges');
  });
});

describe('the people with a badge', () => {
  it('have the day, and whether an admin gave it', () => {
    show(BADGE);
    const list = screen.getByRole('list', { name: 'People with this badge' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows[0]?.textContent).toContain('Ashap1@example.testGiven Dec 31, 2026 by an admin');
    expect(rows[1]?.textContent).toContain('p2@example.testGiven Dec 31, 2026');
    expect(rows[1]?.textContent).not.toContain('admin');
  });

  it('lose it after one question', async () => {
    const take = vi.mocked(takeBadgeBackAction);
    take.mockReset().mockResolvedValue({ kind: 'done' });
    show(BADGE);
    await press('Take back from Asha');
    expect(take).not.toHaveBeenCalled();
    await confirm('Take back');
    expect(take).toHaveBeenCalledWith(ID, '22222222-2222-4222-8222-000000000001');
  });

  it('are given no more while it is off', () => {
    show({ ...BADGE, active: false });
    expect(screen.queryByRole('button', { name: 'Give to a person' })).toBeNull();
  });
});

describe('the list of badges', () => {
  const ENTRY: ShellEntry = {
    key: 'badges',
    label: 'Badges',
    path: '/admin/settings/badges',
    icon: 'award',
    summary: '',
  };

  it('says what gives each, and how many have it', () => {
    const course = { kind: 'course', ...PATH } as const;
    const off = { ...BADGE, id: PATH.id, goal: course, people: 1, active: false };
    const { container } = renderInTheme(
      <BadgesScreen entry={ENTRY} colors={STANDARD_LOOK} view={{ items: [BADGE, off] }} />,
    );
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'First aidGiven by an admin2 people have it',
      'First aidFor finishing Safety1 person has itTurned off',
    ]);
    expect(container.querySelectorAll('[data-shape="shield"]')).toHaveLength(2);
  });

  it('says that there is none yet', () => {
    renderInTheme(<BadgesScreen entry={ENTRY} colors={STANDARD_LOOK} view={{ items: [] }} />);
    expect(screen.getByText('No badges yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add a badge' })).toBeTruthy();
  });
});
