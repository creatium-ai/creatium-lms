import type { CourseEntry } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { approveEntryAction, readEntries, removeEntryAction } from '../actions';
import { ENTRIES_COPY as C, saidApproved, saidRemoved } from '../copy';
import { EntriesSection } from '../EntriesSection';
import type { EntriesView } from '../load';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh }),
  unstable_isUnrecognizedActionError: () => false,
}));
vi.mock('../actions', () => ({
  approveEntryAction: vi.fn(),
  readEntries: vi.fn(),
  removeEntryAction: vi.fn(),
}));

const ID = '6e6e6e6e-0000-4000-8000-000000000001';
const DAY = '2026-12-14T09:00:00.000Z';
const entry = (changes: Partial<CourseEntry> = {}): CourseEntry => ({
  id: ID,
  person: 'Ada Lindqvist',
  answers: [{ fieldId: ID, label: 'Plant', type: 'short_text', value: 'Foxglove' }],
  addedAt: DAY,
  changedAt: DAY,
  waiting: true,
  lesson: { id: ID, title: 'Plants we know' },
  ...changes,
});
const NONE = { items: [], nextCursor: null, canChange: true };
const show = (view: EntriesView) =>
  renderInTheme(<EntriesSection courseId={COURSE_ID} view={view} />);
const WAITING: EntriesView = {
  show: 'waiting',
  page: { items: [entry()], nextCursor: null, canChange: true },
};
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readEntries).mockResolvedValue(NONE);
});
afterEach(cleanup);

describe('the entries of a course', () => {
  it('lets one in as it was read, and reads the list again', async () => {
    vi.mocked(approveEntryAction).mockResolvedValue({ kind: 'saved' });
    show(WAITING);
    press(`${C.approve}: Ada Lindqvist`);
    expect(await screen.findByText(saidApproved('Ada Lindqvist'))).toBeTruthy();
    expect(approveEntryAction).toHaveBeenCalledWith({ courseId: COURSE_ID, entryId: ID }, DAY);
    expect(readEntries).toHaveBeenCalledWith(COURSE_ID, { show: 'waiting' });
    expect(await screen.findByText(C.noneWaiting)).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
  });

  it('says of an entry that stays private that the others do not see it', async () => {
    vi.mocked(approveEntryAction).mockResolvedValue({ kind: 'saved' });
    const other = entry({ id: COURSE_ID, person: 'Bo Example' });
    const items = [entry({ onlyAuthors: true }), other];
    show({ show: 'waiting', page: { items, nextCursor: null, canChange: true } });
    expect(screen.getAllByText(C.private)).toHaveLength(1);
    press(`${C.approve}: Ada Lindqvist`);
    expect(await screen.findByText(saidApproved('Ada Lindqvist', true))).toBeTruthy();
  });

  it('shows the entry as it is now when its writer changed it meanwhile', async () => {
    vi.mocked(approveEntryAction).mockResolvedValue({ kind: 'conflict' });
    const answers = [{ ...entry().answers[0]!, value: 'Foxtail' }];
    vi.mocked(readEntries).mockResolvedValue({
      items: [entry({ answers })],
      nextCursor: null,
      canChange: true,
    });
    show(WAITING);
    press(`${C.approve}: Ada Lindqvist`);
    expect(await screen.findByText('Foxtail')).toBeTruthy();
    expect(screen.getByText(/Its writer changed this entry/)).toBeTruthy();
  });

  it('removes one only after it is asked', async () => {
    vi.mocked(removeEntryAction).mockResolvedValue({ kind: 'saved' });
    show({
      show: 'shown',
      page: { items: [entry({ waiting: undefined })], nextCursor: null, canChange: true },
    });
    expect(screen.queryByRole('button', { name: /^Approve/ })).toBeNull();
    press(`${C.remove}: Ada Lindqvist`);
    expect(removeEntryAction).not.toHaveBeenCalled();
    const dialog = within(screen.getByRole('alertdialog'));
    fireEvent.click(dialog.getByRole('button', { name: C.remove }));
    expect(await screen.findByText(saidRemoved('Ada Lindqvist'))).toBeTruthy();
    expect(removeEntryAction).toHaveBeenCalledWith({ courseId: COURSE_ID, entryId: ID });
  });

  it('is only to be read by someone who may not change it', () => {
    show({ show: 'waiting', page: { items: [entry()], nextCursor: null, canChange: false } });
    expect(screen.getByText('Foxglove')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Ada Lindqvist/ })).toBeNull();
  });

  it('offers to read again what did not load', async () => {
    show({ show: 'shown', page: null });
    expect(screen.getByText(C.unread)).toBeTruthy();
    press(C.retry);
    await waitFor(() => expect(screen.queryByText(C.unread)).toBeNull());
    expect(screen.getByText(C.noneShown)).toBeTruthy();
  });
});
