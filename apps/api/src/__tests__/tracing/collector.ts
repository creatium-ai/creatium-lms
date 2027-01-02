import { once } from 'node:events';
import { createServer } from 'node:http';
import { type AddressInfo } from 'node:net';

interface Sent {
  name: string;
  traceId: string;
  parentSpanId?: string;
  attributes: { key: string; value: Record<string, unknown> }[];
  status: { code?: number; message?: string };
  events?: { name: string; attributes: { key: string; value: Record<string, unknown> }[] }[];
}

interface Body {
  resourceSpans: { scopeSpans: { spans: Sent[] }[] }[];
}

/** An operator's collector: it keeps what it is sent. With `answers` off it takes it and says nothing. */
export async function startCollector(answers = true) {
  const bodies: string[] = [];
  const server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (part: Buffer) => parts.push(part));
    req.on('end', () => {
      bodies.push(Buffer.concat(parts).toString('utf8'));
      if (answers) {
        res.setHeader('content-type', 'application/json').end('{}');
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const spans = () =>
    bodies
      .flatMap((body) => (JSON.parse(body) as Body).resourceSpans)
      .flatMap((resource) => resource.scopeSpans)
      .flatMap((scope) => scope.spans);
  return {
    address: `http://127.0.0.1:${port}`,
    /** Every byte it was sent, for what must not be in there. */
    text: () => bodies.join('\n'),
    spans,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

/** The attributes of a span or event, as plain values. */
export const plain = (attributes: Sent['attributes']): Record<string, unknown> =>
  Object.fromEntries(attributes.map(({ key, value }) => [key, Object.values(value)[0]]));
