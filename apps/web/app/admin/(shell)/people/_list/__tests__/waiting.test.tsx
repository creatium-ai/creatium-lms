import { screen, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { countWaiting } from '../waiting';
import { WaitingNotice } from '../WaitingNotice';

const api = vi.hoisted(() => ({ fetchWaiting: vi.fn() }));
vi.mock('../../../../../_api/company-registration', () => api);

beforeEach(() => {
  api.fetchWaiting.mockReset().mockResolvedValue({ ok: true, data: { items: [], total: 2 } });
});
afterEach(cleanup);

it('counts who waits, for somebody who can answer them', async () => {
  expect(await countWaiting(['people.manage', 'platform.manage'])).toBe(2);
});

it('asks nothing for anybody else, and leaves it out when there is no answer', async () => {
  expect(await countWaiting(['people.manage'])).toBe(0);
  expect(api.fetchWaiting).not.toHaveBeenCalled();
  api.fetchWaiting.mockResolvedValue({ ok: false, kind: 'error', requestId: null });
  expect(await countWaiting(['people.manage', 'platform.manage'])).toBe(0);
});

it('leads to where they are answered', () => {
  renderInTheme(<WaitingNotice count={1} />);
  expect(screen.getByText('1 person wants to join.')).toBeTruthy();
  const link = screen.getByRole('link', { name: 'Review' });
  expect(link.getAttribute('href')).toBe('/admin/settings/sign-in');
});
