import { type lookup } from 'node:dns';
import { createTransport } from 'nodemailer';
import { afterEach, describe, expect, it } from 'vitest';
import { checkedLookup } from '../../lti/tool-address.js';
import { guardedSocket, mayBeMailServer } from '../guarded-socket.js';
import { smtpMailer } from '../smtp.js';
import { startCatcher, type Catcher } from './catcher.js';
import { neverGreets, startScripted, type ScriptedServer } from './scripted-server.js';

const HERE = { allowThisMachine: true };
const HERE_ONLY = ['127.0.0.1', '::1', 'localhost', 'LOCALHOST', 'mail.localhost', '[::1]'];
const NEVER = ['169.254.169.254', '[fd00:ec2::254]', '0.0.0.0', '100.100.100.200'];
const from = 'courses@example.test';
const mail = { to: 'ada@example.test', subject: 'Hello', text: 'Hello', html: '<p>Hello</p>' };

let server: Catcher | ScriptedServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

/** A name server that sends every name to these addresses. */
const answering = (...addresses: string[]) =>
  ((_name: string, _options: object, done: (...found: unknown[]) => void) =>
    done(
      null,
      addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })),
    )) as unknown as typeof lookup;

const open = (host: string, port: number, get = guardedSocket()) =>
  new Promise<string>((done) => {
    get({ host, port, connectionTimeout: 300 }, (error, found) => {
      if (found) {
        found.connection?.destroy();
      }
      done(error ? ((error as NodeJS.ErrnoException).code ?? 'no code') : 'connected');
    });
  });

describe('a mail server an admin types in', () => {
  it.each([...HERE_ONLY, ...NEVER])('is never %s', (host) => {
    expect(mayBeMailServer(host)).toBe(false);
  });

  it.each(['smtp.example.test', '10.0.0.5', '192.168.1.20', '203.0.113.7', '[2001:db8::7]'])(
    'may be %s',
    (host) => {
      expect(mayBeMailServer(host)).toBe(true);
    },
  );

  it.each(HERE_ONLY.slice(0, 3))('gets no connection to %s', async (host) => {
    const listening = await startScripted(neverGreets);
    server = listening;
    expect(await open(host, listening.port)).toBe('ESOCKET');
    expect(listening.accepted()).toBe(0);
  });

  it.each([['127.0.0.1'], ['169.254.169.254'], ['203.0.113.7', '127.0.0.1'], ['::ffff:127.0.0.1']])(
    'gets no connection by a name that leads to %s',
    async (...addresses) => {
      const listening = await startScripted(neverGreets);
      server = listening;
      const lookup = checkedLookup({ allowThisMachine: false }, answering(...addresses));
      const get = guardedSocket(undefined, lookup);
      expect(await open('mail.example.test', listening.port, get)).toBe('ESOCKET');
      expect(listening.accepted()).toBe(0);
    },
  );

  it('ends with the same reason when nothing listens', async () => {
    const gone = await startScripted(neverGreets);
    await gone.close();
    expect(await open('127.0.0.1', gone.port, guardedSocket(HERE))).toBe('ESOCKET');
  });

  it('sends through the smtp client with the settings of the form', async () => {
    const listening = await startScripted(neverGreets);
    server = listening;
    const settings = { host: 'localhost', port: listening.port, secure: false, from };
    const mailer = smtpMailer({ ...settings, typedIn: true });
    expect(await mailer.send(mail)).toEqual({ outcome: 'failed', reason: 'ESOCKET' });
    mailer.close();
    expect(listening.accepted()).toBe(0);
  });

  it('delivers over the connection it opened', async () => {
    const catcher = await startCatcher(0);
    server = catcher;
    const lookup = checkedLookup(HERE, answering('127.0.0.1'));
    const transport = createTransport({
      host: 'mail.example.test',
      port: catcher.port,
      pool: true,
      getSocket: guardedSocket(HERE, lookup),
    });
    await transport.sendMail({ from, ...mail });
    transport.close();
    expect(catcher.mails).toMatchObject([{ sender: from, recipients: [mail.to] }]);
  });
});
