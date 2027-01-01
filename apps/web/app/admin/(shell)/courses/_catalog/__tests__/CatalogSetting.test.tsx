import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { callAdminApi } from '../../../../../_api/admin-call';
import { loadCatalogCard } from '../load';
import { changeCatalogSetting } from '../actions';
import { CatalogSetting } from '../CatalogSetting';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));
const refresh = vi.fn();
const api = vi.mocked(callAdminApi);
const button = 'button';
const cancel = 'Cancel';
const switchRole = 'switch';
const alertRole = 'alert';
const statusRole = 'status';
const put = 'PUT';
const toggle = () => screen.getByRole(switchRole, { name: 'Let people enroll themselves' });
const expectChecked = (value: boolean) =>
  expect(toggle().getAttribute('aria-checked')).toBe(String(value));
const saveButton = () => screen.getByRole(button, { name: 'Save changes' });
const save = () => fireEvent.click(saveButton());
async function show(enabled: boolean) {
  api.mockResolvedValueOnce({ ok: true, data: { enabled } });
  renderInTheme(await loadCatalogCard(COURSE_ID, false));
}
beforeEach(() => {
  api.mockReset();
});
afterEach(cleanup);
describe('catalog setting', () => {
  it('offers a retry when the setting could not load', async () => {
    api.mockResolvedValueOnce({ ok: false, kind: 'unavailable', reason: 'network' });
    renderInTheme(await loadCatalogCard(COURSE_ID, false));
    expect(screen.getByRole(alertRole).textContent).toContain('enrollment setting');
    expect(screen.queryByRole(switchRole)).toBeNull();
    fireEvent.click(screen.getByRole(button, { name: 'Try again' }));
    expect(refresh).toHaveBeenCalledOnce();
  });
  it.each([
    [true, 'Only people who have never been enrolled in it can join.'],
    [
      false,
      'Once you publish this course, only people who have never been enrolled in it can join.',
    ],
  ])('says who can join, for a course that is published: %s', async (published, words) => {
    api.mockResolvedValueOnce({ ok: true, data: { enabled: false } });
    renderInTheme(await loadCatalogCard(COURSE_ID, published));
    expect(screen.getByText(words)).toBeTruthy();
  });
  it('says what ends before it is turned off', async () => {
    await show(true);
    expect(screen.queryByText(/taken off the list/)).toBeNull();
    fireEvent.click(toggle());
    expect(screen.getByText(/asked to join or waits for a place is taken off/)).toBeTruthy();
  });
  it('says the same for a course that people join with a code', async () => {
    const code = { text: 'ABCD2345', until: null, listed: true };
    api.mockResolvedValueOnce({ ok: true, data: { enabled: false, code } });
    renderInTheme(await loadCatalogCard(COURSE_ID, false));
    fireEvent.click(screen.getByRole('radio', { name: 'Anyone' }));
    expect(screen.queryByText(/taken off the list/)).toBeNull();
    fireEvent.click(toggle());
    expect(screen.getByText(/asked to join or waits for a place is taken off/)).toBeTruthy();
  });
  it('groups the switch under the Enrollment heading on Details', async () => {
    await show(false);
    const card = within(screen.getByRole('group', { name: 'Enrollment' }));
    expect(card.getByRole('heading', { level: 2, name: 'Enrollment' })).toBeTruthy();
    expect(card.getByRole(switchRole)).toBe(toggle());
  });
  it('is hidden without permission and never sends an invalid course or forged assignment', async () => {
    api.mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    expect(await loadCatalogCard(COURSE_ID, false)).toBeNull();
    expect(await changeCatalogSetting('bad', { enabled: true, was: false })).toBeNull();
    expect(
      await changeCatalogSetting(COURSE_ID, { enabled: true, was: false, userId: 'other' }),
    ).toBeNull();
    expect(api).toHaveBeenCalledOnce();
  });
});
/** Where the focus is at the moment the outcome is on the page, before anything later moves it. */
const focusOnceSaved = () =>
  new Promise<Element | null>((resolve) => {
    const observer = new MutationObserver(() => {
      if (screen.queryByRole(statusRole)) {
        observer.disconnect();
        resolve(document.activeElement);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
describe('focus after editing', () => {
  it('has the focus on the switch as soon as the change is saved', async () => {
    await show(false);
    fireEvent.click(toggle());
    saveButton().focus();
    api.mockResolvedValueOnce({ ok: true, data: { enabled: true } });
    const focused = focusOnceSaved();
    save();
    expect(await focused).toBe(toggle());
  });
  it.each([cancel, 'Save changes'])('returns focus to the switch after %s', async (name) => {
    await show(false);
    fireEvent.click(toggle());
    const action = screen.getByRole(button, { name });
    action.focus();
    api.mockResolvedValueOnce({ ok: true, data: { enabled: true } });
    fireEvent.click(action);
    if (name !== cancel) {
      await screen.findByRole(statusRole);
    }
    expect(document.activeElement).toBe(toggle());
  });
});
/** The card as the page draws it after one read of the setting. */
const card = (enabled: boolean, answers: Partial<ComponentProps<typeof CatalogSetting>> = {}) => (
  <CatalogSetting
    courseId={COURSE_ID}
    published={false}
    initial={{ enabled }}
    read={vi.fn()}
    save={vi.fn()}
    renew={vi.fn()}
    {...answers}
  />
);
describe('editing the setting', () => {
  it('follows a change by someone else, also under an edit that is not saved', async () => {
    const { rerender } = renderInTheme(card(false));
    rerender(card(true));
    expectChecked(true);
    rerender(card(false));
    fireEvent.click(toggle());
    // Another admin turns it on too: nothing is left to save or to take back.
    rerender(card(true));
    expectChecked(true);
    expect(screen.queryByRole(button)).toBeNull();
    fireEvent.click(toggle());
    expect(saveButton()).toBeTruthy();
    fireEvent.click(screen.getByRole(button, { name: cancel }));
    expectChecked(true);
  });
  it('publishes only after confirmation and leaves cancellation local', async () => {
    await show(false);
    expectChecked(false);
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole(button, { name: cancel }));
    expectChecked(false);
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
    expectChecked(true);
    fireEvent.click(toggle());
    api.mockResolvedValueOnce({ ok: true, data: { enabled: false } });
    save();
    await screen.findByRole(statusRole);
    expect(api).toHaveBeenLastCalledWith(
      expect.objectContaining({ method: put, body: { enabled: false, was: true } }),
    );
  });
});
describe('when the page reads the setting again', () => {
  it('follows it back to what the page said before the last save', async () => {
    const answers = { save: async () => ({ enabled: true }) };
    const { rerender } = renderInTheme(card(false, answers));
    fireEvent.click(toggle());
    save();
    await screen.findByRole(statusRole);
    // Someone else turned it off, so the page says "off" as it did at first.
    rerender(card(false, answers));
    expectChecked(false);
    expect(screen.queryByRole(statusRole)).toBeNull();
    expect(screen.queryByRole(button)).toBeNull();
  });
  it('keeps an edit that is not saved when that read fails', async () => {
    api.mockResolvedValueOnce({ ok: true, data: { enabled: false } });
    const { rerender } = renderInTheme(await loadCatalogCard(COURSE_ID, false));
    fireEvent.click(toggle());
    api.mockResolvedValueOnce({ ok: false, kind: 'unavailable', reason: 'network' });
    rerender(await loadCatalogCard(COURSE_ID, false));
    expectChecked(true);
    expect(saveButton()).toBeTruthy();
    expect(screen.queryByRole(alertRole)).toBeNull();
  });
});
describe('losing the right to change it', () => {
  it.each(['forbidden', 'not_found'] as const)('says so once it is %s', async (kind) => {
    await show(false);
    fireEvent.click(toggle());
    saveButton().focus();
    api.mockResolvedValue({ ok: false, kind });
    save();
    const said = await screen.findByText('You can no longer change this setting.');
    expect(screen.queryByRole(button)).toBeNull();
    expectChecked(false);
    expect(toggle()).toHaveProperty('disabled', true);
    expect(document.activeElement).toBe(said);
  });
});
describe('checking the stored value', () => {
  it('retries only the read if the saved state is still unknown', async () => {
    await show(false);
    fireEvent.click(toggle());
    api.mockRejectedValueOnce(new Error('write')).mockRejectedValueOnce(new Error('read'));
    save();
    await screen.findByRole(alertRole);
    fireEvent.click(screen.getByRole(button, { name: cancel }));
    expectChecked(true);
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
    await screen.findByRole(alertRole);
    expect(saveButton()).toBeTruthy();
  });
});
