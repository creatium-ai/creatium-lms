import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID, launchAnswer, myCourse } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { learnerNote } from '../../../../test/notes';
import { changed, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import { launch } from '../../_client/learner-api';
import { changeNote, createNote, deleteNote, readNote, readNotes } from '../../_client/notes';
import { CallsFrom, LEARNER_CALLS } from '../../_course/calls';
import { CourseView } from '../../_course/CourseView';
import { ItemView } from '../../_course/ItemView';
import { LessonsIn } from '../../_course/look';
import { PHONE } from '../../_themes/atlas/CourseSearch';
import { Inside } from '../../_themes/atlas/LessonBar';
import { Lesson } from '../../_themes/studio/Lesson';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  launch: vi.fn(),
  sendProgress: vi.fn(() => new Promise(() => undefined)),
}));
vi.mock('../../_client/notes', () => ({
  readNotes: vi.fn(),
  readNote: vi.fn(),
  createNote: vi.fn(),
  changeNote: vi.fn(),
  deleteNote: vi.fn(),
}));

const PATHS = { signInPath: null, signOutPath: null };
const LOOKS: [string, (page: ReactNode) => ReactNode][] = [
  ['Paper, and Atlas on a computer', (page) => page],
  ['Atlas on a phone', (page) => <Inside enabled>{page}</Inside>],
  ['Room', (page) => <LessonsIn frame={Lesson}>{page}</LessonsIn>],
];
const show = (page: ReactNode) => act(async () => renderInTheme(<>{page}</>));
const lesson = (itemId: string = ITEMS.pricing, source = outline()) => (
  <ItemView outline={source} itemId={itemId} paths={PATHS} />
);
const entries = () => [...document.querySelectorAll<HTMLDetailsElement>('[data-notes]')];
const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const open = async () => {
  const [entry] = entries();
  if (!entry) {
    throw new Error('no notes here');
  }
  entry.open = true;
  fireEvent(entry, new Event('toggle'));
  await settle();
};
const field = () => screen.getByPlaceholderText<HTMLTextAreaElement>('Write a note');
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.useFakeTimers();
  resetNavigation('/courses/test');
  vi.stubGlobal('BroadcastChannel', undefined);
  vi.stubGlobal('matchMedia', (media: string) =>
    Object.assign(new EventTarget(), { media, matches: media === PHONE }),
  );
  vi.mocked(readNotes)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { items: [] } });
  vi.mocked(createNote)
    .mockReset()
    .mockImplementation(async ({ id, text, atSeconds }) => ({
      ok: true,
      data: learnerNote({ id, text, atSeconds }),
    }));
  vi.mocked(changeNote)
    .mockReset()
    .mockImplementation(async (id, { version, ...words }) => ({
      ok: true,
      data: learnerNote({ id, ...words, version: version + 1 }),
    }));
  vi.mocked(deleteNote).mockReset().mockResolvedValue({ ok: true, data: null });
  vi.mocked(readNote).mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each(LOOKS)('in %s', (_name, inLook) => {
  it('is one closed line on a lesson, which reads nothing before it is opened', async () => {
    await show(inLook(lesson()));
    expect(entries()).toHaveLength(1);
    expect(readNotes).not.toHaveBeenCalled();
    await open();
    expect(readNotes).toHaveBeenCalledWith({ courseId: outline().courseId, itemId: ITEMS.pricing });
    fireEvent.change(field(), { target: { value: 'Ask about price' } });
    await settle(1000);
    expect(vi.mocked(createNote).mock.calls[0]?.[0]).toMatchObject({
      itemId: ITEMS.pricing,
      text: 'Ask about price',
      atSeconds: null,
    });
    expect(screen.getByText('Saved')).toBeTruthy();
  });

  it('is on a course of one lesson too', async () => {
    await show(inLook(<CourseView course={myCourse()} paths={PATHS} />));
    await open();
    expect(readNotes).toHaveBeenCalledWith({ courseId: COURSE_ID });
  });
});

it('is not in a preview, and not on a lesson that cannot be opened', async () => {
  await show(<CallsFrom value={{ ...LEARNER_CALLS }}>{lesson()}</CallsFrom>);
  expect(entries()).toHaveLength(0);
  cleanup();
  const locked = changed(outline(), (item) =>
    item.id === ITEMS.pricing ? { ...item, opensAfter: { id: 'x', title: 'First' } } : item,
  );
  await show(lesson(ITEMS.pricing, locked));
  expect(entries()).toHaveLength(0);
  cleanup();
  await show(
    <CourseView course={{ ...myCourse(), available: false, ended: true }} paths={PATHS} />,
  );
  expect(entries()).toHaveLength(0);
});

