import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { CaptionLanguage, CaptionsList } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { CAPTIONS_COPY as C } from '../captions-copy';
import { CaptionsScreen } from '../CaptionsScreen';

const router = { refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const VIDEO = '55555555-5555-4555-8555-555555555501';
const LIST = `/admin-api/videos/${VIDEO}/captions`;
const FILE = new File(['WEBVTT'], 'a.vtt');

const BEFORE = '2026-05-01T08:00:00.000Z';
const listOf = (languages: CaptionLanguage[]): CaptionsList => ({
  languages,
  savedAt: Object.fromEntries(languages.map((language) => [language, BEFORE])),
});

const send = vi.fn<typeof fetch>();
/** The change gets no answer; asked afterwards, the video has `languages`, or nothing answers. */
function loses(languages: CaptionLanguage[] | null, how: 'cut' | 'gateway' = 'cut'): void {
  send.mockImplementation(async (path) => {
    if (path === LIST && languages !== null) {
      return Response.json(listOf(languages));
    }
    if (path !== LIST && how === 'gateway') {
      return new Response('<html>timeout</html>', { status: 504 });
    }
    throw new TypeError('connection lost');
  });
}
const show = (languages: CaptionLanguage[]) =>
  renderInTheme(
    <CaptionsScreen
      course={{ id: COURSE_ID, title: 'Renewals' }}
      videoId={VIDEO}
      captions={listOf(languages)}
    />,
  );
/** The button opens the browser's own picker. */
function replace(file = FILE): void {
  fireEvent.click(screen.getByRole('button', { name: `${C.replace}: German` }));
  fireEvent.change(screen.getByLabelText(`${C.file}: German`, { selector: 'input' }), {
    target: { files: [file] },
  });
}
async function add(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${C.language}`) }));
  fireEvent.click(await screen.findByRole('option', { name: 'German' }));
  const form = screen.getByRole('form', { name: C.add });
  const input = form.querySelector('input[type="file"]')!;
  fireEvent.change(input, { target: { files: [FILE] } });
  fireEvent.click(screen.getByRole('button', { name: C.add }));
}
const listed = () => screen.queryByRole('button', { name: `${C.remove}: German` });

beforeEach(() => {
  send.mockReset();
  router.refresh.mockReset();
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('captions added with the answer lost', () => {
  // The same language may be there from a colleague, while this file never arrived.
  it.each(['cut', 'gateway'] as const)('are not claimed to be this file: %s', async (how) => {
    loses(['de'], how);
    show([]);
    await add();
    expect(await screen.findByText(C.listed('German'))).toBeTruthy();
    expect(screen.queryByText('German added.')).toBeNull();
    expect(listed()).not.toBeNull();
  });

  it('are said not to be there when the video has none', async () => {
    loses([]);
    show([]);
    await add();
    expect(await screen.findByText(C.notThere)).toBeTruthy();
    expect(listed()).toBeNull();
  });

  it('are not claimed either way when the video cannot be asked', async () => {
    loses(null);
    show([]);
    await add();
    expect(await screen.findByText(C.unknown)).toBeTruthy();
    expect(router.refresh).not.toHaveBeenCalled();
    // Back would show the languages from before.
    cleanup();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('other changes of captions with the answer lost', () => {
  it('cannot tell a replaced file from the old one', async () => {
    loses(['de']);
    show(['de']);
    replace();
    expect(await screen.findByText(C.eitherFile)).toBeTruthy();
  });

  it('are shown as removed when the language is gone', async () => {
    loses([]);
    show(['de']);
    fireEvent.click(screen.getByRole('button', { name: `${C.remove}: German` }));
    const question = await screen.findByRole('alertdialog');
    fireEvent.click(within(question).getByRole('button', { name: C.remove }));
    expect(await screen.findByText('German removed.')).toBeTruthy();
    expect(listed()).toBeNull();
  });
});
