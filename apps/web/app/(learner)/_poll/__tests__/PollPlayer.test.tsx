import type { MyPoll, PollContent } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptProgress } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, itemAnswer, ITEMS, outline } from '../../../../test/outline';
import { aPoll, CALLS, LIST, resultsOf } from '../../../../test/poll';
import { renderInTheme } from '../../../../test/render';
import type { MyItem } from '../../../_api/my-outline';
import { launchItem, readOutline } from '../../_client/learner-api';
import { sendPoll } from '../../_client/poll';
import { ItemView } from '../../_course/ItemView';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readOutline: vi.fn(),
  launchItem: vi.fn(),
}));
vi.mock('../../_client/poll', () => ({ sendPoll: vi.fn() }));

const NOTHING: MyPoll = { optionIds: [], results: null };
const attempt = attemptProgress();
const refused = (code: string, status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;

const opens = (content: PollContent, poll: MyPoll = NOTHING) =>
  vi
    .mocked(launchItem)
    .mockResolvedValue({ ok: true, data: { ...itemAnswer({ content, attempt }), poll } as never });
const answers = (poll: MyPoll) =>
  vi.mocked(sendPoll).mockResolvedValue({
    ok: true,
    data: { attempt: { ...attempt, progress: 1, completedAt: attempt.startedAt }, poll },
  });

const show = () => {
  const source = changed(outline(), (item) =>
    item.id === ITEMS.pricing
      ? ({ ...item, kind: 'poll', completion: { rule: 'on_answer' } } as MyItem)
      : item,
  );
  const paths = { signInPath: null, signOutPath: null };
  return act(async () => {
    renderInTheme(<ItemView outline={source} itemId={ITEMS.pricing} paths={paths} />);
  });
};
const press = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const text = () => document.body.textContent ?? '';

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  resetNavigation('/');
  vi.mocked(launchItem).mockReset();
  vi.mocked(sendPoll).mockReset();
  vi.mocked(readOutline).mockReset().mockResolvedValue({ ok: true, data: outline() });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a poll', () => {
  it.each([
    [false, 'Your answer is anonymous.'],
    [true, 'with your name.'],
  ])('says before the answer who sees it, with names %s', async (withNames, said) => {
    opens(aPoll({ withNames }));
    await show();
    expect(text()).toContain(said);
    expect(screen.queryByRole('definition')).toBeNull();
  });

  it('asks for an answer, sends it, and then shows what everyone picked', async () => {
    opens(aPoll());
    answers({ optionIds: [LIST.id], results: resultsOf(1, 3) });
    await show();
    await press('Send answer');
    expect(screen.getByRole('alert').textContent).toContain('Pick an answer first.');
    expect(sendPoll).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('radio', { name: LIST.text }));
    await press('Send answer');
    expect(sendPoll).toHaveBeenCalledWith(attempt.attemptId, {
      optionIds: [LIST.id],
      withNames: false,
    });
    expect(text()).toContain('Thank you. Your answer is saved.');
    expect(text()).toContain('4 people answered.');
    expect(screen.getAllByRole('definition').map((one) => one.textContent)).toEqual(['25%', '75%']);
    expect(screen.getByText('Your answer').closest('dt')?.textContent).toContain(LIST.text);
  });

  it('says that results come once enough people answered, and shows only the own answer', async () => {
    opens(aPoll());
    answers({ optionIds: [LIST.id], results: resultsOf(0, 0) });
    await show();
    fireEvent.click(screen.getByRole('radio', { name: LIST.text }));
    await press('Send answer');
    expect(text()).toContain('Results show once enough people have answered.');
    expect(text()).not.toContain('0 people');
    expect(screen.queryByRole('definition')).toBeNull();
    expect(screen.getByText('Your answer').closest('li')?.textContent).toContain(LIST.text);
  });

  it('takes several where that is allowed, and keeps results to itself where it should', async () => {
    opens(aPoll({ many: true, showResults: 'never' }));
    answers({ optionIds: [CALLS.id, LIST.id], results: null });
    await show();
    for (const { text: name } of [LIST, CALLS]) {
      fireEvent.click(screen.getByRole('checkbox', { name }));
    }
    await press('Send answer');
    expect(vi.mocked(sendPoll).mock.calls[0]?.[1].optionIds).toEqual([CALLS.id, LIST.id]);
    expect(
      screen.getAllByRole('listitem').filter((one) => /Your answer/.test(one.textContent)),
    ).toHaveLength(2);
    expect(screen.queryByRole('definition')).toBeNull();
    expect(text()).not.toContain('Learners see here');
  });

  it('shows an earlier answer, and lets it be changed or kept', async () => {
    opens(aPoll(), { optionIds: [CALLS.id], results: resultsOf(3, 0) });
    await show();
    await press('Change answer');
    expect(screen.getByRole('radio', { name: CALLS.text })).toHaveProperty('ariaChecked', 'true');
    await press('Keep my answer');
    expect(text()).toContain('3 people answered.');
    expect(sendPoll).not.toHaveBeenCalled();
  });

  it('shows the poll as it is now when it was changed, and sends nothing by itself', async () => {
    opens(aPoll());
    await show();
    vi.mocked(sendPoll).mockResolvedValue(refused('conflict', 409));
    opens(aPoll({ withNames: true }));
    fireEvent.click(screen.getByRole('radio', { name: CALLS.text }));
    await press('Send answer');
    await waitFor(() => expect(text()).toContain('with your name.'));
    expect(screen.getByRole('alert').textContent).toContain('This poll was changed');
    expect(sendPoll).toHaveBeenCalledOnce();
  });

  it('keeps what was picked when no answer came back', async () => {
    opens(aPoll());
    await show();
    vi.mocked(sendPoll).mockResolvedValue(refused('internal', 500));
    fireEvent.click(screen.getByRole('radio', { name: LIST.text }));
    await press('Send answer');
    expect(screen.getByRole('alert').textContent).toContain('Not sent. Try again.');
    expect(screen.getByRole('radio', { name: LIST.text })).toHaveProperty('ariaChecked', 'true');
  });
});
