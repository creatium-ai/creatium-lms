import { once } from 'node:events';
import { request, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { createApp } from '../app.js';
import { drainingHttp } from '../draining-http.js';
import { startCatcher } from '../mail/__tests__/catcher.js';
import { startMail } from '../mail/start.js';
import { runningWork } from '../running-work.js';
import { stopApi } from '../stopping.js';
import { anAddress, openInviteWorld, WEB, type InviteWorld } from './invites.js';
import { signedInAs } from './test-app.js';

/** More than go out at once, so some have not begun when the API is told to stop. */
const PEOPLE = 8;

let w: InviteWorld;
beforeAll(async () => {
  w = await openInviteWorld();
});
afterAll(() => w.close());

/** A mail server that takes no mail before it is told to. */
async function waitingMailServer() {
  const [asked, open] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const catcher = await startCatcher(0, {
    onMailFrom(_from, _session, done) {
      asked.resolve();
      void open.promise.then(() => done());
    },
  });
  return { catcher, asked: asked.promise, open: open.resolve };
}

function invite(server: Server, emails: string[]) {
  const { port } = server.address() as AddressInfo;
  const asking = request({
    port,
    host: '127.0.0.1',
    path: '/invites',
    method: 'POST',
    headers: { 'content-type': 'application/json' },
  });
  // It leaves before the answer, which is what this is about.
  asking.on('error', () => undefined);
  asking.end(JSON.stringify({ emails }));
  return asking;
}

it('mails a whole list when whoever sent it leaves while the API stops', async () => {
  const { catcher, asked, open } = await waitingMailServer();
  const mailer = startMail({
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(catcher.port),
    MAIL_FROM: 'no-reply@example.com',
    LMS_WEB_URL: WEB,
  });
  const running = runningWork();
  const invites = { mailer, webOrigin: WEB };
  const authenticate = signedInAs(w.admin);
  const app = createApp({ db: w.t.db, authenticate, invites, running });
  const http = drainingHttp(app);
  const server = http.server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const asking = invite(server, Array.from({ length: PEOPLE }, anAddress));
  await asked;
  const noConnection = once(server, 'close');
  const stopped = stopApi({ http, running, stopMail: () => Promise.resolve(), mailer });
  asking.destroy();
  await noConnection;
  open();
  await stopped;

  const rows = await w.t.db.select().from(schema.personInvites);
  expect(rows.map((row) => row.lastMailOutcome)).toEqual(Array(PEOPLE).fill('sent'));
  expect(catcher.mails).toHaveLength(PEOPLE);
  await catcher.close();
});
