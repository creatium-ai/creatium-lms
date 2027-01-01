import { type ServerResponse } from 'node:http';

/** A file, or where it is. */
export type FakeContent = { bytes: Buffer } | { location: string };

export function sendContent(res: ServerResponse, content: FakeContent): void {
  if ('location' in content) {
    res.writeHead(302, { location: content.location });
    res.end();
  } else {
    res.writeHead(200);
    res.end(content.bytes);
  }
}
