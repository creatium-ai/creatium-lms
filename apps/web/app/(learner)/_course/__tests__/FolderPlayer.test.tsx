import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { aLessonFile, fileContent, SLIDES } from '../../../../test/lesson-files';
import { attemptProgress, COURSE_ID } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, itemAnswer, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem } from '../../../_api/my-outline';
import { launchItem, readOutline } from '../../_client/learner-api';
import { lookAtFile } from '../../_client/lesson-file';
import { ItemView } from '../ItemView';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readOutline: vi.fn(),
  launchItem: vi.fn(),
}));
vi.mock('../../_client/lesson-file', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/lesson-file')),
  lookAtFile: vi.fn(),
}));

const PLACE = `/learner-api/me/courses/${COURSE_ID}/items/${ITEMS.pricing}/file`;
const OTHER = '99999999-9999-4999-8999-999999999902';
const DECK = aLessonFile({ fileId: OTHER, fileName: 'Deck.pptx', contentType: SLIDES });
const DONE = attemptProgress({ progress: 1, completedAt: '2026-12-20T10:00:00.000Z' });

async function show(attempt = DONE) {
  const content = { ...fileContent(), more: [DECK] };
  const data = itemAnswer({ content, attempt });
  vi.mocked(launchItem).mockResolvedValue({ ok: true, data });
  const source = changed(outline(), (item) =>
    item.id === ITEMS.pricing
      ? ({ ...item, kind: 'file', linkHost: null, completion: { rule: 'on_open' } } as MyItem)
      : item,
  );
  const paths = { signInPath: null, signOutPath: null };
  await act(async () => {
    renderInTheme(<ItemView outline={source} itemId={ITEMS.pricing} paths={paths} />);
  });
}
const press = (name: RegExp) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  resetNavigation('/');
  vi.mocked(readOutline).mockReset().mockResolvedValue({ ok: true, data: outline() });
  vi.mocked(launchItem).mockReset();
  vi.mocked(lookAtFile).mockReset().mockResolvedValue('there');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('lists every file in order, and asks nobody to say they have finished', async () => {
  await show();
  const rows = within(screen.getByRole('list', { name: 'Files' })).getAllByRole('listitem');
  expect(rows.map((row) => row.querySelector('p')?.textContent)).toEqual([
    'Price list.pdf',
    'Deck.pptx',
  ]);
  expect(document.querySelector('iframe')).toBeNull();
  expect(screen.queryByRole('button', { name: 'I have finished' })).toBeNull();
});

it('opens a PDF in a tab and downloads the others, each by its own id', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  const saved: (string | null)[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push(this.getAttribute('href'));
  });
  await show();
  await press(/^Open Price list\.pdf/);
  expect(open.mock.calls[0]?.[0]).toBe(`${PLACE}?fileId=${aLessonFile().fileId}`);
  await press(/^Download Deck\.pptx/);
  expect(saved).toEqual([`${PLACE}?fileId=${OTHER}&download=true`]);
});

it('opens the lesson again when a file was taken out meanwhile', async () => {
  await show();
  vi.mocked(lookAtFile).mockResolvedValue('replaced');
  await press(/^Download Deck\.pptx/);
  expect(launchItem).toHaveBeenCalledTimes(2);
});

it('lets someone finish who began when it had one file', async () => {
  await show(attemptProgress());
  expect(screen.getByRole('button', { name: 'I have finished' })).toBeTruthy();
});
