import type { ItemLaunchResponse, Stretch } from '@open-lms/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { attemptProgress, LAUNCH_ID } from '../../../../test/learning';
import { changed, itemAnswer, ITEMS, outline } from '../../../../test/outline';
import type { MyItem, MyOutline } from '../../../_api/my-outline';
import { itemsOf } from '../../_course/outline-model';
import { aPoll, LIST } from '../../../../test/poll';
import { PreviewProgress } from '../progress';

const DONE = '2026-12-05T10:00:00.000Z';
const { welcome, objections, pricing, game } = ITEMS;

/** The course as the API gives it for a preview: nothing is begun. */
const fresh = (source: MyOutline = outline()): MyOutline => ({
  ...changed(source, (item) => ({ ...item, state: 'not_started', attempt: null })),
  state: 'not_started',
  attempt: null,
  itemCounts: { total: 4, completed: 0 },
});
const ordered = (source?: MyOutline): MyOutline => ({ ...fresh(source), inOrder: true });
const answer = (id: string, over: Partial<ItemLaunchResponse> = {}) =>
  itemAnswer({ item: { id, title: 'A lesson' }, ...over });
const link = (completedAt: string | null = null): Partial<ItemLaunchResponse> => ({
  content: { kind: 'link', url: 'https://learn.example.org/', completionRule: 'on_confirm' },
  attempt: attemptProgress({ completedAt }),
});
const report = (watchedSeconds: number, seen?: Stretch[]) => ({
  launchId: LAUNCH_ID,
  positionSeconds: watchedSeconds,
  watchedSeconds,
  ...(seen && { seen }),
});
const waiting = (seen: MyOutline) =>
  itemsOf(seen).flatMap(({ id, opensAfter }) => (opensAfter ? [id] : []));

