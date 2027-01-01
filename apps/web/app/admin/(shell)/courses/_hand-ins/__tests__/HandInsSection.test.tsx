import type { HandInForReview, HandInRow } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { answerHandIn, changePeers, readHandIn, readHandIns } from '../actions';
import { HAND_IN_COPY as C } from '../copy';
import { HandInsSection } from '../HandInsSection';
import type { HandInsView } from '../load';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('../actions', () => ({
  answerHandIn: vi.fn(),
  changePeers: vi.fn(),
  readHandIn: vi.fn(),
  readHandIns: vi.fn(),
}));

const id = (last: number): string => `6e6e6e6e-0000-4000-8000-${String(last).padStart(12, '0')}`;
const COURSE = id(1);
const AT = '2026-12-14T09:00:00.000Z';
const learner = { id: id(2), name: 'Ada Lindqvist', email: null };
const row: HandInRow = {
  id: id(3),
  number: 2,
  state: 'waiting',
  handedInAt: AT,
  learner,
  lesson: { id: id(4), title: 'Plan a talk' },
};
const work: HandInForReview = {
  learner,
  lesson: { ...row.lesson, instructions: 'Ten minutes long.' },
  versions: [
    {
      id: row.id,
      number: 2,
      work: { format: 'link', url: 'https://example.org/talk' },
      handedInAt: AT,
      review: null,
      files: [{ id: id(6), name: 'Talk.pdf', type: 'application/pdf', size: 2048 }],
    },
    {
      id: id(5),
      number: 1,
      work: { format: 'text', text: '<b>First try</b>' },
      handedInAt: AT,
      review: { decision: 'revise', comment: 'Say how it ends.', score: 40, reviewedAt: AT },
    },
  ],
  canReview: true,
};
const page = (items: HandInRow[]) => ({ items, nextCursor: null, assignments: 1 });

const show = (view: HandInsView = page([row])) =>
  act(async () => renderInTheme(<HandInsSection courseId={COURSE} view={view} />));
const press = (name: string | RegExp) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const open = () => press(/^Ada Lindqvist/);
const dialog = () => screen.getByRole('dialog');

beforeEach(() => {
  refresh.mockReset();
  vi.mocked(readHandIn).mockReset().mockResolvedValue(work);
  vi.mocked(readHandIns).mockReset().mockResolvedValue(page([]));
  vi.mocked(answerHandIn).mockReset().mockResolvedValue({ kind: 'saved' });
});
afterEach(cleanup);

