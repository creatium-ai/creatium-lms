import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { CaptionLanguage, CAPTIONS_MAX_BYTES } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { CAPTIONS_COPY as C, problemText } from '../captions-copy';
import { CaptionsScreen } from '../CaptionsScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const VIDEO = '55555555-5555-4555-8555-555555555501';
const at = (language: string) => `/admin-api/videos/${VIDEO}/captions/${language}`;
const FILE = new File(['WEBVTT'], 'a.vtt');

const send = vi.fn<typeof fetch>();
const answers = (languages: string[]) => send.mockResolvedValue(Response.json({ languages }));
const refuses = (error: object, status = 400) =>
  send.mockResolvedValue(Response.json({ error }, { status }));
const show = (languages: CaptionLanguage[] | null = []) =>
  renderInTheme(
    <CaptionsScreen
      course={{ id: COURSE_ID, title: 'Renewals' }}
      videoId={VIDEO}
      languages={languages}
    />,
  );
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const choose = (label: RegExp | string, file = FILE) =>
  fireEvent.change(screen.getByLabelText(label, { selector: 'input' }), {
    target: { files: [file] },
  });

beforeEach(() => {
  send.mockReset();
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
    choose(`${C.file}: German`);
    expect(await screen.findByText('German replaced.')).toBeTruthy();
    expect(send).toHaveBeenCalledWith(
      at('de'),
      expect.objectContaining({ method: 'PUT', body: FILE }),
    );
  });

  it('name the line that is wrong, and stay as they were', async () => {
    show(['de']);
    refuses({ code: 'validation_failed', requestId: null, paths: ['body.line.7'] });
    choose(`${C.file}: German`);
    expect(await screen.findByText(/^Line 7 of this file is not right/)).toBeTruthy();
    expect(screen.getByText('German')).toBeTruthy();
  });

  it('are not sent when the file is far too large', async () => {
    show(['de']);
    const large = new File(['a'], 'a.vtt');
    Object.defineProperty(large, 'size', { value: CAPTIONS_MAX_BYTES + 1 });
    choose(`${C.file}: German`, large);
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
