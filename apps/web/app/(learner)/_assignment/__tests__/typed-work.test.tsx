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
import { ASSIGNMENT_COPY as C } from '../copy';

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

const OTHER_ATTEMPT = '7f7f7f7f-0000-4000-8000-000000000009';
const ANSWER = 'I start with a story.';
const content = { kind: 'assignment', instructions: 'Plan a talk.', accepts: ['text'] } as const;
const waits: HandIn = {
  id: '6e6e6e6e-0000-4000-8000-000000000001',
  number: 1,
  work: { format: 'text', text: ANSWER },
  handedInAt: '2026-12-14T09:00:00.000Z',
  review: null,
};
const ok = (data: MyHandIns) => ({ ok: true, data }) as const;
const refused = (code: string, status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;

const course = (attempt: MyItem['attempt'] = null) =>
  changed(outline(), (item) =>
    item.id === ITEMS.pricing
      ? ({ ...item, kind: 'assignment', completion: { rule: 'on_result' }, attempt } as MyItem)
      : item,
  );

/** The lesson on a page that is drawn anew, as after a reload or a new sign-in. */
const show = (attemptId = ATTEMPT_ID) => {
  cleanup();
  const attempt = { ...attemptProgress({ progress: 0 }), attemptId };
  const answer = itemAnswer({ content, attempt } as never);
  vi.mocked(launchItem).mockResolvedValue({ ok: true, data: answer });
  vi.mocked(readOutline).mockResolvedValue({ ok: true, data: course(attempt) });
  const paths = { signInPath: '/auth/sign-in', signOutPath: null };
  return act(async () => {
    renderInTheme(<ItemView outline={course()} itemId={ITEMS.pricing} paths={paths} />);
  });
};
const field = () => screen.getByLabelText<HTMLTextAreaElement>(C.text);
const write = (text: string) => fireEvent.change(field(), { target: { value: text } });
const handIn = () =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name: C.send })));
const asksBeforeLeaving = () => {
  const leaving = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(leaving);
  return leaving.defaultPrevented;
};

beforeEach(() => {
  window.sessionStorage.clear();
  vi.stubGlobal('matchMedia', () => new EventTarget());
  resetNavigation('/');
  vi.mocked(readHandIns)
    .mockReset()
    .mockResolvedValue(ok({ items: [], canHandIn: true }));
  vi.mocked(sendHandIn)
    .mockReset()
    .mockResolvedValue(ok({ items: [waits], canHandIn: false }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('an answer that is typed and not handed in', () => {
  it('is there again on a new page, and nothing asks before it is left', async () => {
    await show();
    write(ANSWER);
    expect(asksBeforeLeaving()).toBe(false);
    await show();
    expect(field().value).toBe(ANSWER);
  });

  it('is not shown in the attempt of anyone else', async () => {
    await show();
    write(ANSWER);
    await show(OTHER_ATTEMPT);
    expect(field().value).toBe('');
  });

  it('is kept no longer once it is handed in', async () => {
    await show();
    write(ANSWER);
    await handIn();
    expect(window.sessionStorage).toHaveLength(0);
  });

  it('is kept no longer when it was handed in and only the answer got lost', async () => {
    vi.mocked(sendHandIn).mockResolvedValue(refused('offline', 0));
    await show();
    write(ANSWER);
    await handIn();
    expect(window.sessionStorage).toHaveLength(1);
    vi.mocked(readHandIns).mockResolvedValue(ok({ items: [waits], canHandIn: false }));
    await show();
    expect(window.sessionStorage).toHaveLength(0);
  });

  it('is asked about before the page is left where the browser keeps nothing', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    await show();
    expect(asksBeforeLeaving()).toBe(false);
    write(ANSWER);
    expect(asksBeforeLeaving()).toBe(true);
    await handIn();
    expect(sendHandIn).toHaveBeenCalledOnce();
    expect(asksBeforeLeaving()).toBe(false);
  });
});

describe('an answer that is refused', () => {
  it.each([
    ['unauthenticated', 401, 'You are signed out'],
    ['course_not_published', 409, 'This course is not available right now'],
    ['access_ended', 403, 'This course has closed for you'],
    ['not_enrolled', 403, 'You are no longer enrolled in this course'],
    ['not_found', 404, 'This lesson is not in the course'],
    ['forbidden', 403, 'Something went wrong'],
  ])('with %s is not called saved, and is there again later', async (code, status, title) => {
    vi.mocked(sendHandIn).mockResolvedValue(refused(code, status));
    await show();
    write(ANSWER);
    await handIn();
    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    expect(screen.getByText(/Your latest work here may not have been saved\.$/)).toBeTruthy();
    expect(screen.queryByText(/is (kept|saved)/)).toBeNull();
    await show();
    expect(field().value).toBe(ANSWER);
  });
});
