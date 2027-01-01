import type { MyHandIns, MyPeerReviews } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { sendPeerReview, takePeerWork } from '../../_client/hand-ins';
import { ANSWER_MISSING, PEER_COPY as C, PEER_TROUBLE } from '../peer-copy';
import { PeerPart } from '../PeerPart';
import { usePeerReview } from '../use-peer-review';

vi.mock('../../_client/hand-ins', () => ({ takePeerWork: vi.fn(), sendPeerReview: vi.fn() }));

const questions = [
  { text: 'What is good?', answer: 'words' as const },
  { text: 'How clear is it?', answer: 'points' as const },
];
const base = { asked: 2, given: 0, got: 0, canGiveMore: false, toReview: null };
const given = { id: 'r1', work: { format: 'text' as const, text: 'I start with a question.' } };
const answer: MyHandIns = { items: [], canHandIn: false };
const refused = (code: string, status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;

const show = vi.fn((answered: { ok: boolean }) => answered.ok);
const read = vi.fn(async () => undefined);
const readTask = vi.fn();
const live = { refresh: vi.fn(async () => undefined), fail: vi.fn() };

function Part({ peer }: { peer: MyPeerReviews }): JSX.Element {
  const about = { attemptId: 'a1', live: live as never, work: { show, read } as never };
  const review = usePeerReview({
    ...{ ...about, questions, readTask },
    reviewId: peer.toReview?.id,
  });
  return <PeerPart peer={peer} questions={questions} review={review} />;
}
const open = (peer: Partial<MyPeerReviews> & Pick<MyPeerReviews, 'next'>) =>
  renderInTheme(<Part peer={{ ...base, ...peer }} />);
const press = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(takePeerWork).mockResolvedValue({ ok: true, data: answer });
  vi.mocked(sendPeerReview).mockResolvedValue({ ok: true, data: answer });
});
afterEach(cleanup);

describe('what a learner does next with reviews', () => {
  it('is to take a work, which is asked for once', async () => {
    open({ next: 'take', given: 1 });
    expect(screen.getByRole('status').textContent).toContain('1 of 2 done');
    await press(C.take);
    expect(takePeerWork).toHaveBeenCalledExactlyOnceWith('a1');
    expect(show).toHaveBeenCalledOnce();
  });

  it.each([
    ['no_work', /Come back when more people have handed in/],
    ['reviews', /Your work has 0 of 2 reviews/],
  ] as const)('is said in one line while they wait: %s', (next, line) => {
    open({ next });
    expect(screen.getByRole('status').textContent).toMatch(line);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('can be one more review, where the work of somebody lacks one', () => {
    open({ next: 'done', given: 2, canGiveMore: true });
    expect(screen.getByRole('button', { name: C.takeMore })).toBeTruthy();
  });
});

describe('a review of the work of somebody else', () => {
  it('asks for every answer, and sends them in the order of the questions', async () => {
    open({ next: 'review', toReview: given });
    expect(screen.getByText('I start with a question.')).toBeTruthy();
    expect(screen.getByText('Review 1 of 2')).toBeTruthy();
    await press(C.send);
    expect(screen.getByText(ANSWER_MISSING.words)).toBeTruthy();
    expect(screen.getByText(ANSWER_MISSING.points)).toBeTruthy();
    expect(sendPeerReview).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('What is good?'), { target: { value: ' The start. ' } });
    fireEvent.click(screen.getByRole('radio', { name: '4' }));
    await press(C.send);
    const answers = [{ words: 'The start.' }, { points: 4 }];
    expect(sendPeerReview).toHaveBeenCalledWith('a1', 'r1', { answers });
    expect(live.refresh).toHaveBeenCalledOnce();
  });

  it('opens the next work with nothing typed, also when the last one was taken away', () => {
    const peer = { ...base, next: 'review' as const, toReview: given };
    const { rerender } = renderInTheme(<Part peer={peer} />);
    const words = () => screen.getByLabelText('What is good?') as HTMLTextAreaElement;
    fireEvent.change(words(), { target: { value: 'The start.' } });
    rerender(<Part peer={{ ...peer, toReview: { ...given } }} />);
    expect(words().value).toBe('The start.');
    rerender(<Part peer={{ ...peer, toReview: { ...given, id: 'r2' } }} />);
    expect(words().value).toBe('');
  });

  it('keeps what was typed when it was not sent, and reads again after a change', async () => {
    open({ next: 'review', toReview: given });
    const words = screen.getByLabelText('What is good?') as HTMLTextAreaElement;
    fireEvent.change(words, { target: { value: 'The start.' } });
    fireEvent.click(screen.getByRole('radio', { name: '4' }));
    vi.mocked(sendPeerReview).mockResolvedValue(refused('internal_error', 500));
    await press(C.send);
    expect(screen.getByText(PEER_TROUBLE.failed)).toBeTruthy();
    expect(words.value).toBe('The start.');

    vi.mocked(sendPeerReview).mockResolvedValue(refused('conflict', 409));
    await press(C.send);
    expect(screen.getByText(PEER_TROUBLE.changed)).toBeTruthy();
    expect([readTask, read].map((one) => one.mock.calls.length)).toEqual([1, 1]);
  });
});
