import type { CourseContent, LinkActivity } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ATTEMPT_ID, attemptProgress } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, itemAnswer, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem } from '../../../_api/my-outline';
import { confirmFinished, launchItem, readOutline } from '../../_client/learner-api';
import { THEMES } from '../../_themes';
import { Panel as RoomPanel } from '../../_themes/studio/Panel';
import { ItemView } from '../ItemView';
import { UnderFrame } from '../look';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readOutline: vi.fn(),
  confirmFinished: vi.fn(),
  launchItem: vi.fn(),
}));

const URL_OF_IT = 'https://lessons.example.org/1?embed=true';
const FINISHED = 'I have finished';
const NEW_TAB = 'Open it in a new tab.';
const PLAYS = 'autoplay; fullscreen';
const RECORDS = 'microphone; camera; autoplay; fullscreen; display-capture';
const PATHS = { signInPath: null, signOutPath: null };
const DONE = attemptProgress({ progress: 1, completedAt: '2026-12-06T10:00:00.000Z' });
type Link = Extract<CourseContent, { kind: 'link' }>;

function lesson(activity?: LinkActivity, rule: Link['completionRule'] = 'on_confirm', over = {}) {
  const shown = { activity, openIn: 'frame', completion: { rule }, ...over };
  const source = changed(outline(), (item) =>
    item.id === ITEMS.pricing ? ({ ...item, ...shown } as MyItem) : item,
  );
  return <ItemView outline={source} itemId={ITEMS.pricing} paths={PATHS} />;
}

function show(
  activity?: LinkActivity,
  rule?: Link['completionRule'],
  over = {},
  under?: HTMLElement,
) {
  return renderInTheme(<UnderFrame value={under}>{lesson(activity, rule, over)}</UnderFrame>);
}
const answers = (over: Partial<Link> = {}, attempt = attemptProgress()) => {
  const link = { kind: 'link', url: URL_OF_IT, completionRule: 'on_confirm', openIn: 'frame' };
  const content = { ...link, ...over } as Link;
  vi.mocked(launchItem).mockResolvedValue({ ok: true, data: itemAnswer({ content, attempt }) });
};
const refuses = (code: string, status: number) =>
  vi
    .mocked(launchItem)
    .mockResolvedValue({ ok: false, failure: { code, status, requestId: null } });
const press = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const frame = () => document.querySelector('iframe');

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  resetNavigation('/');
  [launchItem, confirmFinished].forEach((call) => vi.mocked(call).mockReset());
  vi.mocked(readOutline).mockReset().mockResolvedValue({ ok: true, data: outline() });
  answers();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a lesson shown inside the page, before it is started', () => {
  it.each([
    ['video', 'Start the video'],
    ['assessment', 'Start the assessment'],
    ['roleplay', 'Start the roleplay'],
    ['coach', 'Start coaching'],
    ['simulation', 'Start the simulation'],
    [undefined, 'Open the page'],
  ] as const)('of the type %s, says how it starts and starts nothing', (activity, name) => {
    show(activity);
    expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(frame()).toBeNull();
    expect(launchItem).not.toHaveBeenCalled();
  });

  it('is named by its label in the list', () => {
    show('assessment');
    expect(screen.getByRole('link', { name: /^Our pricing page Assessment/ })).toBeTruthy();
  });
});

describe.each(THEMES)('starting a lesson by keyboard in $name', ({ Panel }) => {
  async function start() {
    renderInTheme(<Panel>{lesson('video')}</Panel>);
    screen.getByRole('button', { name: 'Start the video' }).focus();
    await userEvent.keyboard('{Enter}');
  }

  it('moves focus to the frame when the lesson opens here', async () => {
    await start();
    expect(document.activeElement).toBe(screen.getByTitle('Our pricing page'));
  });

  it('moves focus to the new tab link when there is no frame', async () => {
    answers({ openIn: 'tab' });
    await start();
    expect(frame()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: NEW_TAB }));
    expect(screen.queryByText(/Nothing showing/)).toBeNull();
  });

  it.each([
    ['frame', URL_OF_IT],
    ['new tab', window.location.origin + '/lesson'],
  ])('keeps focus on a control chosen while waiting for the %s', async (target, url) => {
    const reply = Promise.withResolvers<Awaited<ReturnType<typeof launchItem>>>();
    vi.mocked(launchItem).mockReturnValueOnce(reply.promise);
    await start();
    await userEvent.tab({ shift: true });
    const selected = document.activeElement;
    expect(selected?.tagName).toBe('A');
    const content: Link = { kind: 'link', url, completionRule: 'on_confirm', openIn: 'frame' };
    await act(async () => reply.resolve({ ok: true, data: itemAnswer({ content }) }));
    expect(target === 'frame' ? frame() : screen.getByRole('link', { name: NEW_TAB })).toBeTruthy();
    expect(document.activeElement).toBe(selected);
  });
});

