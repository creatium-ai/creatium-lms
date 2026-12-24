import { type Operator } from '../operator.js';
import { type Database } from '../sign-in.js';
import { listServices, removeService, setService, trustedServices } from '../sign-in-services.js';

export type ServiceCommand =
  | { name: 'services'; aliases: string[] }
  | { name: 'sign-in'; slug: string; alias: string }
  | { name: 'sign-in-remove'; alias: string };

export function parseServices([name, ...rest]: readonly string[]): ServiceCommand | undefined {
  if (name === 'services') {
    return { name, aliases: rest };
  }
  if (name === 'sign-in' && rest.length === 2) {
    return { name, slug: rest[0], alias: rest[1] };
  }
  return name === 'sign-in-remove' && rest.length === 1 ? { name, alias: rest[0] } : undefined;
}

async function show(db: Database, aliases: string[], { env, out }: Operator): Promise<number> {
  const services = await listServices(db);
  const trusted = trustedServices(env);
  out('Sign-in service\tCompany address');
  for (const { alias, slug } of services) {
    out(`${alias}\t${slug ?? '-'}`);
  }
  const known = new Set([...trusted, ...services.map(({ alias }) => alias)]);
  const missing = aliases.filter((alias) => !known.has(alias));
  for (const alias of missing) {
    out(
      `WARNING: ${alias} has no company. Its people are refused with COMPANY_SHARED_ACCOUNTS on.`,
    );
  }
  return missing.length > 0 ? 1 : 0;
}

export async function runServices(
  db: Database,
  command: ServiceCommand,
  operator: Operator,
): Promise<number> {
  const { out } = operator;
  if (command.name === 'services') {
    return show(db, command.aliases, operator);
  }
  const { alias } = command;
  if (command.name === 'sign-in-remove') {
    const removed = await removeService(db, alias);
    out(removed ? `${alias} belongs to no company now.` : `${alias} belonged to no company.`);
    return 0;
  }
  const result = await setService(db, alias, command.slug);
  const said = {
    set: `${alias} now opens ${command.slug} only.`,
    missing: 'No company has that address.',
    taken: `${alias} is another company's. Take it off that one first with sign-in-remove.`,
  };
  out(said[result]);
  return result === 'set' ? 0 : 1;
}
