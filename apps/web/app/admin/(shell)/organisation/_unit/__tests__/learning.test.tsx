import type { PersonLearning } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { aHolder, aMember, aUnit } from '../../../../../../test/org-units';
import { show } from '../../../../../../test/org-screen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({
  changeUnitAction: vi.fn(),
  changeMemberAction: vi.fn(),
}));

const SOUTH = aUnit({ name: 'South', memberCount: 1 });
const daysAgo = (days: number): string => new Date(Date.now() - days * 86_400_000).toISOString();

/** What the row of one person with this learning says after their name and email. */
function facts(learning?: PersonLearning | null): string {
  show([SOUTH], { unit: SOUTH, members: [aMember({ email: 'ada@example.org', learning })] });
  const row = within(screen.getByRole('list', { name: 'People in this team' })).getByRole(
    'listitem',
  );
  return (row.textContent ?? '').split('ada@example.org')[1] ?? '';
}
const bar = () => document.querySelector<HTMLElement>('li [aria-hidden] > i');

beforeEach(() => resetNavigation('/admin/organisation'));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('how each person of a team is doing', () => {
  it('says the courses done and the day they last learned, with a bar', () => {
    expect(facts({ given: 4, done: 2, lastActiveAt: daysAgo(6) })).toBe(
      '2 of 4 done · last learned 6 days ago',
    );
    expect(bar()?.style.width).toBe('50%');
  });

  it('has the whole email to read where the row cuts it', () => {
    facts({ given: 4, done: 2, lastActiveAt: daysAgo(6) });
    expect(screen.getByText('ada@example.org').title).toBe('ada@example.org');
  });

  it('says who has not started', () => {
    expect(facts({ given: 2, done: 0, lastActiveAt: null })).toBe('0 of 2 done · not started');
    expect(bar()?.style.width).toBe('0%');
  });

  it('says of a person without courses that they have none, with no bar', () => {
    expect(facts({ given: 0, done: 0, lastActiveAt: null })).toBe('No courses');
    expect(bar()).toBeNull();
  });

  it('still says when a person learned who has no courses now', () => {
    expect(facts({ given: 0, done: 0, lastActiveAt: daysAgo(0) })).toBe(
      'No courses · last learned today',
    );
  });

  it.each([
    ['may not see it', null],
    ['has an older API', undefined],
  ])('says nothing to a viewer who %s', (_who, learning) => {
    expect(facts(learning)).toBe('');
    expect(bar()).toBeNull();
  });

  it('says nothing of it beside a manager of the team', async () => {
    const { user } = show([SOUTH], { unit: SOUTH, managers: [aHolder()] });
    await user.click(screen.getByRole('button', { name: /^Managers/ }));
    expect(screen.getByRole('list', { name: 'Managers of this team' }).textContent).not.toContain(
      'courses',
    );
  });
});
