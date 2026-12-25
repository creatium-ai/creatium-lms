import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { permissionsOf, type Role } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { PERSON, signedInAs } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { fakeMailer, noMailer, type Mailer } from '../../mail/mailer.js';
import { type SupportSettings } from '../../support/settings.js';

const PATH = '/admin/support';
const HELP = 'help@example.test';
const body = { subject: 'A course will not open', message: 'It stays white.' };
let t: OpenTestDb;
let org: string;
let admin: Principal;

async function personWith(role: Role): Promise<Principal> {
  const email = randomUUID() + '@example.test';
  const id = await seedPerson(t.db, org, { status: 'active', email });
  await t.db.insert(schema.roleAssignments).values({ userId: id, role, organisationId: org });
  const access = { roles: [role], permissions: permissionsOf([role]) };
  return { ...PERSON, id, email, organisationId: org, ...access };
}

function serverWith(mailer: Mailer = fakeMailer(), by = admin, support?: SupportSettings) {
  const { app } = loggedApp({
    db: t.db,
    authenticate: signedInAs(by),
    invites: { mailer },
    support,
  });
  return {
    read: () => request(app).get(PATH),
    ask: (input: object = body) => request(app).post(`${PATH}/requests`).send(input),
    me: () => request(app).get('/me'),
  };
}
const open = (mailer?: Mailer, by = admin) => serverWith(mailer, by, { email: HELP });
const kept = () => t.db.select().from(schema.supportRequests);

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(schema.organisations);
  org = await seedOrganisation(t.db);
  admin = await personWith('it_admin');
});

describe('asking for help', () => {
  it('keeps the question, emails it, and lists it', async () => {
    const mailer = fakeMailer();
    const server = open(mailer);
    const asked = await server.ask().expect(201);
    expect(asked.body).toEqual({
      request: {
        id: expect.any(String),
        subject: body.subject,
        createdAt: expect.any(String),
        sent: true,
      },
    });
    expect(mailer.sent).toMatchObject([{ to: HELP, replyTo: admin.email, subject: body.subject }]);
    expect((await server.read().expect(200)).body).toEqual({ requests: [asked.body.request] });
  });

  it('takes no reply address from the form', async () => {
    const mailer = fakeMailer();
    await open(mailer)
      .ask({ ...body, email: 'other@example.test' })
      .expect(400);
    expect(mailer.sent).toEqual([]);
  });

  it.each([{ subject: ' ' }, { message: '' }, { subject: 'a\nb' }, { message: 'x'.repeat(5001) }])(
    'refuses %o',
    async (wrong) => {
      await open()
        .ask({ ...body, ...wrong })
        .expect(400);
      expect(await kept()).toEqual([]);
    },
  );

  it('keeps the question when the email fails, and says where to write', async () => {
    const server = open(fakeMailer(() => ({ outcome: 'failed', reason: 'ETIMEDOUT' })));
    const asked = await server.ask().expect(201);
    expect(asked.body).toMatchObject({ request: { sent: false }, writeTo: HELP });
    expect((await server.read()).body.requests).toMatchObject([{ sent: false }]);
  });

  it('answers 429 after five in a row, and sends nothing more', async () => {
    const mailer = fakeMailer();
    const server = open(mailer);
    for (let i = 0; i < 5; i += 1) {
      await server.ask().expect(201);
    }
    const refused = await server.ask().expect(429);
    expect(refused.body.error.code).toBe('too_many_requests');
    expect(mailer.sent).toHaveLength(5);
  });
});

describe('where help is offered', () => {
  it('gives the address to write to on an install without email', async () => {
    const server = open(noMailer);
    expect((await server.read().expect(200)).body).toEqual({ writeTo: HELP, requests: [] });
    await server.ask().expect(409);
    expect(await kept()).toEqual([]);
  });

  it('says what paid support holds and costs, where it is offered', async () => {
    const paid = { price: '$10 a month', includes: ['Help setting up'] };
    const server = serverWith(undefined, admin, { email: HELP, paid });
    expect((await server.read().expect(200)).body).toEqual({ paid, requests: [] });
  });

  it('is nowhere without a help address', async () => {
    const server = serverWith();
    await server.read().expect(404);
    await server.ask().expect(404);
    expect((await server.me()).body).not.toHaveProperty('support');
  });

  it('is in the menu of admins only', async () => {
    expect((await open().me()).body.support).toBe(true);
    const author = open(undefined, await personWith('author'));
    expect((await author.me()).body).not.toHaveProperty('support');
    await author.read().expect(403);
    await author.ask().expect(403);
  });
});
