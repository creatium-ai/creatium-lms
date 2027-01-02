import { createServer, type RequestListener, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AddressNotAllowed } from '../tool-address.js';
import { toolFetch } from '../tool-fetch.js';

const PAGES: Record<string, RequestListener> = {
  '/keys': ({ headers }, res) =>
    res.end(JSON.stringify({ accept: headers.accept, packed: headers['accept-encoding'] })),
  '/said': (req, res) => {
    res.write(`${req.method} `);
    req.pipe(res);
  },
  '/moved': (_req, res) => res.writeHead(302, { Location: '/keys' }).end(),
  '/connection': ({ socket }, res) => res.end(String(socket.remotePort)),
  '/empty': (_req, res) => res.writeHead(204).end(),
  '/odd': (_req, res) => res.writeHead(999).end(),
  '/upgrade': (_req, res) =>
    res.socket?.write('HTTP/1.1 101 Upgrade\r\nConnection: Upgrade\r\nUpgrade: other\r\n\r\n'),
  // Never answers.
  '/slow': () => undefined,
};

let server: Server;
let port: number;
let asked: string[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    asked.push(req.url ?? '');
    PAGES[req.url ?? '']?.(req, res);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  ({ port } = server.address() as AddressInfo);
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
});

const developing = toolFetch({ allowThisMachine: true });
const live = toolFetch({ allowThisMachine: false });

describe('calling a tool', () => {
  it('reads the answer, with the headers it was asked with', async () => {
    const response = await developing(`http://127.0.0.1:${port}/keys`, {
      headers: new Headers({ accept: 'application/json' }),
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      accept: 'application/json',
      packed: 'identity',
    });
  });

  it('sends what it is given to send', async () => {
    const response = await developing(`http://127.0.0.1:${port}/said`, {
      method: 'POST',
      body: 'a score',
    });
    await expect(response.text()).resolves.toBe('POST a score');
  });

  it('hands a redirect back without following it', async () => {
    asked = [];
    const response = await developing(`http://127.0.0.1:${port}/moved`);
    expect(response.status).toBe(302);
    expect(asked).toEqual(['/moved']);
  });

  it('tells where a redirect leads', async () => {
    const { headers } = await developing(`http://127.0.0.1:${port}/moved`);
    expect(headers.get('location')).toBe('/keys');
  });

  it('never uses an open connection of less strict rules', async () => {
    const strict = toolFetch({ allowThisMachine: true, publicOnly: true });
    const connection = async (call: typeof developing) =>
      (await call(`http://127.0.0.1:${port}/connection`)).text();
    const first = await connection(developing);
    expect(await connection(developing)).toBe(first);
    expect(await connection(strict)).not.toBe(first);
  });

  it('takes an answer with nothing in it', async () => {
    expect((await developing(`http://127.0.0.1:${port}/empty`)).status).toBe(204);
  });

  // Unhandled, the first ends the process and the second leaves the caller waiting for ever.
  it.each(['/odd', '/upgrade'])('only fails the call when the answer is %s', async (path) => {
    await expect(developing(`http://127.0.0.1:${port}${path}`)).rejects.toThrow();
  });

  it('stops waiting when told to', async () => {
    const signal = AbortSignal.timeout(50);
    await expect(developing(`http://127.0.0.1:${port}/slow`, { signal })).rejects.toThrow();
  });

  it.each(['127.0.0.1', '2130706433', 'localhost'])(
    'does not reach this server at %s on a live install',
    async (host) => {
      asked = [];
      await expect(live(`http://${host}:${port}/keys`)).rejects.toBeInstanceOf(AddressNotAllowed);
      expect(asked).toEqual([]);
    },
  );

  it('does not call this server by its IPv6 number', async () => {
    await expect(live(`http://[::1]:${port}/keys`)).rejects.toBeInstanceOf(AddressNotAllowed);
  });
});
