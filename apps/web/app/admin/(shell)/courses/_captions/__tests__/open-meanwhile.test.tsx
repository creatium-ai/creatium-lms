import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { CaptionLanguage, CaptionsList } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { CAPTIONS_COPY as C } from '../captions-copy';
import { CaptionsScreen } from '../CaptionsScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const VIDEO = '55555555-5555-4555-8555-555555555501';
const OTHER_VIDEO = '55555555-5555-4555-8555-555555555502';
const BEFORE = '2026-05-01T08:00:00.000Z';
const LATER = '2026-05-01T09:00:00.000Z';
const FILE = new File(['WEBVTT'], 'a.vtt');

const listOf = (savedAt: Partial<Record<CaptionLanguage, string>>): CaptionsList => ({
  languages: Object.keys(savedAt) as CaptionLanguage[],
  savedAt,
});
const screenWith = (captions: CaptionsList, videoId = VIDEO) => (
  <CaptionsScreen
    course={{ id: COURSE_ID, title: 'Renewals' }}
    videoId={videoId}
    captions={captions}
  />
);
const send = vi.fn<typeof fetch>();
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
/** What was sent, as "PUT 08:00". */
const sent = () =>
  send.mock.calls.map(([address, init]) => {
    const url = new URL(String(address), 'http://lms.test');
    const seen = url.searchParams.get('savedAt') ?? '';
    return `${init?.method} ${seen === 'none' ? seen : seen.slice(11, 16)}`;
  });

const openQuestion = async () => {
  press(`${C.remove}: German`);
  await screen.findByRole('alertdialog');
};
const confirm = () =>
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: C.remove }));
/** The browser's own picker is open from here until a file is chosen. */
function openPicker(): () => void {
  press(`${C.replace}: German`);
  const picker = screen.getByLabelText(`${C.file}: German`, { selector: 'input' });
  return () => fireEvent.change(picker, { target: { files: [FILE] } });
}

beforeEach(() => {
  send
    .mockReset()
    .mockResolvedValue(
      Response.json({ error: { code: 'conflict', paths: ['savedAt'] } }, { status: 409 }),
    );
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// The page can be drawn again at any time: by the refresh of an earlier change, for one.
describe('the page drawn again while something is open', () => {
  it.each([
    ['another file', { de: LATER }],
    ['no captions any more', {}],
  ])('removes what the question was about, not %s', async (_what, now) => {
    const { rerender } = renderInTheme(screenWith(listOf({ de: BEFORE })));
    await openQuestion();
    rerender(screenWith(listOf(now)));
    confirm();
    await waitFor(() => expect(sent()).toEqual(['DELETE 08:00']));
  });

  it.each([
    ['another file', { de: LATER }],
    ['no captions any more', {}],
  ])('replaces what the picker was opened for, not %s', async (_what, now) => {
    const { rerender } = renderInTheme(screenWith(listOf({ de: BEFORE })));
    const choose = openPicker();
    rerender(screenWith(listOf(now)));
    choose();
    await waitFor(() => expect(sent()).toEqual(['PUT 08:00']));
  });

  it('takes what is there now for the next question', async () => {
    const { rerender } = renderInTheme(screenWith(listOf({ de: BEFORE })));
    await openQuestion();
    press(C.keep);
    rerender(screenWith(listOf({ de: LATER })));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await openQuestion();
    confirm();
    await waitFor(() => expect(sent()).toEqual(['DELETE 09:00']));
  });

  it('adds no language that is in the list by now', async () => {
    const { rerender } = renderInTheme(screenWith(listOf({})));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${C.language}`) }));
    fireEvent.click(await screen.findByRole('option', { name: 'German' }));
    const input = screen.getByRole('form', { name: C.add }).querySelector('input[type="file"]')!;
    rerender(screenWith(listOf({ de: LATER })));
    fireEvent.change(input, { target: { files: [FILE] } });
    press(C.add);
    expect(screen.getByText(C.noLanguage)).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });

  it('asks nothing about the captions of another video', async () => {
    const { rerender } = renderInTheme(screenWith(listOf({ de: BEFORE })));
    await openQuestion();
    rerender(screenWith(listOf({ de: LATER }), OTHER_VIDEO));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
