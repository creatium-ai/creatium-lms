import type { LessonGrade } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { correctGrade, readLessonGrade } from '../correct-actions';
import { CORRECTION_COPY as C, WHY_NOT } from '../correction-copy';
import { GradesDialog } from '../GradesDialog';
import type { PersonGrades } from '../load';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('../correct-actions', () => ({ correctGrade: vi.fn(), readLessonGrade: vi.fn() }));

const OF = { courseId: 'course', userId: 'person', lessonId: 'quiz' };
const person: PersonGrades = {
  key: 'e1',
  userId: OF.userId,
  name: 'Ada Lindqvist',
  lines: [{ id: OF.lessonId, title: 'Quiz', score: null, isMarked: false }],
  totals: [],
  grade: null,
};
const first = {
  number: 1,
  score: 85,
  reason: 'Marked again after a talk',
  correctedAt: '2026-12-14T09:00:00.000Z',
  byName: 'Mira Stone',
};
const reported = { scaled: 0.4, raw: null, verdict: null, final: true };
const plain: LessonGrade = { reported, corrections: [] };
const corrected: LessonGrade = { reported, corrections: [first] };

const press = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
async function open(grade: LessonGrade | null) {
  vi.mocked(readLessonGrade).mockResolvedValue(grade);
  renderInTheme(
    <GradesDialog courseId="course" person={person} categories={[]} enabled onClose={vi.fn()} />,
  );
  await press('Details of Quiz');
}

beforeEach(() => {
  refresh.mockReset();
  vi.mocked(readLessonGrade).mockReset();
  vi.mocked(correctGrade).mockReset().mockResolvedValue({ kind: 'saved', grade: corrected });
});
afterEach(cleanup);

describe('one score of a person', () => {
  it('is corrected with a reason, and the gradebook is read again', async () => {
    await open(plain);
    expect(screen.getByText('40%')).toBeTruthy();
    type(C.score, '85');
    type(C.reason, first.reason);
    await press(C.save);
    const sent = { score: 85, reason: first.reason, seen: 0 };
    expect(correctGrade).toHaveBeenCalledWith(OF, sent);
    expect(screen.getByText(C.saved)).toBeTruthy();
    expect(screen.getByText(/Mira Stone/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(C.score).value).toBe('');
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('asks for a score and a reason first', async () => {
    await open(plain);
    await press(C.save);
    expect(screen.getByText(C.scoreWrong)).toBeTruthy();
    expect(screen.getByText(C.reasonMissing)).toBeTruthy();
    expect(correctGrade).not.toHaveBeenCalled();
  });

  it('can go back to what the lesson reported, once it was corrected', async () => {
    await open(corrected);
    type(C.reason, 'The wrong person');
    await press(C.takeBack);
    const sent = { score: null, reason: 'The wrong person', seen: 1 };
    expect(correctGrade).toHaveBeenCalledWith(OF, sent);
    cleanup();
    await open(plain);
    expect(screen.queryByRole('button', { name: C.takeBack })).toBeNull();
  });

  it('keeps what was typed when someone else was first, and shows their correction', async () => {
    await open(plain);
    vi.mocked(correctGrade).mockResolvedValue({ kind: 'conflict' });
    vi.mocked(readLessonGrade).mockResolvedValue(corrected);
    type(C.score, '50');
    type(C.reason, 'A slip');
    await press(C.save);
    expect(screen.getByText(C.changed)).toBeTruthy();
    expect(screen.getByText(first.reason)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(C.score).value).toBe('50');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('says why it cannot be corrected, and offers nothing to an auditor', async () => {
    await open({ ...plain, notCorrectable: 'not_accepted' });
    expect(screen.getByText(WHY_NOT.not_accepted ?? '')).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.save })).toBeNull();
    cleanup();
    await open({ ...corrected, notCorrectable: 'read_only' });
    expect(screen.getByText(first.reason)).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.save })).toBeNull();
  });

  it('goes back to all the scores', async () => {
    await open(null);
    expect(screen.getByText(C.gone)).toBeTruthy();
    await press(C.back);
    expect(screen.getByRole('dialog', { name: 'Scores of Ada Lindqvist' })).toBeTruthy();
  });
});
