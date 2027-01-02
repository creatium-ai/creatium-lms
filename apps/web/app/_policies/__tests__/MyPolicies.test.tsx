import type { MyCompanyPolicy } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { withLook } from '../../(learner)/_themes/_shared/look';
import { MyPolicies as Shared } from '../../(learner)/_themes/_shared/MyPolicies';
import { MyPolicies as InPaper } from '../../(learner)/_themes/paper/parts';
import { LOOK } from '../../(learner)/_themes/studio/look';
import { readPolicyAction } from '../accept-action';
import { AccountPolicies } from '../AccountPolicies';

/** The Room look shows it as a part of what comes from the company. */
const InStudio = withLook(LOOK, Shared);

vi.mock('../accept-action', () => ({ readPolicyAction: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);

const read = vi.mocked(readPolicyAction);
const ID = '11111111-1111-4111-8111-111111111111';
const ITEMS: MyCompanyPolicy[] = [
  {
    ...{ id: ID, title: 'Code of conduct', url: null, version: 1 },
    ...{ acceptedAt: '2026-12-31T08:00:00.000Z', acceptedVersion: 1 },
  },
  {
    ...{ id: ID.replace('1', '2'), title: 'Privacy', url: 'https://example.test/privacy' },
    version: 1,
    ...{ acceptedAt: null, acceptedVersion: null },
  },
];
const actor = userEvent.setup();
beforeEach(() => read.mockReset());
afterEach(cleanup);

describe.each([
  ['paper', InPaper],
  ['studio', InStudio],
  ['the admin account', AccountPolicies],
])('my policies in %s', (_where, List) => {
  it('say when each was accepted, and open again', async () => {
    read.mockResolvedValue({ kind: 'text', text: 'Be kind.' });
    renderInTheme(<List items={ITEMS} />);
    const [first, second] = screen.getAllByRole('listitem') as [HTMLElement, HTMLElement];
    expect(first.textContent).toContain('Accepted Dec 31, 2026');
    expect(second.textContent).not.toContain('Accepted');
    const link = within(second).getByRole('link');
    expect(link.getAttribute('href')).toBe('https://example.test/privacy');
    await actor.click(within(first).getByRole('button', { name: /Read/ }));
    expect(read).toHaveBeenCalledWith(ID);
    expect(within(screen.getByRole('dialog')).getByText('Be kind.')).toBeTruthy();
  });

  it('say that an older version was accepted, when the words are newer', () => {
    renderInTheme(<List items={[{ ...(ITEMS[0] as MyCompanyPolicy), version: 2 }]} />);
    expect(screen.getByRole('listitem').textContent).toContain(
      'Accepted an earlier version, Dec 31, 2026',
    );
  });

  it('say when the words could not be read', async () => {
    read.mockResolvedValue(null);
    renderInTheme(<List items={ITEMS} />);
    await actor.click(screen.getByRole('button', { name: /Read/ }));
    expect(screen.getByRole('alert').textContent).toMatch(/could not open this policy/);
  });
});
