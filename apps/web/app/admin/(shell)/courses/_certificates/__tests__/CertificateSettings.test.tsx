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
vi.mock('../../../../../_api/brand', () => ({
  loadBrand: () => Promise.resolve({ name: 'Northwind', logo: '/logo?v=1', look: null }),
}));

const off = { enabled: false };
const never = { enabled: true, validForMonths: null };
const yearly = { enabled: true, validForMonths: 12 };
const api = vi.mocked(callAdminApi);
const path = `/courses/${COURSE_ID}/certificate-settings`;
const toggle = () => screen.getByRole('switch', { name: 'Issue certificates' });
const save = () => screen.getByRole('button', { name: 'Save changes' });
const cancel = () => screen.getByRole('button', { name: 'Cancel' });
const details = { course: 'Presenting to a team', company: 'Northwind' };
const terms = () => screen.getByRole('combobox', { name: /Valid for/ });
async function choose(name: string) {
  fireEvent.click(terms());
  fireEvent.click(await screen.findByRole('option', { name }));
}
async function show(settings: object = off) {
  api.mockResolvedValueOnce({ ok: true, data: settings });
  renderInTheme(await loadCertificateCard({ id: COURSE_ID, title: details.course }, 'company-a'));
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
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(api).toHaveBeenCalledWith(expect.objectContaining({ path }));
    fireEvent.click(toggle());
    expect(terms().textContent).toContain('No end date');
    expect(api).toHaveBeenCalledTimes(1);
    api.mockResolvedValueOnce({ ok: true, data: never });
    fireEvent.click(save());
    await screen.findByRole('status');
    expect(api).toHaveBeenLastCalledWith(
      expect.objectContaining({ path, method: 'PUT', body: { settings: never, was: off } }),
    );
    expect(revalidatePath).toHaveBeenCalledOnce();
  });

  it('previews the selected term without issuing or saving', async () => {
    await show(never);
    await choose('2 years');
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    const preview = await screen.findByRole('dialog', { name: 'Certificate preview' });
    expect(preview.querySelector('img')?.getAttribute('src')).toBe('/logo?v=1&lms=company-a');
    expect(screen.getByText(details.course)).toBeTruthy();
    expect(screen.getByText(details.company)).toBeTruthy();
    expect(screen.getByText('12 March 2028')).toBeTruthy();
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('preserves a previously saved custom term when an edit is cancelled', async () => {
    await show({ enabled: true, validForMonths: 18 });
    expect(terms().textContent).toContain('18 months');
    await choose('3 years');
    fireEvent.click(cancel());
    expect(terms().textContent).toContain('18 months');
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('saves a term then turns off only after a separate save', async () => {
    await show();
    fireEvent.click(toggle());
    await choose('1 year');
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
    await choose('3 years');
    api.mockResolvedValueOnce({ ok: false, kind: 'conflict' });
    fireEvent.click(save());
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Reload'));
    expect(terms().textContent).toContain('3 years');
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('hides the control when the policy could not be read', async () => {
    api.mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    expect(
      await loadCertificateCard({ id: COURSE_ID, title: details.course }, 'company-a'),
    ).toBeNull();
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
