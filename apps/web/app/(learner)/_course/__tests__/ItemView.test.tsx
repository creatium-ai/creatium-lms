import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptProgress, CONTENT_ORIGIN, COURSE_ID, scormAnswer } from '../../../../test/learning';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { changed, done, itemAnswer, ITEMS, only, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyOutline } from '../../../_api/my-outline';
import { confirmFinished, launch, launchItem, readOutline } from '../../_client/learner-api';
import { ItemView } from '../ItemView';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  // The real router is one object for as long as the page is.
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readOutline: vi.fn(),
  confirmFinished: vi.fn(),
  launch: vi.fn(),
  launchItem: vi.fn(),
  sendProgress: vi.fn(),
}));

const DONE = '2026-12-06T10:00:00.000Z';
const PATHS = { signInPath: null, signOutPath: null };
const COURSE = `/courses/${COURSE_ID}`;
const ITEM = `${COURSE}/items`;
const refused = (code: string, status: number) => ({
  ok: false as const,
  failure: { code, status, requestId: null },
});

const view = (itemId: string, source: MyOutline) => (
  <ItemView outline={source} itemId={itemId} paths={PATHS} />
);
const show = (itemId: string, source = outline()) => renderInTheme(view(itemId, source));
const list = () => within(screen.getByRole('navigation', { name: 'Curriculum' }));
const link = (name: string | RegExp) => screen.getByRole('link', { name });
const goesTo = (name: string) => link(name).getAttribute('href');
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const press = (name: string | RegExp) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const started = (itemId: string) =>
  changed(outline(), (item) =>
    item.id === itemId ? { ...item, state: 'in_progress', attempt: attemptProgress() } : item,
  );
