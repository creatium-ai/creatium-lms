import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LessonFile } from '@open-lms/contracts';
import { fileContent, SLIDES, WORD } from '../../../../test/lesson-files';
import { attemptProgress, COURSE_ID } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, itemAnswer, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem } from '../../../_api/my-outline';
import { confirmFinished, launchItem, readOutline } from '../../_client/learner-api';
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
vi.mock('../shows-pdf', () => ({ showsPdf: vi.fn() }));

const FILE = `/learner-api/me/courses/${COURSE_ID}/items/${ITEMS.pricing}/file`;
const finished = () => screen.queryByRole('button', { name: 'I have finished' });

async function show(changes: Partial<LessonFile> = {}) {
  const content = fileContent(changes);
  vi.mocked(launchItem).mockResolvedValue({
    ok: true,
    data: itemAnswer({ content, attempt: attemptProgress() }),
  });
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
    expect(new URL(frame.src).pathname).toBe(FILE);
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
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(saved).toEqual([`${FILE}?download=true`]);
    expect(confirmFinished).not.toHaveBeenCalled();
    expect(finished()).toBeTruthy();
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
