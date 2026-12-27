import { companyLimitMessage } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCoach, aCourse, COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { copyCourseAction } from '../../_actions/actions';
import type { CopyResult } from '../../_actions/copy';
import { defaultPhotoOf } from '../../_cover/picture';
import { abilitiesOf } from '../abilities';
import { CourseScreen, type Mark } from '../CourseScreen';

const COPY_ID = '22222222-2222-4222-8222-222222222299';
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
vi.mock('../../_actions/actions', () => ({ copyCourseAction: vi.fn() }));

const COURSE = aCourse({ content: null, moduleCounts: { modules: 1, items: 1 } });
const show = (mark: Mark = null, course = COURSE) => {
  renderInTheme(
    <CourseScreen
      view={{ kind: 'course', course }}
      assigned={null}
      learners={null}
      abilities={abilitiesOf(['courses.manage'])}
      mark={mark}
    />,
  );
  fireEvent.click(screen.getByRole('tab', { name: /^Details/ }));
};
const copyButton = () =>
  within(screen.getByRole('group', { name: 'Course details' })).getByRole('button', {
    name: /Copy course/,
  });

beforeEach(() => {
  vi.mocked(copyCourseAction).mockReset().mockResolvedValue({ kind: 'copied', id: COPY_ID });
  router.push.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('copying a course from its page', () => {
  it('opens the copy, and sends one request however often it is pressed', async () => {
    let answer: (result: CopyResult) => void = () => undefined;
    vi.mocked(copyCourseAction).mockReturnValue(new Promise((done) => (answer = done)));
    show();
    fireEvent.click(copyButton());
    fireEvent.click(copyButton());
    answer({ kind: 'copied', id: COPY_ID });
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(`/admin/courses/${COPY_ID}?copied=1`),
    );
    fireEvent.click(copyButton());
    expect(copyCourseAction).toHaveBeenCalledTimes(1);
    const photo = defaultPhotoOf(COURSE.title)?.name;
    expect(copyCourseAction).toHaveBeenCalledWith(COURSE_ID, photo, expect.any(String));
  });

  const keys = () => vi.mocked(copyCourseAction).mock.calls.map(([, , key]) => key);
  async function pressTwice(first: CopyResult | Error, words: RegExp): Promise<void> {
    const action = vi.mocked(copyCourseAction);
    if (first instanceof Error) {
      action.mockRejectedValueOnce(first);
    } else {
      action.mockResolvedValueOnce(first);
    }
    show();
    fireEvent.click(copyButton());
    await screen.findByText(words);
    fireEvent.click(copyButton());
    await waitFor(() => expect(router.push).toHaveBeenCalled());
  }

  it('asks with the same key again while no answer has come', async () => {
    await pressTwice(new Error('lost'), /could not be reached/);
    expect(keys()[1]).toBe(keys()[0]);
  });

  it('works over plain http, where there is no randomUUID', async () => {
    const { getRandomValues } = crypto;
    vi.stubGlobal('crypto', { getRandomValues: getRandomValues.bind(crypto) });
    show();
    fireEvent.click(copyButton());
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(keys()[0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('can be pressed again when the press itself fails', async () => {
    vi.stubGlobal('crypto', {});
    show();
    fireEvent.click(copyButton());
    expect(await screen.findByText(/could not be reached/)).toBeTruthy();
    vi.unstubAllGlobals();
    fireEvent.click(copyButton());
    await waitFor(() => expect(router.push).toHaveBeenCalled());
  });

  it('asks with a new key once the copy of the last one is deleted', async () => {
    await pressTwice({ kind: 'copy_deleted' }, /has been deleted/);
    expect(keys()[1]).not.toBe(keys()[0]);
  });

  it('asks for another copy with a new key, when the page is opened again', async () => {
    show();
    fireEvent.click(copyButton());
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    cleanup();
    show();
    fireEvent.click(copyButton());
    await waitFor(() => expect(copyCourseAction).toHaveBeenCalledTimes(2));
    expect(keys()[1]).not.toBe(keys()[0]);
  });

  // By then the course, or the copy that the first press made, can be another than it was.
  it.each<[string, (answer: (result: CopyResult | Promise<never>) => void) => void]>([
    ['had no answer', (answer) => answer(Promise.reject(new Error('lost')))],
    ['had its answer after the person left', (answer) => answer({ kind: 'copied', id: COPY_ID })],
  ])('asks for a new copy of a course changed since a press that %s', async (_how, comes) => {
    let answer: (result: CopyResult | Promise<never>) => void = () => undefined;
    vi.mocked(copyCourseAction).mockReturnValueOnce(new Promise((done) => (answer = done)));
    show();
    fireEvent.click(copyButton());
    cleanup();
    await act(async () => comes(answer));
    expect(router.push).not.toHaveBeenCalled();
    show(null, { ...COURSE, title: 'Joining the team, second edition' });
    fireEvent.click(copyButton());
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(keys()[1]).not.toBe(keys()[0]);
  });

  it.each<[CopyResult, RegExp]>([
    [{ kind: 'no_room', why: 'No room is left.' }, /No room is left/],
    [{ kind: 'gone' }, /no longer exists/],
  ])('says why there is no copy, and can be tried again: %o', async (result, words) => {
    vi.mocked(copyCourseAction).mockResolvedValueOnce(result);
    show();
    fireEvent.click(copyButton());
    expect((await screen.findByText(words)).closest('[role="alert"]')).not.toBeNull();
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(copyButton());
    await waitFor(() => expect(router.push).toHaveBeenCalled());
  });

  it('leads to the deleted courses when the storage is full', async () => {
    const why = companyLimitMessage('storage', 500);
    vi.mocked(copyCourseAction).mockResolvedValueOnce({ kind: 'no_room', why });
    show();
    fireEvent.click(copyButton());
    expect(await screen.findByRole('link', { name: 'See deleted courses' })).toBeTruthy();
  });

  it('says on the new page that it is the copy', () => {
    show('copied', { ...COURSE, published: false });
    const said = screen.getByText(/This is your copy/).textContent;
    expect(said).toMatch(/It is a draft, and nobody is enrolled/);
    expect(said).not.toMatch(/may not read/);
  });

  // A press after a lost answer opens the copy as it is by now.
  it('says nothing of a draft when the copy has been published meanwhile', () => {
    show('copied', { ...COURSE, published: true });
    const said = screen.getByText(/This is your copy/).textContent;
    expect(said).toMatch(/published since it was made/);
    expect(said).not.toMatch(/draft|nobody/);
  });

  it('says of a copied coach that it may read nothing about a learner yet', () => {
    show('copied', aCoach({ published: false }));
    expect(screen.getByText(/It may not read anything about a learner until/)).toBeTruthy();
  });
});
