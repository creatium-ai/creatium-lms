import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { show } from '../../../../../../test/org-screen';
import { aMember, aUnit } from '../../../../../../test/org-units';
import { findEveryoneAction } from '../../../courses/_give/actions';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({
  changeUnitAction: vi.fn(),
  changeMemberAction: vi.fn(),
}));
vi.mock('../../../courses/_give/actions', () => ({ findEveryoneAction: vi.fn() }));
vi.mock('../../../courses/_actions/actions', () => ({
  findCoursesAction: vi.fn().mockResolvedValue({ kind: 'found', items: [], next: null }),
}));

const SOUTH = aUnit({ name: 'South', memberCount: 1, childCount: 1 });
const ADA = aMember({ displayName: 'Ada Okoro', email: 'ada@example.org' });
const GIVE = 'Give several courses';

beforeEach(() => {
  resetNavigation('/admin/organisation');
  vi.mocked(findEveryoneAction).mockResolvedValue({
    kind: 'people',
    people: [{ id: ADA.id, name: 'Ada Okoro' }],
  });
});
afterEach(cleanup);

it('gives courses to the people who are listed: those of the teams inside only when shown', async () => {
  const { user } = show([SOUTH], { unit: SOUTH, members: [ADA], givesCourses: true });
  await user.click(screen.getByRole('button', { name: GIVE }));
  await screen.findByRole('dialog', { name: 'Give courses to 1 person' });
  expect(findEveryoneAction).toHaveBeenLastCalledWith({
    ...{ kind: 'team', id: SOUTH.id, below: false },
  });
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await user.click(screen.getByRole('switch'));
  await user.click(screen.getByRole('button', { name: GIVE }));
  expect(findEveryoneAction).toHaveBeenLastCalledWith({
    ...{ kind: 'team', id: SOUTH.id, below: true },
  });
});

it('is not offered to who may not enroll people, nor for a team with nobody in it', () => {
  show([SOUTH], { unit: SOUTH, members: [ADA] });
  expect(screen.queryByRole('button', { name: GIVE })).toBeNull();
  cleanup();
  const empty = aUnit({ name: 'North', memberCount: 0 });
  show([empty], { unit: empty, members: [], givesCourses: true });
  expect(screen.queryByRole('button', { name: GIVE })).toBeNull();
});
