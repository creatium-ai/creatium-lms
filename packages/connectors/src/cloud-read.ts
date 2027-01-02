import { ConnectorError } from './types.js';

const SIGN_IN_OVER = 401;
const NOT_ALLOWED = 403;

/** Asks for a file's bytes. A redirect is never followed by itself: see `redirect`. */
export async function askBytes(
  url: URL,
  {
    token,
    signal,
    redirect = 'error',
  }: { token?: string; signal: AbortSignal; redirect?: 'error' | 'manual' },
): Promise<Response> {
  try {
    return await fetch(url, {
      headers: {
        // Packed on the way, it would not be as long as its provider said.
        'accept-encoding': 'identity',
        ...(token && { authorization: `Bearer ${token}` }),
      },
      redirect,
      signal,
    });
  } catch {
    throw new ConnectorError('unavailable');
  }
}

/** The body of a good answer. Anything else the provider said is dropped unread. */
export async function bytesIn(res: Response): Promise<ReadableStream<Uint8Array>> {
  if (res.ok && res.body) {
    return res.body;
  }
  await res.body?.cancel();
  if (res.status === SIGN_IN_OVER) {
    throw new ConnectorError('key_refused');
  }
  throw new ConnectorError(res.status === NOT_ALLOWED ? 'missing_access' : 'unavailable');
}
