import type { GradeFileCheckResponse, GradeFileRow } from '@open-lms/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { saveCsv } from '../../../people/_import/csv-file';
import { refusal } from '../../../people/_import/send';
import * as C from '../copy';
import { GradeFileScreen } from '../GradeFileScreen';
import { leftOutRows } from '../left-out';
import { sendCheck, sendGrades } from '../send';

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/analytics/course/gradebook/import',
}));
vi.mock('../send', () => ({ sendCheck: vi.fn(), sendGrades: vi.fn() }));
vi.mock('../../../people/_import/csv-file', async (original) => ({
  ...(await original<object>()),
  saveCsv: vi.fn(),
}));

const SEEN = 'a'.repeat(128);
const good: GradeFileRow = {
  line: 2,
  typed: { email: 'ana@example.com', lesson: 'Quiz', score: '85', reason: 'Taken on paper' },
  person: { email: 'ana@example.com', displayName: 'Ana Lima' },
  lessonTitle: 'Quiz',
  now: 0.4,
  score: 85,
  outcome: 'new',
};
const bad: GradeFileRow = {
  ...good,
  ...{ line: 3, person: null, now: null, score: null, outcome: 'refused' },
  reason: 'unknown_person',
};
const checkOf = (rows: GradeFileRow[]): GradeFileCheckResponse => {
  const howMany = (outcome: GradeFileRow['outcome']) =>
    rows.filter((row) => row.outcome === outcome).length;
  const counts = {
    new: howMany('new'),
    existing: howMany('existing'),
    refused: howMany('refused'),
  };
  const key = counts.new > 0 ? { seen: SEEN } : {};
  return { encoding: 'utf-8', ignoredColumns: [], counts, rows, ...key };
};

function choose(): void {
  const text = 'email,lesson,score,reason';
  const file = new File([text], 'scores.csv', { type: 'text/csv' });
  // jsdom's File cannot give its bytes.
  file.arrayBuffer = () => Promise.resolve(new TextEncoder().encode(text).buffer);
  fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
    target: { files: [file] },
  });
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const heading = (name: string) => screen.findByRole('heading', { name });
async function checked(check: GradeFileCheckResponse): Promise<void> {
  vi.mocked(sendCheck).mockReturnValue(async () => ({ ok: true, answer: check }));
  renderInTheme(<GradeFileScreen courseId="course" />);
  choose();
  await heading('Check scores.csv');
}

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('a file of scores', () => {
  it('shows what becomes of each line, and is then saved as it was shown', async () => {
    const check = checkOf([good, bad]);
    await checked(check);
    expect(screen.getByText('85%, now 40%')).toBeTruthy();
    expect(screen.getByText(C.REASONS.unknown_person)).toBeTruthy();
    expect(sendGrades).not.toHaveBeenCalled();
    const answer = { corrected: 1, existing: 0, leftOut: 1 };
    vi.mocked(sendGrades).mockResolvedValue({ ok: true, answer });
    press('Save 1 score, leave out 1 line');
    expect(await heading('1 score saved')).toBeTruthy();
    expect(vi.mocked(sendGrades).mock.calls[0]).toEqual(['course', expect.any(Blob), SEEN]);
    press(C.getLeftOut(1));
    expect(saveCsv).toHaveBeenCalledWith(C.LEFT_OUT_FILE, leftOutRows(check));
    press(C.SEE_GRADEBOOK);
    expect(router.push).toHaveBeenCalledWith('/admin/analytics/course/gradebook');
  });

  it('cannot be saved when nothing in it is new', async () => {
    await checked(checkOf([{ ...good, outcome: 'existing' }]));
    expect(screen.getByText(C.NOTHING_NEW)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
  });

  it('says what its first line needs when that is missing', async () => {
    vi.mocked(sendCheck).mockReturnValue(async () =>
      refusal('validation_failed', ['file.columns']),
    );
    renderInTheme(<GradeFileScreen courseId="course" />);
    choose();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'has to name email, lesson, score and reason',
    );
  });

  it('gives back the lines that were left out with what is wrong, ready to be fixed', () => {
    expect(leftOutRows(checkOf([good, bad]))).toEqual([
      ['line', 'problem', 'email', 'lesson', 'score', 'reason'],
      ['3', C.REASONS.unknown_person, 'ana@example.com', 'Quiz', '85', 'Taken on paper'],
    ]);
  });
});
