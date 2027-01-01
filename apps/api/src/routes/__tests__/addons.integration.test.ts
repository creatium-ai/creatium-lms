import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { ADDON, anAddonFile } from '../../__tests__/addon-file.js';
import { ltiOptions } from '../../__tests__/lti-tool.js';
import { startSignIn, type Caller, type SignIn } from '../../__tests__/sign-in.js';
import { outsideAddress } from '../../__tests__/webhooks.js';
import { createApp } from '../../app.js';
import { type LtiOptions } from '../../lti/context.js';
import { secretBox } from '../../modules/secrets/secret-box.js';

const PATH = '/admin/lti/addons';
const TOOL_VALUES = {
  ...{ name: 'By hand', loginUrl: 'https://tool.example.test/login', custom: {} },
  ...{ redirectUris: ['https://tool.example.test/launch'], allowedFields: [] },
  targetLinkUri: 'https://tool.example.test/launch',
  jwksUrl: 'https://tool.example.test/jwks',
};
const NOTHING = { fields: [], roster: 'off', events: [] };
const SOME = { fields: ['name'], roster: 'names', events: ['course.completed'] };
const box = secretBox(randomBytes(32));
const LTI: Partial<LtiOptions> = { installMode: 'connected', addonHosts: ['addon.example.test'] };
let t: OpenTestDb;
let signIn: SignIn;
let admin: Caller;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await signIn.caller(org, 'it_admin');
});

interface Server {
  lti?: Partial<LtiOptions>;
  by?: Caller;
  webhooks?: object;
}
const server = ({ lti = LTI, webhooks = { box, resolve: outsideAddress } }: Server = {}) =>
  createApp({ db: t.db, authenticate: signIn.authenticate, webhooks, lti: ltiOptions(lti) });
const send = (path: string, body: object, given: Server = {}) =>
  request(server(given))
    .post(path)
    .set({ authorization: `Bearer ${(given.by ?? admin).token}` })
    .send(body);
const read = (file = anAddonFile(), given: Server = {}) => send(`${PATH}/read`, { file }, given);
const install = (allow: object = NOTHING, given: Server = {}, file = anAddonFile()) =>
  send(PATH, { file, allow }, given);
const tools = (by = admin) =>
  request(server())
    .get('/admin/lti/tools')
    .set({ authorization: `Bearer ${by.token}` });
const of = <T extends { organisationId: string }>(rows: T[]) =>
  rows.filter(({ organisationId }) => organisationId === org);

