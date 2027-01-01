import {
  IMPORT_CHANGED_SINCE,
  type AssignFileCheckResponse,
  type AssignFileResponse,
  type AssignFileRow,
} from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { forgetOldPage, markOld } from '../../../../../_update/old-page';
import { saveCsv } from '../../../people/_import/csv-file';
import { refusal, type SendEnd } from '../../../people/_import/send';
import * as C from '../../_copy/assign-file';
import * as L from '../../_copy/assign-lines';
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

const TO_ASSIGN = C.saveTitle(0);
const SEEN = 'a'.repeat(128);
const row = (line: number, changes: Partial<AssignFileRow> = {}): AssignFileRow => ({
  line,
  typed: { email: 'ana@example.com', course: 'Fire safety', due: '', ends: '' },
  person: { email: 'ana@example.com', displayName: 'Ana Lima' },
  courseTitle: 'Fire safety',
  due: null,
  ends: null,
  earlierDue: null,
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
    ...{ encoding: 'utf-8', ignoredColumns: [], counts, daysNotUsed: 0, courseEmails: false },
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
/** The page focuses this heading, and may refresh, only just after it shows. */
async function savedAs(name: string): Promise<void> {
  const title = await heading(name);
  await waitFor(() => expect(document.activeElement).toBe(title));
}
/** The list with this title, whatever its count. */
const lines = (title: string) =>
  within(screen.getByRole('list', { name: (name) => name.replace(/ \(.*\)$/, '') === title }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

async function checked(check: AssignFileCheckResponse): Promise<void> {
  vi.mocked(sendCheck).mockResolvedValue({ ok: true, answer: check });
  renderInTheme(<AssignScreen />);
  choose();
  await heading('Check assign.csv');
}

beforeEach(() => vi.resetAllMocks());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('choosing a file of assignments', () => {
  it.each([
    [12, 'A quote that opens on line 12 is never closed.'],
    [undefined, 'A quote in it is opened and never closed.'],
  ])(
    'says where a quote is opened and never closed, when that is known (%s)',
    async (line, words) => {
      vi.mocked(sendCheck).mockResolvedValue({
        ...refusal('validation_failed', ['file.quotes']),
        line,
      });
      renderInTheme(<AssignScreen />);
      choose();
      expect((await screen.findByRole('alert')).textContent).toContain(words);
    },
  );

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
    ['file.columns', /one column called email and one called course/],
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
    expect(lines(TO_ASSIGN)[0]).toBe(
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
      expect.stringMatching(/^Line 2nobody@example\.com.*This email is not in People/),
      expect.stringMatching(/^Line 4.*on line 3 too\. Only line 3 counts/),
    ]);
    expect(button('Save 1 assignment, leave out 2 lines')).toBeTruthy();
    fireEvent.click(button(C.GET_REFUSED));
    const [, file] = vi.mocked(saveCsv).mock.calls[0] ?? [];
    expect(file?.[0]).toEqual(['line', 'reason', 'email', 'course', 'due date', 'access ends']);
    expect(file?.[1]).toEqual([
      ...['2', 'This email is not in People. Check it, or add them first.', 'nobody@example.com'],
      ...['Fire safety', '=1+1', ''],
    ]);
    // The download marks what a spreadsheet could run, so that has to be said.
    expect(screen.getByText(C.MARKED)).toBeTruthy();
  });

  it.each([
    ['bad_due', 'soon', '', 'In your file: due date \u201csoon\u201d'],
    ['bad_end', '2027-03-04', '31.13.2027', 'In your file: access ends \u201c31.13.2027\u201d'],
    [
      'unclear_date',
      '3/4/2027',
      '5/6/2027',
      'In your file: due date \u201c3/4/2027\u201d, access ends \u201c5/6/2027\u201d',
    ],
  ] as const)('shows the date as it was typed when it cannot be used: %s', async (...given) => {
    const [reason, due, ends, words] = given;
    const typed = { email: 'ana@example.com', course: 'Fire safety', due, ends };
    await checked(checkOf([row(2, { outcome: 'refused', reason, typed })]));
    expect(lines(C.REFUSED_TITLE)[0]).toContain(words);
  });

  it('names the day their access ends already, when the due date is after that one', async () => {
    const typed = {
      email: 'ana@example.com',
      course: 'Fire',
      due: '2027-06-01',
      ends: '2027-12-31',
    };
    const reason = 'due_after_end' as const;
    await checked(
      checkOf([
        row(2, { outcome: 'refused', reason, typed, endsNow: '2027-03-01' }),
        row(3, { outcome: 'refused', reason, typed }),
      ]),
    );
    const [theirs, ofTheFile] = lines(C.REFUSED_TITLE);
    expect(theirs).toContain('Their access already ends on 1 Mar 2027');
    expect(theirs).toContain('In your file: due date \u201c2027-06-01\u201d');
    // Of no use here, and it would look as if nothing was wrong.
    expect(theirs).not.toContain('2027-12-31');
    expect(ofTheFile).toContain('The due date is after the day access ends');
    expect(ofTheFile).toContain('access ends \u201c2027-12-31\u201d');
  });

  it('asks for no earlier due date when their access has ended', async () => {
    const typed = { email: 'ana@example.com', course: 'Fire', due: '2027-06-01', ends: '' };
    const ended = { endsNow: '2026-03-01', notes: ['access_ended' as const] };
    const refused = { outcome: 'refused', reason: 'due_after_end', typed } as const;
    await checked(checkOf([row(2, { ...refused, ...ended })]));
    const [line] = lines(C.REFUSED_TITLE);
    expect(line).toContain('Their access ended on 1 Mar 2026');
    expect(line).toContain('People tab');
    expect(line).not.toContain('earlier');
  });

  it('says nothing of the dates when something else is wrong with the line', async () => {
    const typed = { email: 'x@example.com', course: 'Fire safety', due: '2027-03-04', ends: '' };
    await checked(checkOf([row(2, { outcome: 'refused', reason: 'unknown_person', typed })]));
    expect(lines(C.REFUSED_TITLE)[0]).not.toContain('In your file');
  });

  it('does not hand on half a title when a comma cut it in two', async () => {
    const typed = { email: 'ana@example.com', course: 'Safety', due: 'part 1', ends: '' };
    await checked(checkOf([row(2, { outcome: 'refused', reason: 'extra_cells', typed })]));
    fireEvent.click(button(C.GET_REFUSED));
    const [, file] = vi.mocked(saveCsv).mock.calls[0] ?? [];
    expect(file?.[1]?.slice(2)).toEqual(['ana@example.com', '', '', '']);
  });

  it('names those who get a course back apart from the others', async () => {
    await checked(checkOf([row(2, { outcome: 'returns' }), row(3, { outcome: 'also' })]));
    expect(lines(C.RETURNS_TITLE)).toHaveLength(1);
    expect(lines(C.saveTitle(1))[0]).toContain(L.ALSO_NOTE);
    expect(screen.getByText(C.returnsWarning(1))).toBeTruthy();
    const spoken = screen.getAllByRole('status').map(({ textContent }) => textContent);
    expect(spoken.join()).toContain(C.returnsWarning(1));
    expect(button('Save 2 assignments')).toBeTruthy();
  });

  it('says above the button that dates do not count, wherever that line is', async () => {
    await checked(checkOf([row(2)], { daysNotUsed: 12 }));
    expect(screen.getByText(/^On 12 lines, a date in the file does not count now/)).toBeTruthy();
  });

  it('counts the reasons once there are too many lines to read', async () => {
    const wrong = (reason: AssignFileRow['reason']) => (line: number) =>
      row(line, { outcome: 'refused', reason });
    const many = Array.from({ length: 11 }, (_, at) => at + 2).map(wrong('unknown_course'));
    await checked(checkOf([...many, wrong('no_person')(20), row(21)]));
    expect(screen.getByText('Course not found: 11 · No email: 1')).toBeTruthy();
  });

  it('has the count of a list whose lines did not all come, and no empty list', async () => {
    const counts = { ...NO_COUNTS, new: 1, existing: 130 };
    await checked(checkOf([row(2)], { counts, rowsLeftOut: 130 }));
    expect(screen.getByRole('heading', { name: 'Already assigned (130)' })).toBeTruthy();
    expect(screen.getByText('130 lines, not shown here.')).toBeTruthy();
    expect(screen.queryByRole('list', { name: /^Already assigned/ })).toBeNull();
  });

  it('does not name the columns that the download of left out lines adds', async () => {
    await checked(checkOf([row(2)], { ignoredColumns: ['line', 'reason', 'Office'] }));
    expect(screen.getByText('This column is not used: Office.')).toBeTruthy();
  });

  it('says what is good to know about a line', async () => {
    const notes = ['not_published', 'not_signed_in'] as const;
    await checked(checkOf([row(2, { notes: [...notes] })]));
    notes.forEach((note) => expect(lines(TO_ASSIGN)[0]).toContain(L.NOTES[note]));
  });

  it('offers nothing to save when everyone has their courses', async () => {
    await checked(checkOf([row(2, { outcome: 'existing' })]));
    expect(screen.getAllByText(new RegExp(C.NOTHING_NEW))).toHaveLength(2);
    expect(screen.queryByText(C.CHECK_ABOUT)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
  });

  it('promises no email to people who have the courses already in another way', async () => {
    await checked(checkOf([row(2, { outcome: 'also' })], { courseEmails: true }));
    expect(screen.getByText(C.EMAILS_NONE)).toBeTruthy();
    expect(screen.queryByText(C.EMAILS_ON)).toBeNull();
  });

  it('shows both days when another one than that of the file counts now', async () => {
    const late = row(2, { outcome: 'also', due: '2027-06-30', earlierDue: '2027-03-01' });
    await checked(checkOf([late], { daysNotUsed: 1 }));
    const [line] = lines(TO_ASSIGN);
    expect(line).toContain('Due 30 Jun 2027');
    expect(line).toContain(
      'Another assignment makes this due on 1 Mar 2027, so that date counts now. The date in your file is saved too',
    );
    expect(screen.getByText(C.daysWarning(1))).toBeTruthy();
  });

  it('promises no email to people who completed the course they get back', async () => {
    const back = row(2, { outcome: 'returns', notes: ['completed'] });
    await checked(checkOf([back], { courseEmails: true }));
    expect(screen.getByText(C.EMAILS_NONE)).toBeTruthy();
    expect(lines(C.RETURNS_TITLE)[0]).toContain(L.NOTES.completed);
    cleanup();
    await checked(checkOf([back, row(3, { outcome: 'returns' })], { courseEmails: true }));
    expect(screen.getByText(C.EMAILS_ON)).toBeTruthy();
  });

  it('says so when no line can be used', async () => {
    await checked(checkOf([row(2, { outcome: 'refused', reason: 'no_course' })]));
    expect(screen.getAllByText(new RegExp(C.NOTHING_GOOD))).toHaveLength(2);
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

it('puts the focus on the first step again when another file is asked for', async () => {
  await checked(checkOf([row(2)]));
  fireEvent.click(button(C.CHOOSE_ANOTHER));
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: C.CHOOSE_TITLE }));
  cleanup();
  renderInTheme(<AssignScreen />);
  expect(document.activeElement).toBe(document.body);
});

it('keeps what is typed on a page that is older than the LMS: it does not read the page anew', async () => {
  vi.mocked(sendAssign).mockResolvedValue(saved({ assigned: 1 }));
  markOld();
  try {
    await checked(checkOf([row(2)]));
    fireEvent.click(button('Save 1 assignment'));
    await savedAs('1 assignment saved');
    expect(router.refresh).not.toHaveBeenCalled();
  } finally {
    forgetOldPage();
  }
});

describe('saving', () => {
  const save = (name = 'Save 1 assignment') => fireEvent.click(button(name));

  it('sends the key of the check once, also on a double click, and says what was saved', async () => {
    vi.mocked(sendAssign).mockResolvedValue(saved({ assigned: 1, existing: 2, leftOut: 1 }));
    await checked(checkOf([row(2)]));
    const press = button('Save 1 assignment');
    // Both land before the page has shown the first one, so the button is still there.
    act(() => {
      press.click();
      press.click();
    });
    await savedAs('1 assignment saved');
    expect(screen.getByText('2 were assigned already. 1 line left out.')).toBeTruthy();
    expect(sendAssign).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendAssign).mock.calls[0]?.[1]).toBe(SEEN);
    expect(router.refresh).toHaveBeenCalled();
  });

  it('says that all of it was there when someone else saved the same just before', async () => {
    vi.mocked(sendAssign).mockResolvedValue(saved({ existing: 1 }));
    await checked(checkOf([row(2)]));
    save();
    await heading('Nothing new was saved');
    expect(screen.queryByText(C.EMAILS_OFF)).toBeNull();
  });

  it('says that nothing was saved when something changed, and can check again', async () => {
    vi.mocked(sendAssign).mockResolvedValue(refusal('conflict', [IMPORT_CHANGED_SINCE]));
    await checked(checkOf([row(2)]));
    save();
    expect((await screen.findByRole('alert')).textContent).toMatch(/so nothing was saved/);
    fireEvent.click(button(C.CHECK_AGAIN));
    await heading('Check assign.csv');
    expect(sendCheck).toHaveBeenCalledTimes(2);
  });

  it('says what is there after a lost answer, as someone else may have assigned it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(sendAssign)
      .mockResolvedValueOnce(refusal('unreachable'))
      .mockResolvedValue(saved({ existing: 3 }));
    const all = [row(2), row(3), row(4, { outcome: 'existing' })];
    await checked(checkOf(all, { courseEmails: true }));
    save('Save 2 assignments');
    await heading(C.FINDING_TITLE);
    await act(() => vi.advanceTimersByTimeAsync(6_000));
    await heading('2 assignments are in place');
    expect(screen.getByText(C.THERE)).toBeTruthy();
    expect(screen.getByText('1 was assigned already.')).toBeTruthy();
    // Whether this page sent one is as unknown as whether it saved.
    expect(screen.queryByText(C.EMAILS_SENT)).toBeNull();
    expect(screen.queryByText(/saved$/)).toBeNull();
    expect(sendAssign).toHaveBeenCalledTimes(2);
  });

  it('warns that leaving ends the asking, once the answer was lost', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(sendAssign).mockReturnValueOnce(new Promise(() => undefined));
    const leave = async () => {
      fireEvent.click(screen.getByRole('link', { name: /Your courses/ }));
      return (await screen.findByRole('alertdialog')).textContent;
    };
    await checked(checkOf([row(2)]));
    save();
    await heading('Saving 1 assignment');
    expect(await leave()).toContain('it is saved without this page');
    cleanup();

    vi.mocked(sendAssign).mockResolvedValue(refusal('unreachable'));
    await checked(checkOf([row(2)]));
    save();
    await heading(C.FINDING_TITLE);
    const said = await leave();
    expect(said).toContain('If you leave, it stops asking');
    expect(said).toContain('may not be saved');
    expect(said).not.toContain('goes on');
  });

  it('does not say that nothing was saved when only the later try found a change', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(sendAssign)
      .mockResolvedValueOnce(refusal('unreachable'))
      .mockResolvedValue(refusal('conflict', [IMPORT_CHANGED_SINCE]));
    await checked(checkOf([row(2)]));
    save();
    await act(() => vi.advanceTimersByTimeAsync(6_000));
    await heading(C.UNSURE_TITLE);
    const said = screen.getByRole('alert').textContent;
    expect(said).toContain(C.UNSURE);
    expect(said).not.toMatch(/nothing was saved/i);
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
