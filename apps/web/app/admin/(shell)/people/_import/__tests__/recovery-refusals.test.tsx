import type { ImportCheckResponse } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import * as C from '../../_copy/import';
import { ImportScreen } from '../ImportScreen';
import { leftOutRows, saveCsv } from '../csv-file';
import { refusal, sendCheck, sendImport } from '../send';

vi.mock('../csv-file', async (original) => ({
  ...(await original<object>()),
  saveCsv: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/admin/people/import',
}));
vi.mock('../send', async (original) => ({
  ...(await original<object>()),
  sendCheck: vi.fn(),
  sendImport: vi.fn(),
}));

const check = (added: number, existing: number, ...refused: number[]): ImportCheckResponse => ({
  counts: { new: added, existing, changed: 0, refused: refused.length },
  encoding: 'utf-8',
  ignoredColumns: [],
  rowsLeftOut: added + existing,
  rows: refused.map((line) => ({
    line,
    email: `row${line}@example.test`,
    team: `Team ${line}`,
    role: '',
    displayName: '',
    outcome: 'refused',
    reason: 'unknown_team',
  })),
});

async function recover(first: ImportCheckResponse, later: ImportCheckResponse) {
  vi.useFakeTimers();
  vi.mocked(sendCheck)
    .mockResolvedValueOnce({ ok: true, answer: first })
    .mockResolvedValue({ ok: true, answer: later });
  vi.mocked(sendImport).mockResolvedValue(refusal('unreachable'));
  const { container } = renderInTheme(<ImportScreen />);
  const lines = Array.from(
    { length: first.rowsLeftOut + first.rows.length },
    (_, i) => `row${i + 2}@example.test,Team ${i + 2}`,
  );
  const bytes = new TextEncoder().encode(['email,team', ...lines].join('\n'));
  const file = new File([bytes], 'team.csv', { type: 'text/csv' });
  file.arrayBuffer = () => Promise.resolve(bytes.buffer);
  const picker = container.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(picker, { target: { files: [file] } });
  await act(() => vi.advanceTimersByTimeAsync(0));
  fireEvent.click(screen.getByRole('button', { name: C.importLabel(first.counts) }));
  await act(() => vi.advanceTimersByTimeAsync(5000));
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.useRealTimers();
});

it.each([
  ['the only new person is now refused', check(1, 0), check(0, 0, 2)],
  ['a different line is refused', check(1, 0, 3), check(0, 1, 2)],
  ['a late refusal changes in a large file', check(1, 600, 603), check(0, 601, 602)],
] as const)('does not claim a lost import succeeded when %s', async (_, first, later) => {
  await recover(first, later);
  expect(document.activeElement?.textContent).toBe(C.UNSURE_TITLE);
  expect(screen.getByText(C.DIFFERENT_ROWS)).toBeTruthy();
  expect(screen.queryByText(C.HERE_ABOUT)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: C.CHECK_AGAIN }));
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.getByText('team.csv')).toBeTruthy();
  expect(sendCheck).toHaveBeenCalledTimes(3);
  expect(sendImport).toHaveBeenCalledTimes(1);
});

it('confirms the accepted person if only the same line remains refused', async () => {
  await recover(check(1, 0, 3), check(0, 1, 3));
  expect(document.activeElement?.textContent).toBe('1 person is here now');
  expect(screen.getByText(C.HERE_ABOUT)).toBeTruthy();
  expect(sendImport).toHaveBeenCalledTimes(1);
});

it('downloads the latest advice when the same line is refused for another reason', async () => {
  const later = check(0, 1, 3);
  later.rows = later.rows.map((row) => ({ ...row, reason: 'ambiguous_team' }));
  await recover(check(1, 0, 3), later);
  expect(screen.getByText('1 person is here now')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: C.getLeftOut(1) }));
  expect(saveCsv).toHaveBeenCalledWith(C.LEFT_OUT_FILE, leftOutRows(later));
  expect(sendImport).toHaveBeenCalledTimes(1);
});
