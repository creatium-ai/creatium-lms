import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addMappers, listAliases } from '../sign-in-services.mjs';

function realm({ scope = true, mappers = [] } = {}) {
  const models = { web: [...mappers], mcp: [] };
  const api = async (path, body) => {
    const [, owner] = path.match(/(web|mcp)\/protocol-mappers\/models$/) ?? [];
    if (owner && body) {
      models[owner].push(body);
      return;
    }
    if (owner) {
      return models[owner];
    }
    if (path.startsWith('/clients')) {
      return [{ id: 'web', clientId: 'lms-web' }];
    }
    return scope ? [{ id: 'mcp', name: 'mcp:read' }] : [];
  };
  return { api, models };
}
const claims = (mappers) => mappers.map((m) => m.config['claim.name']);
const BOTH = ['saml_idp', 'sign_in_service_reported'];

test('names the service before it says that it always does, for the web app and assistants', async () => {
  const { api, models } = realm();
  assert.equal((await addMappers(api)).length, 4);
  assert.deepEqual([claims(models.web), claims(models.mcp)], [BOTH, BOTH]);
  assert.deepEqual(await addMappers(api), []);
  assert.deepEqual(claims(models.web), BOTH);
});

test('works without assistants, and stops at a mapper that says something else', async () => {
  assert.equal((await addMappers(realm({ scope: false }).api)).length, 2);
  const other = {
    protocolMapper: 'oidc-usermodel-attribute-mapper',
    config: { 'claim.name': 'saml_idp' },
  };
  const { api, models } = realm({ mappers: [other] });
  await assert.rejects(addMappers(api), /Conflicting saml_idp mapper on lms-web/);
  assert.equal(models.web.length, 1);
});

test('lists every service, page by page', async () => {
  const all = Array.from({ length: 130 }, (_, i) => ({ alias: 'sso-' + i }));
  const api = async (path) => {
    const first = Number(path.match(/first=(\d+)/)[1]);
    return all.slice(first, first + 100);
  };
  assert.equal((await listAliases(api)).length, 130);
});
