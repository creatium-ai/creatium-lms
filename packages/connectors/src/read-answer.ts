export interface AnswerLimits {
  /** In bytes, counted after unpacking. */
  most: number;
  /** The one its request was sent with. Asked for always, so that nobody waits without an end. */
  signal: AbortSignal | null | undefined;
}

export class AnswerTooLargeError extends Error {
  constructor() {
    super('the answer is too large');
    this.name = 'AnswerTooLargeError';
  }
}

async function readAll(reader: ReadableStreamDefaultReader<Uint8Array>, most: number) {
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    bytes += part.value.byteLength;
    if (bytes > most) {
      throw new AnswerTooLargeError();
    }
    text += decoder.decode(part.value, { stream: true });
  }
  return text + decoder.decode();
}

/**
 * The text of an answer from another server. It fails once more than `most` has come, and when
 * `signal` ends, and then the rest is not sent.
 *
 * `fetch` was given that signal too, but not every Node keeps it: with `redirect: 'error'` Node 24.13
 * can drop it when it cleans up its memory while the body is still coming. Node 26.15 keeps it.
 */
export async function textWithin(
  response: Response,
  { most, signal }: AnswerLimits,
): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    return '';
  }
  // The answer may have broken off already, which nobody has to hear of twice.
  const stop = () => void reader.cancel().catch(() => undefined);
  signal?.addEventListener('abort', stop, { once: true });
  try {
    signal?.throwIfAborted();
    const text = await readAll(reader, most);
    // A reader that is stopped says that the answer is complete.
    signal?.throwIfAborted();
    return text;
  } finally {
    signal?.removeEventListener('abort', stop);
    stop();
  }
}

export const jsonWithin = async (response: Response, limits: AnswerLimits): Promise<unknown> =>
  JSON.parse(await textWithin(response, limits));
