// Gets a running realm ready for accounts with several LMSs. See "Several LMSs with one account"
// in docs/deploy.md. With --list it only prints the alias of every outside sign-in service, and each
// directory. With --accounts it prints the accounts of each, for db:companies accounts-keep.
import { log } from 'node:console';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { adminApi } from './register-mcp-client.mjs';
import { serviceMappers } from './sign-in-service-mappers.mjs';

const PAGE = 100;
// The first one holds the second.
const MAY_UNLINK = ['manage-account', 'manage-account-links'];
const DIRECTORIES = '/components?type=org.keycloak.storage.UserStorageProvider';

// To the first empty page: with a directory, one before the last may be short.
async function everyPage(api, path, take) {
  for (let first = 0; ; first += PAGE) {
    const page = await api(`${path}first=${first}&max=${PAGE}`);
    if (page.length === 0) {
      return;
    }
    take(page);
  }
}

async function listServices(api) {
  const aliases = [];
  await everyPage(api, '/identity-provider/instances?', (page) =>
    aliases.push(...page.map(({ alias }) => alias)),
  );
  return aliases;
}

const directory = (id) => 'directory:' + id;
const listDirectories = async (api) => (await api(DIRECTORIES)).map(({ id }) => directory(id));

export const listAliases = async (api) => [
  ...(await listServices(api)),
  ...(await listDirectories(api)),
];

/**
 * A line for each service and directory, one for each account tied to it, and a last one that says
 * the list is whole. An account that never signed in to the LMS is in it too.
 */
export async function listAccounts(api) {
  const services = await listServices(api);
  const lines = new Set([...services, ...(await listDirectories(api))]);
  for (const alias of services) {
    const path = `/users?idpAlias=${encodeURIComponent(alias)}&`;
    await everyPage(api, path, (page) => page.forEach(({ id }) => lines.add(alias + '\t' + id)));
  }
  await everyPage(api, '/users?briefRepresentation=false&', (page) => {
    for (const { id, federationLink } of page) {
      if (federationLink) {
        lines.add(directory(federationLink) + '\t' + id);
      }
    }
  });
  return [...lines, 'end'];
}

async function addTo(api, owner, path) {
  const models = path + '/protocol-mappers/models';
  const current = await api(models);
  const added = [];
  for (const mapper of serviceMappers) {
    const claim = mapper.config['claim.name'];
    const same = current.filter((m) => m.config?.['claim.name'] === claim);
    if (same.length === 0) {
      await api(models, mapper);
      added.push(`Added ${claim} to ${owner}`);
    } else if (
      same.length > 1 ||
      same[0].protocolMapper !== mapper.protocolMapper ||
      Object.entries(mapper.config).some(([key, value]) => same[0].config[key] !== value)
    ) {
      throw new Error(`Conflicting ${claim} mapper on ${owner}. Remove it before continuing.`);
    }
  }
  return added;
}

/**
 * Whoever runs a company's service can sign in as its people. Without this they could have the
 * account forget that service, and then use it as if it were the person's own.
 */
export async function keepLinks(api) {
  const { defaultRole } = await api('');
  const [account] = await api('/clients?clientId=account');
  if (!defaultRole || !account) {
    throw new Error('Missing the default role or the account client');
  }
  const role = '/roles/' + encodeURIComponent(defaultRole.name) + '/composites';
  const given = async () =>
    (await api(role + '/clients/' + account.id)).filter(({ name }) => MAY_UNLINK.includes(name));
  const held = await given();
  if (held.length === 0) {
    return [];
  }
  await api(role, held, 'DELETE');
  if ((await given()).length > 0) {
    throw new Error('People can still remove a linked sign-in service');
  }
  return ['People can no longer change their linked sign-in services'];
}

/** Every client whose tokens the API takes: the web app, and the assistants by their scope. */
export async function addMappers(api) {
  const web = (await api('/clients?clientId=lms-web')).find((c) => c.clientId === 'lms-web');
  if (!web) {
    throw new Error('Missing client lms-web');
  }
  const scope = (await api('/client-scopes')).find(({ name }) => name === 'mcp:read');
  return [
    ...(await addTo(api, 'lms-web', '/clients/' + web.id)),
    ...(scope ? await addTo(api, 'mcp:read', '/client-scopes/' + scope.id) : []),
  ];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const api = adminApi(process.env, globalThis.fetch);
  const lists = { '--list': listAliases, '--accounts': listAccounts };
  const list = lists[process.argv[2]];
  if (!list && process.argv.length > 2) {
    throw new Error('Usage: sign-in-services.mjs [--list | --accounts]');
  }
  // In this order: the last claim tells the API that all of it is done.
  const lines = list ? await list(api) : [...(await keepLinks(api)), ...(await addMappers(api))];
  log(lines.join('\n') || (list ? '' : 'Nothing to add.'));
}