describe('how far an author is in a preview', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps an answer to a poll in this tab, and makes up no results for it', () => {
    const progress = new PreviewProgress();
    const opened = answer(pricing, {
      content: aPoll(),
      poll: { optionIds: [], results: null },
    });
    expect(progress.answered(pricing, [LIST.id])).toBeNull();
    expect(progress.opened(opened).poll?.optionIds).toEqual([]);
    expect(progress.answered(pricing, [LIST.id])).toMatchObject({
      attempt: { progress: 1, completedAt: expect.any(String) },
      poll: { optionIds: [LIST.id], results: null },
    });
    expect(progress.opened(opened).poll?.optionIds).toEqual([LIST.id]);
  });

  it('keeps the last required completion date after opening an optional lesson', () => {
    vi.useFakeTimers().setSystemTime(DONE);
    const progress = new PreviewProgress();
    const data = changed(fresh(), (item) => ({ ...item, optional: item.id === game }));
    for (const id of [pricing, welcome, objections]) {
      vi.advanceTimersByTime(1000);
      progress.opened(answer(id));
      progress.finish(id);
    }
    const completedAt = new Date().toISOString();
    const lastActivityAt = '2026-12-06T10:00:00.000Z';
    progress.opened(answer(game, { attempt: attemptProgress({ lastActivityAt }) }));
    expect(progress.over(data)).toMatchObject({ completedAt, attempt: { lastActivityAt } });
  });

  it('finishes when only optional lessons remain', () => {
    const progress = new PreviewProgress();
    const data = changed(fresh(), (item) => ({ ...item, optional: item.id !== welcome }));
    progress.opened(answer(welcome, link()));
    progress.finish(welcome);
    expect(progress.over(data)).toMatchObject({
      state: 'completed',
      itemCounts: { total: 1, completed: 1 },
      attempt: { progress: 1 },
    });
  });

  it('starts at nothing, with the lessons that wait as the server says', () => {
    const seen = new PreviewProgress().over(ordered());
    expect(seen).toMatchObject({ state: 'not_started', attempt: null, itemCounts: { total: 4 } });
    expect(waiting(seen)).toEqual([objections, pricing, game]);
    expect(waiting(new PreviewProgress().over(fresh()))).toEqual([]);
  });

  it('opens the next lesson once the one before it is done', () => {
    const progress = new PreviewProgress();
    progress.opened(answer(welcome, link()));
    expect(waiting(progress.over(ordered()))).toEqual([objections, pricing, game]);
    expect(progress.finish(welcome)).toMatchObject({ attemptId: welcome, progress: 1 });
    const seen = progress.over(ordered());
    expect(waiting(seen)).toEqual([pricing, game]);
    expect(seen).toMatchObject({
      state: 'in_progress',
      completedAt: null,
      itemCounts: { total: 4, completed: 1 },
      attempt: { progress: 0.25 },
    });
  });

  it('keeps the words of the order when a page that shows them opens a lesson anyway', () => {
    const progress = new PreviewProgress();
    const shown = progress.over(ordered());
    progress.openAnyway(objections);
    progress.opened(answer(objections, link()));
    const now = progress.again(shown);
    expect(waiting(now)).toEqual([pricing, game]);
    expect(itemsOf(now).at(-1)?.opensAfter).toEqual({ id: pricing, title: 'Our pricing page' });
  });

  it('opens a lesson before its turn, and only that one', () => {
    const progress = new PreviewProgress();
    progress.openAnyway(game);
    expect(waiting(progress.over(ordered()))).toEqual([objections, pricing]);
  });

  describe('in an order, with a required lesson that waits for a later optional one', () => {
    const rule = {
      id: pricing,
      title: 'Our pricing page',
      condition: 'you pass or complete "Our pricing page"',
      alternatives: [pricing],
    };
    const course = (withStart: boolean) =>
      ordered(
        changed(outline(), (item) => {
          if (item.id === welcome && !withStart) {
            return null;
          }
          const isWaiting = item.id === objections;
          return {
            ...item,
            optional: item.id === pricing,
            ...(isWaiting && { opensAfter: rule }),
          } as MyItem;
        }),
      );
    const finish = (progress: PreviewProgress, id: string) => {
      progress.opened(answer(id, link()));
      progress.finish(id);
    };

    it('lets the order give way once nothing else is open, and brings it back', () => {
      const progress = new PreviewProgress();
      const both = 'you finish "Welcome" and you pass or complete "Our pricing page"';
      const first = progress.over(course(true));
      expect(waiting(first)).toEqual([objections, pricing, game]);
      expect(itemsOf(first)[1]?.opensAfter?.condition).toBe(both);
      finish(progress, welcome);
      expect(waiting(progress.over(course(true)))).toEqual([objections]);
      finish(progress, pricing);
      expect(waiting(progress.over(course(true)))).toEqual([game]);
    });

    it('closes a lesson again that was open at the start', () => {
      const progress = new PreviewProgress();
      expect(waiting(progress.over(course(false)))).toEqual([objections]);
      finish(progress, pricing);
      const seen = progress.over(course(false));
      expect(waiting(seen)).toEqual([game]);
      expect(itemsOf(seen).at(-1)?.opensAfter).toEqual({
        id: objections,
        title: 'Price objections',
      });
    });
  });

  describe('with the rule of a package', () => {
    const ruled = (alternatives: string[]) => {
      const before = { id: objections, title: 'Price objections', alternatives };
      const rule = { ...before, condition: 'you pass or complete "Price objections"' };
      const course = fresh(
        changed(outline(), (item) => (item.id === game ? { ...item, opensAfter: rule } : item)),
      );
      const progress = new PreviewProgress();
      const left = () => itemsOf(progress.over(course)).find(({ id }) => id === game)?.opensAfter;
      const finish = (id: string) => {
        progress.opened(answer(id, link()));
        progress.finish(id);
      };
      return { progress, rule, left, finish };
    };

    it('waits until every lesson it names is done in this tab', () => {
      const { rule, left, finish } = ruled([objections, pricing]);
      expect(left()).toEqual(rule);
      finish(pricing);
      expect(left()).toEqual(rule);
      finish(objections);
      expect(left()).toBeUndefined();
    });

    it('opens with one of two lessons when either is enough', () => {
      const progress = new PreviewProgress();
      const either = {
        ...{ id: objections, title: 'Price objections', condition: 'you pass one of them' },
        ...{ alternatives: [objections, pricing], enough: [[objections], [pricing]] },
      };
      const data = fresh(
        changed(outline(), (item) => (item.id === game ? { ...item, opensAfter: either } : item)),
      );
      expect(waiting(progress.over(data))).toEqual([game]);
      progress.opened(answer(objections, link()));
      progress.finish(objections);
      expect(waiting(progress.over(data))).toEqual([]);
    });

    it('opens the last lesson when a choice is met and only that one is still asked for', () => {
      const progress = new PreviewProgress();
      const both = {
        ...{ id: game, title: 'Practice', condition: 'you pass "Practice" and one of them' },
        ...{ alternatives: [welcome, objections, game] },
        enough: [
          [welcome, game],
          [objections, game],
        ],
      };
      const data = ordered(
        changed(outline(), (item) => ({
          ...item,
          ...(item.id === objections && { optional: true }),
          ...(item.id === pricing && { opensAfter: both }),
        })),
      );
      progress.opened(answer(welcome, link()));
      progress.finish(welcome);
      expect(waiting(progress.over(data))).toEqual([pricing]);
    });

    it('keeps the order when a rule names one lesson twice', () => {
      const twice = {
        ...{ id: game, title: 'Practice', condition: 'you pass two of them' },
        ...{ alternatives: [game, welcome] },
        enough: [[game, welcome], [game], [welcome, game]],
      };
      const data = ordered(
        changed(outline(), (item) => ({
          ...item,
          ...(item.id !== pricing && { optional: true }),
          ...(item.id === pricing && { opensAfter: twice }),
        })),
      );
      expect(waiting(new PreviewProgress().over(data))).toEqual([pricing, game]);
    });

    it('opens one before its turn, also one that is closed for good', () => {
      const { progress, rule, left, finish } = ruled([]);
      finish(objections);
      expect(left()).toEqual(rule);
      progress.openAnyway(game);
      expect(left()).toBeUndefined();
    });
  });

  it('keeps a lesson done when it is opened again', () => {
    const progress = new PreviewProgress();
    progress.opened(answer(pricing, link()));
    progress.finish(pricing);
    expect(progress.opened(answer(pricing, link())).attempt.completedAt).not.toBeNull();
  });

  it('counts a page that is done by opening it', () => {
    const progress = new PreviewProgress();
    progress.sentTo({ id: pricing, completion: { rule: 'on_open' } });
    progress.sentTo({ id: game, completion: { rule: 'on_confirm' } });
    const states = itemsOf(progress.over(ordered())).map(({ state }) => state);
    expect(states).toEqual(['not_started', 'not_started', 'completed', 'in_progress']);
    expect(progress.opened(answer(welcome, link(DONE))).attempt.completedAt).not.toBeNull();
  });

  it('completes the course with its last lesson', () => {
    const progress = new PreviewProgress();
    for (const id of Object.values(ITEMS)) {
      progress.opened(answer(id, link()));
      progress.finish(id);
    }
    const seen = progress.over(ordered());
    expect(seen.state).toBe('completed');
    expect(seen.completedAt).not.toBeNull();
    expect(waiting(seen)).toEqual([]);
  });
});

