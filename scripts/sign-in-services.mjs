// Gets a running realm ready for accounts with several LMSs. See "Several LMSs with one account"
// in docs/deploy.md. With --list it only prints the alias of every outside sign-in service.
import { log } from 'node:console';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { adminApi } from './register-mcp-client.mjs';
import { serviceMappers } from './sign-in-service-mappers.mjs';

const PAGE = 100;

export async function listAliases(api) {
  const aliases = [];
  for (let first = 0; ; first += PAGE) {
    const page = await api(`/identity-provider/instances?first=${first}&max=${PAGE}`);
    aliases.push(...page.map(({ alias }) => alias));
    if (page.length < PAGE) {
      return aliases;
    }
  }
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
  const list = process.argv[2] === '--list';
  const lines = await (list ? listAliases(api) : addMappers(api));
  log(lines.join('\n') || (list ? '' : 'Nothing to add.'));
}
