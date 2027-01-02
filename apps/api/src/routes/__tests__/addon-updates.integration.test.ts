import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedCourse, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { ADDON, anAddonFile } from '../../__tests__/addon-file.js';
import { ltiOptions } from '../../__tests__/lti-tool.js';
import { startSignIn, type Caller, type SignIn } from '../../__tests__/sign-in.js';
import { outsideAddress } from '../../__tests__/webhooks.js';
import { createApp } from '../../app.js';
import { secretBox } from '../../modules/secrets/secret-box.js';

const PATH = '/admin/lti/addons';
const PART = 'https://purl.imsglobal.org/spec/lti-tool-configuration';
const ROLES = 'https://purl.imsglobal.org/spec/lti/claim/roles';
const HOST = 'https://addon.example.test';
const NOTHING = { fields: [], roster: 'off', events: [] };
const SOME = { fields: ['name'], roster: 'off', events: ['course.completed'] };
const box = secretBox(randomBytes(32));

/** The first file asks for a name and one event. */
const fileOf = (part: object = {}, own: object = {}) => {
  const webhook = { url: `${HOST}/hook`, events: ['course.completed'] };
  return anAddonFile({
    scope: '',
    [PART]: { ...ADDON[PART], claims: ['name'], ...part },
    open_lms_addon: { maker: 'A made-up maker', webhook, ...own },
  });
};
const FIRST = fileOf();
const MORE = fileOf(
  { claims: ['name', ROLES], target_link_uri: `${HOST}/start` },
  { webhook: { url: `${HOST}/hook`, events: ['course.completed', 'person.enrolled'] } },
);

let t: OpenTestDb;
let signIn: SignIn;
let org: string;
let admin: Caller;
let toolId: string;
beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});

interface Given {
  by?: Caller;
  hosts?: string[];
  mode?: 'connected' | 'internal-only';
}
function send(method: 'post' | 'put' | 'patch', path: string, body: object, given: Given = {}) {
  const { by = admin, hosts = ['addon.example.test'], mode = 'connected' } = given;
  const webhooks = { box, resolve: outsideAddress };
  const lti = ltiOptions({ installMode: mode, addonHosts: hosts });
  const app = request(createApp({ db: t.db, authenticate: signIn.authenticate, webhooks, lti }));
  return app[method](path)
    .set({ authorization: `Bearer ${by.token}` })
    .send(body);
}
const read = async (file: string, given?: Given) =>
  (await send('post', `${PATH}/read`, { file }, given).expect(200)).body;
const update = (file: string, allow: object, seen: string, given?: Given) =>
  send('put', PATH, { file, allow, seen }, given);
const toolNow = async () =>
  (await t.db.select().from(schema.ltiTools).where(eq(schema.ltiTools.id, toolId)))[0];
const webhooksNow = () =>
  t.db.select().from(schema.webhooks).where(eq(schema.webhooks.toolId, toolId));

beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await signIn.caller(org, 'it_admin');
  const { body } = await send('post', PATH, { file: FIRST, allow: SOME }).expect(201);
  toolId = body.tool.id;
});

