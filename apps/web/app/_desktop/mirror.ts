import 'server-only';
import { attachment, unavailable } from './company';
import type { Release } from './release';

// Withhold the final chunk until EOF so an overlong body cannot look complete.
function exactLength(bytes: number) {
  let last: Uint8Array | undefined;
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      if (!chunk.byteLength) {
        return;
      }
      bytes -= chunk.byteLength;
      if (bytes < 0) {
        throw new Error('Desktop file too long');
      }
      if (bytes === 0) {
        last = chunk;
      } else {
        controller.enqueue(chunk);
      }
    },
    flush(controller) {
      if (!last) {
        throw new Error('Desktop file incomplete');
      }
      controller.enqueue(last);
    },
  });
}

export async function fromMirror(
  release: Release,
  platform: 'windows' | 'apple' | 'intel',
  name: string | null,
  home: string | null,
  request: Request,
) {
  const file = release[platform];
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(60 * 60_000)]);
  try {
    const response = await fetch(release.base + file.name, {
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
      headers: { 'Accept-Encoding': 'identity' },
      signal,
    });
    const size = response.headers.get('content-length');
    if (
      response.status !== 200 ||
      !response.body ||
      (size !== null && size !== String(file.bytes))
    ) {
      await response.body?.cancel();
      return unavailable(502);
    }
    const stream = response.body.pipeThrough(exactLength(file.bytes), { signal });
    return new Response(stream, { headers: attachment(name, home, file) });
  } catch {
    return unavailable(502);
  }
}
