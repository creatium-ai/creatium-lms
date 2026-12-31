import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, inOrder, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyOutline } from '../../../_api/my-outline';
import { launchItem, readOutline } from '../../_client/learner-api';
import { ItemView } from '../ItemView';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readOutline: vi.fn(),
  launchItem: vi.fn(),
  sendProgress: vi.fn(),
}));

const ITEM = `/courses/${COURSE_ID}/items`;
const PATHS = { signInPath: null, signOutPath: null };
const show = (itemId: string, source: MyOutline) =>
  renderInTheme(<ItemView outline={source} itemId={itemId} paths={PATHS} />);
const list = () => within(screen.getByRole('navigation', { name: 'Curriculum' }));

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  vi.stubGlobal('BroadcastChannel', undefined);
  Element.prototype.scrollIntoView = vi.fn();
  resetNavigation(`${ITEM}/${ITEMS.pricing}`);
  vi.mocked(launchItem).mockReset();
  vi.mocked(readOutline).mockReset().mockResolvedValue({ ok: true, data: inOrder() });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a locked lesson opened by its address', () => {
  it('offers no next step for an exclusion', () => {
    const opensAfter = {
      id: ITEMS.pricing,
      title: 'Pricing',
      condition: 'You already completed "Pricing"',
      alternatives: [],
    };
    show(
      ITEMS.game,
      changed(outline(), (item) => (item.id === ITEMS.game ? { ...item, opensAfter } : item)),
    );
    expect(screen.getByText('You already completed "Pricing".')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Go to/ })).toBeNull();
  });
  it('names alternatives and links to a relevant open lesson even if another comes first', () => {
    const title = 'you pass Our pricing page or complete Welcome';
    const opensAfter = {
      id: ITEMS.pricing,
      title: 'Our pricing page',
      condition: title,
      alternatives: [ITEMS.pricing],
    };
    show(
      ITEMS.game,
      changed(outline(), (item) => (item.id === ITEMS.game ? { ...item, opensAfter } : item)),
    );
    expect(screen.getByText('Opens when ' + title + '.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to Our pricing page' }).getAttribute('href')).toBe(
      ITEM + '/' + ITEMS.pricing,
    );
    expect(launchItem).not.toHaveBeenCalled();
  });
  it('says what it opens after, leads to the right lesson and starts nothing', () => {
    show(ITEMS.pricing, inOrder());
    expect(screen.getByText('This lesson is not open yet')).toBeTruthy();
    expect(screen.getByText('Opens after Price objections.')).toBeTruthy();
    const go = screen.getByRole('link', { name: 'Go to Price objections' });
    expect(go.getAttribute('href')).toBe(`${ITEM}/${ITEMS.objections}`);
    expect(screen.queryByRole('button', { name: /finished/i })).toBeNull();
    expect(launchItem).not.toHaveBeenCalled();
  });
});

describe('a file lesson that is locked', () => {
  const asFile = (source: MyOutline) =>
    changed(source, (item) =>
      item.id === ITEMS.pricing
        ? ({ ...item, kind: 'file', completion: { rule: 'on_confirm' } } as typeof item)
        : item,
    );
  const expectNoWayIn = () => {
    expect(screen.getByText('This lesson is not open yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /open|download|finished/i })).toBeNull();
    expect(document.querySelector('iframe, a[href*="/file"]')).toBeNull();
  };

  it('says what it opens after, and gives no way to the file', () => {
    show(ITEMS.pricing, asFile(inOrder()));
    expectNoWayIn();
    expect(launchItem).not.toHaveBeenCalled();
  });

  it('turns into the message when the order was set just before it was opened', async () => {
    vi.mocked(launchItem).mockResolvedValue({
      ok: false,
      failure: { code: 'opens_after', status: 409, requestId: null },
    });
    vi.mocked(readOutline).mockResolvedValue({ ok: true, data: asFile(inOrder()) });
    await act(async () => void show(ITEMS.pricing, asFile(outline())));
    expectNoWayIn();
  });
});

describe('a lesson that got locked while its page stood open', () => {
  it('turns into the message when the server refuses to start it', async () => {
    vi.mocked(launchItem).mockResolvedValue({
      ok: false,
      failure: { code: 'opens_after', status: 409, requestId: null },
    });
    // The video can be opened on the page as it was read; the order was set just after.
    vi.mocked(readOutline).mockResolvedValue({ ok: true, data: inOrder(outline()) });
    show(ITEMS.game, outline());
    await act(async () => screen.getByRole('button', { name: 'Start the lesson' }).click());
    expect(screen.getByText('This lesson is not open yet')).toBeTruthy();
  });
});

describe('the list beside the player', () => {
  it('has no link for the locked lesson that is on screen either', () => {
    show(ITEMS.pricing, inOrder());
    expect(list().queryByRole('link', { name: /Our pricing page/ })).toBeNull();
    expect(document.querySelector('[aria-current="true"]')?.textContent).toContain('Locked.');
  });

  it('shows a locked lesson with what it waits for, and no link', async () => {
    show(ITEMS.objections, inOrder());
    await act(async () =>
      list()
        .getByRole('button', { name: /^Practice/ })
        .click(),
    );
    expect(list().queryByRole('link', { name: /Our pricing page/ })).toBeNull();
    const row = list().getByText('Our pricing page').closest('li')!;
    expect(row.textContent).toContain('Locked. Opens after Price objections');
  });

  it('offers no next lesson while that one is locked', () => {
    show(ITEMS.objections, inOrder());
    expect(screen.queryByRole('link', { name: /^Next lesson/ })).toBeNull();
    cleanup();
    show(ITEMS.objections, outline());
    expect(screen.getByRole('link', { name: /^Next lesson/ })).toBeTruthy();
  });
});

describe('a lesson begun before the order was switched on', () => {
  const lockedBoth = changed(inOrder(), (item) =>
    item.id === ITEMS.objections
      ? { ...item, opensAfter: { id: ITEMS.welcome, title: 'Welcome' } }
      : item,
  );
  const begun = changed(lockedBoth, (item) =>
    item.id === ITEMS.pricing ? { ...item, state: 'in_progress', opensAfter: undefined } : item,
  );

  it('offers no way back to a locked one, and no row when neither side opens', () => {
    show(ITEMS.pricing, begun);
    expect(screen.queryByRole('link', { name: /^Previous lesson/ })).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Previous and next item' })).toBeNull();
  });

  it('keeps the way on where only the one before is locked', () => {
    show(
      ITEMS.pricing,
      changed(begun, (item) =>
        item.id === ITEMS.game ? { ...item, opensAfter: undefined } : item,
      ),
    );
    expect(screen.queryByRole('link', { name: /^Previous lesson/ })).toBeNull();
    expect(screen.getByRole('link', { name: /^Next lesson/ })).toBeTruthy();
  });
});
