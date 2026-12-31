import { describe, expect, it } from 'vitest';
import { attemptProgress } from '../../../../test/learning';
import { changed, done, inOrder, ITEMS, outline } from '../../../../test/outline';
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

  it('offers an open optional lesson only while every required one waits', () => {
    const { welcome, objections, pricing, game } = ITEMS;
    const after = (id: string) => ({ opensAfter: { id, title: 'Before', condition: 'you pass' } });
    // Both required lessons wait for the video, and the video for the package.
    const waiting: Record<string, object> = {
      [welcome]: { state: 'not_started', ...after(objections) },
      [objections]: { optional: true, ...after(game) },
      [pricing]: after(objections),
      [game]: { optional: true },
    };
    const data = changed(outline(), (item) => ({ ...item, ...waiting[item.id] }) as typeof item);
    expect([openNext(data)?.id, nextItemOf(toCourse(data, null))?.id]).toEqual([game, game]);

    const opened = changed(data, (item) =>
      item.id === pricing ? { ...item, opensAfter: undefined } : item,
    );
    expect([openNext(opened)?.id, nextItemOf(toCourse(opened, null))?.id]).toEqual([
      pricing,
      pricing,
    ]);

    const finished = changed(data, (item) => (item.optional ? item : done(item)));
    expect(openNext(finished)).toBeUndefined();
    expect(nextItemOf(toCourse(finished, null))).toBeUndefined();
  });

  it('offers an optional lesson in its place when a later required one needs it', () => {
    // The one between them can close it for good.
    const opensAfter = { id: ITEMS.objections, title: 'Test', condition: 'you pass "Test"' };
    const data = changed(outline(), (item) => ({
      ...item,
      ...(item.id === ITEMS.objections && { optional: true }),
      ...(item.id === ITEMS.game && { opensAfter }),
    }));
    const next = (from: typeof data) => [openNext(from)?.id, nextItemOf(toCourse(from, null))?.id];
    expect(next(data)).toEqual([ITEMS.objections, ITEMS.objections]);
    const free = changed(data, (item) => ({ ...item, opensAfter: undefined }));
    expect(next(free)).toEqual([ITEMS.pricing, ITEMS.pricing]);
  });

  it('offers a failed test again while a required lesson waits for its pass', () => {
    const { welcome, objections, pricing, game } = ITEMS;
    const after = (...alternatives: string[]) => ({
      opensAfter: {
        id: alternatives[0],
        title: 'Test',
        condition: 'you pass "Test"',
        alternatives,
      },
    });
    const next = (before: string[]) => {
      const data = changed(outline(), (item) => {
        if (item.id === objections) {
          return { ...item, ...after(...before) } as typeof item;
        }
        return item.id === pricing ? done(item) : { ...item, optional: item.id === game };
      });
      return [openNext(data)?.id, nextItemOf(toCourse(data, null))?.id];
    };
    // A fail completes the test, and the server goes on asking for a pass.
    expect(next([pricing])).toEqual([pricing, pricing]);
    // One that was never done comes first.
    expect(next([welcome, game])).toEqual([game, game]);
  });

  it('has nothing to offer when a required lesson is closed for good', () => {
    const opensAfter = { id: ITEMS.welcome, title: 'Welcome', condition: 'x', alternatives: [] };
    const data = changed(outline(), (item) => {
      const closed = item.id === ITEMS.objections;
      return closed ? { ...item, opensAfter } : { ...item, optional: true };
    });
    expect(openNext(data)).toBeUndefined();
    expect(nextItemOf(toCourse(data, null))).toBeUndefined();
  });

  it('open the next as soon as one is finished, and not when it is started', () => {
    const started = withAttemptAt(inOrder(), ITEMS.objections, attemptProgress());
    expect(waits(started)).toEqual(waits(inOrder()));
    const completed = attemptProgress({ progress: 1, completedAt: '2026-12-06T10:00:00.000Z' });
    const finished = withAttemptAt(inOrder(), ITEMS.objections, completed);
    expect(waits(finished)).toEqual([null, null, null, 'Our pricing page']);
  });
});
