import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { permissionsOf } from '@open-lms/contracts';
import { schema, type Database } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { PERSON, signedInAs } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { silentLog, type LogEntry } from '../../http/request-context.js';
import { startCatcher, type Catcher } from '../../mail/__tests__/catcher.js';
import * as smtp from '../../mail/smtp.js';
import { startMail, type LiveMailer } from '../../mail/start.js';
import { savedMail } from '../../modules/mail-settings/settings.js';
import { secretBox } from '../../modules/secrets/secret-box.js';

const PATH = '/admin/mail';
const MESSAGE = { to: 'ada@example.test', subject: 'Hello', html: '<p>Hello</p>', text: 'Hello' };
const fields = {
  host: 'smtp.example.test',
  port: 587,
  secure: false,
  username: 'mailer',
  fromName: 'Courses',
  fromAddress: 'courses@example.test',
};
const [OLD, NEWER] = [randomUUID(), randomUUID()];
const box = secretBox(randomBytes(32));
const buildMailer = smtp.smtpMailer;

let t: OpenTestDb;
let catcher: Catcher;
/** The password of every sign-in at the mail server. */
let signIns: (string | undefined)[];
let admin: Principal;
let mailer: LiveMailer;

/**
 * The API as one request meets it that is slower than another one: `meanwhile` runs just before its
 * change to the database begins, or just after it was committed.
 */
function api(when?: 'before' | 'after', meanwhile?: () => Promise<unknown>) {
  let isFirst = true;
  const once = async (now: 'before' | 'after') => {
    if (now === when && isFirst) {
      isFirst = false;
      await meanwhile?.();
    }
  };
  const transaction: Database['transaction'] = async (work, config) => {
    await once('before');
    const result = await t.db.transaction(work, config);
    await once('after');
    return result;
  };
  const db = Object.create(t.db, { transaction: { value: transaction } }) as typeof t.db;
  return request(loggedApp({ db, authenticate: signedInAs(admin), mail: { mailer, box } }).app);
}
const save = (password: string, on = api()) =>
  on
    .put(PATH)
    .send({ ...fields, password })
    .expect(200);
const remove = (on = api()) => on.delete(PATH).expect(200);

beforeAll(async () => {
  t = await openTestDb();
  catcher = await startCatcher(0, {
    authOptional: false,
    disabledCommands: [],
    onAuth: ({ username, password }, _session, done) => {
      signIns.push(password);
      done(null, { user: username });
    },
  });
});
afterAll(async () => {
  await catcher.close();
  await t.close();
});
beforeEach(async () => {
  signIns = [];
  await t.db.delete(schema.mailSettings);
  await t.db.delete(schema.organisations);
  const organisationId = await seedOrganisation(t.db);
  const id = await seedPerson(t.db, organisationId, { status: 'active' });
  await t.db
    .insert(schema.roleAssignments)
    .values({ userId: id, role: 'it_admin', organisationId });
  const roles = ['it_admin'];
  admin = { ...PERSON, id, organisationId, roles, permissions: permissionsOf(roles) };
  vi.stubEnv('COMPANY_SIGN_UP', 'false');
  // The server's own certificate is made up, and a login is only sent over an encrypted line.
  vi.stubEnv('NODE_TLS_REJECT_UNAUTHORIZED', '0');
  // An address on this machine cannot be saved, so only the way there is another one.
  vi.spyOn(smtp, 'smtpMailer').mockImplementation((settings) =>
    buildMailer({ ...settings, host: '127.0.0.1', port: catcher.port, typedIn: undefined }),
  );
  mailer = startMail({});
  await mailer.start(savedMail(t.db, box, silentLog), silentLog);
});
afterEach(() => {
  mailer.close();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('the first mail after two changes at the same moment', () => {
  const sendOne = () => mailer.send(MESSAGE);

  it('signs in with the password saved during a save that kept the old one', async () => {
    const { body } = await save(OLD);
    const { savedAt } = body.settings;
    await save(
      '',
      api('before', () => save(NEWER)),
    ).query({ savedAt });
    expect(await sendOne()).toEqual({ outcome: 'sent' });
    expect(signIns).toEqual([NEWER]);
  });

  it('signs in with the later of two passwords, whichever save answers last', async () => {
    await save(
      OLD,
      api('after', () => save(NEWER)),
    );
    expect(await sendOne()).toEqual({ outcome: 'sent' });
    expect(signIns).toEqual([NEWER]);
  });

  it('is not sent when the account was removed before the save answered', async () => {
    await save(
      OLD,
      api('after', () => remove()),
    );
    expect(await sendOne()).toEqual({ outcome: 'not_configured' });
    expect(signIns).toEqual([]);
  });

  it('is sent when an account was saved before the removal answered', async () => {
    await save(OLD);
    await remove(api('after', () => save(NEWER)));
    expect(await sendOne()).toEqual({ outcome: 'sent' });
    expect(signIns).toEqual([NEWER]);
  });
});

it('answers a save that is stored though it cannot be read again, and mends it later', async () => {
  const logged: LogEntry[] = [];
  const read = vi.fn(savedMail(t.db, box, silentLog));
  mailer.close();
  mailer = startMail({});
  await mailer.start(read, (entry) => logged.push(entry));
  await save(OLD);

  read.mockRejectedValueOnce(new Error(`a private database error ${NEWER}`));
  const { body } = await save(NEWER);
  expect(body.settings).toMatchObject({ hasPassword: true });
  expect(logged).toEqual([
    { level: 'warn', msg: 'Could not read saved mail settings. Keeping current settings.' },
  ]);

  await mailer.refresh();
  expect(await mailer.send(MESSAGE)).toEqual({ outcome: 'sent' });
  expect(signIns).toEqual([NEWER]);
});
