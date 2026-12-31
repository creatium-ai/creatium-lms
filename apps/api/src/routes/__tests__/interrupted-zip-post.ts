import { createServer, request, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { onTestFinished, vi } from 'vitest';

function eventValue<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

export async function interruptedZipPost(listener: RequestListener, path: string, length: number) {
  const received = eventValue<number>();
  const answered = eventValue<number>();
  const server = createServer(listener);
  server.prependOnceListener('request', (req, res) => {
    // Observing data earlier would put the stream in flowing mode before the route reads it.
    req.once('resume', () => {
      req.once('data', (chunk: Buffer) => received.resolve(chunk.length));
    });
    vi.spyOn(res, 'end').mockImplementationOnce(() => {
      answered.resolve(res.statusCode);
      return res.destroy();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  onTestFinished(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });
  const { port } = server.address() as AddressInfo;
  const client = request(`http://127.0.0.1:${port}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/zip', 'content-length': length },
  });
  const lost = eventValue<boolean>();
  client.once('error', () => lost.resolve(true));
  client.once('response', (res) => {
    res.resume();
    lost.resolve(false);
  });
  onTestFinished(() => {
    client.destroy();
  });
  return { client, received: received.promise, answered: answered.promise, lost: lost.promise };
}
