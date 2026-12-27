import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { revalidatePath } from 'next/cache';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { callAdminApi } from '../../../../../_api/admin-call';
import { changeCertificatePolicy } from '../actions';
import { loadCertificateCard } from '../load';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));

const off = { enabled: false };
const never = { enabled: true, validForMonths: null };
const yearly = { enabled: true, validForMonths: 12 };
const api = vi.mocked(callAdminApi);
const path = `/courses/${COURSE_ID}/certificate-settings`;
const toggle = () => screen.getByRole('switch', { name: 'Issue certificates' });
const save = () => screen.getByRole('button', { name: 'Save changes' });
const cancel = () => screen.getByRole('button', { name: 'Cancel' });
const monthField = () => screen.getByRole('textbox', { name: 'Months' });
const chooseMonths = () => fireEvent.click(screen.getByRole('radio', { name: /Expires after/ }));
const enter = (value: string) => fireEvent.change(monthField(), { target: { value } });

async function show(settings: object = off) {
  api.mockResolvedValueOnce({ ok: true, data: settings });
  renderInTheme(await loadCertificateCard(COURSE_ID));
}

beforeEach(() => {
  api.mockReset();
  vi.mocked(revalidatePath).mockClear();
});
afterEach(cleanup);

describe('course details certificate settings', () => {
  it('starts off and only saves a lifetime policy after the author confirms', async () => {
    await show();
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByRole('radio')).toBeNull();
    expect(api).toHaveBeenCalledWith(expect.objectContaining({ path }));
    fireEvent.click(toggle());
    expect(screen.getByRole('radio', { name: 'Never expires' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(api).toHaveBeenCalledTimes(1);
    api.mockResolvedValueOnce({ ok: true, data: never });
    fireEvent.click(save());
    await screen.findByRole('status');
    expect(api).toHaveBeenLastCalledWith(
      expect.objectContaining({ path, method: 'PUT', body: { settings: never, was: off } }),
    );
    expect(revalidatePath).toHaveBeenCalledOnce();
  });

  it('shows months only when selected, refuses invalid input and allows cancellation', async () => {
    await show(never);
    chooseMonths();
    for (const value of ['0', '', '1.2', '121', '1e2']) {
      enter(value);
      expect((save() as HTMLButtonElement).disabled).toBe(true);
    }
    enter('120');
    expect((save() as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(cancel());
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('saves a term then turns off only after a separate save', async () => {
    await show();
    fireEvent.click(toggle());
    chooseMonths();
    api.mockResolvedValueOnce({ ok: true, data: yearly });
    fireEvent.click(save());
    await screen.findByRole('status');
    expect(api).toHaveBeenLastCalledWith(
      expect.objectContaining({ body: { settings: yearly, was: off } }),
    );
    fireEvent.click(toggle());
    api.mockResolvedValueOnce({ ok: true, data: off });
    fireEvent.click(save());
    await screen.findByRole('status');
    expect(api).toHaveBeenLastCalledWith(
      expect.objectContaining({ body: { settings: off, was: yearly } }),
    );
  });

  it('keeps the author’s value when someone else changed the policy', async () => {
    await show(yearly);
    enter('6');
    api.mockResolvedValueOnce({ ok: false, kind: 'conflict' });
    fireEvent.click(save());
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Reload'));
    expect((monthField() as HTMLInputElement).value).toBe('6');
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('hides the control when the policy could not be read', async () => {
    api.mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    expect(await loadCertificateCard(COURSE_ID)).toBeNull();
  });

  it('checks the course and term again in the server action', async () => {
    expect(await changeCertificatePolicy('bad', { settings: yearly, was: off })).toEqual({
      kind: 'failed',
    });
    expect(
      await changeCertificatePolicy(COURSE_ID, {
        settings: { enabled: true, validForMonths: 123 },
        was: off,
      }),
    ).toEqual({ kind: 'failed' });
    expect(api).not.toHaveBeenCalled();
  });
});
