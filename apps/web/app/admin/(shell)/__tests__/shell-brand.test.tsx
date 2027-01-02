import { act, cleanup, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../test/me';
import { resetRequest } from '../../../../test/next-headers';
import { renderInTheme } from '../../../../test/render';
import { useTheme } from '@mui/material/styles';
import userEvent from '@testing-library/user-event';
import { loadBrand } from '../../../_api/brand';
import { loadMe } from '../../../_api/me';
import { BrandScreen } from '../brand/_screen/BrandScreen';
import AdminShellLayout from '../layout';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../test/next-headers')).headersMock);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/brand', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../../_api/brand')),
  loadBrand: vi.fn(),
}));
vi.mock('../brand/_screen/actions', () => ({
  changeLookAction: () => new Promise(() => undefined),
  changePictureAction: vi.fn(),
  changeThemeAction: vi.fn(),
}));
vi.mock('../../_ui/maker-ground.webp', () => ({ default: { src: '/maker-ground.webp' } }));

afterEach(() => {
  cleanup();
  resetRequest();
});

it('puts the background picture behind the admin pages too, in the colors of a company', async () => {
  vi.mocked(loadMe).mockResolvedValue(signedInAs('it_admin'));
  vi.mocked(loadBrand).mockResolvedValue({
    name: null,
    look: { mainColor: '#203A80', accentColor: '#DBE0FF' },
    theme: null,
    logo: null,
    icon: null,
    background: '/learner-api/me/background?v=2',
    signIn: null,
    adminHome: null,
  });
  renderInTheme(await AdminShellLayout({ children: <h1>The page</h1> }));
  const shell = screen.getByRole('main').closest<HTMLElement>('[data-layout]');
  expect(shell?.hasAttribute('data-company-look')).toBe(true);
  expect(shell?.getAttribute('data-picture')).toBe('own');
  expect(shell?.style.getPropertyValue('--maker-ground-image')).toContain(
    '/learner-api/me/background?v=2',
  );
});

const PLAIN = {
  name: null,
  look: null,
  theme: null,
  logo: null,
  icon: null,
  background: null,
  signIn: null,
  adminHome: null,
};
/** What the menu is drawn in. */
const Menu = () => <i data-testid="menu">{useTheme().maker.rail.bg}</i>;

it('takes a color picked on the Brand page at once, before it is saved, and drops it after', async () => {
  vi.mocked(loadMe).mockResolvedValue(signedInAs('it_admin'));
  vi.mocked(loadBrand).mockResolvedValue(PLAIN);
  const layout = (children: ReactNode) => AdminShellLayout({ children });
  const { rerender } = renderInTheme(
    await layout(
      <>
        <Menu />
        <BrandScreen current={PLAIN} themes={[]} fallback="atlas" logo="/original.svg" />
      </>,
    ),
  );
  const menu = () => screen.getByTestId('menu').textContent;
  const shell = () => screen.getByRole('main').closest<HTMLElement>('[data-layout]');
  const before = menu();
  expect(shell()?.hasAttribute('data-company-look')).toBe(false);
  await userEvent.click(screen.getByRole('radio', { name: 'Navy and orange' }));
  // The menu is a shade darker than the color itself.
  await waitFor(() => expect(menu()).toBe('#1B3259'));
  expect(shell()?.hasAttribute('data-company-look')).toBe(true);

  const next = await layout(<Menu />);
  await act(async () => rerender(next));
  expect(menu()).toBe(before);
});
