import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { invitePeopleAction } from '../../_actions/invite-actions';
import * as C from '../../_copy/invites';
import { InviteButton } from '../InviteDialog';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../_actions/invite-actions', () => ({
  invitePeopleAction: vi.fn(),
  resendInviteAction: vi.fn(),
}));
vi.mock('../../../roles/_actions/actions', () => ({ findUnitsAction: vi.fn() }));

const LONG_REST_MS = 60_000;
const emails = () => screen.getByRole('textbox', { name: C.EMAILS_LABEL });
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const type = (text: string) => fireEvent.change(emails(), { target: { value: text } });
const wait = (ms = 0) => act(() => vi.advanceTimersByTime(ms));
const leave = () => {
  fireEvent.blur(emails());
  wait();
};
const isMarked = () => emails().getAttribute('aria-invalid') === 'true';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  renderInTheme(<InviteButton setup={{ roles: [], teams: 'none', mailReady: true }} />);
  fireEvent.click(button(C.INVITE_PEOPLE));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('addresses that are still being typed', () => {
  it.each(['ben@exam', 'ana@example.com, cy, ben@exam', 'cy, dee'])(
    'are not called wrong, however long the typing rests: %s',
    (text) => {
      type(text);
      wait(LONG_REST_MS);
      expect(isMarked()).toBe(false);
      expect(screen.queryByText(C.NONE_VALID)).toBeNull();
      expect(screen.queryByText(/not a valid address|not valid addresses/)).toBeNull();
    },
  );

  it('are counted from the first one that is an address; until then the field says how to write them', () => {
    type('ben@exam');
    expect(screen.getByText(C.EMAILS_HINT)).toBeTruthy();
    expect(screen.queryByText('0 addresses')).toBeNull();
    type('ben@example.com, cy');
    expect(screen.getAllByText('1 address').length).toBeGreaterThan(0);
  });

  it('leave Send in use', () => {
    type('ben@exam');
    expect(button(C.SEND).disabled).toBe(false);
  });
});

describe('leaving the field', () => {
  it('says what is wrong, and typing on takes it away', () => {
    type('ben@exam');
    leave();
    expect(screen.getByText(C.NONE_VALID)).toBeTruthy();
    expect(isMarked()).toBe(true);
    type('ben@examp');
    expect(screen.queryByText(C.NONE_VALID)).toBeNull();
    expect(isMarked()).toBe(false);
  });

  it('says it in the place of the hint, so that the fields below stay where they are', () => {
    type('ben@exam');
    leave();
    expect(screen.queryByText(C.EMAILS_HINT)).toBeNull();
    expect(screen.queryByText('0 addresses')).toBeNull();
  });

  it('names the ones among good addresses that will not be invited', () => {
    type('ana@example.com, cy, ben@exam');
    leave();
    expect(screen.getByText(C.notValidCopy(['cy', 'ben@exam']))).toBeTruthy();
    expect(isMarked()).toBe(false);
  });

  it('says nothing about a field that is still empty', () => {
    leave();
    expect(isMarked()).toBe(false);
    expect(screen.queryByText(C.NO_EMAILS)).toBeNull();
  });

  it('for a button waits until it is pressed: the text would move it from under the pointer', () => {
    type('ana@example.com, cy');
    fireEvent.pointerDown(button(C.CANCEL));
    fireEvent.blur(emails());
    wait(LONG_REST_MS);
    expect(screen.queryByText(C.notValidCopy(['cy']))).toBeNull();
    fireEvent.pointerUp(button(C.CANCEL));
    wait();
    expect(screen.getByText(C.notValidCopy(['cy']))).toBeTruthy();
  });
});

describe('Send, with nothing that can be sent', () => {
  it('says why, goes back to the field, and sends nothing', () => {
    type('ben@exam');
    fireEvent.submit(screen.getByRole('form', { name: C.INVITE_PEOPLE }));
    expect(screen.getByText(C.NONE_VALID)).toBeTruthy();
    expect(document.activeElement).toBe(emails());
    expect(invitePeopleAction).not.toHaveBeenCalled();
    type('ben@example.com');
    expect(isMarked()).toBe(false);
  });
});
