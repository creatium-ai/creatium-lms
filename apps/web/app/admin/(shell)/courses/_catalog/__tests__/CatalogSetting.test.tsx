import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { callAdminApi } from '../../../../../_api/admin-call';
import { loadCatalogCard } from '../load';
import { changeCatalogSetting } from '../actions';
import { CatalogSetting } from '../CatalogSetting';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));
const api = vi.mocked(callAdminApi);
const button = 'button';
const cancel = 'Cancel';
const checked = 'aria-checked';
const statusRole = 'status';
const put = 'PUT';
const toggle = () => screen.getByRole('switch', { name: 'Show in the catalog' });
const save = () => fireEvent.click(screen.getByRole(button, { name: 'Save changes' }));
async function show(enabled: boolean) {
  api.mockResolvedValueOnce({ ok: true, data: { enabled } });
  renderInTheme(await loadCatalogCard(COURSE_ID));
}
beforeEach(() => {
  api.mockReset();
});
afterEach(cleanup);
describe('catalog setting', () => {
  it('groups the switch under the Catalog heading on Details', async () => {
    await show(false);
    const card = within(screen.getByRole('group', { name: 'Catalog' }));
    expect(card.getByRole('heading', { level: 2, name: 'Catalog' })).toBeTruthy();
    expect(card.getByRole('switch')).toBe(toggle());
  });
  it('is hidden without permission and never sends an invalid course or forged assignment', async () => {
    api.mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    expect(await loadCatalogCard(COURSE_ID)).toBeNull();
    expect(await changeCatalogSetting('bad', { enabled: true, was: false })).toBe(false);
    expect(
      await changeCatalogSetting(COURSE_ID, { enabled: true, was: false, userId: 'other' }),
    ).toBe(false);
    expect(api).toHaveBeenCalledOnce();
  });
  it('follows a change by someone else, and keeps an edit that is not saved', async () => {
    const card = (initial: boolean) => (
      <CatalogSetting courseId={COURSE_ID} initial={initial} read={vi.fn()} save={vi.fn()} />
    );
    const { rerender } = renderInTheme(card(false));
    rerender(card(true));
    expect(toggle().getAttribute(checked)).toBe('true');
    fireEvent.click(toggle());
    rerender(card(false));
    rerender(card(true));
    expect(toggle().getAttribute(checked)).toBe('false');
    expect(screen.getByRole(button, { name: 'Save changes' })).toBeTruthy();
  });
  it('publishes only after confirmation and leaves cancellation local', async () => {
    await show(false);
    expect(toggle().getAttribute(checked)).toBe('false');
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole(button, { name: cancel }));
    expect(toggle().getAttribute(checked)).toBe('false');
    expect(api).toHaveBeenCalledOnce();
    fireEvent.click(toggle());
    api.mockResolvedValueOnce({ ok: true, data: { enabled: true } });
    save();
    await screen.findByRole(statusRole);
    expect(api).toHaveBeenLastCalledWith(
      expect.objectContaining({
        method: put,
        path: `/courses/${COURSE_ID}/catalog`,
        body: { enabled: true, was: false },
      }),
    );
  });
});
describe('catalog recovery', () => {
  it('reads back a lost write and can reverse the confirmed change', async () => {
    await show(false);
    fireEvent.click(toggle());
    api
      .mockRejectedValueOnce(new Error('lost answer'))
      .mockResolvedValueOnce({ ok: true, data: { enabled: true } });
    save();
    await screen.findByRole(statusRole);
    expect(screen.queryByRole(button, { name: cancel })).toBeNull();
    expect(toggle().getAttribute(checked)).toBe('true');
    fireEvent.click(toggle());
    api.mockResolvedValueOnce({ ok: true, data: { enabled: false } });
    save();
    await screen.findByRole(statusRole);
    expect(api).toHaveBeenLastCalledWith(
      expect.objectContaining({ method: put, body: { enabled: false, was: true } }),
    );
  });
});
describe('checking the stored value', () => {
  it('retries only the read if the saved state is still unknown', async () => {
    await show(false);
    fireEvent.click(toggle());
    api.mockRejectedValueOnce(new Error('write')).mockRejectedValueOnce(new Error('read'));
    save();
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole(button, { name: cancel }));
    expect(toggle().getAttribute(checked)).toBe('true');
    api.mockResolvedValueOnce({ ok: true, data: { enabled: true } });
    fireEvent.click(screen.getByRole(button, { name: 'Check again' }));
    await screen.findByRole(statusRole);
    expect(api.mock.calls.filter(([request]) => request.method === put)).toHaveLength(1);
  });
  it('keeps a confirmed unsaved edit visible for retry', async () => {
    await show(true);
    fireEvent.click(toggle());
    api
      .mockResolvedValueOnce({ ok: false, kind: 'forbidden' })
      .mockResolvedValueOnce({ ok: true, data: { enabled: true } });
    save();
    await screen.findByRole('alert');
    expect(screen.getByRole(button, { name: 'Save changes' })).toBeTruthy();
  });
});