describe('beside a video', () => {
  const video = () => document.querySelector('video') as HTMLVideoElement;
  const at = (seconds: number) => {
    const state = { currentTime: seconds, readyState: 4 };
    Object.defineProperty(video(), 'readyState', { get: () => state.readyState });
    Object.defineProperty(video(), 'currentTime', {
      get: () => state.currentTime,
      set: (value: number) => (state.currentTime = value),
    });
  };
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue(undefined);
    vi.mocked(launch).mockReset().mockResolvedValue({ ok: true, data: launchAnswer() });
  });
  afterEach(() => vi.restoreAllMocks());

  it('carries the moment the person began to write at, which they can leave out', async () => {
    await show(<CourseView course={myCourse()} paths={PATHS} />);
    press('Play video');
    await settle();
    at(83.6);
    await open();
    fireEvent.change(field(), { target: { value: 'H' } });
    video().currentTime = 99;
    fireEvent.change(field(), { target: { value: 'Here' } });
    await settle(1000);
    expect(vi.mocked(createNote).mock.calls[0]?.[0]).toMatchObject({ text: 'Here', atSeconds: 83 });
    fireEvent.click(screen.getByRole('checkbox', { name: 'At 1:23' }));
    await settle(1000);
    expect(vi.mocked(changeNote).mock.calls[0]?.[1]).toMatchObject({ atSeconds: null });
  });

  it('goes to the moment of a note, and starts a video that had not been started', async () => {
    const items = [learnerNote({ atSeconds: 42 })];
    vi.mocked(readNotes).mockResolvedValue({ ok: true, data: { items } });
    await show(<CourseView course={myCourse()} paths={PATHS} />);
    await open();
    press('Go to 0:42 in the video');
    await settle();
    expect(launch).toHaveBeenCalledOnce();
    act(() => {
      at(0);
      video().dispatchEvent(new Event('loadedmetadata'));
    });
    expect(video().currentTime).toBe(42);
    video().currentTime = 7;
    press('Go to 0:42 in the video');
    expect(video().currentTime).toBe(42);
  });

  it('has no moment before the video was started', async () => {
    await show(<CourseView course={myCourse()} paths={PATHS} />);
    await open();
    fireEvent.change(field(), { target: { value: 'Before' } });
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});

describe('the notes of a lesson', () => {
  const withNote = async () => {
    vi.mocked(readNotes).mockResolvedValue({ ok: true, data: { items: [learnerNote()] } });
    await show(lesson());
    await open();
  };

  it('can be changed in place', async () => {
    await withNote();
    press('Edit');
    const edited = screen.getByDisplayValue('Ask about the oven');
    fireEvent.change(edited, { target: { value: 'Ask twice' } });
    press('Done');
    await settle();
    expect(screen.getByText('Ask twice').tagName).toBe('P');
    expect(document.activeElement?.textContent).toBe('Edit');
  });

  it('show both texts when another tab was first, and keep both', async () => {
    const refused = {
      ok: false as const,
      failure: { code: 'conflict', status: 409, requestId: null },
    };
    vi.mocked(changeNote).mockResolvedValueOnce(refused);
    const theirs = learnerNote({ text: 'The other words', version: 5 });
    vi.mocked(readNote).mockResolvedValue({ ok: true, data: theirs });
    await withNote();
    press('Edit');
    fireEvent.change(screen.getByDisplayValue('Ask about the oven'), { target: { value: 'Mine' } });
    await settle(1000);
    expect(screen.getByRole('alert').textContent).toContain('The other words');
    press('Keep both');
    await settle(1000);
    expect(vi.mocked(changeNote).mock.calls[1]?.[1]).toMatchObject({
      text: 'The other words\n\nMine',
      version: 5,
    });
  });

  it('are deleted after a question, and never with words the person has not seen', async () => {
    await withNote();
    const refused = {
      ok: false as const,
      failure: { code: 'conflict', status: 409, requestId: null },
    };
    vi.mocked(deleteNote).mockResolvedValueOnce(refused);
    const newer = learnerNote({ text: 'Newer words', version: 2 });
    vi.mocked(readNote).mockResolvedValue({ ok: true, data: newer });
    const remove = async () => {
      press('Delete');
      const all = screen.getAllByRole('button', { name: 'Delete', hidden: true });
      fireEvent.click(all.at(-1) as HTMLElement);
      await settle();
    };
    await remove();
    expect(screen.getByText('Newer words')).toBeTruthy();
    await settle(1000);
    await remove();
    expect(deleteNote).toHaveBeenLastCalledWith(newer);
    expect(screen.queryByText('Newer words')).toBeNull();
  });

  it('say so when they could not be read, while a new one can still be written', async () => {
    const down = { ok: false as const, failure: { code: 'offline', status: 0, requestId: null } };
    vi.mocked(readNotes).mockResolvedValueOnce(down);
    await show(lesson());
    await open();
    expect(screen.getByRole('alert').textContent).toBe('Your notes could not be loaded.');
    expect(field()).toBeTruthy();
    press('Try again');
    await settle();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
