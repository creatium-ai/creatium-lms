import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { THEMES } from '../../../_themes/index';
import { Inbox } from '../../notifications/Inbox';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);

const ID = '22222222-3333-4444-8555-666666666666';
const fetcher = vi.fn<typeof fetch>();
const SHELL = {
  person: { name: 'Jo', hasAdminAccess: false },
  brand: { logo: 'Example', owner: 'Example', picture: null },
  look: null,
  background: null,
  signOutPath: null,
};
const row = () => screen.queryByRole('link', { name: 'Messages', hidden: true });

beforeEach(() => {
  resetNavigation('/learner');
  fetcher.mockReset();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each(THEMES)('the account menu of $name has messages once they are on', async ({ Shell }) => {
  fetcher.mockImplementation(async () => Response.json({ count: 1, messages: true }));
  renderInTheme(<Shell {...SHELL}>Home</Shell>);
  await screen.findByRole('link', { name: 'Notifications, 1 unread' });
  expect(row()?.getAttribute('href')).toBe('/learner/messages');
});

it.each(THEMES)('and says nothing of them in $name while they are off', async ({ Shell }) => {
  fetcher.mockImplementation(async () => Response.json({ count: 1 }));
  renderInTheme(<Shell {...SHELL}>Home</Shell>);
  await screen.findByRole('link', { name: 'Notifications, 1 unread' });
  expect(row()).toBeNull();
});

it('a notice of a message leads to its conversation', () => {
  const when = '2026-12-01T09:00:00Z';
  const words = { title: 'New message', message: 'From Ben Ode' };
  const item = { id: ID, ...words, when, opened: false, conversationId: ID };
  renderInTheme(<Inbox first={{ items: [item], nextCursor: null }} />);
  expect(screen.getByRole('button', { name: /From Ben Ode.*Open message/ })).toBeTruthy();
});
