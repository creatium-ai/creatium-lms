import {
  IMPORT_CHANGED_SINCE,
  type AssignFileCheckResponse,
  type AssignFileResponse,
  type AssignFileRow,
} from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { saveCsv } from '../../../people/_import/csv-file';
import { refusal, type SendEnd } from '../../../people/_import/send';
import * as C from '../../_copy/assign-file';
import { AssignScreen } from '../AssignScreen';
import { sendAssign, sendCheck } from '../send';

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/courses/assign',
}));
vi.mock('../send', () => ({ sendCheck: vi.fn(), sendAssign: vi.fn() }));
vi.mock('../../../people/_import/csv-file', async (original) => ({
  ...(await original<object>()),
  saveCsv: vi.fn(),
}));

const SEEN = 'a'.repeat(64);
const row = (line: number, changes: Partial<AssignFileRow> = {}): AssignFileRow => ({
  line,
  typed: { email: 'ana@example.com', course: 'Fire safety', due: '', ends: '' },
  person: { email: 'ana@example.com', displayName: 'Ana Lima' },
  courseTitle: 'Fire safety',
  due: null,
  ends: null,
  outcome: 'new',
  notes: [],
  ...changes,
});
const NO_COUNTS = { new: 0, returns: 0, also: 0, existing: 0, refused: 0 };
/** The check of these rows, with what the counts and the key then are. */
function checkOf(
  rows: AssignFileRow[],
  changes: Partial<AssignFileCheckResponse> = {},
): AssignFileCheckResponse {
  const counts = { ...NO_COUNTS };
  rows.forEach(({ outcome }) => (counts[outcome] += 1));
  const isUseful = counts.new + counts.returns + counts.also > 0;
  return {
    ...{ encoding: 'utf-8', ignoredColumns: [], counts, courseEmails: false },
    ...{ rows, rowsLeftOut: 0, ...(isUseful && { seen: SEEN }), ...changes },
  };
}
const saved = (changes: Partial<AssignFileResponse> = {}): SendEnd<AssignFileResponse> => ({
  ok: true,
  answer: { assigned: 0, returned: 0, also: 0, existing: 0, leftOut: 0, ...changes },
});

function choose(text = 'email,course\nana@example.com,Fire safety'): void {
  const file = new File([text], 'assign.csv', { type: 'text/csv' });
  // jsdom's File cannot give its bytes.
  file.arrayBuffer = () => Promise.resolve(new TextEncoder().encode(text).buffer);
  fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
    target: { files: [file] },
  });
}
const heading = (name: string) => screen.findByRole('heading', { name });
const button = (name: string) => screen.getByRole('button', { name });
const lines = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

async function checked(check: AssignFileCheckResponse): Promise<void> {
  vi.mocked(sendCheck).mockResolvedValue({ ok: true, answer: check });
  renderInTheme(<AssignScreen />);
  choose();
  await heading('assign.csv');
}

beforeEach(() => vi.resetAllMocks());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('choosing a file of assignments', () => {
  it('says what the file needs and gives an example whose days are still to come', () => {
    renderInTheme(<AssignScreen />);
    expect(screen.getAllByRole('term').map(({ textContent }) => textContent)).toEqual([
      ...['email', 'course', 'due date', 'access ends'],
    ]);
    fireEvent.click(button(C.GET_EXAMPLE));
    expect(saveCsv).toHaveBeenCalledWith(C.EXAMPLE_FILE, C.exampleRows());
    const [, , due] = C.exampleRows(new Date('2026-12-31T23:59:59Z'))[1] ?? [];
    expect(due).toBe('2027-01-31');
  });

  it('leads back to the courses', () => {
    renderInTheme(<AssignScreen />);
    const back = screen.getByRole('link', { name: /Your courses/ });
    expect(back.getAttribute('href')).toBe('/admin/courses');
  });

  it.each([
    ['file.columns', /email and course among them/],
    ['file.lines', /20,000 lines/],
    ['file.empty', /nobody in it/],
    ['file.encoding', /not a text file/],
  ])('says what is wrong with the file as a whole (%s)', async (path, words) => {
    vi.mocked(sendCheck).mockResolvedValue(refusal('validation_failed', [path]));
    renderInTheme(<AssignScreen />);
    choose();
    expect((await screen.findByRole('alert')).textContent).toMatch(words);
    expect(screen.queryByRole('button', { name: C.CHECK_AGAIN })).toBeNull();
  });
});

