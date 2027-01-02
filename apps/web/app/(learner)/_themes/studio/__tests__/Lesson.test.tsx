import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../test/learning';
import { resetNavigation } from '../../../../../test/next-navigation';
import {
  changed,
  coached,
  done,
  itemAnswer,
  ITEMS,
  only,
  outline,
} from '../../../../../test/outline';
import { renderInTheme } from '../../../../../test/render';
import { launchItem } from '../../../_client/learner-api';
import { ItemView } from '../../../_course/ItemView';
import { LessonsIn } from '../../../_course/look';
import { useNotedPresses } from '../../../_course/opened-by-press';
import { itemPath } from '../../../_ui/routes';
import { Lesson } from '../Lesson';

vi.mock('next/navigation', async () => {
  const { navigation, navigationMock } = await import('../../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => navigation };
});
vi.mock('../../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../../_client/learner-api')),
  launchItem: vi.fn(),
  sendProgress: vi.fn(),
}));

const COURSE = `/courses/${COURSE_ID}`;
const PATHS = { signInPath: null, signOutPath: null };
const show = (itemId: string, source = outline()) =>
  act(async () =>
    renderInTheme(
      <LessonsIn frame={Lesson}>
        <ItemView outline={source} itemId={itemId} paths={PATHS} />
      </LessonsIn>,
    ),
  );
/** The page the learner comes from, with a link to each lesson. */
function Before() {
  useNotedPresses();
  return [ITEMS.objections, ITEMS.pricing].map((id) => (
    <a key={id} href={itemPath(COURSE_ID, id)} onClick={(event) => event.preventDefault()}>
      {id}
    </a>
  ));
}
const press = (id: string) => {
  render(<Before />);
  fireEvent.click(screen.getByText(id));
  cleanup();
  window.history.pushState(null, '', itemPath(COURSE_ID, id));
};
const comeBackTo = (id: string) => {
  render(<Before />);
  window.history.replaceState(null, '', itemPath(COURSE_ID, id));
  window.dispatchEvent(new PopStateEvent('popstate'));
  cleanup();
};

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  vi.stubGlobal('BroadcastChannel', undefined);
  HTMLMediaElement.prototype.pause = vi.fn();
  HTMLMediaElement.prototype.load = vi.fn();
  resetNavigation(COURSE);
  vi.mocked(launchItem).mockReset().mockResolvedValue({ ok: true, data: itemAnswer() });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a lesson in the Room', () => {
  it('is the player and a way back, without the list of the course', async () => {
    await show(ITEMS.objections);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Price objections');
    expect(screen.queryByRole('navigation')).toBeNull();
    const back = screen.getByRole('link', { name: 'Close and go back to Sales onboarding' });
    expect(back.getAttribute('href')).toBe(COURSE);
    expect(screen.getAllByRole('link', { hidden: true })).toEqual([back]);
    expect(screen.getByText('Watch 90% to complete')).toBeTruthy();
  });

  it('plays its video at once for a learner who opened it', async () => {
    press(ITEMS.objections);
    await show(ITEMS.objections);
    expect(launchItem).toHaveBeenCalledTimes(1);
    expect(document.querySelector('video')).not.toBeNull();
  });

  it('plays the next lesson of the course too, and one that is already finished', async () => {
    const [, video] = outline().modules.flatMap(({ items }) => items);
    const two = changed(outline(), (item) =>
      item.id === ITEMS.pricing ? done({ ...video!, id: item.id }) : item,
    );
    press(ITEMS.objections);
    await show(ITEMS.objections, two);
    cleanup();
    press(ITEMS.pricing);
    await show(ITEMS.pricing, two);
    expect(launchItem).toHaveBeenCalledTimes(2);
    expect(vi.mocked(launchItem).mock.lastCall).toContain(ITEMS.pricing);
  });

  it('waits for a press after Back or Forward, although the learner pressed before', async () => {
    // What a browser says for the rest of a visit, once anything was pressed.
    vi.stubGlobal('navigator', { ...navigator, userActivation: { hasBeenActive: true } });
    press(ITEMS.objections);
    await show(ITEMS.objections);
    cleanup();
    vi.mocked(launchItem).mockClear();
    comeBackTo(ITEMS.objections);
    await show(ITEMS.objections);
    expect(launchItem).not.toHaveBeenCalled();
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Play video' })));
    expect(launchItem).toHaveBeenCalledTimes(1);
  });

  it('waits for a press where the page was loaded anew', async () => {
    window.history.replaceState(null, '', itemPath(COURSE_ID, ITEMS.objections));
    await show(ITEMS.objections);
    expect(launchItem).not.toHaveBeenCalled();
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Play video' })));
    expect(document.querySelector('video')).not.toBeNull();
  });

  it('says when it was completed', async () => {
    await show(ITEMS.welcome, changed(outline(), done));
    // The player has a status line of its own, empty here.
    const said = screen.getAllByRole('status').map((line) => line.textContent);
    expect(said).toContainEqual(expect.stringMatching(/^Completed on /));
  });

  it('is left by an arrow where the learner talks', async () => {
    const coach = changed(outline(), (item) => (item.id === ITEMS.game ? coached(item) : item));
    await show(ITEMS.game, coach);
    const back = screen.getByRole('link', { name: 'Back to Sales onboarding' });
    expect(back.getAttribute('href')).toBe(COURSE);
    expect(screen.getAllByRole('link', { hidden: true })).toEqual([back]);
  });
});

describe('the line under a lesson', () => {
  const line = () =>
    document.querySelector('[data-lesson] > :last-child > :last-child p:not([role])')?.textContent;
  const OPEN = { endsAt: '2099-01-14T23:59:59.000Z' };
  const CLOSED = { endsAt: '2020-01-14T23:59:59.000Z', ended: true, available: false };
  const dueAt = '2099-01-10T23:59:59.000Z';

  it.each([
    ['only the day access ends', ITEMS.pricing, OPEN, 'Open until Jan 14, 2099'],
    [
      'after how it is completed',
      ITEMS.objections,
      OPEN,
      'Watch 90% to complete · Open until Jan 14, 2099',
    ],
    [
      'after the day it is due',
      ITEMS.pricing,
      { ...OPEN, dueAt },
      'Due January 10 · Open until Jan 14, 2099',
    ],
  ])('has a dot between two things only: %s', async (_name, itemId, over, said) => {
    // Alone in its course: only then does a lesson say when the course is due.
    await show(itemId, only(itemId, outline(over)));
    expect(line()).toBe(said);
  });

  it('leaves it to the panel to say that access ended', async () => {
    await show(ITEMS.pricing, outline(CLOSED));
    expect(screen.getAllByText(/Your access ended on Jan 14, 2020/)).toHaveLength(1);
    expect(line()).toBe('');
  });
});
