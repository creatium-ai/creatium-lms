import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { saveMyName } from '../../../_client/learner-api';
import { readMyName } from '../../../_client/my-settings';
import type { LearnerAccount } from '../../types';
import { THEMES } from '../../index';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/learner-api', async (original) => ({
  ...(await original<object>()),
  saveMyName: vi.fn(),
}));
vi.mock('../../../_client/my-settings', () => ({ readMyName: vi.fn() }));

describe.each(THEMES)('$name', ({ id, Shell }) => {
  const link = id === 'studio' ? 'Analytics' : 'Settings';
  const EMAIL = 'li.wei@example.org';
  const BRAND = { logo: 'Example', picture: null, owner: 'Example' };
  const user = userEvent.setup();

  const frame = (name: string, account: LearnerAccount) => (
    <Shell
      person={{ name, hasAdminAccess: false }}
      account={account}
      brand={BRAND}
      look={null}
      background={null}
      signOutPath="/sign-out"
    >
      <h1>Page</h1>
    </Shell>
  );
  function openMenu(name = 'Li Wei', canChangeName = true) {
    const { rerender } = renderInTheme(frame(name, { email: EMAIL, canChangeName }));
    const button = screen.getByText(`${name}, open menu`).closest('summary')!;
    const menu = button.parentElement as HTMLDetailsElement;
    menu.open = true;
    return { button, menu, inMenu: within(menu), rerender };
  }
  const nameButton = () => screen.getByRole('button', { name: /, change your name$/ });
  const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Your name' });
  const press = (name: string) => user.click(screen.getByRole('button', { name }));

  async function typeName(name: string) {
    await user.click(nameButton());
    await user.clear(field());
    if (name !== '') {
      await user.type(field(), name);
    }
  }
  const answers = (name: string) =>
    vi
      .mocked(saveMyName)
      .mockResolvedValue({ ok: true, data: { displayName: name, canChange: true } });
  const fails = (code: string, status: number) =>
    vi
      .mocked(saveMyName)
      .mockResolvedValue({ ok: false, failure: { code, status, requestId: null } });

  const LOST = { ok: false as const, failure: { code: 'offline', status: 0, requestId: null } };
  const stored = (displayName: string) =>
    vi.mocked(readMyName).mockResolvedValue({ ok: true, data: { displayName, canChange: true } });

  beforeEach(() => {
    resetNavigation('/learner');
    vi.mocked(saveMyName).mockReset();
    vi.mocked(readMyName).mockReset().mockResolvedValue(LOST);
  });
  afterEach(cleanup);

  /** Where the next letter goes: at the end, with nothing selected. */
  const expectCursorAtEnd = () => {
    const { value, selectionStart, selectionEnd } = field();
    expect(document.activeElement).toBe(field());
    expect([selectionStart, selectionEnd]).toEqual([value.length, value.length]);
  };

  describe('the name', () => {
    it('is one button with its pencil, called by the words it shows', () => {
      openMenu();
      expect(nameButton().getAttribute('aria-label')).toBe('Li Wei, change your name');
      expect(nameButton().textContent).toBe('Li Wei');
      expect(nameButton().querySelector('svg')?.getAttribute('data-icon')).toBe('pencil');
    });

    it('is plain text when a directory gives it', () => {
      const { inMenu } = openMenu('Li Wei', false);
      expect(inMenu.getByText('Li Wei').closest('button')).toBeNull();
      expect(screen.queryByRole('button', { name: /change your name/ })).toBeNull();
    });

    it.each([
      ['a press', () => user.click(nameButton())],
      [
        'the keyboard',
        async () => {
          nameButton().focus();
          await user.keyboard('{Enter}');
        },
      ],
    ])('turns into a field by %s, with the cursor at the end', async (_how, start) => {
      openMenu();
      await start();
      expect(field().value).toBe('Li Wei');
      expectCursorAtEnd();
    });

    it('takes a double click as one: the second selects nothing in the new field', async () => {
      openMenu();
      await user.click(nameButton());
      expect(fireEvent.mouseDown(field(), { detail: 2 })).toBe(false);
      expect(fireEvent.mouseDown(field(), { detail: 1 })).toBe(true);
      expect(fireEvent.mouseDown(field(), { detail: 2 })).toBe(true);
    });

    it('starts empty for someone who has no name yet', async () => {
      openMenu(EMAIL);
      await user.click(nameButton());
      expect(field().value).toBe('');
    });

    it('leaves the rest of the menu where it is while it is a field', async () => {
      const { inMenu } = openMenu();
      const kept = [inMenu.getByText(EMAIL), inMenu.getByText(link)];
      await user.click(nameButton());
      expect([inMenu.getByText(EMAIL), inMenu.getByText(link)]).toEqual(kept);
      expect(inMenu.getByText('Sign out')).toBeTruthy();
    });

    it('is followed by Cancel, Save and then the links', async () => {
      const { inMenu } = openMenu();
      await user.click(nameButton());
      const order = [];
      for (let i = 0; i < 3; i += 1) {
        await user.tab();
        order.push(document.activeElement);
      }
      const buttons = ['Cancel', 'Save'].map((name) => screen.getByRole('button', { name }));
      expect(order).toEqual([...buttons, inMenu.getByText(link)]);
    });
  });

  describe('leaving without a change', () => {
    it.each([
      ['Cancel', () => press('Cancel')],
      ['Escape', () => user.keyboard('{Escape}')],
    ])('%s goes back to the name', async (_how, leave) => {
      const { menu, inMenu } = openMenu();
      await typeName('Someone Else');
      await leave();
      expect(menu.open).toBe(true);
      expect(inMenu.getByText('Li Wei')).toBeTruthy();
      expect(document.activeElement).toBe(nameButton());
      expect(saveMyName).not.toHaveBeenCalled();
    });

    it('a second Escape closes the menu, with the focus on its button', async () => {
      const { button, menu } = openMenu();
      await user.click(nameButton());
      await user.keyboard('{Escape}{Escape}');
      expect(menu.open).toBe(false);
      expect(document.activeElement).toBe(button);
    });

    it('Escape on a link too leaves the edit first', async () => {
      const { menu, inMenu } = openMenu();
      await typeName('Someone Else');
      inMenu.getByText(link).focus();
      await user.keyboard('{Escape}');
      expect(menu.open).toBe(true);
      expect(screen.queryByRole('textbox')).toBeNull();
    });

    it('a second quick click on Cancel does not land on the link that moves up', () => {
      const { inMenu } = openMenu();
      const upward = inMenu.getByText(link);
      expect(fireEvent.mouseDown(upward, { detail: 2 })).toBe(false);
      expect(fireEvent.click(upward, { detail: 2 })).toBe(false);
    });

    it('a press outside closes the menu, which opens again without the field', async () => {
      const { menu } = openMenu();
      await typeName('Someone Else');
      fireEvent.pointerDown(document.body);
      expect(menu.open).toBe(false);
      fireEvent(menu, new Event('toggle'));
      menu.open = true;
      expect(screen.queryByRole('textbox')).toBeNull();
    });

    it('sends nothing for the name as it was', async () => {
      openMenu();
      await user.click(nameButton());
      await press('Save');
      expect(saveMyName).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(nameButton());
    });
  });

  describe('saving', () => {
    it('shows the new name and initials at once, says so, and returns to the name', async () => {
      answers('Mei Lin');
      const { button, inMenu } = openMenu();
      await typeName('  Mei Lin ');
      await user.keyboard('{Enter}');

      expect(saveMyName).toHaveBeenCalledExactlyOnceWith('Mei Lin');
      expect(inMenu.getByText('Mei Lin')).toBeTruthy();
      expect(button.querySelector('[aria-hidden]')?.textContent).toBe('ML');
      expect(screen.getByRole('status').textContent).toBe('Your name is now Mei Lin.');
      expect(document.activeElement).toBe(nameButton());
      expect(navigation.refresh).toHaveBeenCalledOnce();
    });

    it('gives way to what the server says next', async () => {
      answers('Mei Lin');
      const { inMenu, rerender } = openMenu();
      await typeName('Mei Lin');
      await press('Save');
      rerender(frame('Changed By Admin', { email: EMAIL, canChangeName: true }));
      expect(inMenu.getByText('Changed By Admin')).toBeTruthy();
    });

    it('sends once, however often Save is pressed, and keeps the field meanwhile', async () => {
      let finish = (): void => undefined;
      vi.mocked(saveMyName).mockReturnValue(
        new Promise((resolve) => {
          finish = () => resolve({ ok: true, data: { displayName: 'Mei Lin', canChange: true } });
        }),
      );
      openMenu();
      await typeName('Mei Lin');
      await press('Save');
      await press('Saving');
      await press('Cancel');
      expect(saveMyName).toHaveBeenCalledOnce();
      expect(field().value).toBe('Mei Lin');
      await act(async () => finish());
      expect(screen.queryByRole('textbox')).toBeNull();
    });
  });

  describe('a name that is not saved', () => {
    it.each([
      ['an empty name', ''],
      ['only spaces', '   '],
      ['a name that is too long', 'a'.repeat(201)],
    ])('says beside the field what is wrong with %s, and sends nothing', async (_what, typed) => {
      openMenu();
      await user.click(nameButton());
      fireEvent.change(field(), { target: { value: typed } });
      await press('Save');
      expect(screen.getByRole('alert').textContent).toBe('Enter a name of up to 200 characters.');
      expect(field().getAttribute('aria-invalid')).toBe('true');
      expect(field().getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
      expect(document.activeElement).toBe(field());
      expect(saveMyName).not.toHaveBeenCalled();
    });

    it.each([
      ['offline', 0, /may or may not be saved/],
      ['unreachable', 500, /may or may not be saved/],
      ['internal', 500, /Check your connection/],
      ['unauthenticated', 401, /signed out/],
      ['conflict', 409, /directory/],
      ['validation_failed', 400, /up to 200 characters/],
      ['forbidden', 403, /not saved/],
    ])('after %s it says why in plain words and keeps the text', async (code, status, words) => {
      fails(code, status);
      openMenu();
      await typeName('Mei Lin');
      await press('Save');
      await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(words));
      expect(field().value).toBe('Mei Lin');
      expectCursorAtEnd();
      expect(navigation.refresh).not.toHaveBeenCalled();
    });

    it('names the hidden characters that came with a pasted name', async () => {
      openMenu();
      await user.click(nameButton());
      fireEvent.change(field(), { target: { value: 'Mei\u200BLin' } });
      await press('Save');
      expect(screen.getByRole('alert').textContent).toMatch(/hidden characters/);
      expect(saveMyName).not.toHaveBeenCalled();
    });

    it('says the same problem again, back in the field, when Save is pressed again', async () => {
      openMenu();
      await typeName('');
      await press('Save');
      const first = screen.getByRole('alert');
      await press('Save');
      expect(screen.getByRole('alert')).not.toBe(first);
      expect(document.activeElement).toBe(field());
    });

    it('is told once outside the menu when that was closed meanwhile', async () => {
      let fail = (): void => undefined;
      vi.mocked(saveMyName).mockReturnValue(
        new Promise((resolve) => {
          const failure = { code: 'internal', status: 500, requestId: null };
          fail = () => resolve({ ok: false, failure });
        }),
      );
      const { menu } = openMenu();
      const turn = (open: boolean) => {
        menu.open = open;
        fireEvent(menu, new Event('toggle'));
      };
      turn(true);
      await typeName('Mei Lin');
      await press('Save');
      turn(false);
      await act(async () => fail());
      expect(screen.getByRole('status').textContent).toMatch(/not saved/);
      turn(true);
      expect(screen.getByRole('status').textContent).toBe('');
      expect(screen.getByRole('alert').textContent).toMatch(/not saved/);
    });

    it('says it between the field and the email', async () => {
      fails('internal', 500);
      const { inMenu } = openMenu();
      await typeName('Mei Lin');
      await press('Save');
      const why = screen.getByRole('alert');
      const after = Node.DOCUMENT_POSITION_FOLLOWING;
      expect(field().compareDocumentPosition(why)).toBe(after);
      expect(why.compareDocumentPosition(inMenu.getByText(EMAIL))).toBe(after);
    });

    it('forgets the problem once the person types again', async () => {
      fails('internal', 500);
      openMenu();
      await typeName('Mei Lin');
      await press('Save');
      await user.type(field(), 'g');
      expect(screen.queryByRole('alert')).toBeNull();
      expect(field().getAttribute('aria-invalid')).toBeNull();
    });
  });
  describe('a name whose answer is lost', () => {
    const sendLost = async () => {
      fails('offline', 0);
      openMenu();
      await typeName('Mei Lin');
      await press('Save');
    };
    const again = () => screen.queryByRole('button', { name: 'Look again' });

    it('is shown as saved when it is stored', async () => {
      stored('Mei Lin');
      await sendLost();
      expect(await screen.findByText('Your name is now Mei Lin.')).toBeTruthy();
      expect(nameButton().textContent).toBe('Mei Lin');
      expect(navigation.refresh).toHaveBeenCalledOnce();
    });

    it('is said to be not saved when it is not', async () => {
      stored('Li Wei');
      await sendLost();
      expect((await screen.findByRole('alert')).textContent).toMatch(/was not saved/);
      expect(field().value).toBe('Mei Lin');
      expect(again()).toBeNull();
    });

    describe('and is stored only after the first look', () => {
      const later = () => act(async () => void (await vi.advanceTimersByTimeAsync(10_000)));
      beforeEach(async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        stored('Li Wei');
        await sendLost();
        expect((await screen.findByRole('alert')).textContent).toMatch(/was not saved/);
        stored('Mei Lin');
      });
      afterEach(() => void vi.useRealTimers());

      it('is shown and said once it is', async () => {
        await later();
        expect(nameButton().textContent).toBe('Mei Lin');
        expect(screen.getByText('Your name is now Mei Lin.')).toBeTruthy();
        expect(screen.queryByRole('textbox')).toBeNull();
      });

      it('is shown beside the field that is left', async () => {
        await press('Cancel');
        await later();
        expect(nameButton().textContent).toBe('Mei Lin');
      });

      it('takes nothing away that is typed since', async () => {
        await user.clear(field());
        await user.type(field(), 'Mei Wei');
        await later();
        expect(field().value).toBe('Mei Wei');
      });

      it('is not looked for any more once a newer name is sent', async () => {
        await user.clear(field());
        await user.type(field(), 'Mei Wei');
        vi.mocked(saveMyName).mockReturnValue(new Promise(() => undefined));
        await press('Save');
        const looks = vi.mocked(readMyName).mock.calls.length;
        await later();
        expect(readMyName).toHaveBeenCalledTimes(looks);
      });
    });

    it('can be looked for again when nobody knows', async () => {
      await sendLost();
      expect((await screen.findByRole('alert')).textContent).toMatch(/may or may not be saved/);
      stored('Mei Lin');
      await user.click(again()!);
      await waitFor(() => expect(nameButton().textContent).toBe('Mei Lin'));
      expect(document.activeElement).toBe(nameButton());
      expect(saveMyName).toHaveBeenCalledOnce();
    });

    it('is looked for when the person gives up, so no old name stays', async () => {
      await sendLost();
      await screen.findByRole('alert');
      stored('Mei Lin');
      await press('Cancel');
      await waitFor(() => expect(nameButton().textContent).toBe('Mei Lin'));
      expect(again()).toBeNull();
    });

    it('leaves no old name there as certain when that look fails too', async () => {
      await sendLost();
      await screen.findByRole('alert');
      await press('Cancel');
      await waitFor(() =>
        expect(screen.getByRole('alert').textContent).toBe(
          'No answer came, so your name may be Mei Lin by now.',
        ),
      );
      expect(screen.queryByRole('textbox')).toBeNull();
      stored('Li Wei');
      await user.click(again()!);
      await waitFor(() => expect(again()).toBeNull());
      expect(screen.queryByRole('alert')).toBeNull();
      expect(nameButton().textContent).toBe('Li Wei');
      expect(document.activeElement).not.toBe(document.body);
    });

    it('takes nothing away that was typed or saved since', async () => {
      await sendLost();
      await screen.findByRole('alert');
      let answer = (): void => undefined;
      vi.mocked(readMyName).mockReturnValueOnce(
        new Promise((resolve) => {
          answer = () => resolve({ ok: true, data: { displayName: 'Mei Lin', canChange: true } });
        }),
      );
      await press('Cancel');
      await typeName('Third');
      answers('Third Name');
      await user.type(field(), ' Name');
      expect(field().value).toBe('Third Name');
      await press('Save');
      await waitFor(() => expect(nameButton().textContent).toBe('Third Name'));
      await act(async () => answer());
      expect(nameButton().textContent).toBe('Third Name');
    });

    it('takes no look for a name that was saved, or refused with a reason', async () => {
      fails('conflict', 409);
      openMenu();
      await typeName('Mei Lin');
      await press('Save');
      await screen.findByRole('alert');
      await press('Cancel');
      expect(readMyName).not.toHaveBeenCalled();
    });
  });
});
