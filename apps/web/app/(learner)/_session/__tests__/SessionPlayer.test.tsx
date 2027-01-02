import type { MySessionDate, MySessions } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ATTEMPT_ID, attemptProgress } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, itemAnswer, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem } from '../../../_api/my-outline';
import { launchItem, readOutline } from '../../_client/learner-api';
import { ROOM_COPY } from '../../../_ui/RoomDoor';
import { chooseSession, joinRoom, readSessions } from '../../_client/sessions';
import { ItemView } from '../../_course/ItemView';
import { SESSION_COPY as C, TROUBLE } from '../copy';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readOutline: vi.fn(),
  launchItem: vi.fn(),
}));
vi.mock('../../_client/sessions', () => ({
  readSessions: vi.fn(),
  chooseSession: vi.fn(),
  joinRoom: vi.fn(),
}));

const LINK = 'https://meet.example.test/plan';
const date = (last: number, over: Partial<MySessionDate> = {}): MySessionDate => ({
  id: `6e6e6e6e-0000-4000-8000-00000000000${last}`,
  startsAt: `2090-05-0${last}T08:00:00.000Z`,
  endsAt: `2090-05-0${last}T10:00:00.000Z`,
  timeZone: 'Europe/Berlin',
  place: `Room ${last}`,
  leader: null,
  canceled: false,
  online: false,
  link: null,
  placesLeft: 4,
  mine: null,
  ...over,
});
const going = { mine: { state: 'going', mark: null } } as const;
const waiting = { mine: { state: 'waiting', mark: null } } as const;
const ok = (...dates: MySessionDate[]) =>
  ({ ok: true, data: { dates, canChoose: true } satisfies MySessions }) as const;
