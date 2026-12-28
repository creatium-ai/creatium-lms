import { once } from 'node:events';
import { Agent, createServer, get, type IncomingMessage, type RequestListener } from 'node:http';
import { type AddressInfo } from 'node:net';
import { afterEach, expect, it, vi } from 'vitest';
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
  const server = createServer(answer).listen(0, '127.0.0.1');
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
  return { server, ask };
}

const nothing = () => Promise.resolve();
const mailServer = () => ({ ...fakeMailer(), close: vi.fn() });

it('keeps the mail server until a request that still sends has its answer', async () => {
  const [begun, sent] = [gate(), gate()];
  const { server, ask } = await listening((_req, res) => {
    begun.open();
    void sent.passed.then(() => res.end('invited'));
  });
  const mailer = mailServer();
  const answer = ask();
  await begun.passed;

  const stopped = stopApi({ server, running: runningWork(), stopMail: nothing, mailer });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(mailer.close).not.toHaveBeenCalled();

  sent.open();
  expect((await answer).statusCode).toBe(200);
  await stopped;
  expect(mailer.close).toHaveBeenCalledOnce();
});

it('keeps the mail server until the email on its way has gone', async () => {
  const { server } = await listening((_req, res) => res.end());
  const mail = gate();
  const mailer = mailServer();

  const stopped = stopApi({ server, running: runningWork(), stopMail: () => mail.passed, mailer });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(mailer.close).not.toHaveBeenCalled();

  mail.open();
  await stopped;
  expect(mailer.close).toHaveBeenCalledOnce();
});

it('takes no more requests over a connection that was busy when it stopped', async () => {
  const [begun, done] = [gate(), gate()];
  const handled = vi.fn();
  const { server, ask } = await listening((_req, res) => {
    handled();
    begun.open();
    void done.passed.then(() => res.end('ok'));
  });
  const first = ask();
  await begun.passed;

  const stopped = stopApi({
    server,
    running: runningWork(),
    stopMail: nothing,
    mailer: mailServer(),
  });
  done.open();
  expect((await first).statusCode).toBe(200);
  const refused = await ask();
  expect(refused.headers.connection).toBe('close');
  expect(handled).toHaveBeenCalledOnce();
  expect(refused.statusCode).toBe(503);
  await stopped;
});

it('stops connector sync and moving in, and ends when the mail queue cannot', async () => {
  const { server } = await listening((_req, res) => res.end());
  const stopMovingIn = vi.fn(nothing);
  const stopSync = vi.fn();
  const mailer = mailServer();
  const stopMail = () => Promise.reject(new Error('no database'));

  const running = runningWork();
  const stopped = stopApi({ server, running, stopMovingIn, stopSync, stopMail, mailer });

  expect(stopSync).toHaveBeenCalledOnce();
  await stopped;

  expect(stopMovingIn).toHaveBeenCalledOnce();
  expect(mailer.close).toHaveBeenCalledOnce();
});
