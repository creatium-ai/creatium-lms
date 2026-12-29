import 'server-only';
import { createHash } from 'node:crypto';
import { attachment, unavailable } from './company';
import type { Release } from './release';

const reported = new Set<string>();

function verificationError(version: string, name: string) {
  const key = version + '/' + name;
  const message = 'Desktop file verification failed';
  if (!reported.has(key)) {
    reported.add(key);
    console.error(message, version, name);
  }
  return new Error(message);
}

// Release the final chunk once the length and checksum match.
function verifiedFile(version: string, file: Release['windows']) {
  const hash = createHash('sha256');
  let remaining = file.bytes;
  let last: Uint8Array | undefined;
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      if (!chunk.byteLength) {
        return;
      }
      remaining -= chunk.byteLength;
      if (remaining < 0) {
        throw verificationError(version, file.name);
      }
      hash.update(chunk);
      if (remaining === 0) {
        last = chunk;
      } else {
        controller.enqueue(chunk);
      }
    },
    flush(controller) {
      if (!last || hash.digest('hex') !== file.sha256) {
        throw verificationError(version, file.name);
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
    if (response.status !== 200 || !response.body) {
      await response.body?.cancel();
      return unavailable(502);
    }
    if (size !== null && size !== String(file.bytes)) {
      verificationError(release.version, file.name);
      await response.body.cancel();
      return unavailable(502);
    }
    const stream = response.body.pipeThrough(verifiedFile(release.version, file), { signal });
    return new Response(stream, { headers: attachment(name, home, file, platform) });
  } catch {
    return unavailable(502);
  }
}
