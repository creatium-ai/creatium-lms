import type { CourseGrading } from '@open-lms/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { callAdminApi } from '../../../../../_api/admin-call';
import { loadGradesCard } from '../load';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/admin-call', () => ({ callAdminApi: vi.fn() }));

const [quiz, exam] = [
  '7a7a7a7a-0000-4000-8000-000000000001',
  '7a7a7a7a-0000-4000-8000-000000000002',
];
const grading = (changes: Partial<CourseGrading> = {}): CourseGrading => ({
  enabled: true,
  lessons: [
    { id: quiz, title: 'Quiz', weight: 1 },
    { id: exam, title: 'Exam', weight: 1 },
  ],
  hasScores: false,
  ...changes,
});
const api = vi.mocked(callAdminApi);
const path = `/courses/${COURSE_ID}/grade-settings`;
const toggle = () => screen.getByRole<HTMLButtonElement>('switch', { name: 'Give a course grade' });
const save = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Save changes' });
const field = (title: string) =>
  screen.getByRole<HTMLInputElement>('textbox', { name: `Weight of ${title}` });
const type = (title: string, value: string) =>
  fireEvent.change(field(title), { target: { value } });

async function show(data: CourseGrading = grading()) {
  api.mockResolvedValueOnce({ ok: true, data });
  renderInTheme(await loadGradesCard(COURSE_ID));
}

beforeEach(() => {
  api.mockReset();
});
afterEach(cleanup);

describe('the grade settings of a course', () => {
  it('start off, all lessons equal, and send what the author saw', async () => {
    await show(grading({ enabled: false }));
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(toggle());
    expect(screen.getAllByText('Counts 50%')).toHaveLength(2);
    type('Exam', '3');
    expect(screen.getByText('Counts 75%')).toBeTruthy();
    api.mockResolvedValueOnce({ ok: true, data: grading() });
    fireEvent.click(save());
    await screen.findByText('Grade settings saved.');
    const weights = [
      { itemId: quiz, weight: 1 },
      { itemId: exam, weight: 3 },
    ];
    expect(api).toHaveBeenLastCalledWith(
      expect.objectContaining({
        path,
        method: 'PUT',
        body: { settings: { enabled: true, weights }, was: { enabled: false } },
      }),
    );
  });

  it('say that grades change only where people have scores', async () => {
    await show(grading({ hasScores: true }));
    expect(screen.queryByText(/People already have scores/)).toBeNull();
    type('Quiz', '0');
    expect(screen.getByText('Does not count')).toBeTruthy();
    expect(screen.getByText(/People already have scores/)).toBeTruthy();
  });

  it.each(['', '101', '1.5', '-1', 'x'])('cannot be saved with a weight of "%s"', async (typed) => {
    await show();
    type('Quiz', typed);
    expect(screen.getByRole('alert').textContent).toBe('Use a whole number from 0 to 100.');
    expect(save().disabled).toBe(true);
  });

  it('cannot be saved while nothing counts', async () => {
    await show();
    type('Quiz', '0');
    type('Exam', '0');
    expect(screen.getByText('Give at least one lesson a weight above 0.')).toBeTruthy();
    expect(save().disabled).toBe(true);
  });

  it('keep what was typed when someone else changed them', async () => {
    await show();
    type('Quiz', '4');
    api.mockResolvedValueOnce({ ok: false, kind: 'conflict' } as never);
    fireEvent.click(save());
    expect((await screen.findByRole('alert')).textContent).toContain('Someone else changed');
    expect(field('Quiz').value).toBe('4');
  });

  it('take in lessons that were added or removed meanwhile, and keep what was typed', async () => {
    api.mockResolvedValueOnce({ ok: true, data: grading() });
    const page = renderInTheme(await loadGradesCard(COURSE_ID));
    type('Quiz', '4');
    const lab = '7a7a7a7a-0000-4000-8000-000000000003';
    const lessons = [
      { id: quiz, title: 'Quiz', weight: 1 },
      { id: lab, title: 'Lab', weight: 1 },
    ];
    api.mockResolvedValueOnce({ ok: true, data: grading({ lessons }) });
    page.rerender(await loadGradesCard(COURSE_ID));
    expect(screen.queryByRole('textbox', { name: 'Weight of Exam' })).toBeNull();
    expect([field('Quiz').value, field('Lab').value]).toEqual(['4', '1']);
    api.mockResolvedValueOnce({ ok: true, data: grading({ lessons }) });
    fireEvent.click(save());
    await screen.findByText('Grade settings saved.');
    const was = lessons.map(({ id, weight }) => ({ itemId: id, weight }));
    expect(api).toHaveBeenLastCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({ was: { enabled: true, weights: was } }),
      }),
    );
  });

  it('say so when nothing counts any more', async () => {
    await show(grading({ lessons: [{ id: quiz, title: 'Quiz', weight: 0 }] }));
    expect(screen.getByText('Give at least one lesson a weight above 0.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });

  it('cannot be turned on in a course without a scored lesson', async () => {
    await show(grading({ enabled: false, lessons: [] }));
    expect(toggle().disabled).toBe(true);
    expect(screen.getByText(/No lesson here brings a score yet/)).toBeTruthy();
  });

  it('ask no weight for a course that is one thing of its own', async () => {
    await show(grading({ lessons: [{ id: COURSE_ID, title: 'Whole', weight: 1 }] }));
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
