import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AttemptProgress, LaunchResponse, MyCourse } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ATTEMPT_ID,
  attemptProgress,
  COURSE_ID,
  LAUNCH_ID,
  launchAnswer,
  myCourse,
  playback,
  uploadedLaunch,
} from '../../../../test/learning';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import {
  launch,
  readCourse,
  renewPlayback,
  sendProgress,
  type ClientResult,
} from '../../_client/learner-api';
import { openTabChannel, type TabChannel, type TabMessage } from '../../_player/takeover';
import { CourseView } from '../CourseView';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readCourse: vi.fn(),
  confirmFinished: vi.fn(),
  launch: vi.fn(),
  sendProgress: vi.fn(),
  renewPlayback: vi.fn(),
}));
vi.mock('../../_player/takeover', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_player/takeover')),
  openTabChannel: vi.fn(),
}));

const DONE = '2026-12-05T10:00:00.000Z';
const START = 'Play video';
const COMPLETED = 'Course completed';
const NOT_SAVED = 'Not saved yet. Trying again.';
const PATHS = { signInPath: null, signOutPath: null };
type Answer = ClientResult<AttemptProgress>;
const ok = (over: Partial<AttemptProgress> = {}): Answer => ({
  ok: true,
  data: attemptProgress(over),
});
const refused = (code: string, status: number, requestId: string | null = null) => ({
  ok: false as const,
  failure: { code, status, requestId },
});
const launches = (result: ClientResult<LaunchResponse> = { ok: true, data: launchAnswer() }) =>
  vi.mocked(launch).mockResolvedValue(result);
const show = (course: MyCourse = myCourse()) =>
  renderInTheme(<CourseView course={course} paths={PATHS} />);
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const video = () => {
  const found = document.querySelector('video');
  if (found === null) {
    throw new Error('no video');
  }
  return found;
};
const readCourseAnswers = (course: MyCourse) =>
  vi.mocked(readCourse).mockResolvedValue({ ok: true, data: course });
const returnToVideo = async () => {
  window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  await pass(0);
};

it.each([
  [
    'access expired',
    { ok: true as const, data: { ...myCourse(), ended: true, available: false } },
    'This course has closed for you',
  ],
  [
    'enrollment was removed',
    refused('not_enrolled', 403),
    'You are no longer enrolled in this course',
  ],
])('removes a paused video on return when %s', async (_case, answer, title) => {
  show();
  await begin();
  expect(video().paused).toBe(true);
  vi.mocked(readCourse).mockResolvedValueOnce(answer);

  await returnToVideo();

  expect(readCourse).toHaveBeenCalledTimes(1);
  expect(sendProgress).not.toHaveBeenCalled();
  expect(document.querySelector('video')).toBeNull();
  expect(screen.getByRole('heading', { name: title })).toBeTruthy();
  // The message is narrower than the page. It has focus, and stands in the middle.
  const { display, justifyItems } = getComputedStyle(document.activeElement as HTMLElement);
  expect([display, justifyItems]).toEqual(['grid', 'center']);
});

it.each([
  [401, 'unauthenticated'],
  [500, 'internal'],
] as const)('keeps the same video playing after a %s return read', async (status, code) => {
  show();
  await begin();
  await play(2);
  const player = video();
  const pauses = vi.mocked(HTMLMediaElement.prototype.pause).mock.calls.length;
  vi.mocked(readCourse).mockResolvedValueOnce(refused(code, status));

  await returnToVideo();

  expect(readCourse).toHaveBeenCalledTimes(1);
  expect(document.querySelector('video')).toBe(player);
  expect(player.currentTime).toBe(2);
  expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(pauses);
  expect(screen.queryByRole('heading', { name: 'You are signed out' })).toBeNull();
  expect(sendProgress).not.toHaveBeenCalled();

  await play(1);
  fireEvent.pause(player);
  await pass(0);
  expect(launch).toHaveBeenCalledTimes(1);
  expect(sendProgress).toHaveBeenCalledExactlyOnceWith(
    ATTEMPT_ID,
    expect.objectContaining({ positionSeconds: 3, watchedSeconds: 3 }),
  );
});

it('ends a watched video without a final progress report when the return read says access ended', async () => {
  show();
  await begin();
  await play(2);
  vi.mocked(sendProgress).mockResolvedValueOnce(refused('offline', 0));
  fireEvent.pause(video());
  await pass(0);
  expect(sendProgress).toHaveBeenCalledTimes(1);
  readCourseAnswers({ ...myCourse(), ended: true, available: false });

  await returnToVideo();

  expect(document.querySelector('video')).toBeNull();
  expect(sendProgress).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/latest work here may not have been saved/)).toBeTruthy();
});

function accessReadLater() {
  let finishRead: (answer: ClientResult<MyCourse>) => void = () => undefined;
  vi.mocked(readCourse).mockReturnValueOnce(
    new Promise((resolve) => {
      finishRead = resolve;
    }),
  );
  return (answer: ClientResult<MyCourse>) => act(async () => finishRead(answer));
}

it('keeps a paused video when a newer access read succeeds before an older refusal', async () => {
  const finishRead = accessReadLater();
  show();
  await begin();
  const player = video();
  await returnToVideo();
  await returnToVideo();
  await finishRead(refused('not_enrolled', 403));

  expect(readCourse).toHaveBeenCalledTimes(2);
  expect(document.querySelector('video')).toBe(player);
  expect(sendProgress).not.toHaveBeenCalled();
});

it('keeps the video when a progress report is accepted after the return read began', async () => {
  const finishRead = accessReadLater();
  show();
  await begin();
  const player = video();
  await returnToVideo();
  vi.mocked(sendProgress).mockResolvedValueOnce(ok({ timeSpentSeconds: 2 }));
  await play(2);
  fireEvent.pause(player);
  await pass(0);
  expect(sendProgress).toHaveBeenCalledTimes(1);

  await finishRead(refused('not_enrolled', 403));

  expect(document.querySelector('video')).toBe(player);
  expect(readCourse).toHaveBeenCalledTimes(1);
});
const bar = () => screen.getByRole('progressbar', { name: 'Your progress' });

/** Presses the cover's button and waits for the browser's player to be on the page. */
async function begin(name = START) {
  fireEvent.click(screen.getByRole('button', { name }));
  await pass(0);
}