const finished = () => ({
  ...changed(outline(), done),
  state: 'completed' as const,
  completedAt: DONE,
});

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  vi.stubGlobal('BroadcastChannel', undefined);
  Element.prototype.scrollIntoView = vi.fn();
  HTMLMediaElement.prototype.pause = vi.fn();
  HTMLMediaElement.prototype.load = vi.fn();
  resetNavigation(`${ITEM}/${ITEMS.pricing}`);
  [launch, launchItem, confirmFinished].forEach((call) => vi.mocked(call).mockReset());
  vi.mocked(readOutline).mockReset().mockResolvedValue({ ok: true, data: outline() });
});
afterEach(() => {
  // Leaving a package reads the pages anew a second later, in the middle of another test.
  vi.useFakeTimers();
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('draws the picture of an uploaded video from the file of that lesson', () => {
  const source = changed(outline(), (item) =>
    item.id === ITEMS.objections
      ? { ...item, video: { uploaded: true, resumeAtSeconds: 0 } }
      : item,
  );
  show(ITEMS.objections, source);
  expect(document.querySelector('video')?.getAttribute('src')).toBe(
    `/learner-api/media${COURSE}/items/${ITEMS.objections}/preview#t=10`,
  );
});

describe('the list of a course', () => {
  it('shows completion with optional lessons left and numbers only required lessons', () => {
    const data = changed(outline({ state: 'completed', completedAt: DONE }), (item) => ({
      ...item,
      optional: item.id !== ITEMS.welcome,
    }));
    show(ITEMS.welcome, data);
    expect(list().getByText('1 of 1 done')).toBeTruthy();
    expect(list().getByRole('link', { name: /Price objections .*Optional/ })).toBeTruthy();
    expect(screen.getByText('Course completed')).toBeTruthy();
  });

  it('names an untitled module by its place in the curriculum', () => {
    const source = outline();
    source.modules[1]!.title = 'Untitled';
    show(ITEMS.objections, source);
    expect(list().getByRole('button', { name: 'Module 2 0 of 2 done' })).toBeTruthy();
  });

  it('names each item with its kind and state, and marks the open one', () => {
    show(ITEMS.objections);
    expect(list().getByText('1 of 4 done')).toBeTruthy();
    expect(list().getByRole('link', { name: 'Welcome Web page · Done' })).toBeTruthy();
    const open = document.querySelectorAll('[aria-current="true"]');
    expect(open).toHaveLength(1);
    expect(open[0]?.textContent).toContain('Price objections Video · 12 min');
  });

  it('shows the module of the open item, and opens another on a press', () => {
    show(ITEMS.objections);
    expect(list().queryByRole('link', { name: /Pricing game/ })).toBeNull();
    fireEvent.click(list().getByRole('button', { name: 'Practice 0 of 2 done' }));
    expect(goesTo('Pricing game Interactive lesson')).toBe(`${ITEM}/${ITEMS.game}`);
  });

  it('shows every module with how much of it is done, and how far a started item is', () => {
    show(ITEMS.welcome, started(ITEMS.objections));
    expect(list().getByRole('button', { name: 'The basics 1 of 2 done' })).toBeTruthy();
    expect(list().getByRole('button', { name: 'Practice 0 of 2 done' })).toBeTruthy();
    const item = list().getByRole('link', { name: /^Price objections/ });
    expect(item.textContent).toMatch(/In progress, (\d+)%Video, 12 min\1%$/);
    cleanup();
    show(ITEMS.welcome, finished());
    expect(list().getByRole('button', { name: 'Practice Done' })).toBeTruthy();
  });

  it('holds that one lesson for a course of one item, which reads as a course', () => {
    show(ITEMS.pricing, only(ITEMS.pricing));
    expect(list().getByText('Not started')).toBeTruthy();
    expect(list().getAllByRole('link')).toHaveLength(1);
    expect(list().queryByRole('heading', { level: 3 })).toBeNull();
    expect(heading()).toBe('Sales onboarding');
    expect(goesTo('My courses')).toBe('/courses');
    expect(screen.getByText(/^It opens in a new tab at/)).toBeTruthy();
  });

  it('leads back to the list of a course of one item with a text around it', () => {
    const source = changed(only(ITEMS.pricing), (item) => ({ ...item, textAbove: 'Read on.' }));
    show(ITEMS.pricing, source);
    expect(goesTo('Sales onboarding')).toBe(COURSE);
    expect(heading()).not.toBe('Sales onboarding');
    expect(list().getByText('Read on.')).toBeTruthy();
  });

  it('says what the course teaches only where the item reads as the course', () => {
    const source = outline({ objectives: ['Agree on the next step'] });
    show(ITEMS.pricing, only(ITEMS.pricing, source));
    expect(screen.getByText('Agree on the next step')).toBeTruthy();
    cleanup();
    show(ITEMS.pricing, source);
    expect(screen.queryByText('Agree on the next step')).toBeNull();
  });
});

describe('one item', () => {
  it('gives the whole name of its course on the way back, where a long one is cut', () => {
    const title = 'How to handle every objection a customer has ever had about a price';
    show(ITEMS.pricing, { ...outline(), title });
    const back = link(title);
    expect(back.getAttribute('href')).toBe(COURSE);
    expect(back.getAttribute('title')).toBe(title);
  });

  it('is headed by its own name, says where it is, and leads back to its course', () => {
    show(ITEMS.objections);
    expect(heading()).toBe('Price objections');
    const where = screen.getByRole('heading', { level: 1 }).nextElementSibling;
    expect(where?.textContent).toBe('Lesson 2 of 4');
    expect(goesTo('Sales onboarding')).toBe(COURSE);
  });

  it('has previous and next over the whole course, and starts nothing by itself', () => {
    show(ITEMS.objections);
    expect(goesTo('Previous lesson: Welcome')).toBe(`${ITEM}/${ITEMS.welcome}`);
    expect(goesTo('Next lesson: Our pricing page')).toBe(`${ITEM}/${ITEMS.pricing}`);
    expect(launchItem).not.toHaveBeenCalled();
  });

  it('has no previous at the start and no next at the end', () => {
    const { rerender } = show(ITEMS.welcome);
    expect(screen.queryByRole('link', { name: /^Previous/ })).toBeNull();
    rerender(view(ITEMS.game, outline()));
    expect(screen.queryByRole('link', { name: /^Next/ })).toBeNull();
  });

  it('opens a web page at the address of the item, not of the course', () => {
    show(ITEMS.pricing);
    const form = screen.getByRole('button', { name: /^Open the page/ }).closest('form');
    expect(form?.getAttribute('action')).toBe(
      `/learner-api/me/courses/${COURSE_ID}/items/${ITEMS.pricing}/open`,
    );
  });

  it('launches a video as an item, in the same player', async () => {
    vi.mocked(launchItem).mockResolvedValue({ ok: true, data: itemAnswer() });
    show(ITEMS.objections);
    await press('Play video');
    expect(launchItem).toHaveBeenCalledWith(COURSE_ID, ITEMS.objections, undefined);
    expect(launch).not.toHaveBeenCalled();
    expect(document.querySelector('video')?.getAttribute('aria-label')).toBe('Price objections');
  });

  it('launches a package as an item, in the same frame', async () => {
    const item = { id: ITEMS.game, title: 'Pricing game' };
    vi.mocked(launchItem).mockResolvedValue({ ok: true, data: { ...scormAnswer(), item } });
    show(ITEMS.game);
    await press('Start the lesson');
    expect(document.querySelector('iframe')?.src).toBe(`${CONTENT_ORIGIN}/s/launch/`);
    expect(screen.getByRole('button', { name: 'Close the lesson' })).toBeTruthy();
  });
});

describe('finishing an item', () => {
  const finish = async (source: MyOutline) => {
    vi.mocked(confirmFinished).mockResolvedValue({
      ok: true,
      data: attemptProgress({ progress: 1, completedAt: DONE }),
    });
    show(ITEMS.pricing, source);
    await press('I have finished');
  };

  it('says so, counts it in the list, and offers the next item without going there', async () => {
    await finish(started(ITEMS.pricing));
    expect(screen.getByText('Lesson completed').closest('[role="status"]')).toBeTruthy();
    expect(list().getByText('2 of 4 done')).toBeTruthy();
    expect(link('Next lesson: Pricing game').getAttribute('data-main')).toBe('true');
    expect(heading()).toBe('Our pricing page');
  });

  it('reads the course anew: only the server says when all of it is completed', async () => {
    await finish(started(ITEMS.pricing));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Course completed')).toBeNull();
  });

  it('refreshes pages kept for Back when a newly read lesson replaces one in the same state', async () => {
    const source = started(ITEMS.pricing);
    const replacement = '4d5e6f7a-0000-4000-8000-000000000005';
    const revised = changed(source, (item) => {
      if (item.id === ITEMS.pricing && item.kind === 'link') {
        return { ...item, completion: { rule: 'on_open' } };
      }
      return item.id === ITEMS.game
        ? { ...item, id: replacement, title: 'New pricing game' }
        : item;
    });
    vi.mocked(confirmFinished).mockResolvedValue(refused('conflict', 409));
    vi.mocked(readOutline).mockResolvedValue({ ok: true, data: revised });
    show(ITEMS.pricing, source);
    expect(goesTo('Next lesson: Pricing game')).toBe(`${ITEM}/${ITEMS.game}`);

    await press('I have finished');

    expect(goesTo('Next lesson: New pricing game')).toBe(`${ITEM}/${replacement}`);
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it('reads the course anew in an old tab, once the course was begun again', async () => {
    const source = started(ITEMS.pricing);
    vi.mocked(confirmFinished).mockResolvedValue(refused('launch_superseded', 409));
    vi.mocked(readOutline).mockResolvedValue({ ok: true, data: source });
    show(ITEMS.pricing, source);
    await press('I have finished');
    expect(readOutline).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/went wrong/)).toBeNull();
  });

  it('points to what is left once the last item is done', async () => {
    await finish(changed(started(ITEMS.pricing), (item) => (item.id === ITEMS.game ? null : item)));
    expect(goesTo('See the lesson still to do')).toBe(COURSE);
  });

  it('names no number once all is done here and the server has not said so yet', async () => {
    const lastOne = changed(started(ITEMS.pricing), (item) =>
      item.id === ITEMS.pricing ? item : done(item),
    );
    const { modules } = lastOne;
    await finish({
      ...lastOne,
      modules: [modules[0]!, { ...modules[1]!, items: [...modules[1]!.items].reverse() }],
    });
    expect(list().getByText('4 of 4 done')).toBeTruthy();
    expect(screen.queryByText(/still to do/)).toBeNull();
    expect(goesTo('Back to the course')).toBe(COURSE);
  });

  it('leads to the course where the lessons on both sides are locked', () => {
    const locked = changed(outline(), (item) =>
      item.id === ITEMS.pricing
        ? { ...item, state: 'completed' }
        : { ...item, opensAfter: { id: ITEMS.pricing, title: 'Welcome' } },
    );
    show(ITEMS.pricing, locked);
    expect(screen.queryByRole('navigation', { name: 'Previous and next lesson' })).toBeNull();
    expect(goesTo('See the 2 lessons still to do')).toBe(COURSE);
  });

  it('offers no such link while the next lesson is open', () => {
    show(ITEMS.objections, changed(outline(), done));
    expect(link(/^Next lesson/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /still to do|Back to the course/ })).toBeNull();
  });

  const sentBack = (itemId: string, source: MyOutline) =>
    renderInTheme(<ItemView outline={source} itemId={itemId} paths={PATHS} openFailed />);

  it('says that the page did not open, where trying again can help', () => {
    sentBack(ITEMS.pricing, outline());
    expect(screen.getByText(/could not be opened/)).toBeTruthy();
  });

  it.each([
    [
      'the lesson is locked by now',
      changed(outline(), (item) =>
        item.id === ITEMS.pricing
          ? { ...item, opensAfter: { id: ITEMS.objections, title: 'Price objections' } }
          : item,
      ),
      /This lesson is not open yet/,
    ],
    [
      'the course is closed by now',
      { ...outline(), available: false },
      /not available|no longer|closed/i,
    ],
  ])('says only why, when %s', (_case, source, why) => {
    sentBack(ITEMS.pricing, source);
    expect(screen.getAllByText(why).length).toBeGreaterThan(0);
    expect(screen.queryByText(/could not be opened/)).toBeNull();
  });

  it('says the course is completed when the server does', () => {
    show(ITEMS.pricing, finished());
    expect(screen.getByText('Course completed')).toBeTruthy();
    expect(goesTo('Back to My courses')).toBe('/courses');
  });

  it('is said in a place that screen readers knew of before', () => {
    const { rerender } = show(ITEMS.pricing);
    const isShown = (each: HTMLElement) => getComputedStyle(each.parentElement!).display !== 'none';
    const waiting = screen.getAllByRole('status', { hidden: true }).filter(isShown);
    rerender(view(ITEMS.pricing, finished()));
    expect(waiting).toContain(screen.getByText('Course completed').closest('[role="status"]'));
  });

  it('names the day the course was completed, not the day of the item on screen', () => {
    show(ITEMS.welcome, finished());
    const banner = screen.getByText('Course completed').closest('[role="status"]');
    expect(banner?.querySelector('time')?.dateTime).toBe(DONE);
  });

  it('names the day of the item while the course is not completed', () => {
    show(ITEMS.welcome, outline());
    const banner = screen.getByText('Lesson completed').closest('[role="status"]');
    expect(banner?.querySelector('time')?.dateTime).toBe('2026-12-05T10:00:00.000Z');
  });
});

describe('a course that changed', () => {
  it('keeps completion without guessing why a required lesson is unfinished', () => {
    const grown = changed(finished(), (item) =>
      item.id === ITEMS.game ? { ...item, state: 'not_started', attempt: null } : item,
    );
    show(ITEMS.game, grown);
    expect(
      screen.getByText('Even if you skip this lesson, your course stays completed.'),
    ).toBeTruthy();
    expect(screen.queryByText('Course completed')).toBeNull();
  });

  it('says nothing of it to somebody whose course was marked, as the item was there before', () => {
    const marked = { state: 'completed', completedByHand: true, completedAt: DONE } as const;
    show(ITEMS.objections, { ...outline(), ...marked });
    expect(screen.queryByText(/your course stays completed/)).toBeNull();
  });

  it('says an item is gone, and leads back to the course', async () => {
    vi.mocked(launchItem).mockResolvedValue(refused('not_found', 404));
    show(ITEMS.objections);
    await press('Play video');
    expect(screen.getByText('This lesson is not in the course')).toBeTruthy();
    expect(goesTo('Back to Sales onboarding')).toBe(COURSE);
  });

  it('says the item is gone, not the course, on "I have finished"', async () => {
    vi.mocked(confirmFinished).mockResolvedValue(refused('not_found', 404));
    show(ITEMS.pricing, started(ITEMS.pricing));
    await press('I have finished');
    expect(screen.getByText('This lesson is not in the course')).toBeTruthy();
    expect(goesTo('Back to Sales onboarding')).toBe(COURSE);
  });

  it('says so too when the item left the course while its page was open', () => {
    const { rerender } = show(ITEMS.game);
    rerender(view(ITEMS.game, only(ITEMS.welcome)));
    expect(screen.getByText('This lesson is not in the course')).toBeTruthy();
  });

  it('keeps the messages about the course itself', async () => {
    vi.mocked(launchItem).mockResolvedValue(refused('not_enrolled', 403));
    show(ITEMS.objections);
    await press('Play video');
    expect(screen.getByText('You are no longer enrolled in this course')).toBeTruthy();
    expect(goesTo('Back to My courses')).toBe('/courses');
  });

  it('keeps a video playing when the other items leave the course', async () => {
    vi.mocked(launchItem).mockResolvedValue({ ok: true, data: itemAnswer() });
    const { rerender } = show(ITEMS.objections);
    await press('Play video');
    const video = document.querySelector('video');
    rerender(view(ITEMS.objections, only(ITEMS.objections)));
    expect(video).not.toBeNull();
    expect(document.querySelector('video')).toBe(video);
  });

  it('opens nothing once the course was taken offline', () => {
    show(ITEMS.objections, { ...finished(), available: false });
    expect(screen.getByText('This course is no longer available.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /video/ })).toBeNull();
  });

  it('leads to no other lesson of a course that was taken offline', () => {
    show(ITEMS.objections, { ...finished(), available: false });
    expect(screen.queryByRole('navigation', { name: 'Curriculum' })).toBeNull();
    expect(screen.queryByRole('link', { name: /^(Next|Previous) lesson/ })).toBeNull();
    expect(goesTo('Sales onboarding')).toBe(COURSE);
  });

  it('takes the list and the next lesson away when a read finds the course offline', async () => {
    vi.mocked(launchItem).mockResolvedValue({ ok: true, data: itemAnswer() });
    const { rerender } = show(ITEMS.objections);
    expect(link(/^Next lesson/)).toBeTruthy();
    rerender(view(ITEMS.objections, { ...finished(), available: false }));
    expect(screen.queryByRole('navigation', { name: 'Curriculum' })).toBeNull();
    expect(screen.queryByRole('link', { name: /^Next lesson/ })).toBeNull();
  });
});

const expiredOutline = (source: MyOutline) => ({
  ok: true as const,
  data: { ...source, ended: true, available: false },
});

it.each([
  [
    'the access date passed',
    expiredOutline(started(ITEMS.pricing)),
    'This course has closed for you',
    true,
  ],
  [
    'enrollment was removed',
    refused('not_enrolled', 403),
    'You are no longer enrolled in this course',
    true,
  ],
  [
    'completion was saved before access ended',
    expiredOutline(finished()),
    'This course has closed for you',
    false,
  ],
])(
  'shows the access message when a finish reply is lost and %s',
  async (_case, answer, title, unsaved) => {
    vi.mocked(confirmFinished).mockResolvedValue(refused('offline', 0));
    vi.mocked(readOutline).mockResolvedValue(answer);
    show(ITEMS.pricing, started(ITEMS.pricing));

    await press('I have finished');

    expect(confirmFinished).toHaveBeenCalledTimes(1);
    expect(readOutline).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'I have finished' })).toBeNull();
    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    expect(screen.queryAllByText(/Your latest work here may not have been saved/)).toHaveLength(
      unsaved ? 1 : 0,
    );
  },
);
