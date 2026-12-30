import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { THEMES } from '../../index';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
// The bell asks for the unread ones by itself; that is not what this file is about.
vi.mock('../../../learner/notifications/client', () => ({
  readCount: async () => ({ ok: true, data: { count: 0 } }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe.each(THEMES)('the settings of $name', ({ Settings, Shell }) => {
  it('have one link to the file of one’s own data, which says when it fails', async () => {
    resetNavigation('/settings');
    const send = vi.fn(async () => new Response('{}', { status: 500 }));
    vi.stubGlobal('fetch', send);
    renderInTheme(
      <Shell
        person={{ name: 'Li Wei', hasAdminAccess: false }}
        account={{ email: 'li.wei@example.org', canChangeName: true }}
        brand={{ logo: 'Example', picture: null, owner: 'Example' }}
        look={null}
        background={null}
        signOutPath="/sign-out"
      >
        <Settings connectors={[]} />
      </Shell>,
    );
    const status = screen.getByRole('status', { name: 'Download' });
    fireEvent.click(screen.getByRole('button', { name: 'Download my data' }));
    expect(status.textContent).toBe('Preparing…');
    await waitFor(() => expect(status.textContent).toMatch(/The file could not be made/));
    expect(send.mock.calls).toEqual([['/learner-api/me/data-export']]);
  });
});