const loaded = new WeakSet<HTMLVideoElement>();

/** The browser's player says it is playing and moves on for this long. */
async function play(seconds: number) {
  const player = video();
  if (!loaded.has(player)) {
    loaded.add(player);
    fireEvent(player, new Event('loadedmetadata'));
  }
  Object.defineProperty(player, 'paused', { value: false, configurable: true });
  await act(async () => {
    fireEvent(player, new Event('playing'));
  });
  for (let step = 0; step < seconds; step += 1) {
    player.currentTime += 1;
    await pass(1000);
    fireEvent(player, new Event('timeupdate'));
  }
}

let turned: EventTarget;
const reveal = vi.fn();
const turnPhone = () => act(() => void turned.dispatchEvent(new Event('change')));

beforeEach(() => {
  vi.useFakeTimers();
  turned = new EventTarget();
  vi.stubGlobal('matchMedia', () => turned);
  Element.prototype.scrollIntoView = reveal.mockReset();
  resetNavigation(`/courses/${COURSE_ID}`);
  vi.mocked(openTabChannel).mockReset().mockReturnValue(null);
  vi.mocked(readCourse).mockReset().mockResolvedValue({ ok: true, data: myCourse() });
  vi.mocked(sendProgress).mockReset().mockResolvedValue(ok());
  vi.mocked(launch).mockReset();
  launches();
  HTMLMediaElement.prototype.play = vi.fn(async () => undefined);
  HTMLMediaElement.prototype.pause = vi.fn();
  HTMLMediaElement.prototype.load = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('reading a video transcript', () => {
  async function captioned() {
    launches({
      ok: true,
      data: uploadedLaunch({ playback: playback({ captions: ['de', 'en'] }) }),
    });
    show();
    await begin();
    const player = video();
    vi.useRealTimers();
    const changes = new EventTarget();
    Object.defineProperty(player, 'duration', { configurable: true, value: 720 });
    Object.defineProperty(player, 'textTracks', { value: changes });
    vi.mocked(renewPlayback).mockClear();
    const tracks = player.querySelectorAll('track');
    function trackAt(index: number) {
      const element = tracks.item(index);
      const track = { mode: 'disabled', cues: [] as unknown[] };
      Object.defineProperty(element, 'track', { value: track });
      const load = (...lines: string[]) => {
        track.cues = lines.map((text, i) => ({
          startTime: i + 65.75,
          getCueAsHTML: () => document.createTextNode(text),
        }));
        Object.defineProperty(element, 'readyState', { value: element.LOADED });
        fireEvent.load(element);
      };
      return { element, track, load };
    }
    return { changes, german: trackAt(0), english: trackAt(1) };
  }

  async function toggleTranscript() {
    await userEvent.click(screen.getByText('Transcript'));
  }

  it('follows the player and seeks to the exact cue by keyboard', async () => {
    const { changes, german, english } = await captioned();
    english.track.mode = 'showing';
    english.load('One & two');
    await toggleTranscript();
    expect(screen.getByRole('button', { name: /One & two.*1:05/ })).toBeTruthy();
    expect(german.track.mode).toBe('disabled');
    english.track.mode = 'disabled';
    german.track.mode = 'showing';
    act(() => void changes.dispatchEvent(new Event('change')));
    expect(screen.queryByText('One & two')).toBeNull();
    expect(screen.getByText(/Loading transcript/)).toBeTruthy();
    german.load('Eins', 'Zwei');
    const user = userEvent.setup();
    screen.getByRole('button', { name: /Eins/ }).focus();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Zwei.*1:06/ }));
    await user.keyboard('{Enter}');
    expect(video().currentTime).toBe(66.75);
    expect(sendProgress).not.toHaveBeenCalled();
  });

  it('shows the words without queuing seeks while video metadata is pending', async () => {
    const { german } = await captioned();
    const player = video();
    Object.defineProperty(player, 'duration', { value: Number.NaN });
    german.load('First line', 'Past the end');
    await toggleTranscript();
    expect(screen.getByText('First line')).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: /First line|Past the end/ })).toHaveLength(0);

    Object.defineProperty(player, 'duration', { value: 66 });
    fireEvent.durationChange(player);
    expect(screen.getByRole('button', { name: /First line/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Past the end/ })).toBeNull();
  });

  it('keeps lines readable but only seeks before the known end of the video', async () => {
    const { german } = await captioned();
    const player = video();
    let duration = 66.75;
    Object.defineProperty(player, 'duration', { get: () => duration });
    german.load('Before', 'Boundary', 'Beyond');
    await toggleTranscript();
    expect(screen.getByText('Boundary')).toBeTruthy();
    expect(screen.getByText('Beyond')).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: /Boundary|Beyond/ })).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: /Before/ }));
    expect(player.currentTime).toBe(65.75);

    duration = 68;
    fireEvent.durationChange(player);
    screen.getByRole('button', { name: /Beyond/ }).focus();
    duration = 67;
    // The browser can already know the new duration before dispatching durationchange.
    await userEvent.keyboard('{Enter}');
    expect(player.currentTime).toBe(65.75);
    fireEvent.durationChange(player);
    expect(document.activeElement).toBe(player);
    expect(screen.queryByRole('button', { name: /Beyond/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Boundary/ })).toBeTruthy();
    expect(sendProgress).not.toHaveBeenCalled();
  });

  it('can change language with captions off and ignores late cues from the old track', async () => {
    const { german, english } = await captioned();
    expect(german.track.mode).toBe('disabled');
    await toggleTranscript();
    expect(german.track.mode).toBe('hidden');
    const user = userEvent.setup();
    screen.getByRole('combobox', { name: 'Transcript language' }).focus();
    await user.keyboard('{Enter}{ArrowDown}{Enter}');
    expect(english.track.mode).toBe('hidden');
    expect(german.track.mode).toBe('disabled');
    german.load('Late');
    english.load('First line');
    expect(screen.queryByText('Late')).toBeNull();
    expect(screen.getByText('First line')).toBeTruthy();
    await toggleTranscript();
    expect(english.track.mode).toBe('disabled');
  });

  it('keeps a caption failure separate from playback and handles an empty track', async () => {
    const { changes, german, english } = await captioned();
    await toggleTranscript();
    fireEvent.error(german.element);
    expect(screen.getByText(/Transcript could not load/)).toBeTruthy();
    expect(renewPlayback).not.toHaveBeenCalled();
    english.track.mode = 'showing';
    act(() => void changes.dispatchEvent(new Event('change')));
    english.load();
    expect(screen.getByText('No transcript lines available.')).toBeTruthy();
  });

  it('pages long transcripts and starts the new language on its first page', async () => {
    const { changes, german, english } = await captioned();
    await toggleTranscript();
    german.load(...Array.from({ length: 21 }, (_, index) => `Line ${index + 1}`));
    expect(screen.queryByText('Line 21')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText('Line 21')).toBeTruthy();
    english.track.mode = 'showing';
    act(() => void changes.dispatchEvent(new Event('change')));
    english.load('First line');
    expect(screen.getByText('First line')).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Transcript pages' })).toBeNull();
  });

  async function renewCaptions(captions?: ('de' | 'en' | 'fr')[]) {
    const data = playback({ url: '/media/videos/renewed', ...(captions && { captions }) });
    vi.mocked(renewPlayback).mockResolvedValueOnce({ ok: true, data });
    await act(async () => {
      fireEvent.error(video());
    });
  }

  async function renewGermanText() {
    const data = playback({
      url: '/media/videos/renewed',
      captions: ['de', 'en'],
      captionSavedAt: { de: DONE },
    });
    vi.mocked(renewPlayback).mockResolvedValueOnce({ ok: true, data });
    await act(async () => {
      fireEvent.error(video());
    });
  }

  it.each([
    [21, 10, /Old 21/, 1, 'player'],
    [41, 21, /Old 41/, 21, 'player'],
    [21, 25, /Old 21/, 21, 'cue'],
    [25, 21, /Old 21/, 21, 'cue'],
  ] as const)(
    'keeps a valid transcript page when %i cues become %i',
    async (before, after, name, first, focus) => {
      const { german } = await captioned();
      await toggleTranscript();
      german.load(...Array.from({ length: before }, (_, i) => `Old ${i + 1}`));
      for (let i = 20; i < before; i += 20) {
        fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
      }
      const cue = screen.getByRole('button', { name });
      cue.focus();
      await renewGermanText();
      german.load(...Array.from({ length: after }, (_, i) => `Updated ${i + 1}`));
      expect(screen.getByText(`Updated ${first}`)).toBeTruthy();
      expect(document.activeElement).toBe(focus === 'player' ? video() : cue);
      if (after > 20) {
        fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
        expect(screen.getByText('Updated 1')).toBeTruthy();
      } else {
        expect(screen.queryByRole('navigation', { name: 'Transcript pages' })).toBeNull();
      }
    },
  );

  it('returns focus to the player when refreshed captions remove the pager', async () => {
    const { german } = await captioned();
    await toggleTranscript();
    german.load(...Array.from({ length: 21 }, (_, i) => `Line ${i + 1}`));
    screen.getByRole('button', { name: 'Next page' }).focus();
    await renewGermanText();
    german.load('Only line');
    expect(screen.queryByRole('navigation', { name: 'Transcript pages' })).toBeNull();
    expect(document.activeElement).toBe(video());
  });

  it('respects a focus move while the refreshed text is loading', async () => {
    const { german } = await captioned();
    await toggleTranscript();
    german.load('First', 'Second');
    screen.getByRole('button', { name: /Second/ }).focus();
    await renewGermanText();
    const language = screen.getByRole('combobox');
    language.focus();
    german.load('First');
    expect(screen.queryByText('Second')).toBeNull();
    expect(document.activeElement).toBe(language);
  });

  it('returns focus to the player when a caption error removes the focused cue', async () => {
    const { german } = await captioned();
    await toggleTranscript();
    german.load('Original');
    screen.getByRole('button', { name: /Original/ }).focus();
    await renewGermanText();
    fireEvent.error(german.element);
    expect(screen.getByText('Transcript could not load.')).toBeTruthy();
    expect(document.activeElement).toBe(video());
  });

  it('refreshes changed captions in place without replacing the active cue or the other language', async () => {
    const { german, english } = await captioned();
    await toggleTranscript();
    german.load('Original');
    const cue = screen.getByRole('button', { name: /Original/ });
    cue.focus();
    const sibling = english.element.src;
    await renewGermanText();
    expect(new URL(german.element.src).searchParams.get('v')).toBe(DONE);
    expect(english.element.src).toBe(sibling);
    german.load('Updated');
    expect(screen.getByRole('button', { name: /Updated/ })).toBe(cue);
    expect(document.activeElement).toBe(cue);
    await userEvent.keyboard('{Enter}');
    expect(video().currentTime).toBe(65.75);
  });

  it('falls back to a remaining language when renewal drops the selected track', async () => {
    const { german, english } = await captioned();
    const player = video();
    await toggleTranscript();
    german.load('Old line');
    english.load('Remaining line');
    screen.getByRole('button', { name: /Old line/ }).focus();
    await renewCaptions(['en']);
    german.load('Late line');
    expect(video()).toBe(player);
    expect([...player.querySelectorAll('track')]).toEqual([english.element]);
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByText(/Old line|Late line/)).toBeNull();
    expect(screen.getByText('Remaining line')).toBeTruthy();
    expect(document.activeElement).toBe(player);
  });

  it('keeps a surviving selection and cue focus when renewal drops another track', async () => {
    const { english } = await captioned();
    await toggleTranscript();
    screen.getByRole('combobox', { name: 'Transcript language' }).focus();
    await userEvent.keyboard('{Enter}{ArrowDown}{Enter}');
    english.load('Still here');
    const cue = screen.getByRole('button', { name: /Still here/ });
    cue.focus();
    await renewCaptions(['en']);
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(english.track.mode).toBe('hidden');
    expect(document.activeElement).toBe(cue);
  });

  it('adds a new language on renewal without disturbing the current line or outside focus', async () => {
    const { german } = await captioned();
    await toggleTranscript();
    german.load('First line');
    const cue = screen.getByText('First line');
    const outside = document.createElement('button');
    document.body.append(outside);
    // jsdom does not create a TextTrack for the new French track.
    Object.defineProperty(HTMLTrackElement.prototype, 'track', {
      configurable: true,
      value: { mode: 'disabled' },
    });
    try {
      outside.focus();
      await renewCaptions(['de', 'en', 'fr']);
      expect(video().querySelector('track[srclang="fr"]')).toBeTruthy();
      expect(screen.getByText('First line')).toBe(cue);
      expect(document.activeElement).toBe(outside);
    } finally {
      outside.remove();
      Reflect.deleteProperty(HTMLTrackElement.prototype, 'track');
    }
  });

  it('returns focus to the player when renewal removes the last captions', async () => {
    const { german } = await captioned();
    await toggleTranscript();
    german.load('Old line');
    screen.getByRole('button', { name: /Old line/ }).focus();
    await renewCaptions();
    expect(video().querySelector('track')).toBeNull();
    expect(screen.queryByText('Transcript')).toBeNull();
    expect(document.activeElement).toBe(video());
  });

  it('drops the transcript when another file without captions replaces the video', async () => {
    const { german } = await captioned();
    await toggleTranscript();
    german.load('Old line');
    expect(screen.getByText('Old line')).toBeTruthy();
    const replacement = playback({ videoId: 'new-file', url: '/media/videos/replacement' });
    vi.mocked(renewPlayback).mockResolvedValueOnce({ ok: true, data: replacement });
    await act(async () => {
      fireEvent.error(video());
    });
    expect(screen.queryByText('Old line')).toBeNull();
    expect(screen.queryByText('Transcript')).toBeNull();
  });

  it('has no transcript for a video without captions', async () => {
    launches({ ok: true, data: uploadedLaunch() });
    show();
    await begin();
    expect(screen.queryByText('Transcript')).toBeNull();
  });
});

