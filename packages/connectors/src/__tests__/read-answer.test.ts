import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { postForm } from '../oauth.js';
import { readJson } from '../read-json.js';
import { AnswerTooLargeError, jsonWithin, textWithin } from '../read-answer.js';
import { openLongAnswers, type LongAnswer, type LongAnswers } from '../testing-long-answers.js';

const MIB = 1024 * 1024;
const LARGE: LongAnswer[] = ['large', 'large_with_length'];
const never = new AbortController().signal;
const soon = () => AbortSignal.timeout(500);

let long: LongAnswers;
// One for each test: an answer that is still being sent must not fail the next one.
beforeEach(async () => {
  long = await openLongAnswers();
});
afterEach(() => long.close());

describe('an answer that is read', () => {
  it('is whole up to the size, and counts bytes, not letters', async () => {
    const limits = { most: 4, signal: never };

    await expect(textWithin(new Response('éé'), limits)).resolves.toBe('éé');
    await expect(textWithin(new Response('ééé'), limits)).rejects.toThrow(AnswerTooLargeError);
  });

  it('keeps a letter whose bytes came in two parts', async () => {
    const bytes = new TextEncoder().encode('"é"');
    const parts = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 2));
        controller.enqueue(bytes.slice(2));
        controller.close();
      },
    });

    await expect(jsonWithin(new Response(parts), { most: 9, signal: never })).resolves.toBe('é');
  });

  it('is empty when there is no body', async () => {
    const empty = new Response(null, { status: 204 });

    await expect(textWithin(empty, { most: 1, signal: never })).resolves.toBe('');
  });

  it.each(LARGE)('is given up beyond the size, and the rest is not sent: %s', async (kind) => {
    const answer = await fetch(long.url(kind));

    const read = textWithin(answer, { most: MIB, signal: never });

    await expect(read).rejects.toThrow('the answer is too large');
    await long.allClosed();
    expect(long.sentBytes()).toBeLessThan(20 * MIB);
  });

  it('is given up when the time is over, though more keeps coming', async () => {
    const signal = soon();
    const answer = await fetch(long.url('slow'), { redirect: 'error', signal });

    await expect(textWithin(answer, { most: MIB, signal })).rejects.toMatchObject({
      name: 'TimeoutError',
    });
    await long.allClosed();
  });
});

describe('a provider whose answer does not end', () => {
  it.each(['slow', ...LARGE] as const)('is unavailable: a page, %s', async (kind) => {
    const page = readJson(new URL(long.url(kind)), { key: 'key', signal: soon(), attempts: 1 });

    await expect(page).rejects.toMatchObject({ reason: 'unavailable' });
    await long.allClosed();
  });

  it.each(['slow', ...LARGE] as const)('is unavailable: a token, %s', async (kind) => {
    const token = postForm(long.url(kind), { grant_type: 'refresh_token' }, soon());

    await expect(token).rejects.toMatchObject({ reason: 'unavailable' });
    await long.allClosed();
  });
});
