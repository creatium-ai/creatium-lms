import { parseArgs } from 'node:util';
import process from 'node:process';
import { URL, pathToFileURL } from 'node:url';
import { serviceMappers } from './sign-in-service-mappers.mjs';

const PROTOCOL = 'openid-connect';
const SCOPE = 'mcp:read';
const WRITE_SCOPE = 'mcp:write';
const EDIT_SCOPE = 'mcp:edit';
const SCOPES_PATH = '/client-scopes';
// The API links a first sign-in to the invited person by the verified email in the token.
const DEFAULT_SCOPES = ['basic', 'email', SCOPE];
// Keycloak refuses a whole sign-in when one requested scope is not assigned to the client.
// Claude adds offline_access and ChatGPT asks for the realm's OIDC scopes. Both ask for mcp:write
// and mcp:edit once the LMS offers them (MCP_WRITE_ENABLED, MCP_EDIT_ENABLED), and nobody is asked
// to agree to them before.
const OPTIONAL_SCOPES = ['offline_access', 'profile', WRITE_SCOPE, EDIT_SCOPE];
// What a person agrees to on the consent screen. A change needs the steps in
// docs/architecture/mcp-server.md, "Update the consent text", on installs that registered before.
const CONSENT =
  'Read my LMS account, skills, courses and progress. ' +
  "If I manage courses, also read my organization's courses, " +
  "including other authors' unpublished drafts. " +
  'If I can view other people and my organization allows it, ' +
  'also read their names, emails, roles, groups and teams within my access. ' +
  'If I can view their progress and my organization allows it, ' +
  'also read their names or emails, progress and scores.';
// The name is what the learner reads on the consent screen.
const assistants = new Map([
  ['lms-claude', { name: 'Claude', callback: /^https:\/\/claude\.ai\/api\/mcp\/auth_callback$/ }],
  [
    'lms-chatgpt',
    {
      name: 'ChatGPT',
      callback: /^https:\/\/chatgpt\.com\/connector(?:_platform_oauth_redirect|\/oauth\/[\w-]+)$/,
    },
  ],
]);

function clientDefinition({ client, redirect }) {
  const assistant = assistants.get(client);
  if (!redirect || !assistant?.callback.test(redirect)) {
    throw new Error('Provide an exact HTTPS callback for the selected assistant');
  }
  return {
    clientId: client,
    name: assistant.name,
    protocol: PROTOCOL,
    enabled: true,
    publicClient: true,
    consentRequired: true,
    standardFlowEnabled: true,
    implicitFlowEnabled: false,
    directAccessGrantsEnabled: false,
    serviceAccountsEnabled: false,
    fullScopeAllowed: false,
    redirectUris: [redirect],
    webOrigins: [],
    defaultClientScopes: DEFAULT_SCOPES,
    optionalClientScopes: OPTIONAL_SCOPES,
    attributes: { 'pkce.code.challenge.method': 'S256' },
  };
}

function scopeDefinition(resource) {
  if (
    !resource ||
    !URL.canParse(resource) ||
    !resource.startsWith('https://') ||
    resource !== new URL(resource).origin + '/mcp'
  ) {
    throw new Error('Set MCP_RESOURCE_URL to the public HTTPS endpoint ending in /mcp');
  }
  return {
    name: SCOPE,
    protocol: PROTOCOL,
    attributes: {
      'include.in.token.scope': 'true',
      'display.on.consent.screen': 'true',
      'consent.screen.text': CONSENT,
    },
    protocolMappers: [
      {
        name: 'Assistant resource',
        protocol: PROTOCOL,
        protocolMapper: 'oidc-audience-mapper',
        config: {
          'included.custom.audience': resource,
          'access.token.claim': 'true',
          'id.token.claim': 'false',
        },
      },
    ],
  };
}

