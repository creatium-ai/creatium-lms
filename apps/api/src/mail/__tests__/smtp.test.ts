import { describe, expect, it, vi } from 'vitest';
import { smtpMailer } from '../smtp.js';

const sendMail = vi.hoisted(() => vi.fn());
vi.mock('nodemailer', () => ({ createTransport: () => ({ sendMail, close() {}, use() {} }) }));

const reasonFor = async (error: object) => {
  sendMail.mockRejectedValueOnce(Object.assign(new Error('Private reply'), error));
  const mailer = smtpMailer({ host: 'localhost', port: 25, secure: false, from: 'a@example.com' });
  const result = await mailer.send({ to: 'b@example.com', subject: 'Hi', text: 'Hi', html: 'Hi' });
  mailer.close();
  return result.outcome === 'failed' ? result.reason : result.outcome;
};

describe('a connection that fails', () => {
  it.each([
    'CERT_HAS_EXPIRED',
    'DEPTH_ZERO_SELF_SIGNED_CERT',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    'INVALID_CA',
    'HOSTNAME_MISMATCH',
    'ERR_TLS_CERT_ALTNAME_INVALID',
    'ERR_SSL_WRONG_VERSION_NUMBER',
    'EPROTO',
  ])('is ETLS when the encryption is what failed: %s', async (originalCode) => {
    expect(await reasonFor({ code: 'ESOCKET', originalCode })).toBe('ETLS');
  });

  it.each(['ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', undefined, 7])(
    'is ESOCKET for the network: %s',
    async (originalCode) => {
      expect(await reasonFor({ code: 'ESOCKET', originalCode })).toBe('ESOCKET');
    },
  );
});

describe('SMTP errors', () => {
  it.each([
    ['MAIL FROM', 'ESENDER 550'],
    ['RCPT TO', 'EENVELOPE 550'],
    ['DATA', 'EENVELOPE 550'],
  ])('distinguishes sender refusal from other failures at %s', async (command, reason) => {
    const error = Object.assign(new Error('Private reply with mail@example.com'), {
      code: 'EENVELOPE',
      responseCode: 550,
      command,
    });
    sendMail.mockRejectedValueOnce(error);
    const mailer = smtpMailer({
      host: 'localhost',
      port: 25,
      secure: false,
      from: 'mail@example.com',
    });
    const result = await mailer.send({
      to: 'ada@example.com',
      subject: 'Hi',
      text: 'Hi',
      html: 'Hi',
    });
    mailer.close();
    expect(result).toEqual({ outcome: 'failed', reason });
  });
});
