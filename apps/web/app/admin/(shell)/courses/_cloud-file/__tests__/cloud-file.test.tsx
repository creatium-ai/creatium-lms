import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLessonFile } from '../../../../../../test/lesson-files';
import { renderInTheme } from '../../../../../../test/render';
import { tellAnswer } from '../../../../../_cloud-file/answer';
import { FilePart } from '../../_lesson-file/FilePart';
import { useFileUpload } from '../../_lesson-file/useFileUpload';

const PATH = '/admin-api/cloud-files';
const DRIVE = { provider: 'google_drive', name: 'Google Drive', listed: false };
const ONEDRIVE = { provider: 'onedrive', name: 'OneDrive', listed: true };
const COMPUTER = 'Choose a file';

/** Two pages of this site that hear each other, in the place of the browser's own. */
class Channel {
  static all = new Set<Channel>();
  onmessage: ((event: { data: unknown }) => void) | null = null;
  constructor() {
    Channel.all.add(this);
  }
  postMessage(data: unknown) {
    Channel.all.forEach((one) => (one === this ? undefined : one.onmessage?.({ data })));
  }
  close() {
    Channel.all.delete(this);
  }
}

const popup = { opener: {} as unknown, close: vi.fn(), location: { replace: vi.fn() } };
const open = vi.fn<() => typeof popup | null>();
type Reply = { status?: number; json: unknown };
let replies: Record<string, (body: Record<string, string>) => Reply>;
let asked: string[];
let closed: unknown[];

const refusal = (path: string, status = 409): Reply => ({
  status,
  json: { error: { code: 'conflict', requestId: null, paths: [path] } },
});

beforeEach(() => {
  asked = [];
  closed = [];
  replies = {
    '': () => ({ json: { items: [DRIVE, ONEDRIVE] } }),
    '/google_drive/sign-in': () => ({
      json: { url: 'https://accounts.example.test/in?state=file-1' },
    }),
    '/onedrive/sign-in': () => ({ json: { url: 'https://login.example.test/in?state=file-2' } }),
    '/open': () => ({ json: { ticket: 't1' } }),
    '/copy': () => ({ json: aLessonFile() }),
  };
  Channel.all.clear();
  open.mockReset().mockReturnValue(popup);
  popup.close.mockReset();
  popup.location.replace.mockReset();
  vi.stubGlobal('BroadcastChannel', Channel);
  vi.stubGlobal('open', open);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = url.slice(PATH.length);
    if (path === '/close') {
      closed.push(JSON.parse(init.body as string));
      return Response.json(null);
    }
    asked.push(path);
    const { status = 200, json } = replies[path]!(
      JSON.parse((init.body as string | undefined) ?? '{}') as Record<string, string>,
    );
    return Response.json(json, { status });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Part() {
  return <FilePart upload={useFileUpload()} />;
}
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
const back = (over: object = {}) =>
  act(async () =>
    tellAnswer({ state: 'file-1', code: 'c', fileId: 'p1', refused: false, ...over }),
  );
const left = () => waitFor(() => expect(popup.location.replace).toHaveBeenCalled());

describe('a file from elsewhere', () => {
  it('is not offered while the company has set up nothing', async () => {
    replies[''] = () => ({ json: { items: [] } });
    renderInTheme(<Part />);
    await waitFor(() => expect(asked).toEqual(['']));
    expect(screen.queryByRole('button', { name: 'Google Drive' })).toBeNull();
    expect(screen.getByRole('button', { name: COMPUTER })).toBeTruthy();
  });

  it('is picked in the other window, and copied', async () => {
    const copied = vi.fn(() => ({ json: aLessonFile() }));
    replies['/copy'] = copied;
    renderInTheme(<Part />);
    await press('Google Drive');
    await left();
    expect(popup.opener).toBeNull();
    expect(screen.queryByRole('button', { name: COMPUTER })).toBeNull();
    // Meant for a page that waits for another sign-in.
    await back({ state: 'file-9' });
    expect(asked).not.toContain('/open');
    await back();
    expect(await screen.findByText('Price list.pdf')).toBeTruthy();
    expect(copied).toHaveBeenCalledWith({ ticket: 't1', fileId: 'p1' });
    expect(popup.close).toHaveBeenCalled();
    // The copy has ended it.
    expect(closed).toEqual([]);
  });

  it('is picked from the folders of a drive, without those that are too large', async () => {
    const file = { kind: 'file', byteSize: 2048, fits: true };
    replies['/list'] = ({ folderId, next }) => {
      if (folderId) {
        return { json: { items: [{ ...file, id: 'f2', name: 'Plan.docx' }], next: null } };
      }
      return next
        ? { json: { items: [{ ...file, id: 'f3', name: 'Huge.pdf', fits: false }], next: null } }
        : {
            json: {
              items: [{ id: 'd1', name: 'Calls', kind: 'folder', byteSize: null, fits: true }],
              next: 'n1',
            },
          };
    };
    const copied = vi.fn(() => ({ json: aLessonFile({ fileName: 'Plan.docx' }) }));
    replies['/copy'] = copied;
    renderInTheme(<Part />);
    await press('OneDrive');
    await left();
    await back({ state: 'file-2', fileId: '' });
    await press('Show more');
    const huge = await screen.findByRole<HTMLButtonElement>('button', { name: /Huge/ });
    expect(huge.disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: /Calls/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Plan\.docx/ }));
    await waitFor(() => expect(copied).toHaveBeenCalledWith({ ticket: 't1', fileId: 'f2' }));
  });

  it('can be left, and the window goes too', async () => {
    renderInTheme(<Part />);
    await press('Google Drive');
    await left();
    await press('Cancel');
    expect(popup.close).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: COMPUTER })).toBeTruthy();
    await back();
    expect(asked).not.toContain('/open');
    expect(closed).toEqual([{ ticket: 'file-1' }]);
  });

  it('can be left at the list too, and its ticket is forgotten', async () => {
    replies['/list'] = () => ({ json: { items: [], next: null } });
    renderInTheme(<Part />);
    await press('OneDrive');
    await left();
    await back({ state: 'file-2', fileId: '' });
    await press('Cancel');
    expect(closed).toEqual([{ ticket: 't1' }]);
  });

  it.each([
    [{ refused: true, code: '' }, /did not allow it/],
    [{ fileId: '' }, /No file was picked/],
  ])('says why nothing came back', async (answer, words) => {
    renderInTheme(<Part />);
    await press('Google Drive');
    await left();
    await back(answer);
    expect((await screen.findByRole('alert')).textContent).toMatch(words);
  });

  it('says when the browser blocks the window', async () => {
    open.mockReturnValue(null);
    renderInTheme(<Part />);
    await press('Google Drive');
    expect((await screen.findByRole('alert')).textContent).toContain('blocked');
    expect(asked).toEqual(['']);
  });

  it.each([
    ['sign_in_over', /sign-in there is over/],
    // Another file could be tried again after this.
    ['provider_unavailable', /did not arrive/],
  ])('says why it was not copied, and offers no second try: %s', async (code, words) => {
    replies['/copy'] = () => ({ status: 409, json: { error: { code, requestId: null } } });
    renderInTheme(<Part />);
    await press('Google Drive');
    await left();
    await back();
    expect(await screen.findByText(words)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
