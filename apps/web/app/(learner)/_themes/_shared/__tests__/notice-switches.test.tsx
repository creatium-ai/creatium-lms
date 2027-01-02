import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { saveNoticeChoice } from '../../../_client/notice-choices';
import { THEMES } from '../../index';
import type { SettingsProps } from '../../types';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/notice-choices', () => ({ saveNoticeChoice: vi.fn() }));

const COURSES = { notice: 'course_assigned', channel: 'email', on: true };
const DUE = { notice: 'course_due', channel: 'email', on: true };
const NEW = 'Email me about new courses';
const DATES = 'Email me about due dates';
const refused = (code: string) =>
  ({ ok: false, failure: { code, status: 500, requestId: null } }) as const;

describe.each(THEMES)('emails and alerts in $name', ({ Settings }) => {
  const show = (notices?: SettingsProps['notices']) =>
    renderInTheme(<Settings connectors={[]} notices={notices} />);
  const card = () => within(screen.getByRole('region', { name: 'Emails and alerts' }));
  const one = (name: string) => card().getByRole('switch', { name });
  const isOn = (name: string) => (one(name) as HTMLInputElement).checked;

  beforeEach(() => {
    resetNavigation('/settings');
    vi.mocked(saveNoticeChoice).mockReset();
  });
  afterEach(cleanup);

  it('turns off the one that was pressed', async () => {
    const items = [COURSES, { ...DUE, on: false }];
    vi.mocked(saveNoticeChoice).mockResolvedValue({ ok: true, data: { items } });
    show([COURSES, DUE]);
    fireEvent.click(one(DATES));
    await waitFor(() => expect(isOn(DATES)).toBe(false));
    expect(saveNoticeChoice).toHaveBeenCalledExactlyOnceWith({ ...DUE, on: false });
    expect(isOn(NEW)).toBe(true);
  });

  it('takes one press at a time', () => {
    vi.mocked(saveNoticeChoice).mockReturnValue(new Promise(() => {}));
    show([COURSES, DUE]);
    fireEvent.click(one(DATES));
    fireEvent.click(one(NEW));
    expect(saveNoticeChoice).toHaveBeenCalledOnce();
  });

  it.each([
    ['internal', 'That was not saved. Try again.'],
    ['unauthenticated', 'You are signed out. Sign in again to change this.'],
  ])('stays as it was when it is not saved (%s), and says so', async (code, words) => {
    vi.mocked(saveNoticeChoice).mockResolvedValue(refused(code));
    show([DUE]);
    fireEvent.click(one(DATES));
    await waitFor(() => expect(card().getByRole('alert').textContent).toBe(words));
    expect(isOn(DATES)).toBe(true);
  });

  it('follows what another window saved, once the page is read anew', () => {
    const { rerender } = show([DUE]);
    rerender(<Settings connectors={[]} notices={[{ ...DUE, on: false }]} />);
    expect(isOn(DATES)).toBe(false);
  });

  it('is not there without one to choose, or with only one it has no words for', () => {
    show();
    expect(screen.queryByText('Emails and alerts')).toBeNull();
    cleanup();
    show([{ notice: 'something_new', channel: 'email', on: true }]);
    expect(screen.queryByRole('region', { name: 'Emails and alerts' })).toBeNull();
  });
});
