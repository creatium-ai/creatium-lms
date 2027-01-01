import type { ConversationMessages, Conversations } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { block, readTo, remove, report, send, turnMine } from '../actions';
import { Conversation } from '../[conversationId]/Conversation';
import { LOOK_EVERY_MS, withNewest } from '../[conversationId]/useConversation';
import { ConversationList } from '../ConversationList';
import { FirstMessage } from '../new/[personId]/FirstMessage';
import { People } from '../new/People';
import { placeOf, placePath } from '../new/place';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../actions', () => ({
  send: vi.fn(),
  turnMine: vi.fn(),
  block: vi.fn(),
  readTo: vi.fn(),
  remove: vi.fn(),
  report: vi.fn(),
}));

const ID = '22222222-3333-4444-8555-666666666666';
const PERSON = { id: '33333333-3333-4444-8555-666666666666', name: 'Ben Ode' };
const WHO_READS = /Admins can’t open your messages/;
/** The page reads what it fetches by its agreed shape, so these are real ids. */
const lineId = (place: number) => `55555555-3333-4444-8555-66666666666${place}`;
const message = (place: number, mine: boolean, text: string | null = `Line ${place}`) => ({
  id: lineId(place),
  mine,
  text,
  at: `2026-12-01T09:0${place}:00.000000Z`,
});
const talk = (more: Partial<ConversationMessages> = {}): ConversationMessages => ({
  person: PERSON,
  canWrite: true,
  blocked: false,
  items: [message(2, false), message(1, true)],
  nextCursor: null,
  ...more,
});
const fetcher = vi.fn<typeof fetch>();
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const write = (text: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: text } });
const show = (first = talk()) => renderInTheme(<Conversation id={ID} first={first} />);

