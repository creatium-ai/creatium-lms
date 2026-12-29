import { schema } from '@open-lms/db';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import {
  anAddress,
  as,
  changeCompany,
  inviteApp,
  mailTo,
  openInviteWorld,
  tokenIn,
  WEB,
  type InviteWorld,
} from '../../__tests__/invites.js';
import { startCatcher } from '../../mail/__tests__/catcher.js';
import { smtpMailer } from '../../mail/smtp.js';

const SLUG = 'harbour';
const COLOR = '#123456';
const VERSION = crypto.randomUUID();

let w: InviteWorld;

beforeAll(async () => {
  w = await openInviteWorld();
  await changeCompany(w, { slug: SLUG, color: COLOR, logo: VERSION });
});

beforeEach(() => vi.stubEnv('COMPANY_ADDRESSES', 'true'));
afterEach(() => vi.unstubAllEnvs());
afterAll(() => w.close());

async function mailed() {
  const email = anAddress();
  await as(w)
    .post('/invites')
    .send({ emails: [email] });
  const mail = mailTo(w, email)!;
  return { mail, token: tokenIn(mail) };
}

const opened = async (token: string) =>
  (await request(inviteApp(w)).get(`/invites/open/${token}`)).body as { company?: string };

it("invites people to the company's own address, in its own colors and with its logo", async () => {
  const { mail, token } = await mailed();

  expect(mail.text).toContain(`${WEB}/${SLUG}/invite/${token}`);
  expect(mail.html).toContain(`href="${WEB}/${SLUG}/invite/${token}"`);
  expect(mail.html).toContain(`${WEB}/learner-api/companies/${SLUG}/mail-logo?v=${VERSION}`);
  expect(mail.html).toContain('width="280" height="13"');
  expect(mail.html).toContain(COLOR);
  expect((await opened(token)).company).toBe(SLUG);
});

it('shows also a logo whose size cannot be read', async () => {
  await w.t.db.update(schema.brandLogos).set({ bytes: Buffer.from('no picture') });
  const { mail } = await mailed();

  expect(mail.html).toContain(`${WEB}/learner-api/companies/${SLUG}/mail-logo?v=${VERSION}`);
});

it('names no company address where companies have none', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'false');
  const { mail, token } = await mailed();

  expect(mail.text).toContain(`${WEB}/invite/${token}`);
  expect(mail.html).not.toContain(SLUG);
  expect(mail.html).not.toContain(COLOR);
  expect(await opened(token)).not.toHaveProperty('company');
});

it('sends an admin-requested invite without the automatic mail header', async () => {
  const catcher = await startCatcher();
  const mailer = smtpMailer({
    host: '127.0.0.1',
    port: catcher.port,
    secure: false,
    from: 'no-reply@lms.test',
  });
  try {
    const email = anAddress();
    const response = await as(w, w.admin, { mailer })
      .post('/invites')
      .send({ emails: [email] });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ results: [{ mail: 'sent' }] });
    expect(catcher.mails).toMatchObject([
      {
        recipients: [email],
        autoSubmitted: '',
        parts: { 'text/plain': expect.stringContaining(`${WEB}/${SLUG}/invite/`) },
      },
    ]);
  } finally {
    mailer.close();
    await catcher.close();
  }
});