it.each([
  ['frame', window.location.hostname],
  ['tab', null],
  ['tab', 'training.example.org'],
] as const)(
  'names a Room lesson opening via %s without guessing its site (%s)',
  async (openIn, linkHost) => {
    renderInTheme(<RoomPanel>{lesson('video', 'on_confirm', { openIn, linkHost })}</RoomPanel>);
    if (openIn === 'frame') {
      await press('Start the video');
    }
    expect(screen.getByText('Open this lesson')).toBeTruthy();
    const suffix = linkHost ? ` at ${linkHost}` : '';
    expect(screen.getByText(`It opens in a new tab${suffix}.`)).toBeTruthy();
    expect(launchItem).not.toHaveBeenCalled();
  },
);

describe('a lesson shown inside the page, once started', () => {
  it('is a frame that cannot leave this page, and may use what a lesson needs', async () => {
    show('video');
    await press('Start the video');
    expect(frame()?.getAttribute('src')).toBe(URL_OF_IT);
    expect(frame()?.title).toBe('Our pricing page');
    expect(frame()?.getAttribute('sandbox')).toBe(
      'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation',
    );
    expect(frame()?.getAttribute('allow')).toBe(PLAYS);
    expect(frame()?.hasAttribute('allowfullscreen')).toBe(true);
    expect(frame()?.hasAttribute('data-wide')).toBe(true);
    expect(document.activeElement).toBe(frame());
  });

  it.each([
    ['video', PLAYS],
    ['assessment', PLAYS],
    [undefined, PLAYS],
    ['roleplay', RECORDS],
    ['coach', RECORDS],
    ['simulation', RECORDS],
  ] as const)(
    'as a %s, is given "%s" at most, and only when its author says so',
    async (activity, most) => {
      const begin = async (mayRecord?: boolean) => {
        answers({ activity, mayRecord });
        show(activity);
        await act(
          async () => void fireEvent.click(screen.getByRole('button', { name: /^(Start|Open)/ })),
        );
        const allow = frame()?.getAttribute('allow');
        cleanup();
        return allow;
      };
      expect(await begin()).toBe(PLAYS);
      expect(await begin(true)).toBe(most);
    },
  );

  it('is tall when it is not a video', async () => {
    show('assessment');
    await press('Start the assessment');
    expect(frame()?.hasAttribute('data-wide')).toBe(false);
  });

  it('can be opened in a new tab, for a site that refuses to be framed', async () => {
    show('video');
    await press('Start the video');
    const link = screen.getByRole('link', { name: NEW_TAB });
    expect(link.getAttribute('href')).toBe(URL_OF_IT);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('plays a YouTube link in its player, and opens its page in a new tab', async () => {
    const url = 'https://www.youtube.com/watch?v=abcDEF123_-';
    answers({ url });
    show('video');
    await press('Start the video');
    expect(frame()?.getAttribute('src')).toBe('https://www.youtube.com/embed/abcDEF123_-');
    expect(screen.getByRole('link', { name: NEW_TAB }).getAttribute('href')).toBe(url);
  });

  it('is done when the learner says so, and stays on screen', async () => {
    vi.mocked(confirmFinished).mockResolvedValue({ ok: true, data: DONE });
    show('video');
    expect(screen.queryByRole('button', { name: FINISHED })).toBeNull();
    await press('Start the video');
    screen.getByRole('button', { name: FINISHED }).focus();
    await press(FINISHED);
    expect(confirmFinished).toHaveBeenCalledWith(ATTEMPT_ID);
    expect(screen.getByText('Lesson completed')).toBeTruthy();
    expect(screen.queryByRole('button', { name: FINISHED })).toBeNull();
    expect(frame()).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: NEW_TAB }));
  });

  it('is done at once when opening it is enough', async () => {
    answers({ completionRule: 'on_open' }, DONE);
    show('video', 'on_open');
    await press('Start the video');
    expect(screen.getByText('Lesson completed')).toBeTruthy();
    expect(screen.queryByRole('button', { name: FINISHED })).toBeNull();
  });

  it('says so when the finish was not saved', async () => {
    const failure = { code: 'offline', status: 0, requestId: null };
    vi.mocked(confirmFinished).mockResolvedValue({ ok: false, failure });
    show('video');
    await press('Start the video');
    await press(FINISHED);
    expect(
      frame()?.parentElement?.contains(screen.getByText('That did not save. Try again.')),
    ).toBe(true);
  });

  it('keeps a failed save with the button when it moves under the frame', async () => {
    const under = document.createElement('div');
    const failure = { code: 'offline', status: 0, requestId: null };
    vi.mocked(confirmFinished).mockResolvedValue({ ok: false, failure });
    answers({ activity: 'coach' });
    show('coach', 'on_confirm', {}, under);
    await press('Start coaching');
    const finish = within(under).getByRole('button', { name: FINISHED });
    await act(async () => void fireEvent.click(finish));
    expect(within(under).getByText('That did not save. Try again.')).toBeTruthy();
    expect(frame()).toBeTruthy();
  });
});

