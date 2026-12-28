import { describe, expect, it } from 'vitest';
import { attemptProgress } from '../../../../test/learning';
import { changed, inOrder, ITEMS, outline } from '../../../../test/outline';
import { itemsOf, openNext, withAttemptAt } from '../../_course/outline-model';
import { toCourse } from '../from-outline';
import { nextItemOf } from '../model';

const waits = (data: ReturnType<typeof inOrder>) =>
  itemsOf(data).map((item) => item.opensAfter?.title ?? null);
const lessons = (data: ReturnType<typeof inOrder>) =>
  toCourse(data, null).modules.flatMap((module) => module.items);

describe('lessons that open in order', () => {
  it('carry what each one waits for to the course screen', () => {
    expect(lessons(inOrder()).map((item) => item.opensAfter)).toEqual([
      undefined,
      undefined,
      'Price objections',
      'Our pricing page',
    ]);
    expect(lessons(outline()).some((item) => 'opensAfter' in item)).toBe(false);
  });

  it('keeps the whole condition for themes and skips a locked first choice', () => {
    const opensAfter = {
      id: ITEMS.game,
      title: 'Pricing game',
      condition: 'you pass Pricing game',
      alternatives: [ITEMS.game],
    };
    const data = changed(outline(), (item) =>
      item.id === ITEMS.objections ? { ...item, opensAfter } : item,
    );
    expect(lessons(data)[1]?.condition).toBe('Opens when you pass Pricing game');
    expect(nextItemOf(toCourse(data, null))?.id).toBe(ITEMS.pricing);
  });
  it('never offer one that waits as the next to do', () => {
    const onlyLocked = toCourse(inOrder(), null).modules.slice(1);
    expect(nextItemOf({ modules: onlyLocked })).toBeUndefined();
    expect(nextItemOf(toCourse(inOrder(), null))?.id).toBe(ITEMS.objections);
  });

  it('send someone at a locked one to the first still to do that opens', () => {
    expect(openNext(inOrder())?.id).toBe(ITEMS.objections);
  });

  it('open the next as soon as one is finished, and not when it is started', () => {
    const started = withAttemptAt(inOrder(), ITEMS.objections, attemptProgress());
    expect(waits(started)).toEqual(waits(inOrder()));
    const done = attemptProgress({ progress: 1, completedAt: '2026-12-06T10:00:00.000Z' });
    const finished = withAttemptAt(inOrder(), ITEMS.objections, done);
    expect(waits(finished)).toEqual([null, null, null, 'Our pricing page']);
  });
});