describe('an add-on', () => {
  it('cannot be read or installed until the server lists its host', async () => {
    const off = { lti: { installMode: 'connected' as const } };
    await read(undefined, off).expect(404);
    await install(NOTHING, off).expect(404);
    const other = { lti: { ...LTI, addonHosts: ['elsewhere.example.test'] } };
    expect((await read(undefined, other)).body).toEqual({
      kind: 'not_listed',
      hosts: ['addon.example.test'],
    });
    const refused = await install(NOTHING, other).expect(409);
    expect(refused.body.error.details[0].path).toBe('hosts');
    expect((await tools()).body.items).toEqual([]);
  });

  it('is described before anything is added', async () => {
    expect((await read().expect(200)).body).toEqual({
      kind: 'addon',
      name: 'Made-up quiz',
      domain: 'addon.example.test',
      runsAt: ['addon.example.test'],
      toldAt: 'addon.example.test',
      maker: 'A made-up maker',
      description: 'Quizzes that are not real.',
      asks: {
        fields: ['name', 'email', 'roles'],
        roster: 'emails',
        events: ['person.enrolled', 'course.completed'],
      },
    });
    expect((await tools()).body.items).toEqual([]);
  });

  it('names the hosts that are really used, whatever the file calls itself', async () => {
    const at = (host: string) => `https://${host}.example.test/a`;
    const part = 'https://purl.imsglobal.org/spec/lti-tool-configuration';
    const file = anAddonFile({
      ...{ initiate_login_uri: at('lab'), redirect_uris: [at('lab')], jwks_uri: at('keys') },
      [part]: { ...ADDON[part], target_link_uri: at('lab'), messages: [] },
      open_lms_addon: {
        maker: 'A made-up maker',
        webhook: { url: at('hooks'), events: ['course.completed'] },
      },
    });
    const given = { lti: { ...LTI, addonHosts: ['example.test'] } };
    expect((await read(file, given).expect(200)).body).toMatchObject({
      domain: 'addon.example.test',
      runsAt: ['lab.example.test', 'keys.example.test'],
      toldAt: 'hooks.example.test',
    });
  });

  it('is refused as it is read when an address starts with http', async () => {
    const file = anAddonFile({ jwks_uri: 'http://addon.example.test/keys' });
    expect((await read(file).expect(200)).body).toEqual({ kind: 'not_https', parts: ['jwks_uri'] });
    const refused = await install(NOTHING, {}, file).expect(400);
    expect(refused.body.error.details[0].path).toBe('file.jwks_uri');
  });

  it('says which values of its maker are kept and sent back', async () => {
    const part = 'https://purl.imsglobal.org/spec/lti-tool-configuration';
    const custom = { level: 'two', region: 'eu' };
    const file = anAddonFile({ [part]: { ...ADDON[part], custom_parameters: custom } });
    expect((await read(file).expect(200)).body.custom).toEqual(custom);
    expect((await install(NOTHING, {}, file).expect(201)).body.tool.custom).toEqual(custom);
  });

  it('gets only what was allowed, with a webhook that uses the ids of its lessons', async () => {
    const { body, headers } = await install(SOME).expect(201);
    expect(headers['cache-control']).toBe('no-store');
    expect(body.secret).toMatch(/^whsec_/);
    expect(body.tool).toMatchObject({ allowedFields: ['name'], roster: 'names' });
    const [webhook] = of(await t.db.select().from(schema.webhooks));
    expect(webhook).toMatchObject({
      toolId: body.tool.id,
      directoryIds: false,
      events: ['course.completed'],
    });
    const list = (await tools()).body;
    expect(list.takesAddons).toBe(true);
    expect(list.items[0].addon).toEqual({
      maker: 'A made-up maker',
      domain: 'addon.example.test',
    });
    const log = of(await t.db.select().from(schema.auditEvents));
    expect(log.find(({ action }) => action === 'addon.installed')?.details).toEqual({
      addonDomain: 'addon.example.test',
      toldFields: ['name'],
      readsPeople: 'names',
    });
  });

  it('has no webhook and no secret when no event is allowed', async () => {
    const { body } = await install().expect(201);
    expect(body).not.toHaveProperty('secret');
    expect(body.tool).toMatchObject({ allowedFields: [], roster: 'off' });
    expect(of(await t.db.select().from(schema.webhooks))).toEqual([]);
  });

  it('gets nothing its file does not ask for', async () => {
    const part = 'https://purl.imsglobal.org/spec/lti-tool-configuration';
    const shy = JSON.parse(anAddonFile());
    shy[part].claims = ['sub'];
    await install({ ...NOTHING, fields: ['name'] }, {}, JSON.stringify(shy)).expect(400);
    await install({ ...NOTHING, roster: 'emails' }, {}, JSON.stringify(shy)).expect(400);
    await install({ ...NOTHING, events: ['certificate.given'] }).expect(400);
  });

  it('gets nothing about people on a server that shares nothing', async () => {
    const inside = { lti: { ...LTI, installMode: 'internal-only' as const } };
    expect((await read(undefined, inside)).body.nothingShared).toBe(true);
    await install({ ...NOTHING, events: ['course.completed'] }, inside).expect(400);
    await install({ ...NOTHING, fields: ['name'] }, inside).expect(400);
    await install(NOTHING, inside).expect(201);
  });

  it('is there once in a company, and again after it was removed', async () => {
    const { body } = await install(SOME).expect(201);
    expect((await read()).body).toEqual({ kind: 'there', name: 'Made-up quiz' });
    await install().expect(409);
    const other = await signIn.caller(await seedOrganisation(t.db), 'it_admin');
    await install(NOTHING, { by: other }).expect(201);
    await request(server())
      .delete(`/admin/lti/tools/${body.tool.id}`)
      .set({ authorization: `Bearer ${admin.token}` })
      .expect(204);
    await install(SOME).expect(201);
  });

  it('adds nothing at all when its webhook cannot be added', async () => {
    const inside = { webhooks: { box, resolve: outsideAddress } };
    const url = 'https://addon.example.test/hook';
    await send('/admin/webhooks', { url, events: ['course.completed'] }, inside).expect(201);
    const refused = await install(SOME).expect(409);
    expect(refused.body.error.details[0].path).toBe('webhook');
    expect(of(await t.db.select().from(schema.ltiTools))).toEqual([]);
    const noKey = { webhooks: {} };
    expect((await read(undefined, noKey)).body.needsKey).toBe(true);
    await install(SOME, noKey).expect(409);
  });

  it('keeps the addresses of its file, while its name and what it may know can change', async () => {
    const { id } = (await install().expect(201)).body.tool;
    const change = (body: object) =>
      request(server())
        .patch(`/admin/lti/tools/${id}`)
        .set({ authorization: `Bearer ${admin.token}` })
        .send(body);
    await change({ loginUrl: 'https://elsewhere.example.test/login' }).expect(409);
    await change({ key: { kind: 'jwks_url', url: 'https://elsewhere.example.test/k' } }).expect(
      409,
    );
    await change({ name: 'Quiz', loginUrl: 'https://addon.example.test/login' }).expect(200);
    const [row] = await t.db.select().from(schema.ltiTools).where(eq(schema.ltiTools.id, id));
    expect(row).toMatchObject({ name: 'Quiz', loginUrl: 'https://addon.example.test/login' });
  });

  it('is paused and turned back on by an admin of its company, each once in the log', async () => {
    const { id } = (await install(SOME).expect(201)).body.tool;
    const pause = (paused: boolean, toolId = id, by = admin) =>
      request(server())
        .put(`${PATH}/${toolId}/paused`)
        .set({ authorization: `Bearer ${by.token}` })
        .send({ paused });
    await pause(true, id, await signIn.caller(org, 'author')).expect(403);
    const other = await signIn.caller(await seedOrganisation(t.db), 'it_admin');
    await pause(true, id, other).expect(404);
    await pause(true).expect(204);
    await pause(true).expect(204);
    expect((await tools()).body.items[0].addon.stopped).toBe('paused');
    await pause(false).expect(204);
    expect((await tools()).body.items[0].addon).not.toHaveProperty('stopped');
    const log = of(await t.db.select().from(schema.auditEvents)).map(({ action }) => action);
    expect(log.filter((action) => /^addon\.(paused|resumed)$/.test(action)).sort()).toEqual([
      'addon.paused',
      'addon.resumed',
    ]);
  });

  it('cannot be paused when it was added by hand', async () => {
    const values = { ...TOOL_VALUES, organisationId: org };
    const [{ id }] = await t.db.insert(schema.ltiTools).values(values).returning();
    await request(server())
      .put(`${PATH}/${id}/paused`)
      .set({ authorization: `Bearer ${admin.token}` })
      .send({ paused: true })
      .expect(404);
  });

  it('is told nothing once its host is off the list, and the webhook page says so', async () => {
    await install(SOME).expect(201);
    const webhooksWith = (addonHosts: string[]) =>
      request(server({ webhooks: { box, resolve: outsideAddress, addonHosts } }));
    const auth = { authorization: `Bearer ${admin.token}` };
    const list = async (hosts: string[]) =>
      (await webhooksWith(hosts).get('/admin/webhooks').set(auth).expect(200)).body.items[0];
    expect(await list(['addon.example.test'])).not.toHaveProperty('stopped');
    const stopped = await list([]);
    expect(stopped.stopped).toBe(true);
    const refused = await webhooksWith([])
      .post(`/admin/webhooks/${stopped.id}/test`)
      .set(auth)
      .expect(409);
    expect(refused.body.error.details[0].path).toBe('addon');
  });

  it('is installed by nobody without the right for outside tools', async () => {
    const by = await signIn.caller(org, 'author');
    await read(undefined, { by }).expect(403);
    await install(NOTHING, { by }).expect(403);
  });
});
