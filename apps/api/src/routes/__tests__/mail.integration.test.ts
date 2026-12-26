import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { permissionsOf } from '@open-lms/contracts';
import { findMailSettings, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { allAudit } from '../../__tests__/people.js';
import { PERSON, signedInAs } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { silentLog } from '../../http/request-context.js';
import { noMailer, type MailMessage, type MailResult } from '../../mail/mailer.js';
import { type SmtpSettings } from '../../mail/settings.js';
import * as smtp from '../../mail/smtp.js';
import { startMail, type LiveMailer } from '../../mail/start.js';
import { savedMail } from '../../modules/mail-settings/settings.js';
import { secretBox } from '../../modules/secrets/secret-box.js';

const PATH = '/admin/mail';
const TEST = PATH + '/test';
const fields = {
  host: 'smtp.example.test',
  port: 587,
  secure: false,
  username: 'mailer',
  fromName: 'Courses',
  fromAddress: 'courses@example.test',
};
const password = randomUUID();
const body = { ...fields, password };
const box = secretBox(randomBytes(32));
const savedAt = expect.any(String);
const sent: { settings: SmtpSettings; message: MailMessage }[] = [];
let result: MailResult;
let t: OpenTestDb;
let org: string;
let admin: Principal;
let mailer: LiveMailer;
let server: ReturnType<typeof loggedApp>;

async function newAdmin(): Promise<Principal> {
  const email = randomUUID() + '@example.test';
  const id = await seedPerson(t.db, org, { status: 'active', email });
  await t.db
    .insert(schema.roleAssignments)
    .values({ userId: id, role: 'it_admin', organisationId: org });
  return {
    ...PERSON,
    id,
    email,
    organisationId: org,
    roles: ['it_admin'],
    permissions: permissionsOf(['it_admin']),
  };
}

const serverWith = (by = admin, mail = { mailer, box }) =>
  loggedApp({ db: t.db, authenticate: signedInAs(by), mail });
const api = () => request(server.app);
const save = (input: object = body) => api().put(PATH).send(input);
const test = (input: object = body) => api().post(TEST).send(input);
const status = async () => (await api().get('/mail/status').expect(200)).body.configured;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(schema.mailSettings);
  await t.db.delete(schema.organisations);
  org = await seedOrganisation(t.db);
  admin = await newAdmin();
  vi.stubEnv('COMPANY_SIGN_UP', 'false');
  sent.length = 0;
  result = { outcome: 'sent' };
  vi.spyOn(smtp, 'smtpMailer').mockImplementation((settings) => ({
    configured: true,
    async send(message) {
      sent.push({ settings, message });
      return result;
    },
    close: vi.fn(),
  }));
  mailer = startMail({});
  await mailer.start(savedMail(t.db, box, silentLog), silentLog);
  server = serverWith();
});
afterEach(() => {
  mailer.close();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('the mail server', () => {
  it('changes what invites use as soon as the admin saves or removes it', async () => {
    server = loggedApp({
      db: t.db,
      authenticate: signedInAs(admin),
      invites: { mailer: noMailer },
      mail: { mailer, box },
    });
    expect((await api().get(PATH).expect(200)).body).toEqual({ source: 'none' });
    expect(await status()).toBe(false);
    const saved = await save().expect(200);
    expect(saved.body).toEqual({
      source: 'saved',
      settings: { ...fields, hasPassword: true, savedAt },
    });
    const read = await api().get(PATH).expect(200);
    expect(read.headers['cache-control']).toBe('no-store');
    expect(read.body).toEqual(saved.body);
    expect(await status()).toBe(true);
    const removed = await api().delete(PATH).expect(200);
    expect(removed.body).toEqual({ source: 'none' });
    expect(await status()).toBe(false);
    expect(await findMailSettings(t.db)).toBeUndefined();
  });

  it('keeps a blank password for the same server and user, including on a test', async () => {
    await save().expect(200);
    await save({ ...fields, password: '', fromName: 'New' }).expect(200);
    await test({ ...fields, port: 465, secure: true }).expect(200);
    expect(sent[0].settings).toMatchObject({ password, port: 465, secure: true });
    expect(await findMailSettings(t.db)).toMatchObject({ port: 587, fromName: 'New' });
  });

  it.each([{ host: 'other.example.test' }, { username: 'other' }, { username: '' }])(
    'never uses a saved password with %o',
    async (change) => {
      await save().expect(200);
      const moved = { ...fields, ...change };
      for (const send of [save, test]) {
        const { error } = (await send(moved).expect(400)).body;
        expect(error.details).toMatchObject([{ path: 'body.password' }]);
      }
      expect(sent).toEqual([]);
      expect(await findMailSettings(t.db)).toMatchObject(fields);
    },
  );

  it('accepts a relay without a login and a new server with its own password', async () => {
    const relay = await save({ ...fields, username: '' }).expect(200);
    expect(relay.body.settings.hasPassword).toBe(false);
    const host = 'new.example.test';
    await save({ ...body, host }).expect(200);
    await test({ ...fields, host }).expect(200);
    expect(sent[0].settings).toMatchObject({ host, password });
  });

  it.each([
    { host: 'https://mail.example.test' },
    { port: 0 },
    { fromAddress: 'not an address' },
    { username: '' },
    { password: '' },
  ])('checks %o before sending or saving', async (change) => {
    await save({ ...body, ...change }).expect(400);
    await test({ ...body, ...change }).expect(400);
    expect(sent).toEqual([]);
    expect(await findMailSettings(t.db)).toBeUndefined();
  });

  it('keeps the password out of the answers, logs, plain database and audit records', async () => {
    result = { outcome: 'failed', reason: password };
    const answers = [
      await save().expect(200),
      await api().get(PATH).expect(200),
      await test().expect(200),
      await save({ ...body, port: -1 }).expect(400),
    ];
    const row = await findMailSettings(t.db);
    expect(row?.sealedPassword).toBeTruthy();
    answers.push(await api().delete(PATH).expect(200));
    const texts = answers.map(({ text }) => text);
    expect(JSON.stringify([texts, row, server.lines(), await allAudit(t)])).not.toContain(password);
    expect(JSON.stringify(texts)).not.toContain('sealed');
  });
});

describe('a test email', () => {
  it('uses the form once and sends only to the caller, with no saved settings', async () => {
    await test({ ...body, to: 'other@example.test' }).expect(400);
    expect((await test().expect(200)).body).toEqual({ result: 'ok' });
    expect(sent).toHaveLength(1);
    expect(sent[0].settings).toMatchObject({ host: fields.host, user: fields.username, password });
    expect(sent[0].message.to).toBe(admin.email);
    expect(sent[0].message.text).toMatch(/test/i);
    expect(await findMailSettings(t.db)).toBeUndefined();
    expect(await status()).toBe(false);
    expect(await allAudit(t)).not.toContainEqual(expect.objectContaining({ actorId: admin.id }));
  });

  it.each([
    ['EAUTH 535', 'sign_in_refused'],
    ['EDNS', 'unreachable'],
    ['DEADLINE', 'unreachable'],
    ['EPROTOCOL 220 other-service', 'unreachable'],
    ['ESENDER 550', 'sender_refused'],
    ['EENVELOPE 550', 'other'],
    ['something private', 'other'],
  ])('gives a short answer to %s', async (reason, expected) => {
    result = { outcome: 'failed', reason };
    expect((await test().expect(200)).body).toEqual({ result: expected });
  });

  it('counts attempts per person, including failures and across API instances', async () => {
    result = { outcome: 'failed', reason: 'EAUTH' };
    for (let i = 0; i < 5; i++) {
      await test().expect(200);
    }
    server = serverWith();
    expect((await test().expect(429)).body.error.code).toBe('too_many_requests');
    expect(sent).toHaveLength(5);
    server = serverWith(await newAdmin());
    await test().expect(200);
    expect(sent).toHaveLength(6);
  });
});

describe('settings that were changed since the page was opened', () => {
  let colleague: Principal;
  const seenAs = (at?: string) => ({ savedAt: at ?? 'none' });
  const put = (input: object, at?: string) => save(input).query(seenAs(at));
  const seen = async (): Promise<string | undefined> =>
    (await api().get(PATH).expect(200)).body.settings?.savedAt;
  const as = (who: Principal) => (server = serverWith(who));
  const stored = () => findMailSettings(t.db);
  const refused = async (sent: request.Test) => {
    const { error } = (await sent.expect(409)).body;
    expect(error.details).toMatchObject([{ path: 'savedAt' }]);
    return error;
  };

  /** The admin has the page open while the colleague saves `changes`. Answers what the admin saw. */
  async function savedMeanwhile(changes: object): Promise<string | undefined> {
    await save().expect(200);
    const opened = await seen();
    as(colleague);
    await save({ ...body, ...changes }).expect(200);
    as(admin);
    return opened;
  }

  beforeEach(async () => {
    colleague = await newAdmin();
  });

  it('refuses a save over newer settings, and says so with the new ones untouched', async () => {
    const opened = await savedMeanwhile({ fromName: 'Theirs' });
    const before = await stored();
    await refused(put({ ...fields, port: 465 }, opened));
    await refused(put({ ...body, port: 465 }, opened));
    await refused(put(body));
    expect(await stored()).toEqual(before);
    const { body: after } = await put({ ...fields, port: 465 }, await seen()).expect(200);
    expect(after.settings).toMatchObject({ port: 465 });
  });

  it('neither clears nor brings back a password that a colleague replaced', async () => {
    const opened = await savedMeanwhile({ password: 'theirs' });
    await refused(put({ ...fields, fromName: 'Mine' }, opened));
    await put({ ...fields, fromName: 'Mine' }, await seen()).expect(200);
    await test({ ...fields, fromName: 'Mine' }).expect(200);
    expect(sent[0].settings).toMatchObject({ password: 'theirs' });
  });

  it('says changed, not that a password is missing, once another account is saved', async () => {
    const opened = await savedMeanwhile({ host: 'other.example.test' });
    await refused(put(fields, opened));
    await api().delete(PATH).expect(200);
    await refused(put(fields, opened));
  });

  it('answers a right and a wrong guess at a colleague’s password the same', async () => {
    const opened = await savedMeanwhile({ password: 'theirs' });
    const said = [];
    for (const guess of ['theirs', 'not theirs']) {
      const { message, details } = await refused(put({ ...fields, password: guess }, opened));
      said.push({ message, details });
    }
    expect(said[0]).toEqual(said[1]);
  });

  it('takes a save that is sent again after its answer was lost as saved', async () => {
    const first = await put(body).expect(200);
    const before = await stored();
    expect((await put(body).expect(200)).body).toEqual(first.body);
    expect((await put(fields).expect(200)).body).toEqual(first.body);
    expect(await stored()).toEqual(before);
    await refused(put({ ...body, password: 'another' }));
    await refused(put({ ...body, port: 465 }));
  });

  it('removes only the settings on screen, and is done when they are gone', async () => {
    const opened = await savedMeanwhile({ fromName: 'Theirs' });
    await refused(api().delete(PATH).query(seenAs(opened)));
    expect(await status()).toBe(true);
    const now = await seen();
    await api().delete(PATH).query(seenAs(now)).expect(200);
    await api().delete(PATH).query(seenAs(now)).expect(200);
    expect(await stored()).toBeUndefined();
  });

  it('tests a kept password only when it is the one that was seen', async () => {
    const opened = await savedMeanwhile({ password: 'theirs' });
    const attempts = () => t.db.select().from(schema.mailTestAttempts);
    await refused(test(fields).query(seenAs(opened)));
    expect([sent, await attempts()]).toEqual([[], []]);
    await test(body).query(seenAs(opened)).expect(200);
    await test(fields)
      .query(seenAs(await seen()))
      .expect(200);
    expect(sent.map(({ settings }) => settings.password)).toEqual([password, 'theirs']);
  });
});

describe('who may change mail', () => {
  it('shows only the server setting and refuses changes when the environment wins', async () => {
    await save().expect(200);
    const fixed = startMail({
      SMTP_HOST: 'relay.example.test',
      SMTP_PORT: '465',
      MAIL_FROM: fields.fromAddress,
      LMS_WEB_URL: 'https://learn.example.test',
    });
    server = serverWith(admin, { mailer: fixed, box });
    expect((await api().get(PATH).expect(200)).body).toEqual({ source: 'server' });
    await save().expect(409);
    await api().delete(PATH).expect(409);
    await test(fields).expect(400);
    await test(body).expect(200);
    expect(sent[0].settings.host).toBe(fields.host);
    expect(await findMailSettings(t.db)).toMatchObject(fields);
    fixed.close();
  });

  it('names the missing install key and still lets an admin remove unusable settings', async () => {
    await save().expect(200);
    server = loggedApp({ db: t.db, authenticate: signedInAs(admin), mail: { mailer } });
    const { error } = (await save().expect(409)).body;
    expect(error.code).toBe('conflict');
    expect(error.message).toContain('CONNECTOR_SECRETS_KEY');
    const check = await test(fields).expect(409);
    expect(check.body.error.message).toContain('CONNECTOR_SECRETS_KEY');
    await test(body).expect(200);
    await api().delete(PATH).expect(200);
    expect(await status()).toBe(false);
  });

  it('says before anyone types that nothing can be saved without the install key', async () => {
    server = loggedApp({ db: t.db, authenticate: signedInAs(admin), mail: { mailer } });
    expect((await api().get(PATH).expect(200)).body).toEqual({ source: 'none', needsKey: true });
  });

  it('asks for the password again once the install key is another one', async () => {
    await save().expect(200);
    server = serverWith(admin, { mailer, box: secretBox(randomBytes(32)) });
    const read = (await api().get(PATH).expect(200)).body;
    expect(read.settings).toEqual({ ...fields, hasPassword: false, passwordLost: true, savedAt });
    await save({ ...fields, password: '' }).expect(400);
    expect((await save().expect(200)).body.settings).toEqual({
      ...fields,
      hasPassword: true,
      savedAt,
    });
  });

  it.each(['localhost', '127.0.0.1', '[::1]', '169.254.169.254'])(
    'neither tries nor saves the address %s',
    async (host) => {
      for (const send of [test, save]) {
        const { error } = (await send({ ...body, host }).expect(400)).body;
        expect(error.details).toMatchObject([{ path: 'body.host' }]);
      }
      expect(sent).toEqual([]);
    },
  );

  it('checks the install on every request, before reading the form', async () => {
    await save().expect(200);
    vi.stubEnv('COMPANY_SIGN_UP', 'true');
    await api().get(PATH).expect(403);
    await save({}).expect(403);
    await test().expect(403);
    await api().delete(PATH).expect(403);
    vi.stubEnv('COMPANY_SIGN_UP', 'false');
    await api().get(PATH).expect(200);
    await seedOrganisation(t.db);
    await api().get(PATH).expect(403);
    await save().expect(403);
    await test({}).expect(403);
    await api().delete(PATH).expect(403);
    expect(sent).toEqual([]);
    expect(await findMailSettings(t.db)).toMatchObject(fields);
  });
});
