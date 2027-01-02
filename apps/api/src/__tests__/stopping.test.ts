import { once } from 'node:events';
import {
  Agent,
  get,
  type IncomingMessage,
  type RequestListener,
  type Server,
  type ServerResponse,
} from 'node:http';
import { connect, type AddressInfo, type Socket } from 'node:net';
import { setImmediate } from 'node:timers/promises';
import { afterEach, expect, it, vi } from 'vitest';
import { drainingHttp } from '../draining-http.js';
import { stopAll } from '../jobs/stop-all.js';
import { fakeMailer } from '../mail/mailer.js';
import { runningWork } from '../running-work.js';
import { stopApi } from '../stopping.js';

const ends: (() => void)[] = [];
afterEach(() => {
  for (const end of ends.splice(0)) {
    end();
  }
});

/** A step that waits until it is told to go on. */
function gate() {
  let open = (): void => undefined;
  const passed = new Promise<void>((resolve) => (open = resolve));
  return { passed, open: () => open() };
}

/** A server, asked over connections that are kept, as the web app asks the API. */
async function listening(answer: RequestListener) {
  const http = drainingHttp(answer);
  const server = http.server.listen(0, '127.0.0.1');
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  ends.push(() => {
    agent.destroy();
    server.closeAllConnections();
  });
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const ask = async () => {
    const [answered] = (await once(get({ host: '127.0.0.1', port, agent }), 'response')) as [
      IncomingMessage,
    ];
    answered.resume();
    await once(answered, 'end');
    return answered;
  };
  return { http, server, ask };
}

const nothing = () => Promise.resolve();
const mailServer = () => ({ ...fakeMailer(), close: vi.fn() });

it('keeps the mail server until a busy sweep drains even when a sibling fails', async () => {
  const { http, server } = await listening((_req, res) => res.end());
  const closed = once(server, 'close');
  const round = gate();
  const mailer = mailServer();
  const stopSweeps = () => stopAll([() => Promise.reject(new Error('failed')), () => round.passed]);

  const stopped = stopApi({ http, running: runningWork(), stopMail: nothing, stopSweeps, mailer });
  await closed;
  await setImmediate();
  expect(mailer.close).not.toHaveBeenCalled();

  round.open();
  await stopped;
  expect(mailer.close).toHaveBeenCalledOnce();
});

it('keeps the mail server until a request that still sends has its answer', async () => {
  const [begun, sent] = [gate(), gate()];
  const { http, ask } = await listening((_req, res) => {
    begun.open();
    void sent.passed.then(() => res.end('invited'));
  });
  const mailer = mailServer();
  const answer = ask();
  await begun.passed;

  const stopped = stopApi({ http, running: runningWork(), stopMail: nothing, mailer });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(mailer.close).not.toHaveBeenCalled();

  sent.open();
  expect((await answer).statusCode).toBe(200);
  await stopped;
  expect(mailer.close).toHaveBeenCalledOnce();
});

it('keeps the mail server until the email on its way has gone', async () => {
  const { http } = await listening((_req, res) => res.end());
  const mail = gate();
  const mailer = mailServer();

  const stopped = stopApi({ http, running: runningWork(), stopMail: () => mail.passed, mailer });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(mailer.close).not.toHaveBeenCalled();

  mail.open();
  await stopped;
  expect(mailer.close).toHaveBeenCalledOnce();
});

it.each([
  ['a job that looks for work now and then', 'stopSweeps'],
  ['the connector sync', 'stopSync'],
])('starts no new round of %s, and waits for the one that is running', async (_what, name) => {
  const { http } = await listening((_req, res) => res.end());
  const round = gate();
  const stop = vi.fn(() => round.passed);
  const mailer = mailServer();
  const running = runningWork();

  const stopped = stopApi({ http, running, stopMail: nothing, mailer, [name]: stop });
  expect(stop).toHaveBeenCalledOnce();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(mailer.close).not.toHaveBeenCalled();

  round.open();
  await stopped;
  expect(mailer.close).toHaveBeenCalledOnce();
});