// They name no audience: only mcp:read does, so a token with one of these alone opens nothing. Each is
// agreed to on its own: a yes to new drafts is no yes to changing those that are there.
const changeScope = (name, text) => ({
  name,
  protocol: PROTOCOL,
  attributes: {
    'include.in.token.scope': 'true',
    'display.on.consent.screen': 'true',
    'consent.screen.text': text,
  },
});
const CHANGE_SCOPES = [
  changeScope(WRITE_SCOPE, 'Create draft courses for me, if I may manage courses'),
  changeScope(
    EDIT_SCOPE,
    "Change draft courses for me, including other authors' drafts, if I may manage courses",
  ),
];

// HTTP only reaches a Keycloak on this machine, as in the CI check; the API allows the same.
function secure(url) {
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return url.protocol === 'https:' || (url.protocol === 'http:' && loopback);
}

export function adminApi({ OIDC_ISSUER: issuer, KEYCLOAK_ADMIN_TOKEN: token }, send) {
  if (!token || !issuer || !URL.canParse(issuer)) {
    throw new Error('Set OIDC_ISSUER and KEYCLOAK_ADMIN_TOKEN');
  }
  const url = new URL(issuer);
  if (
    !secure(url) ||
    issuer !== url.origin + url.pathname ||
    !url.pathname.match(/\/realms\/[\w.-]+$/)
  ) {
    throw new Error('Use the exact HTTPS realm issuer');
  }
  const base = issuer.replace(/\/realms\/([\w.-]+)$/, '/admin/realms/$1');
  return async (path, body, method = body ? 'POST' : 'GET') => {
    const response = await send(base + path, {
      method,
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      throw new Error('Keycloak registration failed (' + response.status + ')');
    }
    return method === 'GET' ? response.json() : undefined;
  };
}

// `sign-in-services.mjs` adds these to the scope later, on installs that share accounts.
const addedLater = (mapper) => serviceMappers.some((one) => matches(mapper, one));
const asRegistered = ({ protocolMappers: mappers, ...row }) =>
  Array.isArray(mappers) ? { ...row, protocolMappers: mappers.filter((m) => !addedLater(m)) } : row;

// Keycloak adds IDs and defaults. Compare the required fields and every configured list.
function matches(actual, expected) {
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((v) => actual.some((a) => matches(a, v)))
    );
  }
  if (expected && typeof expected === 'object') {
    return Object.entries(expected).every(([k, v]) => matches(actual?.[k], v));
  }
  return actual === expected;
}

async function ensure(api, path, expected, key, query = '') {
  const read = async () => (await api(path + query)).find((row) => row[key] === expected[key]);
  const existing = await read();
  if (!existing) {
    await api(path, expected);
  }
  if (!matches(asRegistered(existing ?? (await read())), expected)) {
    throw new Error('Keycloak ' + key + ' configuration differs. Review it before enabling MCP.');
  }
}

// A client registered before assistants could make or change drafts lacks those scopes. Anything
// else that differs is still refused below.
async function offerChanges(api, client, query) {
  const existing = (await api('/clients' + query)).find((row) => row.clientId === client.clientId);
  const has = existing?.optionalClientScopes ?? [];
  const missing = CHANGE_SCOPES.filter(({ name }) => !has.includes(name));
  if (!existing?.id || missing.length === 0) {
    return;
  }
  const scopes = await api(SCOPES_PATH);
  for (const { name } of missing) {
    const { id } = scopes.find((row) => row.name === name);
    await api(`/clients/${existing.id}/optional-client-scopes/${id}`, undefined, 'PUT');
  }
}

export async function registerClient(env, options, send = globalThis.fetch) {
  const client = clientDefinition(options);
  const scope = scopeDefinition(env.MCP_RESOURCE_URL);
  const api = adminApi(env, send);
  await ensure(api, SCOPES_PATH, scope, 'name');
  for (const one of CHANGE_SCOPES) {
    await ensure(api, SCOPES_PATH, one, 'name');
  }
  const query = '?clientId=' + client.clientId;
  await offerChanges(api, client, query);
  await ensure(api, '/clients', client, 'clientId', query);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: { client: { type: 'string' }, redirect: { type: 'string' } },
  });
  try {
    await registerClient(process.env, values);
  } catch {
    process.stderr.write(
      'Registration failed. Check the realm, scope, client, exact callback and admin access.\n',
    );
    process.exitCode = 1;
  }
}