describe('what the check says', () => {
  it('shows each assignment with its days in words, and saves nothing yet', async () => {
    await checked(checkOf([row(2, { due: '2027-03-04', ends: '2027-06-30' }), row(3)]));
    expect(lines(C.COUNTS_LABEL)).toEqual([
      ...['2 to assign', '0 already assigned', "0 can't be used"],
    ]);
    expect(lines(C.SAVE_TITLE)[0]).toBe(
      'Line 2Ana Limaana@example.comFire safetyDue 4 Mar 2027 · Access ends 30 Jun 2027',
    );
    expect(button('Save 2 assignments')).toBeTruthy();
    expect(sendAssign).not.toHaveBeenCalled();
  });

  it('puts what cannot be used first, with what was typed, and leaves it out', async () => {
    const nobody = row(2, {
      ...{ outcome: 'refused', reason: 'unknown_person', person: null },
      typed: { email: 'nobody@example.com', course: 'Fire safety', due: '=1+1', ends: '' },
    });
    const twice = row(4, { outcome: 'refused', reason: 'duplicate', otherLine: 3 });
    await checked(checkOf([nobody, twice, row(3)]));
    expect(lines(C.REFUSED_TITLE)).toEqual([
      expect.stringMatching(/^Line 2nobody@example\.com.*Nobody in People has this email/),
      expect.stringMatching(/^Line 4.*on line 3 too/),
    ]);
    expect(button('Save 1 assignment, leave out 2 lines')).toBeTruthy();
    fireEvent.click(button(C.GET_REFUSED));
    const [, file] = vi.mocked(saveCsv).mock.calls[0] ?? [];
    expect(file?.[0]).toEqual(['line', 'reason', 'email', 'course', 'due date', 'access ends']);
    expect(file?.[1]).toEqual([
      ...['2', 'Nobody in People has this email. Add them first.', 'nobody@example.com'],
      ...['Fire safety', '=1+1', ''],
    ]);
    // The download marks what a spreadsheet could run, so that has to be said.
    expect(screen.getByText(C.MARKED)).toBeTruthy();
  });

  it('names those who get a course back apart from the others', async () => {
    await checked(checkOf([row(2, { outcome: 'returns' }), row(3, { outcome: 'also' })]));
    expect(lines(C.RETURNS_TITLE)).toHaveLength(1);
    expect(lines(C.SAVE_TITLE)[0]).toContain(C.ALSO_NOTE);
    expect(button('Save 2 assignments')).toBeTruthy();
  });

  it('says what is good to know about a line', async () => {
    const notes = ['not_published', 'not_signed_in'] as const;
    await checked(checkOf([row(2, { notes: [...notes] })]));
    notes.forEach((note) => expect(lines(C.SAVE_TITLE)[0]).toContain(C.NOTES[note]));
  });

  it('offers nothing to save when everyone has their courses', async () => {
    await checked(checkOf([row(2, { outcome: 'existing' })]));
    expect(screen.getByText(C.NOTHING_NEW)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
  });

  it('says so when no line can be used', async () => {
    await checked(checkOf([row(2, { outcome: 'refused', reason: 'no_course' })]));
    expect(screen.getByText(C.NOTHING_GOOD)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
  });

  it.each([
    [true, C.EMAILS_ON],
    [false, C.EMAILS_OFF],
  ])('says whether people are emailed (%s)', async (courseEmails, words) => {
    await checked(checkOf([row(2)], { courseEmails }));
    expect(screen.getByText(words)).toBeTruthy();
  });
});

describe('saving', () => {
  const save = (name = 'Save 1 assignment') => fireEvent.click(button(name));

  it('sends the key of the check once, also on a double click, and says what was saved', async () => {
    vi.mocked(sendAssign).mockResolvedValue(saved({ assigned: 1, existing: 2, leftOut: 1 }));
    await checked(checkOf([row(2)]));
    save();
    fireEvent.click(document.body);
    const done = await heading('1 assignment saved');
    expect(document.activeElement).toBe(done);
    expect(screen.getByText('2 were assigned already. 1 line left out.')).toBeTruthy();
    expect(sendAssign).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendAssign).mock.calls[0]?.[1]).toBe(SEEN);
    expect(router.refresh).toHaveBeenCalled();
  });

  it('says that nothing was saved when something changed, and can check again', async () => {
    vi.mocked(sendAssign).mockResolvedValue(refusal('conflict', [IMPORT_CHANGED_SINCE]));
    await checked(checkOf([row(2)]));
    save();
    expect((await screen.findByRole('alert')).textContent).toMatch(/so nothing was saved/);
    fireEvent.click(button(C.CHECK_AGAIN));
    await heading('assign.csv');
    expect(sendCheck).toHaveBeenCalledTimes(2);
  });

  it('asks again when the answer is lost, and counts what the first try saved', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(sendAssign)
      .mockResolvedValueOnce(refusal('unreachable'))
      .mockResolvedValue(saved({ existing: 3 }));
    await checked(checkOf([row(2), row(3), row(4, { outcome: 'existing' })]));
    save('Save 2 assignments');
    await heading(C.FINDING_TITLE);
    await act(() => vi.advanceTimersByTimeAsync(6_000));
    await heading('2 assignments saved');
    expect(screen.getByText('1 was assigned already.')).toBeTruthy();
    expect(sendAssign).toHaveBeenCalledTimes(2);
  });

  it('does not say that it was saved, or not, when nobody can tell', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(sendAssign).mockResolvedValue(refusal('unreachable'));
    await checked(checkOf([row(2)]));
    save();
    await act(() => vi.advanceTimersByTimeAsync(4 * 60_000));
    await heading(C.UNSURE_TITLE);
    await waitFor(() => expect(button(C.CHECK_AGAIN)).toBeTruthy());
  });
});