describe('a video course that plays an uploaded file', () => {
  const SECOND = playback({ url: '/media/videos/second-address' });
  const src = () => video().getAttribute('src');
  const fails = async () => {
    fireEvent(video(), new Event('error'));
    await pass(0);
  };
  const conflict = refused('conflict', 409);
  beforeEach(() => {
    launches({ ok: true, data: uploadedLaunch() });
    vi.mocked(renewPlayback).mockReset().mockResolvedValue({ ok: true, data: SECOND });
  });

  it('plays it from this site and reports the time played', async () => {
    show();
    await begin();
    expect(src()).toBe('/learner-api/media/videos/first-address');
    await play(31);
    expect(sendProgress).toHaveBeenCalled();
    expect(renewPlayback).not.toHaveBeenCalled();
  });

  it('has its captions for the browser’s own button, with none turned on', async () => {
    launches({
      ok: true,
      data: uploadedLaunch({ playback: playback({ captions: ['de', 'en'] }) }),
    });
    show();
    await begin();
    const tracks = [...video().querySelectorAll('track')];
    expect(tracks.map((track) => [track.kind, track.srclang, track.label, track.default])).toEqual([
      ['captions', 'de', 'Deutsch', false],
      ['captions', 'en', 'English', false],
    ]);
    expect(tracks[0]?.getAttribute('src')).toBe(
      `/learner-api/me/videos/${playback().videoId}/captions/de`,
    );
  });

  it('moves to a new address when the video breaks, and tells the learner nothing', async () => {
    show();
    await begin();
    await fails();
    expect(renewPlayback).toHaveBeenCalledWith(ATTEMPT_ID, LAUNCH_ID);
    expect(src()).toBe('/learner-api/media/videos/second-address');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('offers another try, never another tab, when the new address does not play either', async () => {
    show();
    await begin();
    await fails();
    await fails();
    expect(screen.getByText('This video did not play')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /new tab/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await pass(0);
    expect(renewPlayback).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('This video did not play')).toBeNull();
    expect(document.activeElement).toBe(video());
  });

  it('says that it is still loading, without a link to another tab', async () => {
    show();
    await begin();
    await pass(15_000);
    expect(screen.getByText('Still loading. Your connection may be slow.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /new tab/ })).toBeNull();
  });

  it.each([
    ['not_enrolled', 403, 'You are no longer enrolled in this course'],
    ['course_not_published', 409, 'This course is not available right now'],
  ])(
    'ends with the reason when the learner may no longer watch: %s',
    async (code, status, said) => {
      vi.mocked(renewPlayback).mockResolvedValue(refused(code, status));
      show();
      await begin();
      await fails();
      expect(screen.getByRole('heading', { name: said })).toBeTruthy();
      expect(document.querySelector('video')).toBeNull();
    },
  );

  it('goes back to its cover when the course was opened somewhere else', async () => {
    vi.mocked(renewPlayback).mockResolvedValue(refused('launch_superseded', 409));
    show();
    await begin();
    await fails();
    expect(screen.getByText(/opened again somewhere else/)).toBeTruthy();
    expect(document.querySelector('video')).toBeNull();
  });

  it('launches afresh when the course plays a video from another site by now', async () => {
    vi.mocked(renewPlayback).mockResolvedValue(conflict);
    show();
    await begin();
    launches();
    await fails();
    expect(launch).toHaveBeenCalledTimes(2);
    expect(src()).toBe('https://media.example.org/fire.mp4');
  });

  it('takes a report and the video saying so at once as one change', async () => {
    vi.mocked(renewPlayback).mockResolvedValue(conflict);
    vi.mocked(sendProgress).mockResolvedValue(conflict);
    show();
    await begin();
    await play(5);
    launches();
    await fails();
    expect(launch).toHaveBeenCalledTimes(2);
    expect(src()).toBe('https://media.example.org/fire.mp4');
  });

  it('asks to sign in again, and then carries on', async () => {
    vi.mocked(renewPlayback).mockResolvedValueOnce(refused('unauthenticated', 401));
    show();
    await begin();
    await fails();
    expect(screen.getByRole('heading', { name: 'You are signed out' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await pass(0);
    expect(screen.queryByRole('heading', { name: 'You are signed out' })).toBeNull();
    expect(src()).toBe('/learner-api/media/videos/second-address');
  });
});

describe('a video course before it starts', () => {
  it('launches nothing and loads no video while it is drawn', () => {
    show();
    expect(launch).not.toHaveBeenCalled();
    expect(document.querySelector('video')).toBeNull();
  });

  it('says how the course is completed and that only real play time counts', () => {
    show();
    expect(screen.getByText('Watch 90% to complete')).toBeTruthy();
    expect(screen.getByText(/Only time the video really plays counts/)).toBeTruthy();
  });

  it.each<[string, Partial<MyCourse>, string]>([
    ['nobody has started', {}, START],
    [
      'is in progress',
      { state: 'in_progress', attempt: attemptProgress({ progress: 0.4 }) },
      'Resume video',
    ],
    ['is completed', { state: 'completed', completedAt: DONE }, 'Play video again'],
  ])('offers the right start for a course that %s', (_name, over, name) => {
    show(myCourse(over));
    expect(screen.getByRole('button', { name })).toBeTruthy();
  });

  it('shows how far the server says the learner is', () => {
    show(myCourse({ state: 'in_progress', attempt: attemptProgress({ progress: 0.4 }) }));
    expect(bar().getAttribute('aria-valuenow')).toBe('40');
    expect(screen.getByText('· 40% watched')).toBeTruthy();
  });

  const course = (over: Partial<MyCourse['course']>): MyCourse =>
    myCourse({ course: { ...myCourse().course, ...over } });

  it('says how long it is, and where it carries on, when the server knows', () => {
    const video = { uploaded: false, resumeAtSeconds: 200.7 };
    show({
      ...course({ video }),
      state: 'in_progress',
      attempt: attemptProgress({ progress: 0.4 }),
    });
    expect(screen.getByText('12:00')).toBeTruthy();
    expect(screen.getByText('Resume at 3:20')).toBeTruthy();
    cleanup();
    show(course({ durationSeconds: null, video: { uploaded: false, resumeAtSeconds: 0 } }));
    expect(screen.queryByText('12:00')).toBeNull();
    expect(screen.queryByText(/^Resume at/)).toBeNull();
  });

  it('marks a completed one as done, with no rule and no line under it', () => {
    show(myCourse({ state: 'completed', completedAt: DONE }));
    expect(screen.getByText('Done')).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText(/to complete/)).toBeNull();
  });
});

describe('the picture on the cover', () => {
  const uploaded = () =>
    myCourse({
      course: { ...myCourse().course, video: { uploaded: true, resumeAtSeconds: 0 } },
    });
  const picture = () => document.querySelector('img');
  const settle = (what: { readyState: number; videoWidth: number }, event: string) => {
    const still = video();
    Object.entries(what).forEach(([name, value]) =>
      Object.defineProperty(still, name, { configurable: true, value }),
    );
    fireEvent(still, new Event(event));
  };

  it('is a still frame of an uploaded file, silent and out of the way of a screen reader', () => {
    show(uploaded());
    expect(video().getAttribute('src')).toBe(
      `/learner-api/media/courses/${COURSE_ID}/preview#t=10`,
    );
    expect(video().muted).toBe(true);
    expect(video().controls).toBe(false);
    expect(video().getAttribute('aria-hidden')).toBe('true');
    settle({ readyState: 2, videoWidth: 640 }, 'loadeddata');
    expect(picture()).toBeNull();
    expect(launch).not.toHaveBeenCalled();
    expect(sendProgress).not.toHaveBeenCalled();
  });

  it('is the course’s own picture where the file has none to give', () => {
    show(uploaded());
    settle({ readyState: 2, videoWidth: 0 }, 'loadeddata');
    expect(document.querySelector('video')).toBeNull();
    expect(picture()).toBeTruthy();
  });

  it('asks no other site for one before the press', () => {
    show(
      myCourse({
        course: { ...myCourse().course, video: { uploaded: false, resumeAtSeconds: 0 } },
      }),
    );
    expect(document.querySelector('video')).toBeNull();
    expect(picture()).toBeTruthy();
  });
});

describe('starting a video', () => {
  it('launches the course on the press, once however often it is pressed', async () => {
    show();
    const button = screen.getByRole('button', { name: START });
    fireEvent.click(button);
    fireEvent.click(button);
    await pass(0);
    expect(launch).toHaveBeenCalledTimes(1);
    expect(launch).toHaveBeenCalledWith(COURSE_ID);
  });

  // Both presses land before React draws the button as busy, so only the page's own lock stops them.
  it('launches once when two presses arrive before the button is redrawn', async () => {
    show();
    const button = screen.getByRole('button', { name: START });
    act(() => {
      button.click();
      button.click();
    });
    await pass(0);
    expect(launch).toHaveBeenCalledTimes(1);
  });

  it('plays the launched address in the browser’s own player, with its controls', async () => {
    show();
    await begin();
    expect(video().getAttribute('src')).toBe('https://media.example.org/fire.mp4');
    expect(video().controls).toBe(true);
    expect(video().hasAttribute('playsinline')).toBe(true);
    expect(video().getAttribute('preload')).toBe('metadata');
  });

  it('moves focus to the player, which is named after the course', async () => {
    show();
    await begin();
    expect(document.activeElement).toBe(video());
    expect(video().getAttribute('aria-label')).toBe('Fire safety at work');
  });

  it.each<[string, Partial<MyCourse>]>([
    [START, {}],
    ['Resume video', { state: 'in_progress', attempt: attemptProgress({ progress: 0.4 }) }],
  ])('announces each failed %s once and keeps focus for a keyboard retry', async (name, over) => {
    vi.useRealTimers();
    const user = userEvent.setup();
    vi.mocked(launch)
      .mockResolvedValueOnce(refused('internal', 500))
      .mockResolvedValueOnce(refused('offline', 0));
    show(myCourse(over));
    const button = screen.getByRole('button', { name });
    button.focus();

    // Listen before the press so a status mounted with the warning would fail the test.
    const warning = 'The video could not start. Try again.';
    const messages: string[] = [];
    const observer = new MutationObserver((changes) => {
      for (const change of changes) {
        if (change.target.textContent) {
          messages.push(change.target.textContent);
        }
      }
    });
    for (const region of screen.getAllByRole('status')) {
      observer.observe(region, { childList: true });
    }
    for (const count of [1, 2]) {
      await user.keyboard('{Enter}');
      expect(screen.getByText(warning)).toBeTruthy();
      expect(messages).toEqual(Array<string>(count).fill(warning));
      expect(document.activeElement).toBe(button);
    }
    observer.disconnect();
    await user.keyboard('{Enter}');
    expect(screen.queryByText(warning)).toBeNull();
    expect(document.activeElement).toBe(video());
  });

  it.each([
    [
      'the learner is not enrolled',
      'not_enrolled',
      403,
      'You are no longer enrolled in this course',
    ],
    [
      'the course was taken offline',
      'course_not_published',
      409,
      'This course is not available right now',
    ],
    ['the sign-in ended', 'unauthenticated', 401, 'You are signed out'],
    ['there is no such course', 'not_found', 404, 'This course does not exist'],
  ])('shows a clear message when %s', async (_name, code, status, title) => {
    launches(refused(code, status));
    show();
    await begin();
    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    expect(document.querySelector('video')).toBeNull();
  });

  it('asks the server for the page again when the course turned out not to be a video', async () => {
    const link = {
      kind: 'link' as const,
      url: 'https://x.example.org/',
      completionRule: 'on_open' as const,
    };
    launches({ ok: true, data: launchAnswer({ content: link }) });
    show();
    await begin();
    expect(navigation.refresh).toHaveBeenCalled();
    expect(document.querySelector('video')).toBeNull();
  });
});

describe('progress while a video plays', () => {
  it('shows the progress of the launch, then of each answer, never its own count', async () => {
    launches({ ok: true, data: launchAnswer({ attempt: attemptProgress({ progress: 0.2 }) }) });
    vi.mocked(sendProgress).mockResolvedValue(ok({ progress: 0.25, timeSpentSeconds: 30 }));
    show();
    await begin();
    expect(bar().getAttribute('aria-valuenow')).toBe('20');
    await play(30);
    expect(sendProgress).toHaveBeenCalledWith(ATTEMPT_ID, {
      launchId: LAUNCH_ID,
      positionSeconds: 30,
      watchedSeconds: 30,
      seen: [[0, 30]],
    });
    expect(bar().getAttribute('aria-valuenow')).toBe('25');
  });

  it('keeps the progress bar out of the live regions, so it is not read out on every beat', async () => {
    show();
    await begin();
    expect(bar().closest('[role="status"], [aria-live]')).toBeNull();
  });

  it('announces the completion the server recorded and leaves the video and focus alone', async () => {
    vi.mocked(sendProgress).mockResolvedValue(ok({ progress: 1, completedAt: DONE }));
    show();
    await begin();
    await play(30);
    expect(screen.getByText(COMPLETED).closest('[role="status"]')).not.toBeNull();
    expect(document.activeElement).toBe(video());
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
  });

  it('is not complete at full progress until the server says so', async () => {
    vi.mocked(sendProgress).mockResolvedValue(ok({ progress: 1 }));
    show();
    await begin();
    await play(30);
    expect(screen.queryByText(COMPLETED)).toBeNull();
    expect(bar().getAttribute('aria-valuenow')).toBe('99');
  });

  it('says quietly when a report did not save, and stops saying so once it has', async () => {
    vi.mocked(sendProgress).mockResolvedValueOnce(refused('offline', 0));
    show();
    await begin();
    await play(30);
    expect(screen.getByText(NOT_SAVED).closest('[aria-live="polite"]')).not.toBeNull();
    await play(3);
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });

  it('says so when the video ended before enough of it was watched', async () => {
    show();
    await begin();
    await play(10);
    Object.defineProperty(video(), 'ended', { value: true, configurable: true });
    await act(async () => {
      fireEvent(video(), new Event('ended'));
    });
    // It asks twice more for the time the server has not counted, and then takes its word.
    await pass(20_000);
    expect(screen.getByText(/has ended, but not enough of it has played/)).toBeTruthy();
  });

  describe('once the video has ended', () => {
    const TOO_SOON = /not enough of it has played/;
    const COUNTING = /Your time is still being counted. Keep this page open until that is done./;
    const end = async () => {
      Object.defineProperty(video(), 'ended', { value: true, configurable: true });
      await act(async () => void fireEvent(video(), new Event('ended')));
    };

    it('says that the time is still being counted until the last report is answered', async () => {
      let answer = (_result: Answer): void => undefined;
      vi.mocked(sendProgress).mockReturnValue(new Promise((resolve) => (answer = resolve)));
      show();
      await begin();
      await play(10);
      await end();
      expect(screen.getByText(COUNTING)).toBeTruthy();
      expect(screen.queryByText(TOO_SOON)).toBeNull();
      await act(async () => answer(ok({ timeSpentSeconds: 10 })));
      expect(screen.queryByText(COUNTING)).toBeNull();
      expect(screen.getByText(TOO_SOON)).toBeTruthy();
    });

    it('does not say that too little has played while the report cannot be sent', async () => {
      vi.mocked(sendProgress).mockResolvedValue(refused('offline', 0));
      show();
      await begin();
      await play(10);
      await end();
      expect(screen.getByText(COUNTING)).toBeTruthy();
      expect(screen.getByText(NOT_SAVED)).toBeTruthy();
      expect(screen.queryByText(TOO_SOON)).toBeNull();
      vi.mocked(sendProgress).mockResolvedValue(ok({ completedAt: DONE, progress: 1 }));
      await pass(3000);
      expect(screen.queryByText(COUNTING)).toBeNull();
      expect(screen.queryByText(TOO_SOON)).toBeNull();
    });

    it('says neither once the sign-in has ended, for then nobody knows', async () => {
      vi.mocked(sendProgress).mockResolvedValue(refused('unauthenticated', 401));
      show();
      await begin();
      await play(10);
      await end();
      expect(screen.queryByText(COUNTING)).toBeNull();
      expect(screen.queryByText(TOO_SOON)).toBeNull();
    });
  });

  it('explains that faster than normal speed counts as real time', async () => {
    show();
    await begin();
    video().playbackRate = 2;
    await act(async () => {
      fireEvent(video(), new Event('ratechange'));
    });
    expect(screen.getByText(/Faster than normal speed/)).toBeTruthy();
  });
});

describe('a video that will not play', () => {
  it('says so and offers the video in a new tab, where time is not counted', async () => {
    show();
    await begin();
    await act(async () => {
      fireEvent(video(), new Event('error'));
    });
    expect(screen.getByRole('heading', { name: 'This video cannot be played here' })).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Open the video in a new tab' });
    expect(link.getAttribute('href')).toBe('https://media.example.org/fire.mp4');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByText(/time watched there is not counted/)).toBeTruthy();
  });

  it('offers to try again when a video that was playing stops loading', async () => {
    show();
    await begin();
    Object.defineProperty(video(), 'readyState', { value: 1, configurable: true });
    await act(async () => {
      fireEvent(video(), new Event('loadedmetadata'));
    });
    await play(5);
    await act(async () => {
      fireEvent(video(), new Event('error'));
    });
    const retry = screen.getByRole('button', { name: 'Try again' });
    retry.focus();
    fireEvent.click(retry);
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(video());
  });

  it('says it is still loading after 15 seconds with nothing to show', async () => {
    show();
    await begin();
    await pass(15_000);
    expect(screen.getByText(/Still loading/)).toBeTruthy();
  });
});

describe('a refusal in the middle of a video', () => {
  it('pauses and says the sign-in ended, then sends the same figures again when asked', async () => {
    vi.mocked(sendProgress).mockResolvedValueOnce(refused('unauthenticated', 401));
    show();
    await begin();
    await play(30);
    expect(screen.getByRole('heading', { name: 'You are signed out' })).toBeTruthy();
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(video()).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await pass(0);
    expect(sendProgress).toHaveBeenCalledTimes(2);
    expect(launch).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('heading', { name: 'You are signed out' })).toBeNull();
    expect(document.activeElement).toBe(video());
  });

  it('says it did not work only once the server has said no again', async () => {
    vi.mocked(sendProgress).mockResolvedValueOnce(refused('unauthenticated', 401));
    show();
    await begin();
    await play(30);
    let answer = (_: Answer) => {};
    vi.mocked(sendProgress).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await pass(0);
    expect(screen.getByText('Checking again.')).toBeTruthy();
    expect(screen.queryByText(/did not work/)).toBeNull();
    answer(refused('unauthenticated', 401));
    await pass(0);
    expect(screen.getByText(/did not work/)).toBeTruthy();
  });

  it.each([
    [
      'the enrolment was removed',
      'not_enrolled',
      403,
      'You are no longer enrolled in this course',
      /progress so far is saved/,
    ],
    [
      'the course was taken offline',
      'course_not_published',
      409,
      'This course is not available right now',
      /progress so far is saved/,
    ],
    ['the attempt is gone', 'not_found', 404, 'This course does not exist', /My courses lists/],
    [
      'the report was refused',
      'validation_failed',
      400,
      'Something went wrong',
      /give this reference to support/,
    ],
  ])(
    'takes the player away with a clear message when %s',
    async (_name, code, status, title, body) => {
      vi.mocked(sendProgress).mockResolvedValue(refused(code, status, 'req-8'));
      show();
      await begin();
      await play(30);
      expect(screen.getByRole('heading', { name: title })).toBeTruthy();
      expect(screen.getByText(body)).toBeTruthy();
      expect(document.querySelector('video')).toBeNull();
      expect(screen.getByRole('link', { name: /Back to My courses|My courses/ })).toBeTruthy();
    },
  );

  it.each([
    ['not_enrolled', 403, /^Your enrollment was removed while you were here\./],
    ['course_not_published', 409, /^It was taken offline while you were here\./],
    ['access_ended', 409, /^Your access ended\./],
  ])('does not say that all is saved when a report had failed before: %s', async (...given) => {
    const [code, status, reason] = given;
    vi.mocked(sendProgress).mockResolvedValue(refused(code, status));
    vi.mocked(sendProgress).mockResolvedValueOnce(refused('offline', 0));
    show();
    await begin();
    await play(33);
    const said = screen.getByText(/Your latest work here may not have been saved\.$/);
    expect(said.textContent).toMatch(reason);
    expect(screen.queryByText(/is saved/)).toBeNull();
  });

  it('asks the server for the whole page again when the account was turned off', async () => {
    vi.mocked(sendProgress).mockResolvedValueOnce(refused('deactivated', 403));
    show();
    await begin();
    await play(30);
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it('launches once more when the course changed under the player', async () => {
    vi.mocked(sendProgress).mockResolvedValueOnce(refused('conflict', 409));
    show();
    await begin();
    await play(30);
    await pass(0);
    expect(launch).toHaveBeenCalledTimes(2);
    expect(video()).toBeTruthy();
  });
});

describe('the course opened again somewhere else', () => {
  const ELSEWHERE =
    'This course was opened again somewhere else, so time here is no longer counted.';
  const superseded = () =>
    vi.mocked(sendProgress).mockResolvedValueOnce(refused('launch_superseded', 409));

  it('stops the player and counts nothing more, without trying again', async () => {
    superseded();
    show();
    await begin();
    await play(30);
    await pass(120_000);
    expect(sendProgress).toHaveBeenCalledTimes(1);
    expect(launch).toHaveBeenCalledTimes(1);
    expect(document.querySelector('video')).toBeNull();
  });

  it('says so plainly and moves focus to it, keeping the progress the server holds', async () => {
    superseded();
    readCourseAnswers(
      myCourse({ state: 'in_progress', attempt: attemptProgress({ progress: 0.3 }) }),
    );
    show();
    await begin();
    await play(30);
    await pass(0);
    const note = screen.getByText(ELSEWHERE);
    expect(note.closest('[tabindex="-1"]')).toBe(document.activeElement);
    expect(bar().getAttribute('aria-valuenow')).toBe('30');
  });

  it('says that the latest time may be missing when it had not been saved', async () => {
    vi.mocked(sendProgress).mockResolvedValueOnce(refused('offline', 0));
    superseded();
    show();
    await begin();
    await play(33);
    expect(screen.getByText(/Your latest time here may not have been counted\./)).toBeTruthy();
  });

  it('opens it again here when the learner asks, with a launch of its own', async () => {
    superseded();
    show();
    await begin();
    await play(30);
    await pass(0);
    fireEvent.click(screen.getByRole('button', { name: 'Continue here' }));
    await pass(0);
    expect(launch).toHaveBeenCalledTimes(2);
    expect(video()).toBeTruthy();
    expect(screen.queryByText(ELSEWHERE)).toBeNull();
  });
});

describe('two tabs and leaving', () => {
  /** A channel the test speaks on as the other tab. */
  function otherTab() {
    const handlers = new Set<(message: TabMessage) => void>();
    const posted: string[] = [];
    const channel: TabChannel & { close(): void } = {
      tab: 'this',
      post: (type) => void posted.push(type),
      listen(handler) {
        handlers.add(handler);
        return () => handlers.delete(handler);
      },
      close: () => undefined,
    };
    vi.mocked(openTabChannel).mockReturnValue(channel);
    const says = (type: TabMessage['type']) =>
      act(async () => handlers.forEach((handler) => handler({ type, from: 'other' })));
    return { posted, says };
  }

  it('tells other tabs before launching, and waits a moment for one to answer', async () => {
    const other = otherTab();
    show();
    fireEvent.click(screen.getByRole('button', { name: START }));
    await pass(0);
    expect(other.posted).toEqual(['taking']);
    expect(launch).not.toHaveBeenCalled();
    await pass(250);
    expect(launch).toHaveBeenCalledTimes(1);
  });

  it('pauses, saves and goes back to the start when another tab takes the course over', async () => {
    const other = otherTab();
    show();
    fireEvent.click(screen.getByRole('button', { name: START }));
    await pass(250);
    await play(10);
    await other.says('taking');
    await pass(0);
    expect(other.posted).toEqual(['taking', 'busy', 'released']);
    expect(sendProgress).toHaveBeenLastCalledWith(ATTEMPT_ID, {
      launchId: LAUNCH_ID,
      positionSeconds: 10,
      watchedSeconds: 10,
      seen: [[0, 10]],
    });
    expect(document.querySelector('video')).toBeNull();
    expect(screen.getByText('This course carried on in another tab.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Resume video' })).toBeTruthy();
  });

  it.each([
    [
      'access expired',
      { ok: true as const, data: { ...myCourse(), ended: true, available: false } },
      'This course has closed for you',
    ],
    [
      'enrollment was removed',
      refused('not_enrolled', 403),
      'You are no longer enrolled in this course',
    ],
  ])('refreshes pages kept for Back only after leaving when %s', async (_case, answer, title) => {
    const view = show();
    await begin();
    await play(2);
    fireEvent.pause(video());
    await pass(0);
    expect(sendProgress).toHaveBeenCalledOnce();
    navigation.refresh.mockClear();
    vi.mocked(readCourse).mockResolvedValueOnce(answer);

    await returnToVideo();

    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    expect(document.querySelector('video')).toBeNull();
    expect(sendProgress).toHaveBeenCalledOnce();
    expect(navigation.refresh).not.toHaveBeenCalled();

    view.unmount();

    expect(navigation.refresh).toHaveBeenCalledOnce();
  });

  it('saves the last stretch on leaving the page, then asks for fresh pages once', async () => {
    const view = show();
    await begin();
    await play(10);
    navigation.refresh.mockClear();
    view.unmount();
    expect(sendProgress).toHaveBeenLastCalledWith(ATTEMPT_ID, {
      launchId: LAUNCH_ID,
      positionSeconds: 10,
      watchedSeconds: 10,
      seen: [[0, 10]],
    });
    await pass(0);
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('turning the phone', () => {
  it('brings a playing video back into view', async () => {
    show();
    await begin();
    await play(1);
    await turnPhone();
    expect(reveal).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
    expect(reveal.mock.contexts[0]).toBe(video());
  });

  it('leaves the page where it is while the video is paused', async () => {
    show();
    await begin();
    await turnPhone();
    expect(reveal).not.toHaveBeenCalled();
  });

  it('neither launches again nor replaces the player', async () => {
    show();
    await begin();
    await play(1);
    const player = video();
    await turnPhone();
    expect(video()).toBe(player);
    expect(player.currentTime).toBe(1);
    expect(launch).toHaveBeenCalledTimes(1);
  });
});

describe('a video report whose reply was lost before returning to the tab', () => {
  const attempt = attemptProgress({
    progress: 650 / 720,
    timeSpentSeconds: 650,
    completedAt: DONE,
  });
  const completed = myCourse({ state: 'completed', completedAt: DONE, attempt });
  const returned = async (course: MyCourse) => {
    const earlier = attemptProgress({ progress: 620 / 720, timeSpentSeconds: 620 });
    launches({ ok: true, data: launchAnswer({ attempt: earlier }) });
    vi.mocked(sendProgress).mockResolvedValue(refused('offline', 0));
    show();
    await begin();
    await play(30);
    expect(screen.getByText(NOT_SAVED)).toBeTruthy();
    readCourseAnswers(course);
    await returnToVideo();
    expect(readCourse).toHaveBeenCalledOnce();
  };

  it('accepts confirmed completion for this attempt without sending the report again', async () => {
    await returned(completed);
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
    expect(screen.getByText(COMPLETED)).toBeTruthy();
    expect(bar().getAttribute('aria-valuenow')).toBe('100');
    expect(document.activeElement).toBe(video());
    await pass(35_000);
    expect(sendProgress).toHaveBeenCalledOnce();
  });

  it.each([
    ['another attempt', { ...completed, attempt: { ...attempt, attemptId: LAUNCH_ID } }],
    ['another course', { ...completed, course: { ...completed.course, id: LAUNCH_ID } }],
    ['an incomplete attempt', myCourse({ attempt: { ...attempt, completedAt: null } })],
  ] as const)('keeps the retry after reading %s', async (_why, course) => {
    await returned(course);
    expect(screen.queryByText(COMPLETED)).toBeNull();
    expect(screen.getByText(NOT_SAVED)).toBeTruthy();
    await pass(3000);
    expect(sendProgress).toHaveBeenCalledTimes(2);
  });
});

describe('how much is left, once the course is completed', () => {
  // The server forgives the last second, so a completed course can hold a little under its target.
  const DONE_SHORT = attemptProgress({ progress: 0.89, completedAt: DONE });

  it('is nothing, while the video plays on', async () => {
    vi.mocked(sendProgress).mockResolvedValue({ ok: true, data: DONE_SHORT });
    show();
    await begin();
    expect(screen.getByText('Completes at 90%')).toBeTruthy();
    await play(30);
    expect(screen.getByText(COMPLETED)).toBeTruthy();
    expect(screen.queryByText(/Completes at/)).toBeNull();
    expect(bar().getAttribute('aria-valuenow')).toBe('100');
  });

  it('is nothing on the cover either', () => {
    show(myCourse({ state: 'completed', completedAt: DONE, attempt: DONE_SHORT }));
    expect(screen.getByText('Done')).toBeTruthy();
    expect(screen.queryByRole('progressbar', { name: 'Your progress' })).toBeNull();
    expect(screen.queryByText(/Completes at|to complete/)).toBeNull();
  });
});
