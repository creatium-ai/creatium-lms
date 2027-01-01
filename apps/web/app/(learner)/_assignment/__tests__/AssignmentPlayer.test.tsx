import type { HandIn, MyHandIns } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ATTEMPT_ID, attemptProgress } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, itemAnswer, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem } from '../../../_api/my-outline';
import { readHandIns, sendHandIn } from '../../_client/hand-ins';
import { launchItem, readOutline } from '../../_client/learner-api';
import { ItemView } from '../../_course/ItemView';
import { ASSIGNMENT_COPY as C, TROUBLE } from '../copy';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readOutline: vi.fn(),
  launchItem: vi.fn(),
}));
vi.mock('../../_client/hand-ins', () => ({ readHandIns: vi.fn(), sendHandIn: vi.fn() }));

const TASK = 'Plan a talk of ten minutes.';
const content = { kind: 'assignment', instructions: TASK, accepts: ['text', 'link'] } as const;
const AT = '2026-12-14T09:00:00.000Z';
const version = (over: Partial<HandIn> = {}): HandIn => ({
  id: '6e6e6e6e-0000-4000-8000-000000000001',
  number: 1,
  work: { format: 'text', text: 'My first try' },
  handedInAt: AT,
  review: null,
  ...over,
});
const revise = {
  decision: 'revise',
  comment: 'Say how it ends.',
  score: 40,
  reviewedAt: AT,
} as const;
const ok = (data: MyHandIns) => ({ ok: true, data }) as const;
const refused = (code: string, status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;
const NOTHING = ok({ items: [], canHandIn: true });
const WAITING = ok({ items: [version()], canHandIn: false });

/** The course as it is read; once the lesson was opened, with the attempt that began. */
const course = (attempt: MyItem['attempt'] = null) =>
  changed(outline(), (item) =>
    item.id === ITEMS.pricing
      ? ({ ...item, kind: 'assignment', completion: { rule: 'on_result' }, attempt } as MyItem)
      : item,
  );

const show = () => {
  const paths = { signInPath: null, signOutPath: null };
  return act(async () => {
    renderInTheme(<ItemView outline={course()} itemId={ITEMS.pricing} paths={paths} />);
  });
};
const write = (text: string) =>
  fireEvent.change(screen.getByLabelText(C.text), { target: { value: text } });
const press = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const sent = () => vi.mocked(sendHandIn).mock.calls.map(([, body]) => body);

beforeEach(() => {
  window.sessionStorage.clear();
  vi.stubGlobal('matchMedia', () => new EventTarget());
  resetNavigation('/');
  const begun = attemptProgress({ progress: 0 });
  const answer = itemAnswer({ content, attempt: begun } as never);
  vi.mocked(launchItem).mockReset().mockResolvedValue({ ok: true, data: answer });
  vi.mocked(readOutline)
    .mockReset()
    .mockResolvedValue({ ok: true, data: course(begun) });
  vi.mocked(readHandIns).mockReset().mockResolvedValue(NOTHING);
  vi.mocked(sendHandIn).mockReset().mockResolvedValue(WAITING);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('an assignment for a learner', () => {
  it('says what to do, takes the work and then waits', async () => {
    await show();
    expect(await screen.findByText(TASK)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'I have finished' })).toBeNull();
    // On a phone, Atlas fills the button of such a sheet and not the next lesson.
    expect(screen.getByRole('article').hasAttribute('data-task')).toBe(true);
    write('  I start with a story. ');
    await press(C.send);
    expect(sendHandIn).toHaveBeenCalledWith(ATTEMPT_ID, {
      id: expect.any(String),
      work: { format: 'text', text: 'I start with a story.' },
    });
    expect(screen.getByText('Waiting for review')).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.send })).toBeNull();
    // How far the course is, is read again.
    expect(readOutline).toHaveBeenCalled();
  });

  it('keeps the work, and sends the same id again, when no answer came', async () => {
    vi.mocked(sendHandIn).mockResolvedValueOnce(refused('offline', 0));
    await show();
    write('One');
    await press(C.send);
    expect(screen.getByText(TROUBLE.failed)).toBeTruthy();
    await press(C.send);
    const [first, second] = sent();
    expect(second).toEqual(first);
  });

  it('gives other work an id of its own', async () => {
    vi.mocked(sendHandIn).mockResolvedValueOnce(refused('offline', 0));
    await show();
    write('One');
    await press(C.send);
    write('Two');
    await press(C.send);
    const [first, second] = sent();
    expect(second?.id).not.toBe(first?.id);
  });

  it('asks for words, or for a full address, before it sends', async () => {
    await show();
    await press(C.send);
    expect(screen.getByText(TROUBLE.no_text)).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole('radio', { name: 'Link' })));
    fireEvent.change(screen.getByLabelText(C.link), { target: { value: 'my talk' } });
    await press(C.send);
    expect(screen.getByText(TROUBLE.no_link)).toBeTruthy();
    expect(sendHandIn).not.toHaveBeenCalled();
  });

  it('shows what the trainer said, and takes another version', async () => {
    const items = [version({ review: revise })];
    vi.mocked(readHandIns).mockResolvedValue(ok({ items, canHandIn: true }));
    await show();
    expect(await screen.findByText('Changes asked')).toBeTruthy();
    const said = screen.getByText('Say how it ends.');
    const field = screen.getByLabelText(C.text);
    expect(said.compareDocumentPosition(field)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByText('Score: 40 of 100')).toBeTruthy();
    expect(screen.getByRole('button', { name: C.sendAgain })).toBeTruthy();
  });

  it('keeps earlier versions to read', async () => {
    const newer = version({ id: '6e6e6e6e-0000-4000-8000-000000000002', number: 2 });
    const items = [newer, version({ review: revise })];
    vi.mocked(readHandIns).mockResolvedValue(ok({ items, canHandIn: false }));
    await show();
    expect(await screen.findByText(C.earlier)).toBeTruthy();
    expect(screen.getAllByText('My first try')).toHaveLength(2);
  });

  it('says what is from before a renewal, and begins afresh', async () => {
    const items = [version({ review: { ...revise, decision: 'accept' }, earlierRound: true })];
    vi.mocked(readHandIns).mockResolvedValue(ok({ items, canHandIn: true }));
    await show();
    expect(await screen.findByText(C.earlierRound)).toBeTruthy();
    expect(screen.getByRole('button', { name: C.send })).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.sendAgain })).toBeNull();
  });

  it('shows what is there now when another window was first', async () => {
    vi.mocked(sendHandIn).mockResolvedValue(refused('conflict', 409));
    await show();
    write('Late');
    vi.mocked(readHandIns).mockResolvedValue(WAITING);
    await press(C.send);
    expect(screen.getByText(TROUBLE.changed)).toBeTruthy();
    expect(screen.getByText('Waiting for review')).toBeTruthy();
  });

  it('asks for a link once its author wants one, and no longer for text', async () => {
    vi.mocked(sendHandIn).mockResolvedValue(refused('conflict', 409));
    await show();
    write('Late');
    const now = itemAnswer({
      content: { ...content, accepts: ['link'] },
      attempt: attemptProgress({ progress: 0 }),
    } as never);
    vi.mocked(launchItem).mockResolvedValue({ ok: true, data: now });
    await press(C.send);
    expect(screen.getByText(TROUBLE.changed)).toBeTruthy();
    expect(screen.getByLabelText(C.link)).toBeTruthy();
    expect(screen.queryByLabelText(C.text)).toBeNull();
  });

  it('hands in pasted text without the marks nobody sees', async () => {
    await show();
    write('One\u0007\nTwo\u0000');
    await press(C.send);
    expect(sent()[0]?.work).toEqual({ format: 'text', text: 'One\nTwo' });
  });

  it('hands in the same link once more after its answer got lost and changes were asked', async () => {
    const link = { format: 'link', url: 'https://example.org/talk' } as const;
    const sendBack = ok({ items: [version({ work: link, review: revise })], canHandIn: true });
    vi.mocked(sendHandIn)
      .mockResolvedValueOnce(refused('offline', 0))
      .mockResolvedValueOnce(sendBack);
    await show();
    await act(async () => void fireEvent.click(screen.getByRole('radio', { name: 'Link' })));
    const type = () =>
      fireEvent.change(screen.getByLabelText(C.link), { target: { value: link.url } });
    type();
    await press(C.send);
    await press(C.send);
    type();
    await press(C.sendAgain);
    const [lost, again, newer] = sent();
    expect(again?.id).toBe(lost?.id);
    expect(newer?.id).not.toBe(lost?.id);
  });

  it('opens the link of a learner apart from this page', async () => {
    const work = { format: 'link', url: 'https://example.org/talk' } as const;
    vi.mocked(readHandIns).mockResolvedValue(ok({ items: [version({ work })], canHandIn: false }));
    await show();
    const link = await screen.findByRole('link', { name: work.url });
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('moves the focus to what became of the work, and says that it is handed in', async () => {
    await show();
    expect(document.activeElement?.textContent).not.toContain('Waiting for review');
    write('One');
    await press(C.send);
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: /^Waiting for review/ }),
    );
    expect(screen.getByText(C.handedIn).getAttribute('role')).toBe('status');
  });

  it('can be read again when its work did not load', async () => {
    vi.mocked(readHandIns).mockResolvedValueOnce(refused('offline', 0));
    await show();
    expect(await screen.findByText(TROUBLE.unread)).toBeTruthy();
    await press('Try again');
    expect(screen.getByRole('button', { name: C.send })).toBeTruthy();
  });
});