describe('another file of an add-on', () => {
  it('is nothing new when it says the same', async () => {
    expect(await read(FIRST)).toEqual({ kind: 'there', name: 'Made-up quiz' });
  });

  it('is compared with the one before, and says what it wants more of', async () => {
    const { update: found } = await read(MORE);
    expect(found).toMatchObject({
      name: 'Made-up quiz',
      has: SOME,
      wants: { fields: ['roles'], roster: 'off', events: ['person.enrolled'] },
      changes: ['addresses'],
    });
    // Another page of the same host.
    expect(found).not.toHaveProperty('opensAt');
  });

  it('says where it opens', async () => {
    const next = 'next.addon.example.test';
    const moved = fileOf({ target_link_uri: `https://${next}/start` });
    const { update: found } = await read(moved);
    expect(found).toMatchObject({ changes: ['addresses'], opensAt: [next] });
  });

  it('says how many stay at the address they were chosen with', async () => {
    const lesson = (url: string, toolAddress?: true) =>
      seedCourse(t.db, org, {
        kind: 'lti',
        completionRule: 'tool_reports',
        ltiToolId: toolId,
        contentUrl: url,
        ltiParams: JSON.stringify({ toolId, url, toolAddress, custom: {} }),
      });
    const { targetLinkUri } = await toolNow();
    await lesson(targetLinkUri, true);
    expect((await read(MORE)).update).not.toHaveProperty('staying');
    await lesson(`${HOST}/one`);
    expect((await read(MORE)).update.staying).toBe(1);
    // The address it opens at is the same one.
    const sameAddress = fileOf({ claims: ['name', ROLES] });
    expect((await read(sameAddress)).update).not.toHaveProperty('staying');
  });

  it('names the new host of its key and of its webhook, with a port', async () => {
    const events = ['course.completed'];
    const own = { webhook: { url: 'https://hooks.addon.example.test:8443/hook', events } };
    const moved = JSON.stringify({
      ...JSON.parse(fileOf({}, own)),
      jwks_uri: 'https://keys.addon.example.test/keys',
    });
    const { update: found } = await read(moved);
    expect(found).toMatchObject({
      changes: ['key', 'webhook_address'],
      keyAt: 'keys.addon.example.test',
      toldAt: 'hooks.addon.example.test:8443',
    });
    expect(found).not.toHaveProperty('opensAt');
  });

  it('names no host when only the page of its key and its webhook is another', async () => {
    const events = ['course.completed'];
    const own = { webhook: { url: `${HOST}/other-hook`, events } };
    const moved = JSON.stringify({ ...JSON.parse(fileOf({}, own)), jwks_uri: `${HOST}/other` });
    const { update: found } = await read(moved);
    expect(found.changes).toEqual(['key', 'webhook_address']);
    expect(found).not.toHaveProperty('keyAt');
    expect(found).not.toHaveProperty('toldAt');
  });

  it('gives nothing that was not allowed, and keeps the secret of the same address', async () => {
    const [before] = await webhooksNow();
    const { seen } = (await read(MORE)).update;
    const { body, headers } = await update(MORE, SOME, seen).expect(200);
    expect(headers['cache-control']).toBe('no-store');
    expect(body).not.toHaveProperty('secret');
    expect(body.tool).toMatchObject({ id: toolId, allowedFields: ['name'] });
    expect(body.tool.targetLinkUri).toBe(`${HOST}/start`);
    expect(await webhooksNow()).toEqual([before]);
    // Asked and said no to: the same file does not ask again.
    expect((await read(MORE)).kind).toBe('there');
  });

  it('gets what was ticked, and never more than its file asks for', async () => {
    const { seen } = (await read(MORE)).update;
    await update(MORE, { ...SOME, fields: ['email'] }, seen).expect(400);
    const allow = { ...SOME, fields: ['roles'], events: ['person.enrolled'] };
    expect((await update(MORE, allow, seen).expect(200)).body.tool.allowedFields).toEqual([
      'roles',
    ]);
    expect(await webhooksNow()).toMatchObject([{ events: ['person.enrolled'] }]);
  });

  it('is refused when somebody changed the add-on since, or never read the file', async () => {
    const { seen } = (await read(MORE)).update;
    await send('patch', `/admin/lti/tools/${toolId}`, { allowedFields: [] }).expect(200);
    const refused = await update(MORE, SOME, seen).expect(409);
    expect(refused.body.error.details[0].path).toBe('seen');
    await update(MORE, SOME, 'made up').expect(409);
    expect(await toolNow()).toMatchObject({ allowedFields: [], targetLinkUri: `${HOST}/launch` });
  });

  it('gets a new secret with a new address, and the old webhook goes', async () => {
    const [before] = await webhooksNow();
    const webhook = { url: `${HOST}/next`, events: ['course.completed'] };
    const moved = fileOf({}, { webhook });
    const { update: found } = await read(moved);
    expect(found).toMatchObject({ has: SOME, changes: ['webhook_address'] });
    const { body } = await update(moved, SOME, found.seen).expect(200);
    expect(body.secret).toMatch(/^whsec_/);
    const after = await webhooksNow();
    expect(after).toMatchObject([{ url: webhook.url }]);
    expect(after[0].id).not.toBe(before.id);
  });

  it('loses its webhook and its picker when the file has none', async () => {
    const bare = fileOf({ messages: [] }, { webhook: undefined });
    const { update: found } = await read(bare);
    expect(found.changes).toEqual(['addresses', 'webhook_gone']);
    await update(bare, { ...SOME, events: [] }, found.seen).expect(200);
    expect(await webhooksNow()).toEqual([]);
    expect((await toolNow()).deepLinkUrl).toBeNull();
  });

  it('keeps the name it has here', async () => {
    await send('patch', `/admin/lti/tools/${toolId}`, { name: 'Our quiz' }).expect(200);
    const renamed = JSON.stringify({ ...JSON.parse(MORE), client_name: 'A bank' });
    const { update: found } = await read(renamed);
    expect(found.name).toBe('Our quiz');
    await update(renamed, NOTHING, found.seen).expect(200);
    expect((await toolNow()).name).toBe('Our quiz');
  });

  it('needs every address on the list of the server', async () => {
    const away = fileOf({ target_link_uri: 'https://elsewhere.example.test/start' });
    expect((await read(away)).kind).toBe('not_listed');
    const { seen } = (await read(MORE)).update;
    await update(away, SOME, seen).expect(409);
    await update(MORE, SOME, seen, { hosts: [] }).expect(404);
  });

  it('can be allowed nothing new on a server that shares nothing', async () => {
    const inside = { mode: 'internal-only' as const };
    const { seen } = (await read(MORE, inside)).update;
    await update(MORE, { ...SOME, fields: ['name', 'roles'] }, seen, inside).expect(400);
    await update(MORE, SOME, seen, inside).expect(200);
  });

  it('is for admins of its own company', async () => {
    const { seen } = (await read(MORE)).update;
    const author = await signIn.caller(org, 'author');
    await update(MORE, SOME, seen, { by: author }).expect(403);
    const other = await signIn.caller(await seedOrganisation(t.db), 'it_admin');
    expect(await read(MORE, { by: other })).not.toHaveProperty('update');
    await update(MORE, SOME, seen, { by: other }).expect(409);
  });
});
