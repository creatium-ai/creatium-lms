import { URL } from 'node:url';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { registerClient } from '../register-mcp-client.mjs';
import { serviceMappers } from '../sign-in-service-mappers.mjs';

const env = {
  OIDC_ISSUER: 'https://id.example.test/realms/lms',
  MCP_RESOURCE_URL: 'https://learn.example.test/mcp',
  KEYCLOAK_ADMIN_TOKEN: 'test-only',
};
const claude = 'https://claude.ai/api/mcp/auth_callback';
const chat = 'https://chatgpt.com/connector_platform_oauth_redirect';

function realm() {
  const clients = [];
  const scopes = [];
  const send = async (url, options) => {
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer test-only');
    const { pathname } = new URL(url);
    if (options.method === 'PUT') {
      const [, client, scope] = pathname.match(/clients\/(.+)\/optional-client-scopes\/(.+)$/);
      const { name } = scopes.find((row) => row.id === scope);
      clients.find((row) => row.id === client).optionalClientScopes.push(name);
      return new globalThis.Response(null, { status: 204 });
    }
    const items = pathname.endsWith('/clients') ? clients : scopes;
    if (options.method === 'POST') {
      items.push({ id: `id-${items.length}`, ...JSON.parse(options.body) });
      return new globalThis.Response(null, { status: 201 });
    }
    return globalThis.Response.json(items);
  };
  return { send, clients, scopes };
}