describe('a video in a preview', () => {
  // The answer's video takes 720 seconds and is done at 90 percent.
  const playing = () => {
    const progress = new PreviewProgress();
    progress.opened(answer(objections));
    return progress;
  };

  it('counts each part once, also over two times of playing it', () => {
    const progress = playing();
    expect(progress.watched(objections, report(360, [[0, 360]]))?.progress).toBe(0.5);
    expect(progress.opened(answer(objections)).resumePositionSeconds).toBe(360);
    const again = progress.watched(objections, report(700, [[0, 340]]));
    expect(again).toMatchObject({ progress: 0.5, completedAt: null, timeSpentSeconds: 700 });
    const more = progress.watched(objections, report(1000, [[340, 648]]));
    expect(more?.completedAt).not.toBeNull();
  });

  it('counts the play time where no parts are told', () => {
    expect(playing().watched(objections, report(600))?.completedAt).toBeNull();
    expect(playing().watched(objections, report(648))?.completedAt).not.toBeNull();
  });

  it('counts nothing while its author has not said how long it is', () => {
    const progress = new PreviewProgress();
    const { content } = itemAnswer();
    progress.opened(
      answer(objections, { content: { ...content, durationSeconds: null } as never }),
    );
    expect(progress.watched(objections, report(700, [[0, 700]]))).toMatchObject({
      progress: 0,
      completedAt: null,
    });
  });
});

it('knows no lesson that was not opened in this tab', () => {
  const progress = new PreviewProgress();
  expect(progress.finish(pricing)).toBeNull();
  expect(progress.watched(pricing, report(10))).toBeNull();
});
