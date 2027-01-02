import type { MyHandIns } from '@open-lms/contracts';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ATTEMPT_ID } from '../../../../test/learning';
import { renderInTheme } from '../../../../test/render';
import { hearAnswer } from '../../../_cloud-file/answer';
import { ASSIGNMENT_COPY as C, DRIVE_WORDS } from '../copy';
import { FilesPart } from '../FilesPart';
import { useWorkFiles } from '../use-work-files';

vi.mock('../../../_cloud-file/answer', () => ({ hearAnswer: vi.fn() }));

const DRIVES = '/learner-api/me/cloud-files';
const SOURCES = [
  { provider: 'google_drive', name: 'Google Drive', listed: false },
  { provider: 'onedrive', name: 'OneDrive', listed: true },
];
const file = { kind: 'file', byteSize: 2048, fits: true };
const LIST = [
  { ...file, id: 'f1', name: 'Plan.docx' },
  { ...file, id: 'f2', name: 'Film.pdf', fits: false },
];
const popup = { opener: {}, close: vi.fn(), location: { replace: vi.fn() } };
let sources: object[];
let sent: { url: string; body: unknown }[];

const replyTo = (url: string): unknown => {
  if (url.endsWith('/close')) {
    return null;
  }
  if (url.endsWith('/copy')) {
    const id = url.split('/').at(-2)!;
    const kept = { id, name: 'My talk.pdf', type: 'application/pdf', size: 10 };
    return { items: [], canHandIn: true, files: [kept] };
  }
  const replies: Record<string, unknown> = {
    '': { items: sources },
    '/open': { ticket: 't1' },

    '/list': { items: LIST, next: null },
  };
  return replies[url.slice(DRIVES.length)] ?? { url: 'https://in.example.test/?state=file-1' };
};

beforeEach(() => {
  sources = SOURCES;
  sent = [];
  const back = { state: 'file-1', code: 'c', fileId: 'p1', refused: false };
  vi.mocked(hearAnswer).mockReset().mockResolvedValue(back);
  vi.stubGlobal('open', () => popup);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    sent.push({ url, body: JSON.parse((init.body as string | undefined) ?? 'null') });
    return Response.json(replyTo(url));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Part() {
  const [mine, setMine] = useState<MyHandIns>({ items: [], canHandIn: true });
  const files = useWorkFiles(ATTEMPT_ID, {
    kept: mine.files ?? [],
    show: (answer) => {
      if (answer.ok) {
        setMine(answer.data);
      }
      return answer.ok;
    },
  });
  return <FilesPart files={files} attemptId={ATTEMPT_ID} disabled={false} />;
}
const show = () => act(async () => void renderInTheme(<Part />));
const press = async (name: string | RegExp) =>
  userEvent.click(await screen.findByRole('button', { name }));
const closed = () => sent.filter(({ url }) => url === `${DRIVES}/close`).map(({ body }) => body);
const copied = () => sent.filter(({ url }) => url.endsWith('/copy'));

describe('files of a drive, beside the work', () => {
  it('are offered only where the company has set one up', async () => {
    sources = [];
    await show();
    expect(screen.getByRole('button', { name: C.addFile })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^From/ })).toBeNull();
  });

  it('come from Google’s own window, and the ways to add one come back', async () => {
    await show();
    await press('From Google Drive');
    expect(await screen.findByRole('link', { name: 'My talk.pdf' })).toBeTruthy();
    expect(copied().map(({ body }) => body)).toEqual([{ ticket: 't1', fileId: 'p1' }]);
    expect(screen.getByRole('button', { name: 'From Google Drive' })).toBeTruthy();
    expect(popup.close).toHaveBeenCalled();
    expect(closed()).toEqual([]);
  });

  it('are left with Cancel, and nothing of the sign-in stays', async () => {
    await show();
    await press('From OneDrive');
    await screen.findByRole('button', { name: /Film/ });
    await press('Cancel');
    expect(closed()).toEqual([{ ticket: 't1' }]);
    expect(copied()).toEqual([]);
    expect(screen.getByRole('button', { name: C.addFile })).toBeTruthy();
  });

  it('come from a list of OneDrive, without those that are too large', async () => {
    await show();
    await press('From OneDrive');
    const large = await screen.findByRole<HTMLButtonElement>('button', { name: /Film/ });
    expect(large.disabled).toBe(true);
    expect(large.textContent).toContain(DRIVE_WORDS.tooLarge);
    await press(/Plan\.docx/);
    await waitFor(() => expect(copied()).toHaveLength(1));
    expect(copied()[0]?.body).toEqual({ ticket: 't1', fileId: 'f1' });
    expect(await screen.findByRole('button', { name: C.addFile })).toBeTruthy();
  });

  it('are not asked for when the person says no', async () => {
    const no = { state: 'file-1', code: '', fileId: '', refused: true };
    vi.mocked(hearAnswer).mockResolvedValue(no);
    await show();
    await press('From Google Drive');
    expect(await screen.findByText(/did not allow it/)).toBeTruthy();
    expect(copied()).toEqual([]);
    expect(screen.getByRole('button', { name: C.addFile })).toBeTruthy();
  });
});
