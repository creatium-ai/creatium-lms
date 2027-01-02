import type { CalendarEvent } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import type { ShellEntry } from '../../../../_ui/shell-model';
import { deleteEventAction, saveEventAction } from '../../_actions';
import { EMPTY, WRONG } from '../../_copy';
import { CalendarScreen, type CalendarScreenProps } from '../CalendarScreen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions', () => ({ saveEventAction: vi.fn(), deleteEventAction: vi.fn() }));

const save = vi.mocked(saveEventAction);
const ID = '11111111-1111-4111-8111-111111111111';
const EVENT: CalendarEvent = {
  ...{ id: ID, title: 'Town hall', allDay: false, revision: 3, timeZone: 'Europe/Berlin' },
  ...{ startsAt: '2027-05-04T08:00:00.000Z', endsAt: '2027-05-04T09:00:00.000Z' },
  ...{ place: 'Hall A', link: 'https://example.test/live', note: null },
  audience: { kind: 'chosen', groups: [{ id: ID, name: 'Drivers' }], units: [] },
};
const ENTRY = { label: 'Calendar', path: '/admin/calendar' } as ShellEntry;
const actor = userEvent.setup();
const show = (more: Partial<CalendarScreenProps> = {}) =>
  renderInTheme(
    <CalendarScreen entry={ENTRY} when="coming" forAll view={{ items: [EVENT] }} {...more} />,
  );
const press = (name: string) => actor.click(screen.getByRole('button', { name }));
const dialog = () => within(screen.getByRole('dialog'));
const fill = (label: string, value: string) =>
  fireEvent.change(dialog().getByLabelText(label), { target: { value } });

beforeEach(() => {
  resetNavigation();
  save.mockReset().mockResolvedValue({ kind: 'saved' });
  vi.mocked(deleteEventAction).mockReset().mockResolvedValue({ kind: 'saved' });
});
afterEach(cleanup);

it('shows when it is in its own zone, where, and who it is for', () => {
  show();
  const row = screen.getByRole('listitem').textContent;
  expect(row).toContain('Tue, May 4, 2027, 10:00 AM to 11:00 AM (Berlin time)');
  expect(row).toContain('Hall A');
  expect(row).toContain('For Drivers');
  expect(screen.getByRole('link', { name: 'Link' }).getAttribute('rel')).toBe('noreferrer');
});

it('says when an event reaches nobody any more', () => {
  show({ view: { items: [{ ...EVENT, audience: { kind: 'chosen', groups: [], units: [] } }] } });
  expect(screen.getByText('For nobody: its groups were deleted')).toBeTruthy();
});

it('says what an empty list is for', () => {
  show({ view: { items: [] }, when: 'past' });
  expect(screen.getByText(EMPTY.past.title)).toBeTruthy();
});

it('adds a whole day, and not before it has a title and a day', async () => {
  show({ view: { items: [] } });
  await press('Add an event');
  await actor.click(dialog().getByRole('switch', { name: 'Whole day' }));
  await press('Add');
  expect(dialog().getByText(WRONG.title)).toBeTruthy();
  expect(save).not.toHaveBeenCalled();
  fill('Title', 'Holiday');
  fill('First day', '2027-05-04');
  await press('Add');
  expect(save).toHaveBeenCalledWith(
    null,
    expect.objectContaining({
      ...{ title: 'Holiday', allDay: true, audience: { kind: 'everyone' } },
      ...{ startsAt: '2027-05-04T00:00:00.000Z', endsAt: '2027-05-05T00:00:00.000Z' },
      id: expect.any(String),
    }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('keeps what was typed when someone else changed the event meanwhile', async () => {
  save.mockResolvedValue({ kind: 'refused', reason: 'moved', requestId: null });
  show();
  await press('Change Town hall');
  fill('Title', 'All hands');
  await press('Save');
  expect(save).toHaveBeenCalledWith(ID, expect.objectContaining({ revision: 3 }));
  expect(dialog().getByText(/Someone else changed this event/)).toBeTruthy();
  expect(dialog().getByDisplayValue('All hands')).toBeTruthy();
});

it('offers someone who plans for courses alone nothing but a course', async () => {
  show({ forAll: false });
  await press('Add an event');
  expect(dialog().queryByText('Who it is for')).toBeNull();
  await press('Add');
  expect(dialog().getByText(WRONG.course)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Import a file', hidden: true })).toBeNull();
});

it('deletes the event it showed, after one question', async () => {
  show();
  await press('Delete Town hall');
  expect(deleteEventAction).not.toHaveBeenCalled();
  await actor.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }),
  );
  expect(deleteEventAction).toHaveBeenCalledWith(ID, 3);
});
