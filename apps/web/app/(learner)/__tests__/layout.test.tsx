import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { loadBrand } from '../../_api/brand';
import { personWith, signedInAs } from '../../../test/me';
import { resetNavigation } from '../../../test/next-navigation';
import { renderInTheme } from '../../../test/render';
import { keptSignInWays } from '../../_auth/kept-sign-in-ways';
import { loadLearner } from '../_guard/who';
import { studio } from '../_themes/studio';
import LearnerLayout from '../layout';

vi.mock('../_guard/who', () => ({ loadLearner: vi.fn() }));
vi.mock('../learner/catalog/load', () => ({
  loadCatalog: async () => ({ ok: false, failure: { code: 'unreachable' } }),
}));
vi.mock('../_home/coach', () => ({ loadCoach: vi.fn() }));
vi.mock('../../_auth/kept-sign-in-ways', () => ({ keptSignInWays: vi.fn() }));
vi.mock('../_guard/account', () => ({ loadAccount: vi.fn() }));
vi.mock('../../_api/brand', () => ({
  loadBrand: vi.fn(() =>
    Promise.resolve({
      name: null,
      look: null,
      logo: null,
      background: null,
      signIn: null,
      icon: null,
      adminHome: null,
      theme: null,
    }),
  ),
}));
vi.mock('../../admin/_ui/maker-ground.webp', () => ({
  default: { src: '/media/ground.0a1b2c.webp' },
}));
vi.mock('../_themes/studio/room.webp', () => ({ default: { src: '/media/room.0a1b2c.webp' } }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);

const coursePath = '/courses/abc';
const courseTitle = 'A course';
const button = 'button';
afterEach(() => {
  cleanup();
  // Only the pictures asked for early: the styles in the head are needed by the next test.
  document.head.querySelectorAll('link').forEach((link) => link.remove());
});

it.each([
  ['of the theme that was picked', null],
  ['of the company', '/learner-api/me/background?v=1'],
])('preloads the picture %s with the company for private images', async (_whose, background) => {
  vi.mocked(loadBrand).mockResolvedValue({
    name: null,
    look: null,
    logo: null,
    background,
    signIn: null,
    icon: null,
    adminHome: null,
    theme: 'studio',
  });
  vi.mocked(loadLearner).mockReturnValue(
    background ? Promise.resolve(signedInAs()) : new Promise(() => undefined),
  );
  void LearnerLayout({ children: null });
  await vi.waitFor(() => {
    const asked = [...document.head.querySelectorAll('link[rel="preload"][as="image"]')];
    const href = background ? background + '&lms=' + personWith().organisationId : studio.picture;
    expect(asked.map((link) => link.getAttribute('href'))).toEqual([href]);
  });
});

it('gives a signed-out learner the sign-in page, and comes back to the page they wanted', async () => {
  resetNavigation(coursePath);
  const google = { alias: 'google', label: 'Google' };
  vi.mocked(loadLearner).mockResolvedValue({ kind: 'signed_out' });
  vi.mocked(keptSignInWays).mockResolvedValue({
    kind: 'known',
    password: true,
    providers: [google],
  });
  const page = await LearnerLayout({ children: courseTitle });
  await act(async () => {
    renderInTheme(page);
  });
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome back');
  expect(screen.queryByText(courseTitle)).toBeNull();
  for (const name of ['Continue', 'Google']) {
    const { form } = screen.getByRole<HTMLButtonElement>(button, { name });
    expect(new FormData(form!).get('returnTo')).toBe(coursePath);
  }
  // Setup is the admin's: a learner is sent to their administrator instead.
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.getByText(/ask your administrator/i)).toBeTruthy();
});

it('tells a learner that a code is coming where Keycloak emails one', async () => {
  resetNavigation(coursePath);
  vi.mocked(loadLearner).mockResolvedValue({ kind: 'signed_out' });
  vi.mocked(keptSignInWays).mockResolvedValue({
    kind: 'known',
    password: true,
    emailCode: true,
    passwordFirst: true,
    providers: [],
  });
  const page = await LearnerLayout({ children: courseTitle });
  await act(async () => {
    renderInTheme(page);
  });
  expect(screen.getByRole(button, { name: 'Send code' })).toBeTruthy();
  expect(screen.getByLabelText(/we’ll send a code/)).toBeTruthy();
  expect(screen.getByRole(button, { name: 'Use your password' })).toBeTruthy();
});