beforeEach(() => {
  resetNavigation('/learner/messages');
  vi.stubGlobal('fetch', fetcher);
  fetcher.mockImplementation(async () => Response.json(talk()));
  Element.prototype.scrollIntoView = vi.fn();
  for (const call of [turnMine, block, readTo, remove, report]) {
    vi.mocked(call).mockResolvedValue('done');
  }
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('the list', () => {
  const list: Conversations = {
    off: false,
    nextCursor: null,
    items: [
      { id: ID, person: PERSON, text: 'Hello', mine: true, at: message(1, true).at, unread: true },
    ],
  };

  it('opens each conversation, and says which one is unread', () => {
    renderInTheme(<ConversationList first={list} />);
    const row = screen.getByRole('link', { name: /Ben Ode.*Unread.*You: Hello/ });
    expect(row.getAttribute('href')).toBe(`/learner/messages/${ID}`);
    expect(screen.getByRole('link', { name: 'New message' })).toBeTruthy();
  });

  it('turns messages off for me, and then offers nobody to write to', async () => {
    const { rerender } = renderInTheme(<ConversationList first={list} />);
    press('Turn off');
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalled());
    expect(turnMine).toHaveBeenCalledWith(false);
    rerender(<ConversationList first={{ ...list, off: true }} />);
    expect(screen.queryByRole('link', { name: 'New message' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeTruthy();
  });
});

describe('looking for somebody', () => {
  const COURSE = '44444444-3333-4444-8555-666666666666';

  it('needs a course or the team in the address', () => {
    expect(placeOf({})).toBeNull();
    expect(placeOf({ q: 'ben' })).toBeNull();
    expect(placeOf({ course: 'nonsense' })).toBeNull();
    expect(placeOf({ team: '1', q: '' })).toEqual({});
    expect(placeOf({ course: COURSE, q: 'ben' })).toEqual({ courseId: COURSE, search: 'ben' });
    expect(placePath({ courseId: COURSE, search: 'a b' })).toMatch(/\?course=4.*&q=a\+b$/);
  });

  it('lists the people there, and says who runs the course', () => {
    const found = { items: [{ ...PERSON, leads: true }], more: true };
    renderInTheme(<People title="Safety" asked={{ courseId: COURSE }} found={found} />);
    const person = screen.getByRole('link', { name: /Ben Ode.*Runs this course/ });
    expect(person.getAttribute('href')).toBe(`/learner/messages/new/${PERSON.id}`);
    expect(screen.getByText(/Search to find others/)).toBeTruthy();
  });
});

describe('writing', () => {
  it('says who can read it before the first message, then opens the conversation', async () => {
    renderInTheme(<FirstMessage person={PERSON} />);
    expect(screen.getByText(WHO_READS)).toBeTruthy();
    const sent = { id: 'sent', conversationId: ID, text: 'Hi', at: message(3, true).at };
    vi.mocked(send).mockResolvedValue({ ok: true, message: sent });
    write(' Hi ');
    press('Send');
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith(`/learner/messages/${ID}`));
    expect(send).toHaveBeenCalledWith({
      id: expect.stringMatching(/^[\da-f-]{36}$/),
      personId: PERSON.id,
      text: 'Hi',
    });
  });

  it('keeps the words and the id for another try after a lost answer', async () => {
    show();
    vi.mocked(send).mockRejectedValueOnce(new Error('lost'));
    write('Hi');
    press('Send');
    expect(await screen.findByText(/it is never sent twice/)).toBeTruthy();
    const sent = { id: 'sent', conversationId: ID, text: 'Hi', at: message(3, true).at };
    vi.mocked(send).mockResolvedValueOnce({ ok: true, message: sent });
    press('Send');
    await waitFor(() => expect(within(screen.getByRole('log')).getByText('Hi')).toBeTruthy());
    const [first, second] = vi.mocked(send).mock.calls.map(([body]) => body as { id: string });
    expect(second?.id).toBe(first?.id);
  });

  it('does not send more than 2,000 characters', () => {
    show();
    write('a'.repeat(2001));
    press('Send');
    expect(screen.getByText('Up to 2,000 characters.')).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });
});

describe('a conversation', () => {
  it('has the newest message last, and says it was read', async () => {
    show(talk({ items: [message(2, false, 'See https://example.test/a'), message(1, true)] }));
    const lines = within(screen.getByRole('log')).getAllByRole('listitem');
    expect(lines.map((line) => line.querySelector('p')?.textContent)).toEqual([
      'You: Line 1',
      'Ben Ode: See https://example.test/a',
    ]);
    const link = screen.getByRole('link', { name: 'https://example.test/a' });
    expect(link.getAttribute('rel')).toBe('noopener noreferrer nofollow');
    await waitFor(() => expect(readTo).toHaveBeenCalledWith({ id: ID, messageId: lineId(2) }));
  });

  it('has read a message that came just before my own, once it is shown', async () => {
    vi.useFakeTimers();
    show(talk({ items: [message(1, true)] }));
    const sent = { id: lineId(3), conversationId: ID, text: 'Mine', at: message(3, true).at };
    vi.mocked(send).mockResolvedValue({ ok: true, message: sent });
    write('Mine');
    await act(async () => press('Send'));
    expect(screen.getByText('Mine')).toBeTruthy();
    expect(readTo).not.toHaveBeenCalled();

    fetcher.mockImplementation(async () =>
      Response.json(
        talk({ items: [message(3, true, 'Mine'), message(2, false, 'Theirs'), message(1, true)] }),
      ),
    );
    await act(() => vi.advanceTimersByTimeAsync(LOOK_EVERY_MS));
    expect(screen.getByText('Theirs')).toBeTruthy();
    expect(readTo).toHaveBeenCalledExactlyOnceWith({ id: ID, messageId: lineId(3) });
  });

  it('looks for news while it is seen', async () => {
    vi.useFakeTimers();
    show();
    fetcher.mockImplementation(async () =>
      Response.json(talk({ items: [message(3, false, 'News'), message(2, false)] })),
    );
    await act(() => vi.advanceTimersByTimeAsync(LOOK_EVERY_MS));
    expect(screen.getByText('News')).toBeTruthy();
    expect(screen.getByText('Line 1')).toBeTruthy();
  });

  it('offers to report what the other one wrote, and to delete what I wrote', async () => {
    show();
    press('Actions for a message from Ben Ode');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Report' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain('up to five messages before it');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Report' }));
    expect(await screen.findByText('Reported. An admin will look at it.')).toBeTruthy();
    expect(report).toHaveBeenCalledWith({ id: ID, messageId: lineId(2) });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    press('Actions for your message');
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Report' })).toBeNull();
  });

  it('can be blocked, and never says that the other one did', async () => {
    fetcher.mockImplementation(async () => Response.json(talk({ canWrite: false, blocked: true })));
    show();
    press('Block');
    expect(await screen.findByText(/You blocked this person/)).toBeTruthy();
    expect(block).toHaveBeenCalledWith(ID, true);
    cleanup();
    show(talk({ canWrite: false }));
    expect(screen.getByText('You can’t write to each other right now.')).toBeTruthy();
    expect(screen.getByText(WHO_READS)).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('leads back to the list, where messages can be turned off', async () => {
    // As newer browsers do. Jsdom has no scrolling of its own.
    Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve());
    const { rerender } = show();
    expect(screen.getByRole('link', { name: 'Back to messages' }).getAttribute('href')).toBe(
      '/learner/messages',
    );
    rerender(<ConversationList first={{ off: false, items: [], nextCursor: null }} />);
    press('Turn off');
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalled());
    expect(turnMine).toHaveBeenCalledWith(false);
  });

  it('shows a deleted message as deleted, with nothing to do to it', () => {
    show(talk({ items: [message(1, false, null)] }));
    expect(screen.getByText('Message deleted')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Actions/ })).toBeNull();
  });
});

describe('the newest messages over the ones shown', () => {
  const ids = ({ items }: ConversationMessages) => items.map(({ id }) => id);

  it('keep the older ones, take changes, and lose none sent meanwhile', () => {
    const shown = talk({
      items: [message(3, true), message(2, false), message(1, true)],
      nextCursor: 'old',
    });
    const next = withNewest(shown, talk({ items: [message(4, false), message(2, false, null)] }));
    expect(ids(next)).toEqual([4, 3, 2, 1].map(lineId));
    expect(next.items[2]?.text).toBeNull();
    expect(next.nextCursor).toBe('old');
  });

  it('take the place of all when there is a gap between them', () => {
    const fresh = talk({ items: [message(9, false)], nextCursor: 'gap' });
    expect(withNewest(talk(), fresh)).toBe(fresh);
  });
});
