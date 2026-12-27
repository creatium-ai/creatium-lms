import {
  IMPORT_CHANGED_SINCE,
  type SpreadsheetCheckResponse,
  type SpreadsheetFault,
} from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { saveCsv } from '../../../people/_import/csv-file';
import { refusal, type SendEnd } from '../../../people/_import/send';
import * as C from '../../_copy/spreadsheet';
import { sendCheck, sendImport } from '../send';
import { SpreadsheetScreen } from '../SpreadsheetScreen';

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/courses/new/from-spreadsheet',
}));
vi.mock('../send', () => ({ sendCheck: vi.fn(), sendImport: vi.fn() }));
vi.mock('../../../people/_import/csv-file', async (original) => ({
  ...(await original<object>()),
  saveCsv: vi.fn(),
}));

const KEYS = { send: '6f1c2a34-0b5d-4e6f-8a7b-9c0d1e2f3a4b', seen: 'a'.repeat(64) };
const COURSES = [
  { title: 'Fire safety', modules: 2, lessons: 5, exists: false },
  { title: 'First week', modules: 1, lessons: 1, exists: false },
];
const good = (changes: Partial<SpreadsheetCheckResponse> = {}): SpreadsheetCheckResponse => ({
  encoding: 'utf-8',
  ignoredColumns: [],
  courses: COURSES,
  faults: [],
  faultsLeftOut: 0,
  checked: KEYS,
  ...changes,
});
const faulty = (faults: SpreadsheetFault[], faultsLeftOut = 0) =>
  good({ faults, faultsLeftOut, checked: undefined });

function choose(text = 'course,lesson,address\nA,B,https://example.com'): void {
  const file = new File([text], 'courses.csv', { type: 'text/csv' });
  // jsdom's File cannot give its bytes.
  file.arrayBuffer = () => Promise.resolve(new TextEncoder().encode(text).buffer);
  fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
    target: { files: [file] },
  });
}
const heading = (name: string) => screen.findByRole('heading', { name });
const button = (name: string) => screen.getByRole('button', { name });
const rows = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((row) => row.textContent);

async function checked(check = good()): Promise<void> {
  vi.mocked(sendCheck).mockResolvedValue({ ok: true, answer: check });
  renderInTheme(<SpreadsheetScreen />);
  choose();
  await heading('courses.csv');
}

beforeEach(() => vi.resetAllMocks());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('choosing a file of courses', () => {
  it('says what the file needs and gives an example to start from', () => {
    renderInTheme(<SpreadsheetScreen />);
    const terms = screen.getAllByRole('term').map((term) => term.textContent);
    expect(terms).toEqual([
      'course',
      'lesson',
      'address',
      'module',
      'kind',
      'description',
      'category',
    ]);
    fireEvent.click(button(C.GET_EXAMPLE));
    expect(saveCsv).toHaveBeenCalledWith(C.EXAMPLE_FILE, C.EXAMPLE_ROWS);
  });

  it('leads back to the new course', () => {
    renderInTheme(<SpreadsheetScreen />);
    const back = screen.getByRole('link', { name: /New course/ });
    expect(back.getAttribute('href')).toBe('/admin/courses/new');
  });

  it.each([
    ['file.columns', /course, lesson and address/],
    ['file.lines', /2,000 lessons/],
    ['file.encoding', /not a text file/],
  ])('says what is wrong with the file as a whole (%s)', async (path, words) => {
    vi.mocked(sendCheck).mockResolvedValue(refusal('validation_failed', [path]));
    renderInTheme(<SpreadsheetScreen />);
    choose();
    expect((await screen.findByRole('alert')).textContent).toMatch(words);
    expect(screen.queryByRole('button', { name: C.CHECK_AGAIN })).toBeNull();
  });

  it('asks nothing for a file with nothing in it', async () => {
    renderInTheme(<SpreadsheetScreen />);
    choose('');
    expect((await screen.findByRole('alert')).textContent).toMatch(/no courses in it/);
    expect(sendCheck).not.toHaveBeenCalled();
  });
});

