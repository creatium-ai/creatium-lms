import type { LearnerAnnouncement } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../test/learning';
import { outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import { myAnnouncements } from '../../../_api/course-announcements';
import { readAnnouncements } from '../../_client/announcements';
import { toCourse } from '../../_learning/from-outline';
import { Course as Atlas } from '../../_themes/atlas/Course';
import { PHONE } from '../../_themes/atlas/CourseSearch';
import { Course as Paper } from '../../_themes/paper/Course';
import { Course as Room } from '../../_themes/studio/Course';
import { CourseNews, NewsProvider } from '../CourseNews';
import { latestNews } from '../latest';

vi.mock('../../../_api/course-announcements', () => ({ myAnnouncements: vi.fn() }));
vi.mock('../../_client/announcements', () => ({ readAnnouncements: vi.fn() }));

const one = (title: string, text = 'Short.'): LearnerAnnouncement => ({
  id: `id of ${title}`,
  title,
  text,
  createdAt: '2026-12-14T09:00:00.000Z',
});
const page = (items: LearnerAnnouncement[], nextCursor: string | null = null) =>
  ({ ok: true, data: { items, nextCursor } }) as const;
const failed = { ok: false, failure: { code: 'internal', status: 500, requestId: null } } as const;

const show = (newest: LearnerAnnouncement, hasOlder = false, line = false) =>
  renderInTheme(
    <NewsProvider news={{ courseId: COURSE_ID, newest, hasOlder }}>
      <CourseNews line={line} />
    </NewsProvider>,
  );
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const titles = () => screen.getAllByRole('heading', { level: 3 }).map((row) => row.textContent);

beforeEach(() => {
  vi.mocked(readAnnouncements).mockReset();
});
afterEach(cleanup);

describe('the newest announcement on a course page', () => {
  it('stands there with its links, and no way to others when there are none', () => {
    show(one('New lesson', 'See https://example.test/a.'));
    const card = screen.getByRole('region', { name: 'Announcement' });
    expect(within(card).getByRole('heading').textContent).toBe('New lesson');
    expect(within(card).getByRole('link').getAttribute('href')).toBe('https://example.test/a');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('can be read whole when it is long', async () => {
    const text = 'word '.repeat(100).trim();
    vi.mocked(readAnnouncements).mockResolvedValue(page([one('Long', text)]));
    show(one('Long', text));
    expect(screen.queryByText(text)).toBeNull();
    press('Read all');
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it('is nothing without news', () => {
    renderInTheme(<CourseNews />);
    expect(document.body.textContent).toBe('');
  });

  it('is one line in a look that keeps the page bare', async () => {
    vi.mocked(readAnnouncements).mockResolvedValue(page([one('New lesson')]));
    show(one('New lesson'), false, true);
    expect(screen.queryByRole('region')).toBeNull();
    press('Announcement: New lesson');
    expect(await screen.findByRole('dialog', { name: 'Announcements' })).toBeTruthy();
  });
});

describe('the course page of every look', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['Paper', Paper],
    ['Atlas on a phone', Atlas],
    ['Room', Room],
  ])('has the newest announcement: %s', (_look, Course) => {
    vi.stubGlobal('matchMedia', (media: string) =>
      Object.assign(new EventTarget(), { media, matches: media === PHONE }),
    );
    const news = { courseId: COURSE_ID, newest: one('New lesson'), hasOlder: false };
    renderInTheme(
      <NewsProvider news={news}>
        <Course course={toCourse(outline(), null)} />
      </NewsProvider>,
    );
    expect(screen.getAllByText(/New lesson/)).toHaveLength(1);
  });
});

describe('all announcements', () => {
  async function startRead(retry = false) {
    const reply = Promise.withResolvers<ReturnType<typeof page> | typeof failed>();
    vi.mocked(readAnnouncements)
      .mockResolvedValueOnce(retry ? failed : page([one('Newest')], 'next'))
      .mockReturnValueOnce(reply.promise);
    show(one('Newest'), true);
    press('All announcements');
    const button = await screen.findByRole('button', { name: retry ? 'Try again' : 'Show more' });
    button.focus();
    fireEvent.click(button);
    return { button, finish: reply.resolve };
  }

  it.each([null, 'older'])(
    'focuses the first new announcement with next cursor %s',
    async (next) => {
      const { finish } = await startRead();
      finish(page([one('Older'), one('Oldest')], next));
      const added = await screen.findByRole('heading', { name: 'Older' });
      expect(document.activeElement).toBe(added);
    },
  );

  it.each([true, false])('continues from the new heading on Tab (shift %s)', async (shift) => {
    const { finish } = await startRead();
    finish(page([one('Older', 'Read https://example.test/more')]));
    const heading = await screen.findByRole('heading', { name: 'Older' });
    const link = screen.getByRole('link', { name: 'https://example.test/more' });
    const close = screen.getByRole('button', { name: 'Close' });
    expect(document.activeElement).toBe(heading);
    await userEvent.tab({ shift });
    expect(document.activeElement).toBe(shift ? close : link);
    await userEvent.tab({ shift: !shift });
    expect(document.activeElement).toBe(shift ? link : close);
  });

  it('keeps retry focused while loading and then focuses the first announcement', async () => {
    const { button, finish } = await startRead(true);
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('aria-busy')).toBe('true');
    finish(page([one('Recovered')]));
    expect(await screen.findByText('Recovered')).toBe(document.activeElement);
  });

  it.each([true, false])(
    'keeps focus in the dialog on an empty reply (retry %s)',
    async (retry) => {
      const { finish } = await startRead(retry);
      finish(page([]));
      const text = retry ? 'There are no announcements now.' : 'Newest';
      await waitFor(() => expect(document.activeElement?.textContent).toBe(text));
    },
  );

  it('does not take focus from Close when a page arrives', async () => {
    const { finish } = await startRead();
    const close = screen.getByRole('button', { name: 'Close' });
    close.focus();
    finish(page([one('Older')]));
    await screen.findByText('Older');
    expect(document.activeElement).toBe(close);
  });

  it('leaves focus on the retry action after another failure', async () => {
    const { finish } = await startRead(true);
    finish(failed);
    await screen.findByRole('alert');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Try again' }));
  });

  it('are read a page at a time, in the order they came', async () => {
    vi.mocked(readAnnouncements)
      .mockResolvedValueOnce(page([one('Three'), one('Two')], 'after-two'))
      .mockResolvedValueOnce(page([one('One')]));
    show(one('Three'), true);
    press('All announcements');
    await waitFor(() => expect(titles()).toEqual(['Three', 'Two']));
    press('Show more');
    await waitFor(() => expect(titles()).toEqual(['Three', 'Two', 'One']));
    expect(vi.mocked(readAnnouncements).mock.calls).toEqual([
      [COURSE_ID, null],
      [COURSE_ID, 'after-two'],
    ]);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('can be tried again after a failure', async () => {
    vi.mocked(readAnnouncements)
      .mockResolvedValueOnce(failed)
      .mockResolvedValueOnce(page([one('Three')]));
    show(one('Three'), true);
    press('All announcements');
    await screen.findByRole('alert');
    press('Try again');
    await waitFor(() => expect(titles()).toEqual(['Three']));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('reopening announcements', () => {
  it.each(['opening', 'more', 'retry'])('starts fresh while %s is pending', async (step) => {
    const late = Promise.withResolvers<ReturnType<typeof page>>();
    const read = vi.mocked(readAnnouncements);
    if (step !== 'opening') {
      read.mockResolvedValueOnce(step === 'more' ? page([one('Previous')], 'older') : failed);
    }
    read.mockReturnValueOnce(late.promise).mockResolvedValueOnce(page([one('Fresh')]));
    show(one('Newest'), true);
    const trigger = screen.getByRole('button', { name: 'All announcements' });
    fireEvent.click(trigger);
    if (step !== 'opening') {
      const name = step === 'more' ? 'Show more' : 'Try again';
      fireEvent.click(await screen.findByRole('button', { name }));
    }
    const dialog = screen.getByRole('dialog');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBe(dialog);
    expect(read).toHaveBeenCalledTimes(step === 'opening' ? 2 : 3);
    expect(read).toHaveBeenLastCalledWith(COURSE_ID, null);
    await screen.findByText('Fresh');
    const close = screen.getByRole('button', { name: 'Close' });
    close.focus();
    await act(async () => late.resolve(page([one('Stale')])));
    expect(titles()).toEqual(['Fresh']);
    expect(document.activeElement).toBe(close);
  });

  it('drops the previous list while reading another course', async () => {
    const next = Promise.withResolvers<ReturnType<typeof page>>();
    vi.mocked(readAnnouncements)
      .mockResolvedValueOnce(page([one('Previous')]))
      .mockReturnValueOnce(next.promise);
    const view = show(one('Newest'), true);
    press('All announcements');
    await screen.findByText('Previous');
    view.rerender(
      <NewsProvider news={{ courseId: 'another', newest: one('New course'), hasOlder: true }}>
        <CourseNews />
      </NewsProvider>,
    );
    expect(screen.queryByText('Previous')).toBeNull();
    expect(readAnnouncements).toHaveBeenLastCalledWith('another', null);
    await act(async () => next.resolve(page([one('Fresh')])));
    expect(titles()).toEqual(['Fresh']);
  });
});

describe('what the course page asks for', () => {
  it('is the newest one, and whether there are older ones', async () => {
    vi.mocked(myAnnouncements).mockResolvedValue(page([one('Three')], 'more'));
    expect(await latestNews(COURSE_ID)).toEqual({
      courseId: COURSE_ID,
      newest: one('Three'),
      hasOlder: true,
    });
    expect(myAnnouncements).toHaveBeenCalledWith({ courseId: COURSE_ID, limit: '1' });
  });

  it('is nothing when there is none or it cannot be read, so the course still opens', async () => {
    vi.mocked(myAnnouncements).mockResolvedValueOnce(page([]));
    expect(await latestNews(COURSE_ID)).toBeNull();
    vi.mocked(myAnnouncements).mockResolvedValueOnce(failed);
    expect(await latestNews(COURSE_ID)).toBeNull();
    vi.mocked(myAnnouncements).mockRejectedValueOnce(new Error('no answer'));
    expect(await latestNews(COURSE_ID)).toBeNull();
  });
});
