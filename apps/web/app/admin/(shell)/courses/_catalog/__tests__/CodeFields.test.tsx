import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { callAdminApi } from '../../../../../_api/admin-call';
import { loadCatalogCard } from '../load';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));

const api = vi.mocked(callAdminApi);
const path = `/courses/${COURSE_ID}/catalog`;
const LISTED = { until: null, listed: true };
const LAST_DAY = '2999-01-14T23:59:59.000Z';
const withCode = (text = 'ABCD2345', rule: object = LISTED) => ({
  enabled: false,
  code: { ...LISTED, ...rule, text },
});
const button = (name: string) => screen.getByRole('button', { name });
const box = (name: RegExp) => screen.getByRole('checkbox', { name });
const press = (name: string) => fireEvent.click(button(name));
const answer = (data: object) => api.mockResolvedValueOnce({ ok: true, data });
const sent = () => api.mock.lastCall?.[0];

async function show(settings: object) {
  answer(settings);
  renderInTheme(await loadCatalogCard(COURSE_ID, false));
}

beforeEach(() => {
  api.mockReset();
});
afterEach(cleanup);

describe('a course that people join with a code', () => {
  it('offers the choice once people may enroll, and shows the code after saving', async () => {
    await show({ enabled: false });
    expect(screen.queryByRole('radiogroup')).toBeNull();
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.getByRole('radio', { name: 'Anyone', checked: true })).toBeTruthy();
    expect(screen.queryByText(/You get the code/)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'With a code' }));
    expect(screen.getByText('You get the code when you save.')).toBeTruthy();
    answer(withCode());
    press('Save changes');
    expect(await screen.findByText('ABCD 2345')).toBeTruthy();
    const body = { enabled: false, code: LISTED, was: false };
    expect(sent()).toMatchObject({ method: 'PUT', path, body });
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });

  it('copies the code as it is shown', async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal(
      'navigator',
      Object.assign(Object.create(navigator), { clipboard: { writeText } }),
    );
    await show(withCode());
    press('Copy');
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('ABCD 2345'));
    vi.unstubAllGlobals();
  });

  it('keeps a last day and hides the course, from what was seen', async () => {
    await show(withCode());
    fireEvent.click(box(/Courses page/));
    fireEvent.click(box(/last day/));
    press('Save changes');
    expect(screen.getByText(/Choose a date from today on/)).toBeTruthy();
    expect(api).toHaveBeenCalledOnce();
    fireEvent.change(screen.getByLabelText('Last day'), { target: { value: '2999-01-14' } });
    const code = { until: LAST_DAY, listed: false };
    answer(withCode('ABCD2345', code));
    press('Save changes');
    await screen.findByRole('status');
    expect(sent()?.body).toEqual({ enabled: false, code, was: false, codeWas: LISTED });
  });

  it('says that the last day is over, and can change the rest all the same', async () => {
    const until = '2020-01-14T23:59:59.000Z';
    await show(withCode('ABCD2345', { until }));
    expect(screen.getByText(/no longer works/)).toBeTruthy();
    fireEvent.click(box(/Courses page/));
    answer(withCode('ABCD2345', { until, listed: false }));
    press('Save changes');
    await screen.findByRole('status');
    expect(sent()?.body).toMatchObject({ code: { until, listed: false } });
  });
});

describe('another code', () => {
  it('asks first, and then shows the new one', async () => {
    await show(withCode());
    press('New code');
    expect(screen.getByRole('alertdialog').textContent).toContain('stays enrolled');
    press('Cancel');
    expect(api).toHaveBeenCalledOnce();
    press('New code');
    answer(withCode('WXYZ6789'));
    press('Make a new code');
    expect(await screen.findByText('WXYZ 6789')).toBeTruthy();
    expect(sent()).toMatchObject({
      method: 'POST',
      path: `${path}/code`,
      body: { was: 'ABCD2345' },
    });
    expect(screen.queryByText('ABCD 2345')).toBeNull();
  });

  it('shows the one somebody else made, and tells when there is none', async () => {
    await show(withCode());
    press('New code');
    api.mockResolvedValueOnce({ ok: false, kind: 'conflict' });
    answer(withCode('WXYZ6789'));
    press('Make a new code');
    expect(await screen.findByText('WXYZ 6789')).toBeTruthy();
    press('New code');
    api.mockRejectedValueOnce(new Error('lost'));
    answer(withCode('WXYZ6789'));
    press('Make a new code');
    expect((await screen.findByRole('alert')).textContent).toContain('Try again');
    expect(screen.getByText('WXYZ 6789')).toBeTruthy();
  });

  it('waits until an edit is saved or taken back', async () => {
    await show(withCode());
    fireEvent.click(box(/Courses page/));
    expect((button('New code') as HTMLButtonElement).disabled).toBe(true);
    press('Cancel');
    expect((button('New code') as HTMLButtonElement).disabled).toBe(false);
  });
});