const refused = (code: string, status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;

/** The course as it is read; once the lesson was opened, with the attempt that began. */
const course = (attempt: MyItem['attempt'] = null) =>
  changed(outline(), (item) =>
    item.id === ITEMS.pricing
      ? ({ ...item, kind: 'session', completion: { rule: 'on_result' }, attempt } as MyItem)
      : item,
  );

const show = () => {
  const paths = { signInPath: null, signOutPath: null };
  return act(async () => {
    renderInTheme(<ItemView outline={course()} itemId={ITEMS.pricing} paths={paths} />);
  });
};
const line = async (place: string) => within((await screen.findByText(place)).closest('li')!);
const press = (button: HTMLElement) => act(async () => void fireEvent.click(button));

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  resetNavigation('/');
  const begun = attemptProgress({ progress: 0 });
  const answer = itemAnswer({ content: { kind: 'session' }, attempt: begun } as never);
  vi.mocked(launchItem).mockReset().mockResolvedValue({ ok: true, data: answer });
  vi.mocked(readOutline)
    .mockReset()
    .mockResolvedValue({ ok: true, data: course(begun) });
  vi.mocked(readSessions)
    .mockReset()
    .mockResolvedValue(ok(date(4), date(5, { placesLeft: 0 })));
  vi.mocked(chooseSession)
    .mockReset()
    .mockResolvedValue(ok(date(4)));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a classroom session for a learner', () => {
  it('signs up for a date, and then has the link of it', async () => {
    const mine = date(4, { ...going, online: true, link: LINK });
    vi.mocked(chooseSession).mockResolvedValue(ok(mine, date(5)));
    await show();
    const one = await line('Room 4');
    expect(one.getByText('4 places left')).toBeTruthy();
    expect(screen.queryByRole('link', { name: C.join })).toBeNull();
    await press(one.getByRole('button', { name: C.signUp }));
    expect(chooseSession).toHaveBeenCalledWith(ATTEMPT_ID, {
      dateId: date(4).id,
      waitlist: false,
    });
    expect(screen.getByText('You are signed up')).toBeTruthy();
    expect(screen.getByRole('link', { name: C.join }).getAttribute('href')).toBe(LINK);
    expect(screen.getByRole('link', { name: C.calendar }).getAttribute('href')).toBe(
      `/learner-api/me/attempts/${ATTEMPT_ID}/sessions/${date(4).id}/calendar`,
    );
    expect((await line('Room 5')).getByRole('button', { name: C.change })).toBeTruthy();
  });

  it('goes into the meeting room of a date that is on, and of no other', async () => {
    const replace = vi.fn();
    vi.stubGlobal('open', () => ({ location: { replace } }));
    vi.mocked(joinRoom).mockResolvedValue({ url: LINK });
    const now = Date.now();
    const on = date(4, {
      ...going,
      startsAt: new Date(now - 60_000).toISOString(),
      endsAt: new Date(now + 3_600_000).toISOString(),
      online: true,
      meetingRoom: true,
    });
    const later = date(5, { ...going, online: true, meetingRoom: true });
    vi.mocked(readSessions).mockResolvedValue(ok(on, later, date(6, { online: true })));
    await show();
    expect(screen.getByText(ROOM_COPY.early)).toBeTruthy();
    await press(screen.getByRole('button', { name: ROOM_COPY.join }));
    expect(joinRoom).toHaveBeenCalledExactlyOnceWith(ATTEMPT_ID, on.id);
    expect(replace).toHaveBeenCalledWith(LINK);
  });

  it('offers the waitlist of a full date', async () => {
    await show();
    const full = await line('Room 5');
    expect(full.getByText('Full')).toBeTruthy();
    await press(full.getByRole('button', { name: C.wait }));
    expect(chooseSession).toHaveBeenCalledWith(ATTEMPT_ID, { dateId: date(5).id, waitlist: true });
  });

  it('asks before it gives up a place', async () => {
    vi.mocked(readSessions).mockResolvedValue(ok(date(4, going)));
    await show();
    await press((await line('Room 4')).getByRole('button', { name: C.cancel }));
    expect(chooseSession).not.toHaveBeenCalled();
    const asked = within(screen.getByRole('alertdialog', { name: C.cancelTitle }));
    await press(asked.getByRole('button', { name: C.cancel }));
    expect(chooseSession).toHaveBeenCalledWith(ATTEMPT_ID, {
      dateId: null,
      leaves: date(4).id,
    });
  });

  it('says that a place is kept until the date they wait for is theirs', async () => {
    vi.mocked(readSessions).mockResolvedValue(ok(date(4, going), date(5, { placesLeft: 0 })));
    vi.mocked(chooseSession).mockResolvedValue(
      ok(date(4, going), date(5, { placesLeft: 0, ...waiting })),
    );
    await show();
    const full = await line('Room 5');
    expect(full.getByText(C.keeps)).toBeTruthy();
    await press(full.getByRole('button', { name: C.wait }));
    expect(screen.getByRole('heading', { name: C.yourDates })).toBeTruthy();
    expect((await line('Room 4')).getByText('You are signed up')).toBeTruthy();
    const waits = await line('Room 5');
    expect(waits.getByText('You are on the waitlist')).toBeTruthy();
    expect(waits.getByText(C.keeps)).toBeTruthy();
  });

  it('leaves only the waitlist, and says what ends it for someone without a place', async () => {
    vi.mocked(readSessions).mockResolvedValue(ok(date(4), date(5, { placesLeft: 0, ...waiting })));
    await show();
    const waits = await line('Room 5');
    expect(waits.getByText(C.ends)).toBeTruthy();
    expect((await line('Room 4')).getByRole('button', { name: C.signUp })).toBeTruthy();
    await press(waits.getByRole('button', { name: C.leave }));
    const asked = within(screen.getByRole('alertdialog', { name: C.leaveTitle }));
    await press(asked.getByRole('button', { name: C.leave }));
    expect(chooseSession).toHaveBeenCalledWith(ATTEMPT_ID, {
      dateId: null,
      leaves: date(5).id,
    });
  });

  it('shows how the dates are now when someone was first', async () => {
    vi.mocked(chooseSession).mockResolvedValue(refused('conflict', 409));
    await show();
    const one = await line('Room 4');
    vi.mocked(readSessions).mockResolvedValue(ok(date(4, { placesLeft: 0 })));
    await press(one.getByRole('button', { name: C.signUp }));
    expect(screen.getByText(TROUBLE.changed)).toBeTruthy();
    expect(screen.getByRole('button', { name: C.wait })).toBeTruthy();
  });

  it('says what became of a date, and takes no sign-up once the lesson is done', async () => {
    const was = date(4, { mine: { state: 'going', mark: 'present' } });
    const data = { dates: [was, date(5)], canChoose: false };
    vi.mocked(readSessions).mockResolvedValue({ ok: true, data });
    await show();
    expect(await screen.findByText('You were there')).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.change })).toBeNull();
    expect(screen.queryByRole('button', { name: C.cancel })).toBeNull();
  });

  it('can be read again when the dates did not load', async () => {
    vi.mocked(readSessions).mockResolvedValueOnce(refused('offline', 0));
    await show();
    expect(await screen.findByText(TROUBLE.unread)).toBeTruthy();
    await press(screen.getByRole('button', { name: C.again }));
    expect(await screen.findByText('Room 4')).toBeTruthy();
  });
});
