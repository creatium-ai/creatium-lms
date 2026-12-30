import { MakerProvider } from '@open-lms/maker-ui';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { callAdminApi } from '../../_api/admin-call';
import { Download } from '../Download';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));
vi.mock('../release', () => ({ release: () => ({ version: '1.0.0' }) }));
vi.mock('../device', () => ({ device: async () => 'windows' }));

const call = vi.mocked(callAdminApi);
const lost = { ok: false, kind: 'unavailable', reason: 'network' } as const;
const file = { name: 'file', bytes: 123, sha256: 'a'.repeat(64) };
const files = { version: '1.0.0', windows: file, apple: file, intel: file };
const company = { id: 'team', name: null, icon: null };

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function toggle(visible = false) {
  render(
    <MakerProvider>
      <Download admin visible={visible} files={files} company={company} address={null} link={null}>
        Preview
      </Download>
    </MakerProvider>,
  );
  fireEvent.click(screen.getByRole('switch'));
}

it.each([true, false])('shows the saved value %s after a lost save reply', async (visible) => {
  call.mockResolvedValueOnce(lost).mockResolvedValueOnce({
    ok: true,
    data: visible ? { desktopApp: true } : {},
  });
  toggle(!visible);
  await waitFor(() => expect(call).toHaveBeenCalledTimes(2));
  expect(call.mock.calls[0]?.[0]).toMatchObject({ method: 'PUT', body: { visible } });
  expect(call.mock.calls[1]?.[0].path).toBe('/me/brand');
  await screen.findByRole('switch', { checked: visible });
  expect(screen.queryByRole('alert')).toBeNull();
});

it('keeps the old value when the server confirms the change did not stick', async () => {
  call
    .mockResolvedValueOnce({ ok: false, kind: 'unreadable', requestId: null })
    .mockResolvedValueOnce({ ok: true, data: {} });
  toggle();
  await screen.findByRole('alert');
  expect(call).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('switch', { checked: false })).toBeTruthy();
});

it('retries only the read when both the save reply and the first read are lost', async () => {
  call
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(lost)
    .mockResolvedValueOnce({ ok: true, data: { desktopApp: true } });
  toggle();
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('Couldn’t confirm');
  expect(screen.getByRole('switch').hasAttribute('disabled')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByRole('switch', { checked: true });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(call.mock.calls.map(([request]) => request.method ?? 'GET')).toEqual([
    'PUT',
    'GET',
    'GET',
  ]);
});
