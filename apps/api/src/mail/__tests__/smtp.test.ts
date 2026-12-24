import { describe, expect, it, vi } from 'vitest';
import { smtpMailer } from '../smtp.js';

const sendMail = vi.hoisted(() => vi.fn());
vi.mock('nodemailer', () => ({ createTransport: () => ({ sendMail, close() {} }) }));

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