for (const [client, redirect] of [
  ['lms-claude', claude],
  ['lms-chatgpt', chat],
  ['lms-chatgpt', 'https://chatgpt.com/connector/oauth/example-1'],
]) {
  test('registers only the exact consent and S256 callback ' + redirect, async () => {
    const { clients, scopes, send } = realm();
    await registerClient(env, { client, redirect }, send);
    const [app] = clients;
    assert.equal(app.consentRequired, true);
    assert.equal(app.publicClient, true);
    assert.equal(app.directAccessGrantsEnabled, false);
    assert.equal(app.attributes['pkce.code.challenge.method'], 'S256');
    assert.deepEqual(app.redirectUris, [redirect]);
    assert.equal(
      scopes[0].protocolMappers[0].config['included.custom.audience'],
      env.MCP_RESOURCE_URL,
    );
    await registerClient(env, { client, redirect }, send);
    assert.equal(clients.length, 1);
    assert.equal(scopes.length, 2);
    app.consentRequired = false;
    await assert.rejects(registerClient(env, { client, redirect }, send), /differs/);
  });
}
for (const [client, redirect, name] of [
  ['lms-claude', claude, 'Claude'],
  ['lms-chatgpt', chat, 'ChatGPT'],
]) {
  test(`names ${client} "${name}" so the consent screen is readable`, async () => {
    const { clients, send } = realm();
    await registerClient(env, { client, redirect }, send);
    assert.equal(clients[0].name, name);
  });
}
test('the consent screen says what an assistant reads, also for who can view other people', async () => {
  const { scopes, send } = realm();
  await registerClient(env, { client: 'lms-claude', redirect: claude }, send);
  const text = scopes[0].attributes['consent.screen.text'];
  assert.match(text, /my LMS account, skills, courses and progress/);
  assert.match(text, /If I manage courses/);
  assert.match(text, /my organization's courses, including other authors' unpublished drafts/);
  // Not "manage": an auditor views everyone and manages nobody.
  assert.doesNotMatch(text, /manage people/);
  assert.match(
    text,
    /If I can view other people and my organization allows it, .* names, emails, roles, groups and teams within my access/,
  );
  assert.match(
    text,
    /If I can view their progress and my organization allows it, .* names or emails, progress and scores/,
  );
});
// An admin pastes it by hand, and the script refuses a scope that says anything else.
test('the guide gives the texts of the consent screen word for word', async () => {
  const { scopes, send } = realm();
  await registerClient(env, { client: 'lms-claude', redirect: claude }, send);
  const guide = await readFile(
    new URL('../../docs/architecture/mcp-server.md', import.meta.url),
    'utf8',
  );
  const [, steps] = guide.split('### Update the consent text');
  const pasted = [...steps.matchAll(/```text\r?\n(.+?)\r?\n *```/gs)].map(([, text]) =>
    text.trim(),
  );
  assert.deepEqual(
    pasted,
    scopes.map((scope) => scope.attributes['consent.screen.text']),
  );
});
test('refuses a scope whose consent screen still says less, and changes nothing', async () => {
  const { scopes, clients, send } = realm();
  await registerClient(env, { client: 'lms-claude', redirect: claude }, send);
  clients.length = 0;
  const old = 'Read my LMS account, skills, courses and progress';
  scopes[0].attributes['consent.screen.text'] = old;
  await assert.rejects(
    registerClient(env, { client: 'lms-claude', redirect: claude }, send),
    /differs/,
  );
  assert.equal(scopes[0].attributes['consent.screen.text'], old);
  assert.equal(clients.length, 0);
});
test('refuses a scope that people agreed to for new drafts only, and changes nothing', async () => {
  const { scopes, send } = realm();
  const register = () => registerClient(env, { client: 'lms-claude', redirect: claude }, send);
  await register();
  const old = 'Create draft courses for me, if I may manage courses';
  scopes[1].attributes['consent.screen.text'] = old;
  await assert.rejects(register(), /differs/);
  assert.equal(scopes[1].attributes['consent.screen.text'], old);
});
// The API links an invited person on their first sign-in by the verified email in the token.
test('puts the email in every assistant token so a first sign-in can be linked', async () => {
  const { clients, send } = realm();
  await registerClient(env, { client: 'lms-claude', redirect: claude }, send);
  assert.deepEqual(clients[0].defaultClientScopes, ['basic', 'email', 'mcp:read']);
});
// Keycloak answers invalid_scope when one requested scope is not assigned to the client.
for (const [assistant, client, redirect, asked] of [
  ['Claude', 'lms-claude', claude, 'offline_access'],
  ['ChatGPT', 'lms-chatgpt', chat, 'profile'],
]) {
  test(`lets ${assistant} ask for ${asked} without making it a default scope`, async () => {
    const { clients, send } = realm();
    await registerClient(env, { client, redirect }, send);
    assert.ok(clients[0].optionalClientScopes.includes(asked));
    assert.ok(!clients[0].defaultClientScopes.includes(asked));
  });
}
test('assigns only the optional scopes the assistants ask for', async () => {
  const { clients, send } = realm();
  await registerClient(env, { client: 'lms-claude', redirect: claude }, send);
  assert.deepEqual(clients[0].optionalClientScopes, ['offline_access', 'profile', 'mcp:write']);
});
test('asks for writing on the consent screen apart from reading, and lets it open nothing alone', async () => {
  const { scopes, send } = realm();
  await registerClient(env, { client: 'lms-claude', redirect: claude }, send);
  const write = scopes.find((scope) => scope.name === 'mcp:write');
  assert.equal(write.attributes['display.on.consent.screen'], 'true');
  assert.match(write.attributes['consent.screen.text'], /^Create and change draft courses for me/);
  assert.equal(write.protocolMappers, undefined);
});
test('gives a client registered before assistants could write that one scope, and no more', async () => {
  const { clients, scopes, send } = realm();
  const register = () => registerClient(env, { client: 'lms-claude', redirect: claude }, send);
  await register();
  scopes.splice(1);
  clients[0].optionalClientScopes = ['offline_access', 'profile'];
  await register();
  assert.deepEqual(clients[0].optionalClientScopes, ['offline_access', 'profile', 'mcp:write']);
  clients[0].optionalClientScopes = ['offline_access', 'address'];
  await assert.rejects(register(), /differs/);
});
for (const redirect of [
  claude + '*',
  chat,
  claude + '?foo=bar',
  'http://claude.ai/api/mcp/auth_callback',
]) {
  test('rejects mismatched or non-exact callback ' + redirect, async () => {
    await assert.rejects(
      registerClient(env, { client: 'lms-claude', redirect }, realm().send),
      /callback/,
    );
  });
}
test('refuses an existing scope that grants a different audience', async () => {
  const { scopes, clients, send } = realm();
  scopes.push({ name: 'mcp:read', protocolMappers: [] });
  await assert.rejects(
    registerClient(env, { client: 'lms-claude', redirect: claude }, send),
    /differs/,
  );
  assert.equal(clients.length, 0);
});
for (const host of ['localhost:8080', '127.0.0.1:8080', '[::1]:8080']) {
  test(
    'registers on a loopback HTTP realm, as the Keycloak check in CI does: ' + host,
    async () => {
      const { clients, send } = realm();
      const local = { ...env, OIDC_ISSUER: `http://${host}/realms/lms` };
      await registerClient(local, { client: 'lms-claude', redirect: claude }, send);
      assert.equal(clients.length, 1);
    },
  );
}
test('never sends the admin token over HTTP to another host', async () => {
  const { clients, scopes, send } = realm();
  const remote = { ...env, OIDC_ISSUER: 'http://id.example.test/realms/lms' };
  await assert.rejects(
    registerClient(remote, { client: 'lms-claude', redirect: claude }, send),
    /HTTPS/,
  );
  assert.equal(clients.length + scopes.length, 0);
});
test('never includes response text or credentials in failures', async () => {
  await assert.rejects(
    registerClient(
      env,
      { client: 'lms-claude', redirect: claude },
      async () => new globalThis.Response('private', { status: 403 }),
    ),
    { message: 'Keycloak registration failed (403)' },
  );
});
test('takes an install as it was before, and one that shares accounts since', async () => {
  const { scopes, clients, send } = realm();
  const register = () => registerClient(env, { client: 'lms-claude', redirect: claude }, send);
  await register();
  const [scope] = scopes;
  assert.deepEqual(
    scope.protocolMappers.map((m) => m.name),
    ['Assistant resource'],
  );
  await register();
  scope.protocolMappers.push(...serviceMappers.map((m, i) => ({ ...m, id: 'm' + i })));
  await register();
  assert.deepEqual([scopes.length, clients.length], [2, 1]);
  scope.protocolMappers.push({
    name: 'Another',
    protocolMapper: 'oidc-audience-mapper',
    config: {},
  });
  await assert.rejects(register(), /differs/);
});
