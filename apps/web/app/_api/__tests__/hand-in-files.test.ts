import { HAND_IN_FILE_LIMITS } from '@open-lms/contracts';
import { describe, expect, it, vi } from 'vitest';
import { ATTEMPT_ID } from '../../../test/learning';
import type { ApiCallContext } from '../call';
import {
  forwardHandInFile,
  openHandInFile,
  openMyHandInFile,
  removeHandInFile,
} from '../hand-in-files';
import { putStream } from '../put-stream';

// An upload goes past `fetch`, as `lesson-files.test.ts` tries with a real server.
vi.mock('../put-stream', () => ({ putStream: vi.fn() }));

const id = (last: number): string => `6e6e6e6e-0000-4000-8000-${String(last).padStart(12, '0')}`;
const PARAMS = { attemptId: ATTEMPT_ID, fileId: id(1) };
const PATH = `http://api.test/me/attempts/${ATTEMPT_ID}/hand-in-files/${id(1)}`;
const THEIRS = { courseId: id(2), handInId: id(3), fileId: id(1) };

function api(answer = () => Response.json({ items: [], canHandIn: true })) {
  const send = vi.fn<typeof fetch>(async () => answer());
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  const asked = () => send.mock.calls.map(([url, init]) => [init?.method, String(url)]);
  return { send, context, asked };
}
const upload = (fileName: string, length = 4) =>
  new Request(`http://lms.test/file?${new URLSearchParams({ fileName }).toString()}`, {
    method: 'PUT',
    headers: { 'content-length': String(length) },
    body: 'file',
  });

describe('a file beside the work for an assignment', () => {
  it('is kept and removed at its own address', async () => {
    const { context, asked } = api();
    vi.mocked(putStream).mockResolvedValueOnce(Response.json({ items: [], canHandIn: true }));
    expect(await forwardHandInFile(upload('My plan.pdf'), PARAMS, context)).toMatchObject({
      ok: true,
    });
    expect(putStream).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ method: 'PUT', url: `${PATH}?fileName=My+plan.pdf` }),
    );
    expect(await removeHandInFile(PARAMS, context)).toMatchObject({ ok: true });
    expect(asked()).toEqual([['DELETE', PATH]]);
  });

  it('is opened by its learner, and by who may see that work', async () => {
    const { context, asked } = api(() => new Response('%PDF-'));
    expect(await openMyHandInFile(PARAMS, context)).toMatchObject({ ok: true });
    expect(await openHandInFile(THEIRS, context)).toMatchObject({ ok: true });
    expect(asked()).toEqual([
      ['GET', PATH],
      ['GET', `http://api.test/progress/courses/${id(2)}/hand-ins/${id(3)}/files/${id(1)}`],
    ]);
  });

  it('is asked for with nothing but ids and a name, and is never too large', async () => {
    const { send, context } = api();
    vi.mocked(putStream).mockClear();
    const bad = { ...PARAMS, fileId: '../me' };
    const missing = { ok: false, failure: { code: 'not_found' } };
    expect(await forwardHandInFile(upload('a.pdf'), bad, context)).toMatchObject(missing);
    expect(await removeHandInFile(bad, context)).toMatchObject(missing);
    expect(await openMyHandInFile(bad, context)).toMatchObject(missing);
    expect(await openHandInFile({ ...THEIRS, courseId: '..' }, context)).toMatchObject(missing);
    expect(await forwardHandInFile(upload('a/b.pdf'), PARAMS, context)).toMatchObject({
      failure: { code: 'validation_failed' },
    });
    const large = upload('a.pdf', HAND_IN_FILE_LIMITS.fileBytes + 1);
    expect(await forwardHandInFile(large, PARAMS, context)).toMatchObject({
      failure: { code: 'payload_too_large' },
    });
    expect(send).not.toHaveBeenCalled();
    expect(putStream).not.toHaveBeenCalled();
  });
});
