import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { row, show } from '../../../../../../test/org-screen';
import { aUnit } from '../../../../../../test/org-units';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({ changeUnitAction: vi.fn() }));

beforeEach(() => resetNavigation('/admin/organisation'));
afterEach(cleanup);

describe('a unit of the tree', () => {
  it('is a card with rounded corners', () => {
    show([aUnit({ name: 'North' })]);
    expect(getComputedStyle(row('North')).borderRadius).toBe('22px');
  });
});
