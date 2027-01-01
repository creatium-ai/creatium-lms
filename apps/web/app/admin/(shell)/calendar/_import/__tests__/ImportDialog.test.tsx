import { CALENDAR_CHANGED_SINCE, type CalendarImportCheck } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { refusal } from '../../../people/_import/send';
import { WRONG } from '../../_copy';
import * as C from '../copy';
import { ImportDialog } from '../ImportDialog';
import { sendCheck, sendImport } from '../send';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../send', () => ({ sendCheck: vi.fn(), sendImport: vi.fn() }));

const KEY = 'a'.repeat(64);
const ITEM: CalendarImportCheck['items'][number] = {
  ...{ state: 'new', title: 'Town hall', allDay: true, timeZone: 'UTC', place: 'Hall A' },
  ...{ startsAt: '2027-05-04T00:00:00.000Z', endsAt: '2027-05-05T00:00:00.000Z' },
};
const NEW: CalendarImportCheck = {
  key: KEY,
  counts: { new: 1, changed: 0, gone: 0, same: 2, following: 0, hidden: 0 },
  unclear: { count: 0, titles: [] },
  items: [ITEM],
  leftOut: [{ reason: 'over', count: 3, titles: ['Picnic'] }],
};
const SAME: CalendarImportCheck = {
  ...{ key: KEY, items: [], leftOut: [], unclear: { count: 0, titles: [] } },
  counts: { new: 0, changed: 0, gone: 0, same: 3, following: 0, hidden: 0 },
};

const changes = { pending: false, said: null, say: vi.fn(), run: vi.fn() };
const onClose = vi.fn();
const check = vi.mocked(sendCheck);
const save = vi.mocked(sendImport);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

function choose(): void {
  const file = new File(['x'], 'company.ics', { type: 'text/calendar' });
  // jsdom's File cannot give its bytes.
  file.arrayBuffer = () => Promise.resolve(new TextEncoder().encode('x').buffer);
  const picker = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(picker, { target: { files: [file] } });
}
async function shown(answer: CalendarImportCheck): Promise<void> {
  check.mockResolvedValue({ ok: true, answer });
  renderInTheme(<ImportDialog changes={changes} onClose={onClose} />);
  choose();
  await screen.findByText('company.ics');
}

beforeEach(() => {
  vi.resetAllMocks();
  resetNavigation();
});
afterEach(cleanup);

it('shows what a file brings and leaves out before anything is imported', async () => {
  await shown(NEW);
  const rows = within(screen.getByRole('list', { name: C.CHANGES })).getAllByRole('listitem');
  expect(rows.map((row) => row.textContent)).toEqual(['Town hallNewTue, May 4, 2027Hall A']);
  expect(screen.getByText('2 events are here already.')).toBeTruthy();
  expect(screen.getByText('Already over (3): Picnic and more')).toBeTruthy();
  expect(save).not.toHaveBeenCalled();
});

it('imports what was shown, for everyone if nothing else is chosen', async () => {
  save.mockResolvedValue({ ok: true, answer: { new: 1, changed: 0, gone: 0 } });
  await shown(NEW);
  press(C.IMPORT);
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  const asked = { seen: KEY, audience: { kind: 'everyone' } };
  expect(save).toHaveBeenCalledWith(expect.any(Blob), expect.any(AbortSignal), asked);
  expect(changes.say).toHaveBeenCalledWith({
    ...{ tone: 'done', text: 'Your file was imported: 1 added.' },
  });
});

it('says how many go away, and asks nobody who new times of an event here are for', async () => {
  save.mockResolvedValue({ ok: true, answer: { new: 2, changed: 0, gone: 120 } });
  const counts = { new: 2, changed: 0, gone: 120, same: 0, following: 2, hidden: 1 };
  await shown({ ...NEW, counts });
  expect(screen.getByText('Goes away: 120. New: 2.')).toBeTruthy();
  expect(screen.getByText(C.followingText(2))).toBeTruthy();
  expect(screen.getByText(C.hiddenText(1))).toBeTruthy();
  expect(screen.queryByRole('combobox')).toBeNull();
  press(C.IMPORT);
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(save.mock.calls[0]?.[2]).toEqual({ seen: KEY, audience: undefined });
});

it('chooses nobody in advance, and waits, when it is not clear who new times are for', async () => {
  const counts = { new: 1, changed: 0, gone: 0, same: 2, following: 0, hidden: 0 };
  const unclear = { count: 1, titles: ['Team call'] };
  await shown({ ...NEW, counts, unclear });
  expect(screen.getByText(C.unclearText(unclear)).textContent).toContain('Team call');
  press(C.IMPORT);
  expect(await screen.findByText(WRONG.who)).toBeTruthy();
  expect(save).not.toHaveBeenCalled();
});

it('keeps the focus in the window when another file is asked for', async () => {
  await shown(SAME);
  press(C.OTHER_FILE);
  expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
  expect(document.activeElement).not.toBe(document.body);
});

it('offers nothing to import when all of it is here', async () => {
  await shown(SAME);
  expect(screen.getByText(C.NOTHING)).toBeTruthy();
  expect(screen.queryByRole('button', { name: C.IMPORT })).toBeNull();
});

it('shows the new list when the calendar changed meanwhile', async () => {
  save.mockResolvedValue(refusal('conflict', [CALENDAR_CHANGED_SINCE]));
  await shown(NEW);
  check.mockResolvedValue({ ok: true, answer: SAME });
  press(C.IMPORT);
  expect((await screen.findByRole('alert')).textContent).toContain('The calendar changed');
  expect(screen.getByText(C.NOTHING)).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
});

it('says in plain words why a file is not read, and takes another one', async () => {
  check.mockResolvedValue(refusal('validation_failed', ['file.not_calendar']));
  renderInTheme(<ImportDialog changes={changes} onClose={onClose} />);
  choose();
  expect((await screen.findByRole('alert')).textContent).toContain('This is not a calendar file');
  expect(document.querySelector('input[type="file"]')).toBeTruthy();
});
