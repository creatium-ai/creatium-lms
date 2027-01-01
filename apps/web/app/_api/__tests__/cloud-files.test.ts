// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { aLessonFile } from '../../../test/lesson-files';
import {
  copyCloudFile,
  copyHandInCloudFile,
  listCloudSources,
  openCloudFiles,
  startCloudSignIn,
} from '../cloud-files';

const context = (send: typeof fetch) => ({
  token: 'fake-token',
  baseUrl: 'https://api.example.org',
  fetch: send,
});
const answering = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => Response.json(body, { status }));

describe('copying a file from elsewhere', () => {
  it('has no places when the install has connectors turned off', async () => {
    const error = { code: 'not_found', message: 'no', requestId: 'r' };
    const send = answering({ error }, 404);
    expect(await listCloudSources('lesson', context(send))).toEqual({
      ok: true,
      data: { items: [] },
    });
  });

  it('asks for a sign-in at a known place only', async () => {
    const send = answering({ url: 'https://accounts.example.test/in' });
    expect((await startCloudSignIn('lesson', '../admin', context(send))).ok).toBe(false);
    expect(send).not.toHaveBeenCalled();
    expect((await startCloudSignIn('lesson', 'google_drive', context(send))).ok).toBe(true);
    expect(send.mock.calls[0]?.[0]).toBe(
      'https://api.example.org/cloud-files/google_drive/sign-in',
    );
  });

  it('takes no address and nothing else that is not asked for', async () => {
    const send = answering(aLessonFile(), 201);
    const { signal } = new AbortController();
    const body = { ticket: 't', fileId: 'f' };
    const withAddress = { ...body, url: 'https://files.example.test/a.pdf' };
    expect((await copyCloudFile(withAddress, signal, context(send))).ok).toBe(false);
    expect((await openCloudFiles('lesson', { state: 's' }, context(send))).ok).toBe(false);
    expect(send).not.toHaveBeenCalled();
    expect(await copyCloudFile(body, signal, context(send))).toEqual({
      ok: true,
      data: aLessonFile(),
    });
  });

  it('is for the work of a learner at addresses of their own', async () => {
    const send = answering({ items: [], canHandIn: true });
    const { signal } = new AbortController();
    const body = { ticket: 't', fileId: 'f' };
    const ids = { attemptId: crypto.randomUUID(), fileId: crypto.randomUUID() };
    const bad = { ...ids, attemptId: '../x' };
    expect((await copyHandInCloudFile(bad, body, signal, context(send))).ok).toBe(false);
    expect(send).not.toHaveBeenCalled();
    expect((await copyHandInCloudFile(ids, body, signal, context(send))).ok).toBe(true);
    await listCloudSources('hand-in', context(send));
    expect(send.mock.calls.map(([url]) => url)).toEqual([
      `https://api.example.org/me/attempts/${ids.attemptId}/hand-in-files/${ids.fileId}/copy`,
      'https://api.example.org/me/cloud-files',
    ]);
  });

  it('ends with the page that asked', async () => {
    const gone = new AbortController();
    const send = vi.fn<typeof fetch>(async (_url, init) => {
      gone.abort();
      init?.signal?.throwIfAborted();
      return Response.json(aLessonFile());
    });
    const result = await copyCloudFile({ ticket: 't', fileId: 'f' }, gone.signal, context(send));
    expect(result).toMatchObject({ ok: false, failure: { code: 'unreachable' } });
  });
});
