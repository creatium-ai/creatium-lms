import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  INVITE_LIMITS,
  InviteResendResponse,
  InvitesResponse,
  Person,
  type InviteResult,
} from '@open-lms/contracts';
import { seedPerson } from '@open-lms/db/testing';
import {
  anAddress,
  as,
  inviteRows,
  openInviteWorld,
  type InviteWorld,
} from '../../__tests__/invites.js';
import { inviteSetup } from '../../invites/setup.js';
import { startCatcher } from '../../mail/__tests__/catcher.js';
import {
  neverGreets,
  startScripted,
  stallsAfterData,
  type Script,
  type ScriptedServer,
} from '../../mail/__tests__/scripted-server.js';
import { type Mailer, type MailResult } from '../../mail/mailer.js';
import { SEND_DEADLINE_MS, smtpMailer, type SmtpMailer } from '../../mail/smtp.js';

const SENT: MailResult = { outcome: 'sent' };
const REFUSED: MailResult = { outcome: 'failed', reason: 'EENVELOPE 550' };
const UNSURE: MailResult = { outcome: 'failed', reason: 'ECONNECTION', unsure: true };

let w: InviteWorld;
let server: Pick<ScriptedServer, 'port' | 'close'> | undefined;
let smtp: SmtpMailer | undefined;

beforeAll(async () => {
  w = await openInviteWorld();
});
afterEach(async () => {
  smtp?.close();
  await server?.close();
  server = undefined;
});
afterAll(() => w.close());

const mailerThat = (send: () => Promise<MailResult>): Mailer => ({ configured: true, send });
const answering = (result: MailResult): Mailer => mailerThat(() => Promise.resolve(result));

async function invite(wiring: object, email = anAddress()): Promise<InviteResult> {
  const res = await as(w, w.admin, wiring)
    .post('/invites')
    .send({ emails: [email] });
  return InvitesResponse.parse(res.body).results[0];
}
const cardOf = async (id = '') => Person.parse((await as(w).get(`/people/${id}`)).body).invite;
const storedOf = async (id = '') => (await inviteRows(w, id))[0].lastMailOutcome;
const resend = (id: string | undefined, mailer: Mailer) =>
  as(w, w.admin, { mailer }).post(`/people/${id}/invite/resend`);

describe('an invite whose mail the server did not confirm', () => {
  it('says so in the results and on the person, and keeps the link to pass on', async () => {
    const result = await invite({ mailer: answering(UNSURE) });

    expect(result).toMatchObject({ outcome: 'invited', mail: 'failed', unsure: true });
    expect(result.link).toBeDefined();
    expect(await storedOf(result.personId)).toBeNull();
    expect(await cardOf(result.personId)).toMatchObject({ mail: 'failed', unsure: true });
  });

  it('waits out the minute before another, as after one that went out', async () => {
    const email = anAddress();
    const { personId } = await invite({ mailer: answering(UNSURE) }, email);

    expect((await resend(personId, answering(SENT))).status).toBe(429);
    expect(await invite({ mailer: answering(SENT) }, email)).toMatchObject({
      outcome: 'just_invited',
    });
  });

  it('says so of one sent again, and when the next may go', async () => {
    const personId = await seedPerson(w.t.db, w.org);

    const sent = InviteResendResponse.parse((await resend(personId, answering(UNSURE))).body);

    expect(sent).toMatchObject({ mail: 'failed', unsure: true });
    const wait = Date.parse(sent.nextResendAt) - Date.parse(sent.sentAt);
    expect(wait).toBe(INVITE_LIMITS.resendSeconds * 1000);
  });
});

