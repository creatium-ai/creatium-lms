import { once } from 'node:events';
import { createServer, get, type IncomingMessage, type ServerResponse } from 'node:http';
import { type AddressInfo } from 'node:net';
import { setTimeout as after } from 'node:timers/promises';
import express from 'express';
import { afterEach, expect, it } from 'vitest';
import { sendPieces } from '../send.js';

const QUIET_MS = 300;
/** More than the system takes for a reader who reads nothing. */
const LARGE = Array.from({ length: 40 }, () => Buffer.alloc(1024 * 1024, 1));
const SIZE = 40 * 1024 * 1024;

const stops: (() => void)[] = [];
afterEach(() => stops.splice(0).forEach((stop) => stop()));

/** A real connection, as only that can be full. */
async function open(pieces: readonly Buffer[]) {
  let answered: ServerResponse | undefined;
  const app = express().get('/', async (_req, res) => {
    answered = res;
    await sendPieces(pieces, res, QUIET_MS);
  });
  const server = createServer(app).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const asked = get({ port, host: '127.0.0.1', agent: false });
  stops.push(() => {
    asked.destroy();
    server.closeAllConnections();
    server.close();
  });
  asked.on('error', () => undefined);
  const [reply] = (await once(asked, 'response')) as [IncomingMessage];
  reply.on('error', () => undefined);
  return { reply, res: answered as ServerResponse };
}

it('cuts off a reader who takes nothing more', async () => {
  const { reply, res } = await open(LARGE);
  reply.pause();
  const from = Date.now();
  await once(res, 'close');
  expect(res.writableFinished).toBe(false);
  expect(Date.now() - from).toBeLessThan(QUIET_MS * 10);
});

it.each([
  { name: 'many pieces', pieces: LARGE },
  { name: 'one large piece', pieces: [Buffer.concat(LARGE)] },
])('gives all of $name to a slow reader who goes on', async ({ pieces }) => {
  const { reply, res } = await open(pieces);
  const from = Date.now();
  let got = 0;
  for await (const chunk of reply) {
    const before = Math.floor(got / (4 * 1024 * 1024));
    got += (chunk as Buffer).length;
    if (Math.floor(got / (4 * 1024 * 1024)) > before) {
      await after(QUIET_MS / 3);
    }
  }
  expect(got).toBe(SIZE);
  expect(res.writableFinished).toBe(true);
  // Longer than somebody may take nothing.
  expect(Date.now() - from).toBeGreaterThan(QUIET_MS * 2);
});
