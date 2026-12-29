// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aVideo } from '../../../../../../test/courses';
import { browserApi } from '../api';

const ID = '5f0c2a52-8f0e-4d5e-9a57-2f1f8f0c0a11';
const answering = (body: unknown, status = 200) => {
  const send = vi.fn(async (_url: string) => Response.json(body, { status }));
  vi.stubGlobal('fetch', send);
  return send;
};
const refused = (error: object) => answering({ error }, 409);
afterEach(() => vi.unstubAllGlobals());

describe('asking for the video to be put in the course', () => {
  it.each([
    [false, '?wasPublished=false'],
    [true, '?wasPublished=true'],
    [undefined, ''],
  ])('says whether the page showed a published course: %s', async (wasPublished, query) => {
    const send = answering(aVideo());
    expect(await browserApi.complete(ID, wasPublished)).toMatchObject({ ok: true });
    expect(send.mock.calls[0]?.[0]).toBe(`/admin-api/video-uploads/${ID}/complete${query}`);
  });

  it('knows a course that was published meanwhile from any other conflict', async () => {
    refused({ code: 'conflict', paths: ['wasPublished'] });
    const answer = await browserApi.complete(ID, false);
    expect(answer).toMatchObject({ ok: false, code: 'published_meanwhile' });
    refused({ code: 'conflict' });
    expect(await browserApi.complete(ID, false)).toMatchObject({ ok: false, code: 'conflict' });
  });
});
