import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../test/me';
import { resetRequest } from '../../../../test/next-headers';
import { renderInTheme } from '../../../../test/render';
import { loadBrand } from '../../../_api/brand';
import { loadMe } from '../../../_api/me';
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
