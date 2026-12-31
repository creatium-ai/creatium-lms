import { cleanup, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { readBrandToEdit } from '../../../../../_api/brand';
import Page from '../../page';
import { COPY } from '../copy';

vi.mock('../../../../../_api/brand', async (original) => ({
  ...(await original<object>()),
  readBrandToEdit: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../actions', () => ({}));
vi.mock('../../../../_guard/admin-page', () => ({
  adminTitle: vi.fn(),
  adminPage: (_key: string, render: (given: object) => ReactNode) => () =>
    render({ entry: { path: '/admin/brand' }, me: { organisationId: 'lms-one' } }),
}));

const open = async () => renderInTheme(await (Page as unknown as () => Promise<ReactNode>)());
const color = () => screen.queryByRole('button', { name: 'Main color, #7A1F2B' });

afterEach(cleanup);

it('starts from the saved colors', async () => {
  const look = { mainColor: '#7A1F2B', accentColor: '#C2410C' };
  vi.mocked(readBrandToEdit).mockResolvedValue({
    ok: true,
    data: {
      look,
      logo: null,
      background: null,
      signIn: null,
      icon: null,
      adminHome: null,
      theme: null,
    },
  } as Awaited<ReturnType<typeof readBrandToEdit>>);
  await open();
  expect(color()).toBeTruthy();
});

it('asks for the pictures of the LMS the page is of', async () => {
  const none = { look: null, background: null, signIn: null, adminHome: null, theme: null };
  vi.mocked(readBrandToEdit).mockResolvedValue({
    ok: true,
    data: { ...none, logo: { version: '1' }, icon: { version: '2' } },
  } as Awaited<ReturnType<typeof readBrandToEdit>>);
  await open();
  const shown = [...document.querySelectorAll('img')].map((image) => image.getAttribute('src'));
  expect(shown).toContain('/learner-api/me/logo?v=1&lms=lms-one');
  expect(shown).toContain('/learner-api/me/icon?v=2&lms=lms-one');
});

it('offers nothing to change when the saved brand could not be read', async () => {
  vi.mocked(readBrandToEdit).mockResolvedValue({
    ok: false,
    kind: 'unavailable',
    reason: 'network',
  } as Awaited<ReturnType<typeof readBrandToEdit>>);
  await open();
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.queryByRole('button', { name: COPY.publish })).toBeNull();
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(COPY.title);
});
