import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { Shell as Paper } from '../paper/Shell';
import { Shell as Room } from '../studio/Shell';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
beforeEach(() => resetNavigation('/learner/community/abc'));
afterEach(cleanup);

const BRAND = { logo: 'Example', picture: null, owner: 'Example' };
const LEARNER = { name: 'Li Wei', hasAdminAccess: false };

describe.each([
  ['Paper and Atlas', Paper, ['Home', 'Courses', 'Progress']],
  ['Room', Room, ['Home', 'Courses', 'Settings']],
])('the menu of %s', (_, Shell, usual) => {
  const show = (hasCommunity?: true) => {
    renderInTheme(
      <Shell
        person={{ ...LEARNER, hasCommunity }}
        brand={BRAND}
        look={null}
        background={null}
        signOutPath={null}
      >
        <h1>One</h1>
      </Shell>,
    );
    return within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
  };

  it('is as it was while Community is off', () => {
    expect(show().map(({ textContent }) => textContent)).toEqual(usual);
  });

  it('has Community while it is on, marked on one of its posts', () => {
    const links = show(true);
    expect(links).toHaveLength(4);
    const marked = links.filter((link) => link.hasAttribute('aria-current'));
    expect(marked.map(({ textContent }) => textContent)).toEqual(['Community']);
    expect(marked[0]?.getAttribute('href')).toBe(navigation.pathname.replace('/abc', ''));
  });
});
