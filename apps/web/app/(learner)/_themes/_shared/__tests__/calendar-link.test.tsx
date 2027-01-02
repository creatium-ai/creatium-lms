import type { NewCalendarLink } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import {
  endCalendarLink,
  makeCalendarLink,
  readCalendarLink,
} from '../../../_client/calendar-link';
import { THEMES } from '../../index';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/calendar-link', () => ({
  makeCalendarLink: vi.fn(),
  endCalendarLink: vi.fn(),
  readCalendarLink: vi.fn(),
}));

const SINCE = '2026-12-05T09:00:00.000Z';
const LATER = '2026-12-20T09:00:00.000Z';
const linkTo = (key: string) => `https://lms.example.org/learner-api/calendar/${key}.ics`;
const ANYONE = 'Anyone with the link can see the course titles and dates.';

/** An answer that comes when the test says so. */
function later<T>() {
  let answer: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    answer = done;
  });
  return { promise, answer: (value: T) => act(async () => answer(value)) };
}

describe.each(THEMES)('due dates in your calendar, in $name', ({ Settings }) => {
  const user = userEvent.setup();
  const open = (since: string | null) =>
    renderInTheme(<Settings connectors={[]} calendar={{ since }} />);
  const card = () => within(screen.getByRole('region', { name: 'Due dates in your calendar' }));
  const button = (name: string) => card().queryByRole('button', { name });
  const press = (name: string) => user.click(card().getByRole('button', { name }));
  // The focus moves right after the card is drawn, not with it.
  const hasKeyboard = (part: HTMLElement | null) =>
    waitFor(() => expect(document.activeElement).toBe(part));
  const field = () => card().queryByRole<HTMLInputElement>('textbox', { name: /calendar link/ });
  const agree = async (name: string) =>
    user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name }));
  const makes = (...keys: string[]) =>
    keys.forEach((key) =>
      vi
        .mocked(makeCalendarLink)
        .mockResolvedValueOnce({ ok: true, data: { since: SINCE, url: linkTo(key) } }),
    );
  const failure = (code: string, status: number) =>
    ({ ok: false, failure: { code, status, requestId: null } }) as const;
  const fails = (code: string, status: number) =>
    vi.mocked(makeCalendarLink).mockResolvedValueOnce(failure(code, status));
  /** What the server says when it is asked what there is now. */
  const nowThere = (since: string | null) =>
    vi.mocked(readCalendarLink).mockResolvedValue({ ok: true, data: { since } });

  beforeEach(() => {
    resetNavigation('/settings');
    vi.mocked(makeCalendarLink).mockReset();
    vi.mocked(endCalendarLink).mockReset();
    vi.mocked(readCalendarLink).mockReset();
    nowThere(null);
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
    await hasKeyboard(button('Copy link'));
    expect(card().getByText(/shown only this once/)).toBeTruthy();
    // Only what is of use now: a new one again, and since when, come once this one is copied.
    expect(button('Make a new link')).toBeNull();
    expect(card().queryByText(/^On since/)).toBeNull();
    expect(button('Turn off')).not.toBeNull();
    expect(card().getByText(ANYONE)).toBeTruthy();
    // Other pages the browser keeps would still say that there is none.
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it('keeps the keyboard where the learner moved it while a link is being made', async () => {
    const making = later<Awaited<ReturnType<typeof makeCalendarLink>>>();
    vi.mocked(makeCalendarLink).mockReturnValueOnce(making.promise);
    renderInTheme(
      <>
        <Settings connectors={[]} calendar={{ since: null }} />
        <button type="button">Next setting</button>
      </>,
    );
    const make = card().getByRole('button', { name: 'Make a link' });
    make.focus();
    await user.keyboard('{Enter}');
    expect(makeCalendarLink).toHaveBeenCalledTimes(1);
    await user.tab();
    const movedTo = document.activeElement;
    expect(movedTo?.tagName).toBe('BUTTON');
    expect(movedTo).not.toBe(make);

    await making.answer({ ok: true, data: { since: SINCE, url: linkTo('one') } });

    expect(button('Copy link')).not.toBeNull();
    expect(document.activeElement).toBe(movedTo);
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
    expect(card().getByText(/^On since/).textContent).toMatch(/^On since Dec 5/);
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
    expect(screen.getByRole('alertdialog').textContent).toContain(
      'The link you use now stops working. Add the new one to your calendar app.',
    );
    await agree('Make a new link');
    expect(field()?.value).toBe(linkTo('two'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await hasKeyboard(button('Copy link'));
  });

  it('turns it off after a question, and offers a new one', async () => {
    vi.mocked(endCalendarLink).mockResolvedValue({ ok: true, data: { since: null } });
    open(SINCE);
    await press('Turn off');
    expect(endCalendarLink).not.toHaveBeenCalled();
    await agree('Turn off');
    expect(card().getByRole('status').textContent).toBe('Calendar link turned off.');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await hasKeyboard(button('Make a link'));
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
    ['no answer', 'offline', 0, /^No answer came. Check your connection/],
    ['anything else', 'forbidden', 403, /^That did not work. Ask an administrator/],
  ])('says why with %s, and keeps what was there', async (_, code, status, why) => {
    fails(code, status);
    open(null);
    await press('Make a link');
    expect(card().getByRole('alert').textContent).toMatch(why);
    expect(button('Make a link')).not.toBeNull();
  });

  describe('when an answer is lost', () => {
    it('says that a link was made but not shown, and lets a new one replace it', async () => {
      fails('offline', 0);
      nowThere(SINCE);
      open(null);
      await press('Make a link');
      expect(card().getByRole('alert').textContent).toMatch(/^A link was made, but it did not/);
      makes('two');
      await press('Make a new link');
      await agree('Make a new link');
      expect(makeCalendarLink).toHaveBeenLastCalledWith(SINCE);
      expect(field()?.value).toBe(linkTo('two'));
    });

    it('is off when it was turned off all the same', async () => {
      vi.mocked(endCalendarLink).mockResolvedValue(failure('offline', 0));
      open(SINCE);
      await press('Turn off');
      await agree('Turn off');
      await waitFor(() => expect(button('Make a link')).not.toBeNull());
      expect(card().getByRole('status').textContent).toBe('Calendar link turned off.');
      expect(card().getByRole('alert').textContent).toBe('');
    });

    it('keeps what was there while nothing answers at all', async () => {
      fails('offline', 0);
      vi.mocked(readCalendarLink).mockResolvedValue(failure('offline', 0));
      open(null);
      await press('Make a link');
      expect(card().getByRole('alert').textContent).toMatch(/^No answer came/);
      expect(button('Make a link')).not.toBeNull();
    });
  });

  describe('when the link changed in another window', () => {
    const comeBack = () => fireEvent.focus(window);
    const says = (words: RegExp) =>
      waitFor(() => expect(card().getByRole('status').textContent).toMatch(words));

    it('takes away a link that no longer works, once the person comes back', async () => {
      makes('one');
      open(null);
      await press('Make a link');
      nowThere(LATER);
      comeBack();
      await waitFor(() => expect(field()).toBeNull());
      await says(/^A calendar link was made meanwhile/);
      expect(card().getByText(/^On since/).textContent).toMatch(/^On since Dec 20/);
    });

    it('shows that it was turned off', async () => {
      open(SINCE);
      comeBack();
      await waitFor(() => expect(button('Make a link')).not.toBeNull());
      await says(/turned off meanwhile/);
    });

    it('says nothing when it is as it was, or when nothing answers', async () => {
      makes('one');
      nowThere(SINCE);
      open(null);
      await press('Make a link');
      comeBack();
      await waitFor(() => expect(readCalendarLink).toHaveBeenCalledTimes(1));
      vi.mocked(readCalendarLink).mockResolvedValue(failure('offline', 0));
      comeBack();
      await waitFor(() => expect(readCalendarLink).toHaveBeenCalledTimes(2));
      expect(field()?.value).toBe(linkTo('one'));
      expect(card().getByRole('alert').textContent).toBe('');
    });

    it('does not end a link that this page does not know of', async () => {
      fails('precondition_failed', 412);
      nowThere(LATER);
      open(null);
      await press('Make a link');
      expect(makeCalendarLink).toHaveBeenCalledWith(null);
      expect(card().getByRole('alert').textContent).toMatch(/^A calendar link was made meanwhile/);
      expect(button('Make a link')).toBeNull();
      nowThere(LATER);
      makes('two');
      await press('Make a new link');
      await agree('Make a new link');
      expect(makeCalendarLink).toHaveBeenLastCalledWith(LATER);
    });

    describe('and the answer comes around a change made here', () => {
      type Read = Awaited<ReturnType<typeof readCalendarLink>>;
      type Made = Awaited<ReturnType<typeof makeCalendarLink>>;
      type Ended = Awaited<ReturnType<typeof endCalendarLink>>;
      const read = (since: string | null): Read => ({ ok: true, data: { since } });
      const made: Made = { ok: true, data: { since: SINCE, url: linkTo('one') } };

      const readsLater = () => {
        const reading = later<Read>();
        vi.mocked(readCalendarLink).mockReturnValueOnce(reading.promise);
        return reading;
      };
      const makesLater = () => {
        const making = later<Made>();
        vi.mocked(makeCalendarLink).mockReturnValueOnce(making.promise);
        return making;
      };
      const keepsTheLink = () => {
        expect(field()?.value).toBe(linkTo('one'));
        expect(card().getByRole('status').textContent).toBe('Your calendar link is ready.');
      };

      it('removes a link turned off on a second visit while the first read is pending', async () => {
        const reading = readsLater();
        makes('one');
        open(null);
        await press('Make a link');
        keepsTheLink();
        comeBack();
        fireEvent.blur(window);
        nowThere(null);
        comeBack();
        expect(readCalendarLink).toHaveBeenCalledTimes(1);
        await reading.answer(read(SINCE));
        await says(/turned off meanwhile/);
        expect(field()).toBeNull();
        expect(button('Make a link')).not.toBeNull();
      });

      it('cancels a queued return when the learner makes a link here', async () => {
        const reading = readsLater();
        makes('one');
        open(null);
        comeBack();
        fireEvent.blur(window);
        comeBack();
        await press('Make a link');
        await reading.answer(read(null));
        expect(readCalendarLink).toHaveBeenCalledTimes(1);
        keepsTheLink();
      });

      it('keeps a new link when it was asked before the making and answers after it', async () => {
        const reading = readsLater();
        makes('one');
        open(null);
        comeBack();
        await press('Make a link');
        await reading.answer(read(null));
        keepsTheLink();
      });

      it('keeps a new link when it was asked during the making and answers after it', async () => {
        const [reading, making] = [readsLater(), makesLater()];
        open(null);
        await press('Make a link');
        comeBack();
        await making.answer(made);
        await reading.answer(read(SINCE));
        keepsTheLink();
      });

      it('keeps the question and the making when it answers before the new link', async () => {
        const [reading, making] = [readsLater(), makesLater()];
        open(LATER);
        await press('Make a new link');
        await agree('Make a new link');
        comeBack();
        await reading.answer(read(SINCE));
        expect(screen.queryByRole('alertdialog')).not.toBeNull();
        await making.answer(made);
        keepsTheLink();
      });

      it('keeps a link turned off when it was asked while that was on its way', async () => {
        const [reading, ending] = [readsLater(), later<Ended>()];
        vi.mocked(endCalendarLink).mockReturnValueOnce(ending.promise);
        open(SINCE);
        await press('Turn off');
        await agree('Turn off');
        comeBack();
        await ending.answer({ ok: true, data: { since: null } });
        await reading.answer(read(null));
        expect(card().getByRole('status').textContent).toBe('Calendar link turned off.');
        expect(button('Turn off')).toBeNull();
      });

      it('keeps why a change failed when it was asked while that was on its way', async () => {
        const [reading, making] = [readsLater(), makesLater()];
        nowThere(SINCE);
        open(null);
        await press('Make a link');
        comeBack();
        await making.answer(failure('offline', 0));
        // Without a read on coming back, the page itself asks first after the failure.
        await reading.answer(read(SINCE));
        expect(card().getByRole('alert').textContent).toMatch(/^A link was made, but it did not/);
        expect(card().getByRole('status').textContent).toBe('');
      });

      it('still takes the link away when another window replaced it after the making', async () => {
        const making = makesLater();
        open(null);
        await press('Make a link');
        comeBack();
        await making.answer(made);
        keepsTheLink();
        nowThere(LATER);
        comeBack();
        await waitFor(() => expect(field()).toBeNull());
        await says(/^A calendar link was made meanwhile/);
      });
    });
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