describe('the hand-ins of a course', () => {
  it('shows every version, and what a learner wrote only as text', async () => {
    await show();
    await open();
    expect(within(dialog()).getByText('Ten minutes long.')).toBeTruthy();
    expect(within(dialog()).getByText('<b>First try</b>')).toBeTruthy();
    expect(within(dialog()).getByText('Say how it ends.')).toBeTruthy();
    const link = within(dialog()).getByRole('link', { name: 'https://example.org/talk' });
    expect(link.getAttribute('rel')).toContain('noopener');
    const file = within(dialog()).getByRole('link', { name: 'Talk.pdf' });
    expect(file.getAttribute('href')).toContain(
      `/admin-api/courses/${COURSE}/hand-ins/${row.id}/files/${id(6)}`,
    );
  });

  it('accepts with a score, closes, and reads the list again', async () => {
    await show();
    await open();
    fireEvent.change(screen.getByLabelText(C.score), { target: { value: '90' } });
    await press(C.accept);
    expect(answerHandIn).toHaveBeenCalledWith(
      { courseId: COURSE, handInId: row.id },
      { decision: 'accept', comment: null, score: 90 },
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('The work of Ada Lindqvist is accepted.')).toBeTruthy();
    expect(screen.getByText(C.noneWaiting)).toBeTruthy();
    expect(refresh).toHaveBeenCalledOnce();
    expect(document.activeElement?.textContent).toBe('The work of Ada Lindqvist is accepted.');
  });

  it('asks before an answer that is typed is thrown away', async () => {
    const escape = () => act(async () => void fireEvent.keyDown(document.body, { key: 'Escape' }));
    await show();
    await open();
    const type = (value: string) =>
      fireEvent.change(screen.getByLabelText(C.comment), { target: { value } });
    type('Say how it ends.');
    await escape();
    expect(screen.getByText(C.leaveTitle)).toBeTruthy();
    await press(C.stay);
    expect(screen.getByLabelText<HTMLTextAreaElement>(C.comment).value).toBe('Say how it ends.');
    await escape();
    await press(C.leave);
    expect(screen.queryByText('Ten minutes long.')).toBeNull();
    expect(answerHandIn).not.toHaveBeenCalled();
  });

  it('closes without a question when nothing is typed', async () => {
    await show();
    await open();
    await act(async () => void fireEvent.keyDown(document.body, { key: 'Escape' }));
    expect(screen.queryByText(C.leaveTitle)).toBeNull();
    expect(screen.queryByText('Ten minutes long.')).toBeNull();
  });

  it('asks for a comment before it asks for changes', async () => {
    await show();
    await open();
    await press(C.revise);
    expect(screen.getByText(C.commentMissing)).toBeTruthy();
    expect(answerHandIn).not.toHaveBeenCalled();
  });

  it('says that someone else changed it, and shows what it is now', async () => {
    await show();
    await open();
    vi.mocked(answerHandIn).mockResolvedValue({ kind: 'conflict' } as never);
    vi.mocked(readHandIn).mockResolvedValue({ ...work, canReview: false });
    fireEvent.change(screen.getByLabelText(C.comment), { target: { value: 'Well done' } });
    await press(C.accept);
    expect(screen.getByText(C.changed)).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.accept })).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('answers the version on screen when a newer one came, and reads the list again', async () => {
    await show();
    await open();
    vi.mocked(answerHandIn).mockResolvedValueOnce({ kind: 'conflict' });
    const [second] = work.versions;
    const third = { ...(second as (typeof work.versions)[number]), id: id(6), number: 3 };
    vi.mocked(readHandIn).mockResolvedValue({ ...work, versions: [third, ...work.versions] });
    await press(C.accept);
    await press(C.accept);
    expect(vi.mocked(answerHandIn).mock.calls.map(([asked]) => asked.handInId)).toEqual([
      row.id,
      third.id,
    ]);
  });

  it('reads the list again when what it said of the work is no longer so', async () => {
    vi.mocked(readHandIn).mockResolvedValue({
      ...work,
      versions: work.versions.slice(1),
      canReview: false,
    });
    await show();
    await open();
    await act(async () => void fireEvent.click(within(dialog()).getByText(C.close)));
    expect(readHandIns).toHaveBeenCalledWith(COURSE, { show: 'waiting' });
  });

  it('leaves the list alone when nothing changed', async () => {
    vi.mocked(readHandIn).mockResolvedValue({ ...work, canReview: false });
    await show();
    await open();
    await act(async () => void fireEvent.click(within(dialog()).getByText(C.close)));
    expect(readHandIns).not.toHaveBeenCalled();
  });

  it('says that a draft takes no answer', async () => {
    vi.mocked(answerHandIn).mockResolvedValue({ kind: 'not_published' });
    await show();
    await open();
    await press(C.accept);
    expect(screen.getByText(C.unpublished)).toBeTruthy();
  });

  it('can only be read by someone who may not review', async () => {
    vi.mocked(readHandIn).mockResolvedValue({ ...work, canReview: false });
    await show();
    await open();
    expect(screen.queryByRole('button', { name: C.accept })).toBeNull();
    expect(screen.queryByLabelText(C.comment)).toBeNull();
  });

  it('says of work from before a renewal that it is, and still takes an answer', async () => {
    vi.mocked(readHandIn).mockResolvedValue({ ...work, earlierRound: true });
    await show(page([{ ...row, earlierRound: true }]));
    expect(screen.getByText(new RegExp(C.earlierRound))).toBeTruthy();
    await open();
    expect(within(dialog()).getByText(C.earlierRoundSaid)).toBeTruthy();
    expect(within(dialog()).getByRole('button', { name: C.accept })).toBeTruthy();
  });

  it('shows what was reviewed when asked', async () => {
    vi.mocked(readHandIns).mockResolvedValue(page([{ ...row, state: 'accepted' }]));
    await show(page([]));
    expect(screen.getByText(C.noneWaiting)).toBeTruthy();
    await press(C.reviewed);
    expect(readHandIns).toHaveBeenCalledWith(COURSE, { show: 'reviewed' });
    expect(screen.getByText('Accepted')).toBeTruthy();
  });

  it('says when the list could not be read, and reads it again', async () => {
    vi.mocked(readHandIns).mockResolvedValue(page([row]));
    await show(null);
    expect(screen.getByText(C.unread)).toBeTruthy();
    await press(C.retry);
    expect(screen.queryByText(C.unread)).toBeNull();
    expect(screen.getByText('Ada Lindqvist')).toBeTruthy();
  });
});

describe('work that other learners review', () => {
  const review = {
    id: id(8),
    reviewer: { id: id(9), name: 'Ben Okoro', email: null },
    sentAt: AT,
    takenAway: false,
    answers: [
      { question: 'What is good?', words: 'The start.' },
      { question: 'How clear is it?', points: 4 },
    ],
  };
  const peer = { asked: 2, reviews: [review], canTakeAway: true, canGive: true };
  const reviewed = { ...work, versions: work.versions.slice(0, 1), peer };
  const openPeers = async () => {
    vi.mocked(readHandIn).mockResolvedValue(reviewed);
    await show(page([{ ...row, number: 1, peer: { got: 1, asked: 2 } }]));
    await open();
  };

  it('says how far it is, who reviewed it, and what they said', async () => {
    await openPeers();
    expect(screen.getByText(/1 of 2 reviews/)).toBeTruthy();
    expect(within(dialog()).getByText('Ben Okoro')).toBeTruthy();
    expect(within(dialog()).getByText('The start.')).toBeTruthy();
    expect(within(dialog()).getByText('4 of 5')).toBeTruthy();
    expect(screen.getByRole('button', { name: C.accept })).toBeTruthy();
  });

  it('takes one away, and then it says so', async () => {
    await openPeers();
    const taken = { ...reviewed, peer: { ...peer, reviews: [{ ...review, takenAway: true }] } };
    vi.mocked(changePeers).mockResolvedValue({ kind: 'changed', work: taken });
    await press(`${C.takeAway}: Ben Okoro`);
    const asked = { courseId: COURSE, handInId: row.id, reviewId: review.id };
    expect(changePeers).toHaveBeenCalledWith(asked);
    expect(within(dialog()).getByText(C.takenAway)).toBeTruthy();
  });

  it('says when nobody else can review it', async () => {
    await openPeers();
    vi.mocked(changePeers).mockResolvedValue({ kind: 'nobody' });
    await press(C.give);
    expect(changePeers).toHaveBeenLastCalledWith({ courseId: COURSE, handInId: row.id });
    expect(within(dialog()).getByText(C.nobody)).toBeTruthy();
  });
});
