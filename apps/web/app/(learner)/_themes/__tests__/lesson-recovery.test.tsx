import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptProgress, COURSE_ID } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, done, inOrder, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyOutline } from '../../../_api/my-outline';
import { confirmFinished, readOutline } from '../../_client/learner-api';
import { ItemView } from '../../_course/ItemView';
import { toCourse } from '../../_learning/from-outline';
import { THEMES } from '../index';

// A single VM worker may have loaded the player with a different API mock.
vi.hoisted(() => vi.resetModules());

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  confirmFinished: vi.fn(),
  readOutline: vi.fn(),
}));

const PATHS = { signInPath: null, signOutPath: null };
const ITEM = `/courses/${COURSE_ID}/items`;
const FINISH = 'I have finished';
const LOST = { ok: false, failure: { code: 'offline', status: 0, requestId: null } } as const;
const attempt = attemptProgress({ attemptId: '4d5e6f7a-0000-4000-8000-000000000099' });
const finished = { ...attempt, progress: 1, completedAt: '2026-12-06T10:00:00.000Z' };
const finish = () => act(async () => screen.getByRole('button', { name: FINISH }).click());
const destination = (name: string) => screen.getByRole('link', { name }).getAttribute('href');

// The first two are done. The game waits for the page being read.
const reading = changed(inOrder(outline({ itemCounts: { total: 4, completed: 2 } })), (item) => {
  if (item.id === ITEMS.objections) {
    return done(item);
  }
  return item.id === ITEMS.pricing
    ? { ...item, opensAfter: undefined, state: 'in_progress', attempt }
    : item;
});

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  resetNavigation(`${ITEM}/${ITEMS.pricing}`);
  vi.mocked(confirmFinished).mockReset().mockResolvedValueOnce(LOST);
  vi.mocked(readOutline).mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe.each(THEMES)('returning to a lesson in $name', ({ Course, Panel }) => {
  const show = (source: MyOutline, itemId: string) =>
    renderInTheme(
      <Panel>
        <ItemView outline={source} itemId={itemId} paths={PATHS} />
      </Panel>,
    );

  it('can resume a game started before the previous lesson became locked', () => {
    const source = changed(inOrder(outline({ coverVersion: 'v1' })), (item) =>
      item.id === ITEMS.game
        ? { ...item, opensAfter: undefined, state: 'in_progress', attempt }
        : item,
    );
    renderInTheme(<Course course={toCourse(source, null)} />);
    const practice = screen.queryByRole('button', { name: /Practice/, expanded: false });
    if (practice) {
      fireEvent.click(practice);
    }
    expect(destination('Continue Pricing game')).toBe(`${ITEM}/${ITEMS.game}`);
    expect(screen.queryByRole('link', { name: /Our pricing page/ })).toBeNull();
  });

  it('names the locked prerequisite and points to the first lesson that can open', () => {
    show(inOrder(), ITEMS.game);
    expect(screen.getByText('Opens after Our pricing page.')).toBeTruthy();
    expect(destination('Go to Price objections')).toBe(`${ITEM}/${ITEMS.objections}`);
    expect(screen.queryByRole('link', { name: /Our pricing page/ })).toBeNull();
  });

  it('keeps retry available without claiming failure when the outline cannot be read', async () => {
    vi.mocked(readOutline).mockResolvedValue(LOST);
    show(reading, ITEMS.pricing);
    await finish();
    expect(screen.getByText('We could not confirm completion. Try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: FINISH })).toHaveProperty('disabled', false);
    expect(confirmFinished).toHaveBeenCalledTimes(1);
  });

  it('can retry a lost finish even though the previous lesson is already complete', async () => {
    vi.mocked(readOutline).mockResolvedValue({ ok: true, data: reading });
    vi.mocked(confirmFinished).mockResolvedValue({ ok: true, data: finished });
    show(reading, ITEMS.pricing);
    await finish();
    expect(screen.getByText('That did not save. Try again.')).toBeTruthy();
    await finish();
    expect(confirmFinished).toHaveBeenLastCalledWith(attempt.attemptId);
    expect(screen.queryByText('That did not save. Try again.')).toBeNull();
    expect(screen.queryByRole('button', { name: FINISH })).toBeNull();
  });

  it('recognizes a lost finish by lesson ID even after the lessons change order', async () => {
    const saved = changed(reading, (item) =>
      item.id === ITEMS.pricing
        ? { ...done(item), attempt: finished }
        : { ...item, opensAfter: undefined },
    );
    const modules = saved.modules.map((module) => ({
      ...module,
      items: [...module.items].reverse(),
    }));
    vi.mocked(readOutline).mockResolvedValue({
      ok: true,
      data: { ...saved, modules, itemCounts: { total: 4, completed: 3 } },
    });
    show(reading, ITEMS.pricing);
    await finish();
    const status = screen.getAllByRole('status').find((node) => node.querySelector('time'));
    expect(status?.querySelector('time')?.dateTime).toBe(finished.completedAt);
    expect(screen.queryByRole('button', { name: FINISH })).toBeNull();
    expect(confirmFinished).toHaveBeenCalledTimes(1);
  });
});
