import type { OrgUnit } from '@open-lms/contracts';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { row, show } from '../../../../../../test/org-screen';
import { aChild, aUnit } from '../../../../../../test/org-units';
import type { Standing } from '../../_data/unit-page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({ changeUnitAction: vi.fn() }));

const NORTH = aUnit({ name: 'North', kind: 'team', memberCount: 4 });
const SALES = aUnit({ name: 'Sales', childCount: 1 });
const HARBOUR = aChild(SALES, { name: 'Harbour' });
const standing = (enrolments: number, completed: number): Standing => ({ enrolments, completed });
const open = (units: OrgUnit[], progress: Record<string, Standing>) => show(units, { progress });
const bar = (name: string) => row(name).querySelector<HTMLElement>('[aria-hidden] > i');

beforeEach(() => resetNavigation('/admin/organisation'));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('how far a team is, on its card', () => {
  it('is a bar with the share that is done, in the words and in the name of the row', () => {
    open([NORTH], { [NORTH.id]: standing(40, 30) });
    expect(bar('North')?.style.width).toBe('75%');
    expect(row('North').textContent).toMatch(/75% done$/);
    expect(screen.getByRole('treeitem', { name: /^North team, 4 people 75% done$/ })).toBe(
      row('North'),
    );
  });

  it('never says all of it is done before it is', () => {
    open([NORTH], { [NORTH.id]: standing(1000, 999) });
    expect(row('North').textContent).toMatch(/99% done$/);
  });

  it('says so where the teams inside are counted too', () => {
    open([SALES, HARBOUR], { [SALES.id]: standing(4, 1) });
    expect(row('Sales').textContent).toMatch(/25% done with the teams inside$/);
  });

  it('says that a team has no courses yet, with no bar', () => {
    open([NORTH], { [NORTH.id]: standing(0, 0) });
    expect(row('North').textContent).toMatch(/No courses yet$/);
    expect(bar('North')).toBeNull();
  });

  it('says nothing where it is not known', () => {
    open([NORTH], {});
    expect(row('North').textContent).toMatch(/4 people$/);
    expect(bar('North')).toBeNull();
  });

  it('comes with the teams inside when their team is opened, in one request', async () => {
    const { user, api } = open([SALES, HARBOUR], {
      [SALES.id]: standing(4, 1),
      [HARBOUR.id]: standing(2, 1),
    });
    row('Sales').focus();
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(row('Harbour').textContent).toMatch(/50% done$/));
    expect(api.asked).toHaveLength(1);
    expect(bar('Sales'), 'an open team is a heading').toBeNull();
  });
});
