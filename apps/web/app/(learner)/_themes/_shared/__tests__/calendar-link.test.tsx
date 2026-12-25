import type { NewCalendarLink } from '@open-lms/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { endCalendarLink, makeCalendarLink } from '../../../_client/learner-api';
import { THEMES } from '../../index';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/learner-api', async (original) => ({
  ...(await original<object>()),
  makeCalendarLink: vi.fn(),
  endCalendarLink: vi.fn(),
}));

const SINCE = '2026-12-05T09:00:00.000Z';
const linkTo = (key: string) => `https://lms.example.org/learner-api/calendar/${key}.ics`;
const ANYONE = 'Anyone with the link can see the course titles and dates.';

describe.each(THEMES)('due dates in your calendar, in $name', ({ Settings }) => {
  const user = userEvent.setup();
  const open = (since: string | null) =>
    renderInTheme(<Settings connectors={[]} calendar={{ since }} />);
  const card = () => within(screen.getByRole('region', { name: 'Due dates in your calendar' }));
  const button = (name: string) => card().queryByRole('button', { name });
  const press = (name: string) => user.click(card().getByRole('button', { name }));
  const field = () => card().queryByRole<HTMLInputElement>('textbox', { name: /calendar link/ });
  const agree = async (name: string) =>
    user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name }));
  const makes = (...keys: string[]) =>
    keys.forEach((key) =>
      vi
        .mocked(makeCalendarLink)
        .mockResolvedValueOnce({ ok: true, data: { since: SINCE, url: linkTo(key) } }),
    );
  const fails = (code: string, status: number) =>
    vi
      .mocked(makeCalendarLink)
      .mockResolvedValueOnce({ ok: false, failure: { code, status, requestId: null } });

  beforeEach(() => {
    resetNavigation('/settings');
    vi.mocked(makeCalendarLink).mockReset();
    vi.mocked(endCalendarLink).mockReset();
  });
  afterEach(cleanup);

  it('says before a link is made who can read it', () => {
    open(null);
    expect(card().getByText(ANYONE)).toBeTruthy();
    expect(button('Copy link')).toBeNull();
    expect(button('Turn off')).toBeNull();
  });

  it('shows a link just made, and puts the keyboard on the button that copies it', async () => {
    makes('one');
    open(null);
    await press('Make a link');
    expect(field()?.value).toBe(linkTo('one'));
    expect(field()?.readOnly).toBe(true);
    expect(card().getByRole('status').textContent).toBe('Your calendar link is ready.');
    expect(document.activeElement).toBe(button('Copy link'));
    expect(card().getByText(/shown only this once/)).toBeTruthy();
    expect(card().getByText(ANYONE)).toBeTruthy();
    // Other pages the browser keeps would still say that there is none.
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it('copies the whole link, and says that it did', async () => {
    makes('one');
    open(null);
    await press('Make a link');
    await press('Copy link');
    expect(await navigator.clipboard.readText()).toBe(linkTo('one'));
    expect(button('Copied')).not.toBeNull();
  });

  it('leaves the link to select when the browser will not copy it', async () => {
    makes('one');
    open(null);
    await press('Make a link');
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('refused'));
    await press('Copy link');
    await waitFor(() =>
      expect(card().getByRole('alert').textContent).toMatch(/^Your browser did not copy it/),
    );
    await user.click(field()!);
    expect(field()!.selectionEnd).toBe(linkTo('one').length);
  });

  it('later says only since when it is on: nobody can read the link again', () => {
    open(SINCE);
    expect(card().getByText(/^On since/).textContent).toMatch(/^On since 5 Dec/);
    expect(field()).toBeNull();
    expect(button('Copy link')).toBeNull();
    expect(button('Make a link')).toBeNull();
    expect(card().getByText(ANYONE)).toBeTruthy();
  });

  it('asks before a new link ends the one in use', async () => {
    makes('two');
    open(SINCE);
    await press('Make a new link');
    expect(makeCalendarLink).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog').textContent).toMatch(/now stops working/);
    await agree('Make a new link');
    expect(field()?.value).toBe(linkTo('two'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(document.activeElement).toBe(button('Copy link'));
  });

  it('turns it off after a question, and offers a new one', async () => {
    vi.mocked(endCalendarLink).mockResolvedValue({ ok: true, data: { since: null } });
    open(SINCE);
    await press('Turn off');
    expect(endCalendarLink).not.toHaveBeenCalled();
    await agree('Turn off');
    expect(card().getByRole('status').textContent).toBe('Your calendar link is off.');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(document.activeElement).toBe(button('Make a link'));
  });

  it('changes nothing when the person says no', async () => {
    open(SINCE);
    await press('Turn off');
    await agree('Cancel');
    expect(endCalendarLink).not.toHaveBeenCalled();
    expect(button('Turn off')).not.toBeNull();
  });

  it.each([
    ['no web address', 'conflict', 409, /does not know its own web address/],
    ['no sign-in any more', 'unauthenticated', 401, /^You are signed out/],
    ['no answer', 'offline', 0, /^That did not work. Check your connection/],
    ['anything else', 'forbidden', 403, /^That did not work. Ask an administrator/],
  ])('says why with %s, and keeps what was there', async (_, code, status, why) => {
    fails(code, status);
    open(null);
    await press('Make a link');
    expect(card().getByRole('alert').textContent).toMatch(why);
    expect(button('Make a link')).not.toBeNull();
  });

  it('makes one link for two quick presses', async () => {
    let answer: (link: NewCalendarLink) => void = () => undefined;
    vi.mocked(makeCalendarLink).mockReturnValue(
      new Promise((done) => {
        answer = (data) => done({ ok: true, data });
      }),
    );
    open(null);
    await press('Make a link');
    await press('Make a link');
    expect(button('Make a link')?.getAttribute('aria-disabled')).toBe('true');
    answer({ since: SINCE, url: linkTo('one') });
    await waitFor(() => expect(field()).not.toBeNull());
    expect(makeCalendarLink).toHaveBeenCalledTimes(1);
  });
});
