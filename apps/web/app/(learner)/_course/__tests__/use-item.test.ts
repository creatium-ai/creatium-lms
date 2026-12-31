import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { attemptProgress } from '../../../../test/learning';
import { changed, done, ITEMS, outline } from '../../../../test/outline';
import { itemsOf } from '../outline-model';
import { useItem } from '../use-item';

it('reads the order once on completion and uses fresh package verdicts even during review', () => {
  const now = changed(outline(), (item) =>
    item.id === ITEMS.game ? { ...item, hasPrerequisites: true } : item,
  );
  const refresh = vi.fn();
  const change = vi.fn();
  const live = { now, refresh, change, midway: null, launched: vi.fn(), fail: vi.fn() };
  const item = itemsOf(now).find((lesson) => lesson.id === ITEMS.game);
  if (!item) {
    throw new Error('Missing package lesson');
  }
  const { result, rerender } = renderHook((lesson) => useItem(live, lesson), {
    initialProps: item,
  });
  const report = attemptProgress({ completedAt: '2026-12-05T10:00:00.000Z' });
  result.current.took(report);
  expect(refresh).toHaveBeenCalledTimes(1);
  rerender(done(item));
  result.current.took(report);
  expect(refresh).toHaveBeenCalledTimes(1);
  const failed = changed(now, (lesson) =>
    lesson.id === ITEMS.pricing
      ? {
          ...lesson,
          opensAfter: { id: item.id, title: item.title, condition: 'you pass the game' },
        }
      : lesson,
  );
  result.current.took(report, failed);
  expect(change.mock.lastCall?.[0](now)).toBe(failed);
  result.current.took(report, now);
  expect(change.mock.lastCall?.[0](failed)).toBe(now);
  expect(refresh).toHaveBeenCalledTimes(1);
});
