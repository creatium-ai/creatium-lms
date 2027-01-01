type Env = Readonly<Record<string, string | undefined>>;

export const ADDON_HOSTS_VAR = 'LTI_ADDON_HOSTS';
// Two parts at least, so that a whole ending such as `com` is never on the list by mistake.
const HOST = /^(localhost|([a-z\d]([a-z\d-]*[a-z\d])?\.)+[a-z]([a-z\d-]*[a-z\d])?)$/;

export interface AddonHosts {
  /** The addresses add-ons may have. Empty: nobody can install one. */
  hosts: string[];
  /** Names the setting, never what was in it. */
  problem?: string;
}

/** Add-ons are off until whoever runs the server lists the hosts of those it allows. */
export function addonHosts(env: Env): AddonHosts {
  const hosts = (env[ADDON_HOSTS_VAR] ?? '')
    .toLowerCase()
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean);
  return hosts.every((host) => HOST.test(host))
    ? { hosts }
    : { hosts: [], problem: `${ADDON_HOSTS_VAR} must be host names separated by commas` };
}

/** The hosts of these addresses, each once. */
export const hostsIn = (addresses: readonly (string | null | undefined)[]): string[] => [
  ...new Set(addresses.flatMap((address) => (address ? new URL(address).hostname : []))),
];

/** The host itself, or one below it. */
export const isListed = (host: string, listed: readonly string[]): boolean =>
  listed.some((one) => host === one || host.endsWith(`.${one}`));