describe('an invite whose mail is still on its way when the time is up', () => {
  it('may have arrived, until it is known how it went', async () => {
    let arrive = (_result: MailResult): void => undefined;
    const mailer = mailerThat(() => new Promise((resolve) => (arrive = resolve)));

    const { personId, ...result } = await invite({ mailer, sendTimeoutMs: 80 });

    expect(result).toMatchObject({ mail: 'failed', unsure: true });
    arrive(SENT);
    await sleep(200);
    const card = await cardOf(personId);
    expect(card).toMatchObject({ mail: 'sent' });
    expect(card).not.toHaveProperty('unsure');
  });
});

describe('an invite whose mail failed for sure', () => {
  it('is not said to have arrived anywhere, and can be sent again at once', async () => {
    const result = await invite({ mailer: answering(REFUSED) });

    expect(result).toMatchObject({ mail: 'failed' });
    expect(result).not.toHaveProperty('unsure');
    expect(await cardOf(result.personId)).not.toHaveProperty('unsure');
    const again = await resend(result.personId, answering(REFUSED));
    expect(again.status).toBe(200);
    expect(again.body).not.toHaveProperty('unsure');
    expect(again.body.nextResendAt).toBe(again.body.sentAt);
  });
});

describe('a real connection', () => {
  const mailerAt = (port: number) =>
    smtpMailer({ host: '127.0.0.1', port, secure: false, from: 'no-reply@lms.test' }, 1000);

  const inviteOver = async (script: Script) => {
    server = await startScripted(script);
    smtp = mailerAt(server.port);
    return invite({ mailer: smtp, sendTimeoutMs: 1500 });
  };

  it('is unsure when the server took the whole mail and never answered', async () => {
    expect(await inviteOver(stallsAfterData)).toMatchObject({ mail: 'failed', unsure: true });
  });

  it('is sure when the server never spoke', async () => {
    const result = await inviteOver(neverGreets);
    expect(result).toMatchObject({ mail: 'failed' });
    expect(result).not.toHaveProperty('unsure');
  });

  it('records a 451 after DATA as unsent and permits one immediate manual resend', async () => {
    let submissions = 0;
    server = await startCatcher(0, {
      onData(stream, _session, done) {
        stream.once('end', () => {
          submissions += 1;
          done(
            submissions === 1
              ? Object.assign(new Error('Please try again later'), { responseCode: 451 })
              : undefined,
          );
        });
        stream.resume();
      },
    });
    smtp = mailerAt(server.port);

    const first = await invite({ mailer: smtp });
    expect(first).toMatchObject({ outcome: 'invited', mail: 'failed', link: expect.any(String) });
    expect(first).not.toHaveProperty('unsure');
    assert(first.personId);
    expect(submissions).toBe(1);
    const [before] = await inviteRows(w, first.personId);
    expect(before).toMatchObject({ sendCount: 1, lastMailOutcome: 'failed' });
    const card = await cardOf(first.personId);
    expect(card).toMatchObject({ mail: 'failed' });
    expect(card).not.toHaveProperty('unsure');

    const sent = await resend(first.personId, smtp);
    expect(sent.status).toBe(200);
    expect(InviteResendResponse.parse(sent.body)).toMatchObject({ mail: 'sent' });
    const [after] = await inviteRows(w, first.personId);
    expect(after).toMatchObject({ sendCount: 2, lastMailOutcome: 'sent' });
    expect(after.tokenHash).not.toBe(before.tokenHash);

    expect((await resend(first.personId, smtp)).status).toBe(429);
    expect(submissions).toBe(2);
  });
});

describe('the times of an install', () => {
  const { sendTimeoutMs, batchTimeoutMs, accountBatchTimeoutMs } = inviteSetup();

  it('let the mail server connection answer first, as it knows whether the mail was handed over', () => {
    expect(sendTimeoutMs).toBeGreaterThan(SEND_DEADLINE_MS);
  });

  it('are over, for the last mail of a list, before the page says that it may have arrived', () => {
    const last = accountBatchTimeoutMs + batchTimeoutMs + SEND_DEADLINE_MS;
    expect(last).toBeLessThan(INVITE_LIMITS.answerSeconds * 1000);
  });
});
