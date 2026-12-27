import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { callAdminApi } from '../../../../../_api/admin-call';
import { loadCatalogCard } from '../load';
import { changeCatalogSetting } from '../actions';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));
const api = vi.mocked(callAdminApi);
const toggle = () => screen.getByRole('switch', { name: 'Show in the catalog' });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
async function show(enabled: boolean) {
  api.mockResolvedValueOnce({ ok: true, data: { enabled } });
  renderInTheme(await loadCatalogCard(COURSE_ID));
}
beforeEach(() => {
  api.mockReset();
});
afterEach(cleanup);
describe('catalog setting', () => {
  it('is hidden without permission and never sends an invalid course or forged assignment', async () => {
    api.mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    expect(await loadCatalogCard(COURSE_ID)).toBeNull();
    expect(await changeCatalogSetting('bad', { enabled: true, was: false })).toBe(false);
    expect(
      await changeCatalogSetting(COURSE_ID, { enabled: true, was: false, userId: 'other' }),
    ).toBe(false);
    expect(api).toHaveBeenCalledOnce();
  });
  it('publishes only after confirmation and leaves cancellation local', async () => {
    await show(false);
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(api).toHaveBeenCalledOnce();
    fireEvent.click(toggle());
    api.mockResolvedValueOnce({ ok: true, data: { enabled: true } });
    save();
    await screen.findByRole('status');
    expect(api).toHaveBeenLastCalledWith(
      expect.objectContaining({
        method: 'PUT',
        path: `/courses/${COURSE_ID}/catalog`,
        body: { enabled: true, was: false },
      }),
    );
  });
  it('keeps an uncertain edit visible for retry', async () => {
    await show(true);
    fireEvent.click(toggle());
    api.mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    save();
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
  });
});