it('finishes a busy response and tells the client to use a new connection', async () => {
  const [begun, done] = [gate(), gate()];
  const handled = vi.fn();
  const { http, ask } = await listening((_req, res) => {
    handled();
    begun.open();
    void done.passed.then(() => res.end('ok'));
  });
  const first = ask();
  await begun.passed;

  const stopped = stopApi({
    http,
    running: runningWork(),
    stopMail: nothing,
    mailer: mailServer(),
  });
  done.open();
  const answer = await first;
  expect(answer.statusCode).toBe(200);
  expect(answer.headers.connection).toBe('close');
  await stopped;
  expect(handled).toHaveBeenCalledOnce();
});

const wireRequest = (path: string) => `GET /${path} HTTP/1.1\r\nHost: localhost\r\n\r\n`;

async function openWire(server: Server): Promise<Socket> {
  const { port } = server.address() as AddressInfo;
  const socket = connect({ host: '127.0.0.1', port });
  ends.push(() => socket.destroy());
  await once(socket, 'connect');
  return socket;
}

it('drops queued responses when the client abruptly closes their socket', async () => {
  const queued = Promise.withResolvers<{ owner: Socket; response: ServerResponse }>();
  const { http, server } = await listening((req, response) => {
    if (req.url === '/queued') {
      queued.resolve({ owner: req.socket, response });
    }
  });
  const client = await openWire(server);
  client.write(wireRequest('first') + wireRequest('queued'));
  const { owner, response } = await queued.promise;
  const stopped = Promise.withResolvers<void>();
  owner.once('close', () => {
    void stopApi({ http, running: runningWork(), stopMail: nothing, mailer: mailServer() }).then(
      stopped.resolve,
      stopped.reject,
    );
  });
  client.resetAndDestroy();
  await stopped.promise;

  expect(response.getHeader('Connection')).toBeUndefined();
});

it('keeps the socket close listener count stable while reusing a connection', async () => {
  const sockets = new Set<Socket>();
  const counts = new Set<number>();
  const { http, ask } = await listening((req, res) => {
    sockets.add(req.socket);
    counts.add(req.socket.listenerCount('close'));
    res.end('ok');
  });
  for (let i = 0; i < 4; i += 1) {
    expect((await ask()).statusCode).toBe(200);
  }
  await stopApi({ http, running: runningWork(), stopMail: nothing, mailer: mailServer() });

  expect(sockets.size).toBe(1);
  expect(counts.size).toBe(1);
});

it('drains admitted pipeline responses without starting buffered requests', async () => {
  const [parsed, finish] = [gate(), gate()];
  const handled: string[] = [];
  let stopped: Promise<void> | undefined;
  const { http, server } = await listening((req, res) => {
    handled.push(req.url ?? '');
    if (req.url === '/second') {
      stopped = stopApi({ http, running: runningWork(), stopMail: nothing, mailer: mailServer() });
      server.once('request', parsed.open);
    }
    void finish.passed.then(() => res.end('accepted'));
  });
  const socket = await openWire(server);
  let wire = '';
  socket.setEncoding('utf8').on('data', (chunk: string) => (wire += chunk));
  const closed = once(socket, 'close');
  socket.write(wireRequest('first') + wireRequest('second') + wireRequest('buffered'));
  await parsed.passed;
  expect(stopped).toBeDefined();
  finish.open();
  await closed;
  await stopped;

  expect(handled).toEqual(['/first', '/second']);
  expect(wire.match(/HTTP\/1\.1 200 OK/g)).toHaveLength(2);
  expect(wire).toContain('Connection: close');
  expect(wire).not.toContain('503');
});

it('stops connector sync and moving in, and ends when the mail queue cannot', async () => {
  const { http } = await listening((_req, res) => res.end());
  const stopMovingIn = vi.fn(nothing);
  const stopSync = vi.fn();
  const mailer = mailServer();
  const stopMail = () => Promise.reject(new Error('no database'));

  const running = runningWork();
  const stopped = stopApi({ http, running, stopMovingIn, stopSync, stopMail, mailer });

  expect(stopSync).toHaveBeenCalledOnce();
  await stopped;

  expect(stopMovingIn).toHaveBeenCalledOnce();
  expect(mailer.close).toHaveBeenCalledOnce();
});
