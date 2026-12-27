// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { ApiResult } from '../../_api/call';
import { jsonBody, MAX_JSON_BYTES } from '../json-body';
import { learnerRoute } from '../learner-route';

const JSON_TYPE = { 'content-type': 'application/json' };
const PART = 64 * 1024;

const post = (body: BodyInit | null, headers: Record<string, string> = JSON_TYPE): Request =>
  new Request('https://lms.example.org/learner-api/me/thing', {
    method: 'POST',
    headers: { 'sec-fetch-site': 'same-origin', ...headers },
    body,
    duplex: 'half',
  } as RequestInit);

/** A JSON text of exactly this many bytes. */
const textOf = (bytes: number): string => `"${'a'.repeat(bytes - 2)}"`;

/** A body that never ends, sent without its length. `sent` counts the parts that were asked for. */
function endless() {
  const sent = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      sent();
      controller.enqueue(new Uint8Array(PART).fill(32));
    },
  });
  return { sent, body };
}

describe('the JSON body of a request', () => {
  it('is taken up to the most the API takes, and not a byte more', async () => {
    const most = textOf(MAX_JSON_BYTES);
    expect(await jsonBody(post(most))).toEqual({ value: 'a'.repeat(MAX_JSON_BYTES - 2) });
    expect(await jsonBody(post(textOf(MAX_JSON_BYTES + 1)))).toBe('payload_too_large');
  });

  it('counts bytes, not letters', async () => {
    const letters = `"${'é'.repeat(MAX_JSON_BYTES / 2)}"`;
    expect(letters.length).toBeLessThan(MAX_JSON_BYTES);
    expect(await jsonBody(post(letters))).toBe('payload_too_large');
  });

  it('keeps a letter whole that came in two parts', async () => {
    const [start, end] = [new TextEncoder().encode('"é"').slice(0, 2), new Uint8Array([0xa9, 34])];
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(start);
        controller.enqueue(end);
        controller.close();
      },
    });
    expect(await jsonBody(post(body))).toEqual({ value: 'é' });
  });

  it('is not read when its length says that it is too large', async () => {
    const { sent, body } = endless();
    const told = { ...JSON_TYPE, 'content-length': String(MAX_JSON_BYTES + 1) };
    expect(await jsonBody(post(body, told))).toBe('payload_too_large');
    expect(sent.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('is read no further than the limit when its length is not told', async () => {
    const { sent, body } = endless();
    expect(await jsonBody(post(body))).toBe('payload_too_large');
    expect(sent.mock.calls.length).toBeLessThanOrEqual(MAX_JSON_BYTES / PART + 3);
  });

  it.each([
    ['no body', null, JSON_TYPE],
    ['an empty body', '', JSON_TYPE],
    ['another type', '{}', { 'content-type': 'text/plain' }],
  ])('is refused for %s', async (_name, body, headers) => {
    expect(await jsonBody(post(body, headers))).toBe('validation_failed');
  });
});

it('a route answers 413 to a body that is too large, without the call', async () => {
  const run = vi.fn(async (): Promise<ApiResult<null>> => ({ ok: true, data: null }));
  const response = await learnerRoute(run, { body: true })(post(textOf(MAX_JSON_BYTES + 1)), {
    params: Promise.resolve({}),
  });
  expect(response.status).toBe(413);
  expect(await response.json()).toEqual({ error: { code: 'payload_too_large', requestId: null } });
  expect(run).not.toHaveBeenCalled();
});
