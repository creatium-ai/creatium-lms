import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { callAdminApi } from '../../../../../../_api/admin-call';
import { RequestsCard } from '../RequestsCard';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));
const api = vi.mocked(callAdminApi);

const toggle = () => screen.getByRole<HTMLInputElement>('switch', { name: /Direct managers/ });
const isOn = () => toggle().checked || toggle().getAttribute('aria-checked') === 'true';

beforeEach(() => api.mockReset());
afterEach(cleanup);

it('saves at once', async () => {
  api.mockResolvedValueOnce({ ok: true, data: { managersAnswer: true } });
  renderInTheme(<RequestsCard saved={false} />);
  expect(isOn()).toBe(false);
  fireEvent.click(toggle());
  await vi.waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'PUT', body: { managersAnswer: true } }),
    ),
  );
  await vi.waitFor(() => expect(screen.queryByText(/Saving/)).toBeNull());
  expect(isOn()).toBe(true);
});

it('goes back when it was refused, and says why', async () => {
  api.mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
  renderInTheme(<RequestsCard saved={false} />);
  fireEvent.click(toggle());
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(isOn()).toBe(false);
});

it('offers nothing to turn when it could not be read', () => {
  renderInTheme(<RequestsCard saved={null} />);
  expect(screen.queryByRole('switch')).toBeNull();
  expect(screen.getByText(/could not be read/)).toBeTruthy();
});
