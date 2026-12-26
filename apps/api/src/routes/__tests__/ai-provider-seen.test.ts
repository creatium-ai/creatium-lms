import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBody } from '@open-lms/contracts';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { startSignIn, type Caller, type SignIn } from '../../__tests__/sign-in.js';
import { type AiProviders } from '../../modules/ai-provider/settings.js';
import { secretBox } from '../../modules/secrets/secret-box.js';

const PATH = '/admin/ai-provider/azure_openai';
const OLD = { endpoint: 'https://old.openai.azure.com', model: 'm1', key: 'test-key-0001' };
const NEW = { endpoint: 'https://new.openai.azure.com', model: 'm2', key: 'test-key-0002' };
const MINE = 'test-key-0003';
const send = vi.fn<typeof fetch>();
const ai: AiProviders = { status: 'ready', box: secretBox(randomBytes(32)), fetch: send };
let t: OpenTestDb;
let signIn: SignIn;
let server: ReturnType<typeof loggedApp>;
let admin: Caller;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
beforeEach(async () => {
  send.mockReset();
  server = loggedApp({ db: t.db, authenticate: signIn.authenticate, aiProviders: ai });
  admin = await signIn.caller(await seedOrganisation(t.db), 'it_admin');
});

const as = (test: request.Test, by = admin) => test.set({ authorization: `Bearer ${by.token}` });
const save = (body: object) => as(request(server.app).put(PATH)).send(body);
const check = (body: object) => as(request(server.app).post(`${PATH}/check`)).send(body);
const remove = (seen: string, by = admin) =>
  as(request(server.app).delete(`${PATH}?seenChangedAt=${encodeURIComponent(seen)}`), by);
const azure = async () =>
  (await as(request(server.app).get('/admin/ai-provider'))).body.providers.at(-1);
const changedAt = async (): Promise<string> => (await azure()).key.changedAt;

/** The page is opened, and then a colleague moves to another key at another address. */
async function movedOn(): Promise<string> {
  await save(OLD).expect(200);
  const seen = await changedAt();
  await new Promise((resolve) => setTimeout(resolve, 5));
  await save(NEW).expect(200);
  return seen;
}
const aboutWhatWasSeen = ({ body }: request.Response) => {
  const { code, details } = ErrorBody.parse(body).error;
  expect([code, details?.map(({ path }) => path)]).toEqual(['conflict', ['seenChangedAt']]);
};

describe('a key a colleague replaced since the page was opened', () => {
  it('stays, with its model and address, whatever the old page sends', async () => {
    const seenChangedAt = await movedOn();
    aboutWhatWasSeen(await save({ ...OLD, key: MINE, seenChangedAt }).expect(409));
    aboutWhatWasSeen(await remove(seenChangedAt).expect(409));
    expect(await azure()).toMatchObject({
      model: 'm2',
      endpoint: NEW.endpoint,
      key: { lastFour: '0002' },
    });
  });

  it('is found out before the typed key goes to the address on the old page', async () => {
    const seenChangedAt = await movedOn();
    aboutWhatWasSeen(await check({ ...OLD, key: MINE, seenChangedAt }).expect(409));
    expect(send).not.toHaveBeenCalled();
  });

  it('is not told apart from the typed one, in the answer or in the log', async () => {
    const seenChangedAt = await movedOn();
    const answers = [];
    for (const key of [NEW.key, MINE]) {
      const { status, body } = await save({ ...NEW, key, seenChangedAt });
      answers.push({ status, error: { ...body.error, requestId: null } });
    }
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[0].status).toBe(409);
    expect(JSON.stringify(answers)).not.toContain('0002');
    const said = JSON.stringify([answers, server.lines()]);
    for (const secret of [OLD.key, NEW.key, MINE]) {
      expect(said).not.toContain(secret);
    }
  });
});

it('changes and removes the key that was seen', async () => {
  await save({ ...OLD, seenChangedAt: 'none' }).expect(200);
  await save({ ...NEW, seenChangedAt: await changedAt() }).expect(200);
  await remove('none').expect(409);
  await remove(await changedAt()).expect(200);
  await remove('none').expect(404);
});

it('tells another organisation nothing of the key', async () => {
  await save(OLD).expect(200);
  const other = await signIn.caller(await seedOrganisation(t.db), 'it_admin');
  await remove(await changedAt(), other).expect(404);
  await remove('none', other).expect(404);
  expect(await azure()).toMatchObject({ key: { lastFour: '0001' } });
});

it('refuses a time that is none', async () => {
  await save({ ...OLD, seenChangedAt: 'yesterday' }).expect(400);
  await remove('yesterday').expect(400);
});