describe('what the check says', () => {
  it('shows each course, and that they are drafts nobody is enrolled in', async () => {
    await checked();
    expect(rows(C.COURSES_LABEL)).toEqual([
      'Fire safety2 modules, 5 lessons',
      'First week1 module, 1 lesson',
    ]);
    expect(rows(C.COUNTS_LABEL)).toEqual(['2 courses', '6 lessons']);
    expect(screen.getByText(C.DRAFTS_ONLY)).toBeTruthy();
    expect(button('Save 2 courses as drafts')).toBeTruthy();
    expect(screen.queryByText(C.sameTitle(1))).toBeNull();
  });

  it('warns of a title that is here already, and still imports', async () => {
    const [first, second] = COURSES as [(typeof COURSES)[0], (typeof COURSES)[0]];
    await checked(good({ courses: [{ ...first, exists: true }, second] }));
    expect(screen.getByText(C.sameTitle(1))).toBeTruthy();
    expect(rows(C.COUNTS_LABEL)).toEqual(['2 courses', '6 lessons', '1 already here']);
    expect(C.sameTitle(1)).toMatch(/All are saved as drafts\.$/);
    expect(screen.queryByText(C.DRAFTS_ONLY)).toBeNull();
    expect(rows(C.COURSES_LABEL)[0]).toContain(C.HERE_ALREADY);
    expect(button('Save 2 courses as drafts')).toBeTruthy();
  });

  it.each([
    [1, 'one of these titles', 'adds another course.'],
    [3, '3 of these titles', 'adds another course for each.'],
  ])('never says how many there will be, for %i titles', (count, which, adds) => {
    // There can be more than one course with a title already, and the check does not say how many.
    expect(C.sameTitle(count)).toBe(
      `You already have ${which}. What you have stays as it is, and this ${adds} All are saved as drafts.`,
    );
  });

  it('names every fault by line and column, and takes the import away', async () => {
    await checked(
      faulty(
        [
          { line: 3, column: 'address', reason: 'not_https' },
          { line: 7, column: null, reason: 'extra_cells' },
        ],
        4,
      ),
    );
    expect(rows(C.FAULTS_TITLE)).toEqual([
      'Line 3 · AddressGive an address that starts with https://.',
      expect.stringMatching(/^Line 7This line has more cells/),
    ]);
    expect(rows(C.COUNTS_LABEL)).toEqual(['2 courses', '6 lessons', '6 to fix']);
    expect(screen.getByText('4 more in the file, not shown.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
    expect(screen.queryByRole('list', { name: C.COURSES_LABEL })).toBeNull();
    fireEvent.click(button(C.CHOOSE_ANOTHER));
    expect(button(C.CHOOSE_FILE)).toBeTruthy();
  });

  it('says which columns are not used, and that the letters were guessed', async () => {
    await checked(good({ encoding: 'windows-1252', ignoredColumns: ['price'] }));
    expect(screen.getByText('This column is not used: price.')).toBeTruthy();
    expect(screen.getByText(/not saved as UTF-8/)).toBeTruthy();
  });
});

describe('importing', () => {
  const save = () => fireEvent.click(button('Save 2 courses as drafts'));

  it('sends the same file with what the check gave, once, and leads to the drafts', async () => {
    await checked();
    vi.mocked(sendImport).mockResolvedValue({ ok: true, answer: { outcome: 'made', courses: 2 } });
    const pressed = button('Save 2 courses as drafts');
    fireEvent.click(pressed);
    fireEvent.click(pressed);
    const title = await heading('2 courses saved as drafts');
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(sendImport).toHaveBeenCalledTimes(1);
    expect(sendImport).toHaveBeenCalledWith(expect.any(Blob), KEYS);
    expect(router.refresh).toHaveBeenCalled();
    fireEvent.click(button(C.SEE_DRAFTS));
    expect(router.push).toHaveBeenCalledWith('/admin/courses?status=draft');
  });

  it('asks for a new check when the courses here changed since', async () => {
    await checked();
    vi.mocked(sendImport).mockResolvedValue(refusal('conflict', [IMPORT_CHANGED_SINCE]));
    save();
    expect((await screen.findByRole('alert')).textContent).toMatch(/changed after the check/);
    fireEvent.click(button(C.CHECK_AGAIN));
    await heading('courses.csv');
    expect(sendCheck).toHaveBeenCalledTimes(2);
  });

  it('says that nothing was saved when the categories of the file are too many', async () => {
    await checked();
    const tooMany = { ...refusal('company_categories_limit'), limit: 500 };
    vi.mocked(sendImport).mockResolvedValue(tooMany);
    save();
    const said = (await screen.findByRole('alert')).textContent;
    expect(said).toContain('Nothing was saved. This LMS has a limit of 500 course categories.');
  });

  it('holds the page back while courses are being saved', async () => {
    await checked();
    vi.mocked(sendImport).mockReturnValue(new Promise(() => undefined));
    save();
    await heading('Saving 2 courses');
    fireEvent.click(screen.getByRole('link', { name: /New course/ }));
    expect(await screen.findByRole('alertdialog', { name: C.LEAVING.title })).toBeTruthy();
  });
});

describe('when the answer is lost', () => {
  const lost = refusal('unreachable');

  /** Imports, and lets the page ask again as often as it does within that time. */
  async function importWith(
    ends: SendEnd<{ outcome: 'made' | 'already_made'; courses: number }>[],
  ) {
    await checked();
    vi.useFakeTimers();
    for (const end of ends) {
      vi.mocked(sendImport).mockResolvedValueOnce(end);
    }
    fireEvent.click(button('Save 2 courses as drafts'));
    await act(() => vi.advanceTimersByTimeAsync(0));
  }

  it('sends the very same import again, and says what is there', async () => {
    await importWith([lost, lost, { ok: true, answer: { outcome: 'already_made', courses: 2 } }]);
    expect(screen.getByRole('heading', { name: C.FINDING_TITLE })).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(screen.getByRole('heading', { name: '2 courses saved as drafts' })).toBeTruthy();
    const keys = vi.mocked(sendImport).mock.calls.map(([, given]) => given);
    expect(keys).toEqual([KEYS, KEYS, KEYS]);
  });

  it('goes on asking while the first one is still being saved', async () => {
    await importWith([
      lost,
      refusal('conflict'),
      { ok: true, answer: { outcome: 'already_made', courses: 2 } },
    ]);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(screen.getByRole('button', { name: C.SEE_DRAFTS })).toBeTruthy();
  });

  it('stops at a refusal that asking again cannot change', async () => {
    await importWith([lost, refusal('unauthenticated')]);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(screen.getByRole('alert').textContent).toMatch(/session has ended/);
    expect(screen.getByRole('alert').textContent).toContain(C.UNSURE);
    expect(sendImport).toHaveBeenCalledTimes(2);
  });

  it.each(['conflict', 'auth_unavailable'])(
    'cannot tell either when every later answer is only "%s"',
    async (code) => {
      vi.mocked(sendImport).mockResolvedValue(refusal(code));
      await importWith([lost]);
      await act(() => vi.advanceTimersByTimeAsync(4 * 60_000));
      const said = screen.getByRole('alert').textContent;
      expect(said).toContain(C.UNSURE);
      expect(said).not.toMatch(/nothing was saved/i);
    },
  );

  it('says that nothing was saved once an answer settles it', async () => {
    await importWith([lost, refusal('conflict'), refusal('conflict', [IMPORT_CHANGED_SINCE])]);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    const said = screen.getByRole('alert').textContent;
    expect(said).toMatch(/nothing was saved/);
    expect(said).not.toContain(C.UNSURE);
  });

  it('says the same when it settles on too many categories: the file is looked for first', async () => {
    await importWith([lost, { ...refusal('company_categories_limit'), limit: 500 }]);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    const said = screen.getByRole('alert').textContent;
    expect(said).toContain('Nothing was saved. This LMS has a limit of 500 course categories.');
    expect(said).not.toContain(C.UNSURE);
  });

  it('says after three minutes that it cannot tell, and where to look', async () => {
    vi.mocked(sendImport).mockResolvedValue(lost);
    await importWith([]);
    await act(() => vi.advanceTimersByTimeAsync(4 * 60_000));
    expect(screen.getByRole('alert').textContent).toContain(C.UNSURE);
  });
});

it('says aloud what the check found', async () => {
  await checked();
  await waitFor(() =>
    expect(
      screen.getAllByRole('status').some((said) => said.textContent?.includes('2 courses')),
    ).toBe(true),
  );
});
