import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LessonFile } from '@open-lms/contracts';
import { FILE_ID, fileContent, SLIDES, WORD } from '../../../../test/lesson-files';
import { attemptProgress, COURSE_ID } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, itemAnswer, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem } from '../../../_api/my-outline';
import { confirmFinished, launchItem, readOutline } from '../../_client/learner-api';
import { lookAtFile } from '../../_client/lesson-file';
import { ItemView } from '../ItemView';
import { showsPdf } from '../shows-pdf';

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
vi.mock('../../_client/lesson-file', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/lesson-file')),
  lookAtFile: vi.fn(),
}));
vi.mock('../shows-pdf', () => ({ showsPdf: vi.fn() }));

const PLACE = `/learner-api/me/courses/${COURSE_ID}/items/${ITEMS.pricing}/file`;
const FILE = `${PLACE}?fileId=${FILE_ID}`;
const OTHER = '99999999-9999-4999-8999-999999999902';
const finished = () => screen.queryByRole('button', { name: 'I have finished' });

/** What the lesson has from now on. */
const has = (changes: Partial<LessonFile> = {}) =>
  vi.mocked(launchItem).mockImplementation(async () => ({
    ok: true,
    data: itemAnswer({ content: fileContent(changes), attempt: attemptProgress() }),
  }));

async function show(changes: Partial<LessonFile> = {}) {
  has(changes);
  const source = changed(outline(), (item) =>
    item.id === ITEMS.pricing
      ? ({ ...item, kind: 'file', linkHost: null, completion: { rule: 'on_confirm' } } as MyItem)
      : item,
  );
  const paths = { signInPath: null, signOutPath: null };
  await act(async () => {
    renderInTheme(<ItemView outline={source} itemId={ITEMS.pricing} paths={paths} />);
  });
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  resetNavigation('/');
  [launchItem, confirmFinished].forEach((call) => vi.mocked(call).mockReset());
  vi.mocked(readOutline).mockReset().mockResolvedValue({ ok: true, data: outline() });
  vi.mocked(lookAtFile).mockReset().mockResolvedValue('there');
  vi.mocked(showsPdf).mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a PDF', () => {
  it('shows in the viewer of the browser, which no sandbox keeps from starting', async () => {
    await show();
    const frame = screen.getByTitle<HTMLIFrameElement>('Price list.pdf');
    expect(frame.getAttribute('src')).toBe(`${FILE}#navpanes=0`);
    expect(frame.hasAttribute('sandbox')).toBe(false);
    const link = screen.getByRole('link', { name: /Open in a new tab/ });
    expect(link.getAttribute('href')).toBe(FILE);
    expect(launchItem).toHaveBeenCalledOnce();
  });

  it('has a button in place of a frame that would stay empty', async () => {
    vi.mocked(showsPdf).mockReturnValue(false);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await show();
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByText('Price list.pdf')).toBeTruthy();
    expect(screen.getByText(/^PDF, 2\.\d MB$/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Open/ }));
    expect(open).toHaveBeenCalledWith(FILE, '_blank', 'noopener');
  });
});

describe.each([
  ['Word', 'Notes.docx', WORD],
  ['Slides', 'Deck.pptx', SLIDES],
])('a file of the type %s', (label, fileName, contentType) => {
  it('is downloaded, and that alone does not finish the lesson', async () => {
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.getAttribute('href') ?? '');
    });
    await show({ fileName, contentType });
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByText(new RegExp(`^${label}, `))).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Download' })));
    expect(saved).toEqual([`${FILE}&download=true`]);
    expect(confirmFinished).not.toHaveBeenCalled();
    expect(finished()).toBeTruthy();
  });

  it('gives the download the focus of the button that goes away', async () => {
    const done = attemptProgress({ progress: 1, completedAt: '2026-12-20T10:00:00.000Z' });
    vi.mocked(confirmFinished).mockResolvedValue({ ok: true, data: done });
    await show({ fileName, contentType });
    finished()!.focus();
    await act(async () => void fireEvent.click(finished()!));
    expect(finished()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Download' }));
  });
});

it('is done when the learner says so', async () => {
  const done = attemptProgress({ progress: 1, completedAt: '2026-12-20T10:00:00.000Z' });
  vi.mocked(confirmFinished).mockResolvedValue({ ok: true, data: done });
  await show();
  await act(async () => void fireEvent.click(finished()!));
  expect(confirmFinished).toHaveBeenCalledOnce();
  expect(finished()).toBeNull();
  expect(screen.getByTitle('Price list.pdf')).toBeTruthy();
});

describe('a file that was replaced while the lesson was open', () => {
  const deck = { fileId: OTHER, fileName: 'Deck.pptx', contentType: SLIDES };
  const press = (name: string | RegExp) =>
    act(async () => void fireEvent.click(screen.getByRole('button', { name })));

  it('is never put in the frame: the lesson opens again with the new one', async () => {
    vi.mocked(lookAtFile).mockImplementationOnce(async () => {
      has(deck);
      return 'replaced';
    });
    await show();
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByText('Deck.pptx')).toBeTruthy();
    expect(launchItem).toHaveBeenCalledTimes(2);
  });

  it('is not downloaded either', async () => {
    const saved = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue();
    await show({ fileName: 'Notes.docx', contentType: WORD });
    vi.mocked(lookAtFile).mockResolvedValueOnce('replaced');
    has({ fileId: OTHER });
    await press('Download');
    expect(saved).not.toHaveBeenCalled();
    expect(screen.getByTitle<HTMLIFrameElement>('Price list.pdf').src).toContain(OTHER);
  });

  it('is found out when it is opened in a tab of its own', async () => {
    await show();
    vi.mocked(lookAtFile).mockResolvedValueOnce('replaced');
    has(deck);
    const link = screen.getByRole('link', { name: /Open in a new tab/ });
    await act(async () => void fireEvent.click(link));
    expect(screen.getByText('Deck.pptx')).toBeTruthy();
  });
});

describe('a file that does not come', () => {
  it('leaves no broken frame, and can be tried again', async () => {
    vi.mocked(lookAtFile).mockResolvedValueOnce('failed');
    await show();
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByText('The file could not be opened.')).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Try again' })));
    expect(screen.getByTitle('Price list.pdf')).toBeTruthy();
  });

  it('is said beside the button that was pressed', async () => {
    await show({ fileName: 'Notes.docx', contentType: WORD });
    vi.mocked(lookAtFile).mockResolvedValueOnce('failed');
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Download' })));
    expect(screen.getByText('The file could not be opened. Try again.')).toBeTruthy();
  });
});
