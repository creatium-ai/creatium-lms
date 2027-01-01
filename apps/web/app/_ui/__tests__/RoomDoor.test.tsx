import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../test/render';
import type { RoomAnswer } from '../meeting-room';
import { ROOM_COPY as C, ROOM_TROUBLE, RoomDoor } from '../RoomDoor';

const URL_OF_ROOM = 'https://meet.example.test/bigbluebutton/api/join?fullName=Ada';
const MINUTE = 60_000;
const NOW = Date.parse('2090-05-04T08:00:00Z');
const at = (minutes: number) => new Date(NOW + minutes * MINUTE).toISOString();
const date = (from: number, to: number, canceled = false) => ({
  startsAt: at(from),
  endsAt: at(to),
  canceled,
});
const tab = () => ({ opener: window as unknown, location: { replace: vi.fn() }, close: vi.fn() });
const ask = vi.fn<() => Promise<RoomAnswer>>();
const open = vi.fn();
const show = (when: ReturnType<typeof date>) => renderInTheme(<RoomDoor date={when} ask={ask} />);
const press = () =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name: C.join })));

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setInterval', 'clearInterval'] });
  ask.mockReset().mockResolvedValue({ url: URL_OF_ROOM });
  open.mockReset();
  vi.stubGlobal('open', open);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the way into a meeting room', () => {
  it('opens by itself a quarter of an hour before the start, and goes at the end', () => {
    show(date(16, 46));
    expect(screen.getByText(C.early)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    act(() => void vi.advanceTimersByTime(MINUTE));
    expect(screen.getByRole('button', { name: C.join })).toBeTruthy();
    act(() => void vi.advanceTimersByTime(45 * MINUTE));
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(C.early)).toBeNull();
  });

  it('is not there for a date that is canceled', () => {
    show(date(-10, 20, true));
    expect(document.body.textContent).toBe('');
  });

  it('leads to a tab of its own, which cannot reach this page', async () => {
    const opened = tab();
    open.mockReturnValue(opened);
    show(date(-10, 20));
    await press();
    expect(opened.location.replace).toHaveBeenCalledExactlyOnceWith(URL_OF_ROOM);
    expect(opened.opener).toBeNull();
    expect(document.body.innerHTML).not.toContain('meet.example.test');
  });

  it.each(['closed', 'failed'] as const)('says why it did not open: %s', async (trouble) => {
    const opened = tab();
    open.mockReturnValue(opened);
    ask.mockResolvedValue({ trouble });
    show(date(-10, 20));
    await press();
    expect(screen.getByRole('alert').textContent).toBe(ROOM_TROUBLE[trouble]);
    expect(opened.close).toHaveBeenCalledOnce();
    expect(opened.location.replace).not.toHaveBeenCalled();
  });
});