describe('a lesson that cannot be shown inside the page', () => {
  it('never frames a page of this site, which would run with the learner signed in', async () => {
    answers({ url: `${window.location.origin}/admin` });
    show('video');
    await press('Start the video');
    expect(frame()).toBeNull();
    expect(screen.getByRole('link', { name: NEW_TAB })).toBeTruthy();
  });

  it('starts nothing for a page of this site, and offers the new tab instead', async () => {
    show('video', 'on_open', { linkHost: window.location.hostname });
    await press('Start the video');
    expect(launchItem).not.toHaveBeenCalled();
    expect(screen.queryByText('Lesson completed')).toBeNull();
    expect(screen.getByRole('button', { name: /^Open the page/ })).toBeTruthy();
  });

  it.each([
    ['not_started', 'Start the video', 'Open the page'],
    ['in_progress', 'Continue', 'Open the page again'],
  ] as const)(
    'moves focus to the new-tab action for a %s same-site lesson',
    async (state, start, open) => {
      show('video', 'on_confirm', {
        linkHost: window.location.hostname,
        state,
        attempt: state === 'in_progress' ? attemptProgress() : null,
      });
      screen.getByRole('button', { name: start }).focus();
      await press(start);

      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: `${open} (opens in a new tab)` }),
      );
      expect(screen.queryByRole('button', { name: FINISHED }) !== null).toBe(
        state === 'in_progress',
      );
      expect(launchItem).not.toHaveBeenCalled();
      expect(confirmFinished).not.toHaveBeenCalled();
    },
  );

  it('keeps focus on another control when the same-site action appears', async () => {
    show('video', 'on_confirm', { linkHost: window.location.hostname });
    const start = screen.getByRole('button', { name: 'Start the video' });
    const other = document.createElement('button');
    document.body.append(other);
    try {
      await act(async () => {
        start.focus();
        fireEvent.click(start);
        other.focus();
      });
      expect(screen.getByRole('button', { name: /^Open the page/ })).toBeTruthy();
      expect(document.activeElement).toBe(other);
    } finally {
      other.remove();
    }
  });

  it('is started only as a frame, and drawn anew when its author chose a new tab', async () => {
    refuses('conflict', 409);
    vi.mocked(readOutline).mockResolvedValue({ ok: true, data: outline() });
    show('video', 'on_open');
    await press('Start the video');
    expect(launchItem).toHaveBeenCalledWith(expect.any(String), ITEMS.pricing, 'frame');
    expect(frame()).toBeNull();
    expect(screen.queryByText('Lesson completed')).toBeNull();
    expect(screen.getByRole('button', { name: /^Open the page/ })).toBeTruthy();
  });

  it('can be tried again when the server was busy, and says when it is gone', async () => {
    refuses('internal', 500);
    show('video');
    await press('Start the video');
    expect(screen.getByText('It could not start. Try again.')).toBeTruthy();
    refuses('not_enrolled', 403);
    await press('Start the video');
    expect(screen.queryByRole('button', { name: 'Start the video' })).toBeNull();
  });
});
