import type { EnrolmentListCheckResponse, EnrolmentListRow } from '@open-lms/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { refusal } from '../../../people/_import/send';
import * as C from '../../_copy/enrolment-list';
import { ListScreen } from '../ListScreen';
import { sendCheck, sendList } from '../send';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/courses/assign/list',
}));
vi.mock('../send', () => ({ sendCheck: vi.fn(), sendList: vi.fn() }));

const SEEN = 'a'.repeat(128);
const NO_COUNTS = {
  ...{ new: 0, returns: 0, also: 0, existing: 0, refused: 0 },
  ...{ removes: 0, stays: 0, held: 0, gone: 0 },
};
const row = (line: number, changes: Partial<EnrolmentListRow>): EnrolmentListRow => ({
  line,
  typed: { email: 'ana@example.com', course: 'Fire safety', change: 'remove' },
  person: { email: 'ana@example.com', displayName: 'Ana Lima' },
  courseTitle: 'Fire safety',
  outcome: 'removes',
  notes: [],
  ...changes,
});
function checkOf(
  rows: EnrolmentListRow[],
  changes: Partial<EnrolmentListCheckResponse> = {},
): EnrolmentListCheckResponse {
  const counts = { ...NO_COUNTS };
  rows.forEach(({ outcome }) => (counts[outcome] += 1));
  return {
    ...{ format: 'csv', encoding: 'utf-8', ignoredColumns: [], counts, courseEmails: false },
    ...{ rows, rowsLeftOut: 0, ...changes },
  };
}

function choose(): void {
  const file = new File(['x'], 'list.csv', { type: 'text/csv' });
  // jsdom's File cannot give its bytes.
  file.arrayBuffer = () => Promise.resolve(new TextEncoder().encode('x').buffer);
  fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
    target: { files: [file] },
  });
}
async function checked(check: EnrolmentListCheckResponse): Promise<void> {
  vi.mocked(sendCheck).mockResolvedValue({ ok: true, answer: check });
  renderInTheme(<ListScreen />);
  choose();
  await screen.findByRole('heading', { name: 'Check list.csv' });
}
const main = (): string => document.body.textContent ?? '';

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('the list of another system', () => {
  it('warns of what is taken away, then saves what was shown', async () => {
    await checked(checkOf([row(2, {})], { seen: SEEN }));
    expect(main()).toContain(C.takesWarning(1));
    const answer = { given: 0, taken: 1, unchanged: 0, stays: 0, leftOut: 0 };
    vi.mocked(sendList).mockResolvedValue({ ok: true, answer });
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    await screen.findByRole('heading', { name: '1 change saved' });
    expect(vi.mocked(sendList).mock.calls[0]?.[1]).toBe(SEEN);
    expect(main()).toContain('1 taken away.');
  });

  it('says why a course given by hand stays, and offers nothing to save', async () => {
    await checked(checkOf([row(2, { outcome: 'stays' })]));
    expect(main()).toContain(C.STAYS_ABOUT);
    expect(main()).toContain(C.NOTHING_NEW);
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
  });

  it('counts the entries of an XML file, which has no lines to look for', async () => {
    const twice = row(3, { outcome: 'refused', reason: 'duplicate', otherLine: 1 });
    await checked(checkOf([twice], { format: 'xml' }));
    expect(main()).toContain('Entry 3');
    expect(main()).toContain('on entry 1 too');
  });

  it.each([
    ['file.xml', 'Its XML cannot be read.'],
    ['file.columns', 'email, course and change'],
  ])('says what is wrong with a file that is refused (%s)', async (problem, words) => {
    vi.mocked(sendCheck).mockResolvedValue(refusal('validation_failed', [problem]));
    renderInTheme(<ListScreen />);
    choose();
    expect((await screen.findByRole('alert')).textContent).toContain(words);
  });
});
