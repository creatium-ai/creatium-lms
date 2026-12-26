import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { saveMyName } from '../../../_client/learner-api';
import { Frame } from '../Frame';
import { Settings } from '../Settings';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/learner-api', async (original) => ({
  ...(await original<object>()),
  saveMyName: vi.fn(),
}));

const EMAIL = 'li.wei@example.org';
const user = userEvent.setup();

function open(name = 'Li Wei', canChangeName = true) {
  renderInTheme(
    <Frame
      person={{ name, hasAdminAccess: false }}
      account={{ email: EMAIL, canChangeName }}
      brand={{ logo: 'Example', picture: null, owner: 'Example' }}
      look={null}
      background={null}
      signOutPath={null}
    >
      <Settings connectors={[]} />
    </Frame>,
  );
  return within(screen.getByRole('region', { name: 'Your profile' }));
}
const EDIT = { name: 'Edit your name' };

beforeEach(() => {
  resetNavigation('/settings');
  vi.mocked(saveMyName).mockReset();
});
afterEach(cleanup);

describe('the profile in Settings', () => {
  it('shows who is signed in, and saves a new name', async () => {
    vi.mocked(saveMyName).mockResolvedValue({
      ok: true,
      data: { displayName: 'Li Mei Wei', canChange: true },
    });
    const card = open();
    expect(card.getByRole('heading', { name: 'Li Wei' })).toBeTruthy();
    expect(card.getByText(EMAIL)).toBeTruthy();
    await user.click(card.getByRole('button', EDIT));
    const field = card.getByRole('textbox', { name: 'Your name' });
    await user.clear(field);
    await user.type(field, 'Li Mei Wei{Enter}');
    expect(saveMyName).toHaveBeenCalledWith('Li Mei Wei');
    expect(await card.findByRole('heading', { name: 'Li Mei Wei' })).toBeTruthy();
    expect(
      card.getByText('Your name is now Li Mei Wei.').closest('[role="status"]'),
    ).not.toBeNull();
    expect(document.activeElement?.textContent).toBe('Edit');
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it('leaves the field on Escape, with the focus back on its button', async () => {
    const card = open();
    await user.click(card.getByRole('button', EDIT));
    await user.keyboard('x{Escape}');
    expect(card.queryByRole('textbox')).toBeNull();
    expect(document.activeElement).toBe(card.getByRole('button', EDIT));
    expect(saveMyName).not.toHaveBeenCalled();
  });

  it('offers no change when a directory gives the name', () => {
    expect(open('Li Wei', false).queryByRole('button', { name: 'Edit your name' })).toBeNull();
  });

  it('shows the email once for someone without a name', () => {
    expect(open(EMAIL).getAllByText(EMAIL)).toHaveLength(1);
  });
});
