import { Buffer } from 'node:buffer';
import { net } from 'electron';

// Electron's generic session.fetch has no initiating origin. Supply the saved
// site's origin to Chromium so it can enforce same-origin cookie semantics.
export function courseRequest(session, url, options) {
  const { signal, ...init } = options;
  signal.throwIfAborted();
  const request = net.request({ session, url, ...init });
  const abort = () => request.abort();
  signal.addEventListener('abort', abort, { once: true });
  const response = new Promise((resolve, reject) => {
    const failed = () => reject(new Error('Course request interrupted'));
    request.on('error', failed);
    request.on('abort', failed);
    request.on('response', (stream) => {
      const parts = [];
      let length = 0;
      stream.on('error', failed);
      stream.on('aborted', failed);
      stream.on('data', (chunk) => {
        length += chunk.length;
        if (length > 8 * 1024 * 1024) {
          abort();
          failed();
        } else {
          parts.push(chunk);
        }
      });
      stream.on('end', () =>
        resolve({
          status: stream.statusCode,
          retryAfter: stream.headers['retry-after'],
          ok: stream.statusCode === 200,
          json: () => JSON.parse(Buffer.concat(parts).toString('utf8')),
        }),
      );
    });
    request.end();
  });
  return response.finally(() => signal.removeEventListener('abort', abort));
}
