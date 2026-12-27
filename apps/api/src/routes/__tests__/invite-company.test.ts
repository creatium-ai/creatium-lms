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
  expect(mail.html).toContain(`${WEB}/learner-api/companies/${SLUG}/logo?v=${VERSION}`);
  expect(mail.html).toContain('width="280" height="13"');
  expect(mail.html).toContain(COLOR);
  expect((await opened(token)).company).toBe(SLUG);
});

it('names no company address where companies have none', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'false');
  const { mail, token } = await mailed();

  expect(mail.text).toContain(`${WEB}/invite/${token}`);
  expect(mail.html).not.toContain(SLUG);
  expect(mail.html).not.toContain(COLOR);
  expect(await opened(token)).not.toHaveProperty('company');
});
