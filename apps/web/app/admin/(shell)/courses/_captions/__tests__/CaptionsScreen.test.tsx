import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { CaptionLanguage, CAPTIONS_MAX_BYTES, type CaptionsList } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { CAPTIONS_COPY as C, movedText, problemText } from '../captions-copy';
import { CaptionsScreen } from '../CaptionsScreen';

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const VIDEO = '55555555-5555-4555-8555-555555555501';
const at = (language: string, savedAt = BEFORE) =>
  `/admin-api/videos/${VIDEO}/captions/${language}?${new URLSearchParams({ savedAt })}`;
const FILE = new File(['WEBVTT'], 'a.vtt');

const send = vi.fn<typeof fetch>();
const BEFORE = '2026-05-01T08:00:00.000Z';
const listOf = (languages: CaptionLanguage[], savedAt = BEFORE): CaptionsList => ({
  languages,
  savedAt: Object.fromEntries(languages.map((language) => [language, savedAt])),
});
const answers = (languages: CaptionLanguage[]) =>
  send.mockResolvedValue(Response.json(listOf(languages)));
const refuses = (error: object, status = 400) =>
  send.mockResolvedValue(Response.json({ error }, { status }));
const screenWith = (captions: CaptionsList | null) => (
  <CaptionsScreen
    course={{ id: COURSE_ID, title: 'Renewals' }}
    videoId={VIDEO}
    captions={captions}
  />
);
const show = (languages: CaptionLanguage[] | null = []) =>
  renderInTheme(screenWith(languages && listOf(languages)));
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
/** The button opens the browser's own picker. */
function replace(file = FILE): void {
  fireEvent.click(screen.getByRole('button', { name: `${C.replace}: German` }));
  fireEvent.change(screen.getByLabelText(`${C.file}: German`, { selector: 'input' }), {
    target: { files: [file] },
  });
}

beforeEach(() => {
  send.mockReset();
  refresh.mockReset();
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the captions of a video', () => {
  it('has a placeholder without any, and asks for what is missing', () => {
    show();
    expect(screen.getByText(C.none)).toBeTruthy();
    press(C.add);
    expect(screen.getByText(C.noLanguage)).toBeTruthy();
    expect(screen.getByText(C.noFile)).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });

  it('are replaced by a file chosen in their row', async () => {
    show(['de']);
    answers(['de']);
    replace();
    expect(await screen.findByText('German replaced.')).toBeTruthy();
    expect(send).toHaveBeenCalledWith(
      at('de'),
      expect.objectContaining({ method: 'PUT', body: FILE }),
    );
  });

  it('confirms the save and names a cue that may start after the video ends', async () => {
    show(['de']);
    send.mockResolvedValue(Response.json({ ...listOf(['de']), warningLine: 6 }));
    replace();
    const notice = await screen.findByRole('status');
    expect(notice.textContent).toBe(
      'German replaced. Line 6 starts past the estimated end of the video.',
    );
    expect(screen.getByText('German')).toBeTruthy();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('name the line that is wrong, and stay as they were', async () => {
    show(['de']);
    refuses({ code: 'validation_failed', requestId: null, paths: ['body.line.7'] });
    replace();
    expect(await screen.findByText(/^Line 7 of this file is not right/)).toBeTruthy();
    expect(screen.getByText('German')).toBeTruthy();
  });

  it('say that a caption ends too early, when the API says so', async () => {
    show(['de']);
    const paths = ['body.line.7', 'body.line.7.end'];
    refuses({ code: 'validation_failed', requestId: null, paths });
    replace();
    expect(
      await screen.findByText(
        'The caption on line 7 has to end after it starts. Correct its times, then choose the file again.',
      ),
    ).toBeTruthy();
  });

  it('are not sent when the file is far too large', async () => {
    show(['de']);
    const large = new File(['a'], 'a.vtt');
    Object.defineProperty(large, 'size', { value: CAPTIONS_MAX_BYTES + 1 });
    replace(large);
    expect(await screen.findByText(problemText({ code: 'payload_too_large' }))).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });

  it('are removed only after a question', async () => {
    show(['de', 'en']);
    answers(['en']);
    press(`${C.remove}: German`);
    expect(send).not.toHaveBeenCalled();
    const question = await screen.findByRole('alertdialog');
    fireEvent.click(within(question).getByRole('button', { name: C.remove }));
    expect(await screen.findByText('German removed.')).toBeTruthy();
    expect(send).toHaveBeenCalledWith(at('de'), expect.objectContaining({ method: 'DELETE' }));
    await waitFor(() => expect(screen.queryByText('German')).toBeNull());
  });

  it('offer no more languages once there are ten', () => {
    show(CaptionLanguage.options.slice(0, 10));
    expect(screen.getByText(C.full)).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.add })).toBeNull();
  });

  it('say so when they could not be read, and offer nothing to press', () => {
    show(null);
    expect(screen.getByText(C.unread)).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.add })).toBeNull();
  });
});

describe('captions that a colleague changed after the page was opened', () => {
  const LATER = '2026-05-01T09:00:00.000Z';
  const moved = () => refuses({ code: 'conflict', requestId: null, paths: ['savedAt'] }, 409);
  const addGerman = async () => {
    fireEvent.click(screen.getByRole('button', { name: /^Language/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'German' }));
    fireEvent.change(document.querySelector('form input[type="file"]')!, {
      target: { files: [FILE] },
    });
    press(C.add);
  };

  it('stay when they were added: the list shows them, and replacing them is a new choice', async () => {
    const { rerender } = show();
    moved();
    await addGerman();
    expect(await screen.findByText(movedText('de', 'added'))).toBeTruthy();
    expect(send).toHaveBeenCalledWith(at('de', 'none'), expect.anything());
    expect(refresh).toHaveBeenCalledOnce();

    rerender(screenWith(listOf(['de'], LATER)));
    expect(screen.getByText(movedText('de', 'added'))).toBeTruthy();
    // The language chosen above is taken now, so the form starts anew, with nothing marked wrong.
    expect(screen.queryByText(C.noLanguage)).toBeNull();
    press(C.add);
    expect(screen.getByText(C.noLanguage)).toBeTruthy();
    expect(screen.getByText(C.noFile)).toBeTruthy();
    expect(send).toHaveBeenCalledOnce();

    answers(['de']);
    replace();
    expect(await screen.findByText('German replaced.')).toBeTruthy();
    expect(send).toHaveBeenLastCalledWith(at('de', LATER), expect.anything());
  });

  it('stay when they are another file now', async () => {
    show(['de']);
    moved();
    replace();
    expect(await screen.findByText(movedText('de', 'replaced'))).toBeTruthy();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('are not removed either', async () => {
    show(['de']);
    moved();
    press(`${C.remove}: German`);
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: C.remove }),
    );
    expect(await screen.findByText(movedText('de', 'removed'))).toBeTruthy();
    expect(screen.getByText('German')).toBeTruthy();
  });

  it('are not what a full list is about', async () => {
    show(['de']);
    refuses({ code: 'conflict', requestId: null }, 409);
    replace();
    expect(await screen.findByText(C.full)).toBeTruthy();
  });
});
