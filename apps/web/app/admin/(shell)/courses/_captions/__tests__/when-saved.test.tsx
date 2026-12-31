import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { CaptionLanguage, CaptionsList } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { CAPTIONS_COPY as C } from '../captions-copy';
import { CaptionsScreen } from '../CaptionsScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// On the clock of whoever reads the page, which is the clock the tests run on.
const BEFORE = new Date(2025, 4, 1, 8, 0).toISOString();
const LATER = new Date(2025, 4, 3, 9, 30).toISOString();
const SAME_MINUTE = new Date(2025, 4, 3, 9, 30, 37).toISOString();
const LAST = new Date(2025, 4, 3, 9, 41).toISOString();

const listOf = (savedAt: Partial<Record<CaptionLanguage, string>>): CaptionsList => ({
  languages: ['en', 'de'],
  savedAt,
});
const show = (captions: CaptionsList) =>
  renderInTheme(
    <CaptionsScreen
      course={{ id: COURSE_ID, title: 'Renewals' }}
      videoId="55555555-5555-4555-8555-555555555501"
      captions={captions}
    />,
  );
const rowOf = (name: string) =>
  screen.getAllByRole('listitem').find((row) => within(row).queryByText(name) !== null)!;
/** The words of a row about its time, and the time as a machine reads it. */
function savedIn(name: string) {
  const line = within(rowOf(name)).queryByText(/^Saved/);
  return line && [line.textContent, line.querySelector('time')?.dateTime];
}
function replaceGerman(): void {
  fireEvent.click(screen.getByRole('button', { name: `${C.replace}: German` }));
  fireEvent.change(screen.getByLabelText(`${C.file}: German`, { selector: 'input' }), {
    target: { files: [new File(['WEBVTT'], 'a.vtt')] },
  });
}

const send = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal('fetch', send.mockReset());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('when the captions of a language were saved', () => {
  it('is said in its row', () => {
    show(listOf({ en: BEFORE, de: LATER }));
    expect(savedIn('English')).toEqual(['Saved 1 May 2025, 08:00:00', BEFORE]);
    expect(savedIn('German')).toEqual(['Saved 3 May 2025, 09:30:00', LATER]);
  });

  it('shows that a colleague saved another file, when a change of another language tells', async () => {
    show(listOf({ en: LATER, de: BEFORE }));
    const englishBefore = savedIn('English');
    send.mockResolvedValue(Response.json(listOf({ en: SAME_MINUTE, de: LAST })));
    replaceGerman();
    expect(await screen.findByText('German replaced.')).toBeTruthy();
    expect(englishBefore).toEqual(['Saved 3 May 2025, 09:30:00', LATER]);
    expect(savedIn('English')).toEqual(['Saved 3 May 2025, 09:30:37', SAME_MINUTE]);
    expect(savedIn('German')).toEqual(['Saved 3 May 2025, 09:41:00', LAST]);
  });

  it('is that of the file there now after an answer was lost', async () => {
    show(listOf({ en: BEFORE, de: BEFORE }));
    send
      .mockRejectedValueOnce(new TypeError('lost'))
      .mockResolvedValue(Response.json(listOf({ en: BEFORE, de: LATER })));
    replaceGerman();
    expect(await screen.findByText(C.eitherFile)).toBeTruthy();
    expect(savedIn('German')).toEqual(['Saved 3 May 2025, 09:30:00', LATER]);
  });

  it('is left out where it is not known', () => {
    show(listOf({ en: BEFORE }));
    expect(savedIn('German')).toBeNull();
  });
});
