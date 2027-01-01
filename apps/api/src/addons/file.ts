import { addonAbout, AddonFile, addonTool, type AddonRead } from '@open-lms/contracts';
import { halfCharacterAt, hasTooManyValues } from '../http/json-values.js';
import { isListed } from './hosts.js';

export type WrongFile = Extract<AddonRead, { kind: 'wrong' | 'not_listed' }>;
export type ReadFile = { kind: 'file'; file: AddonFile; hosts: string[] } | WrongFile;

const MOST_PARTS = 10;
const wrong = (parts: string[] = []): WrongFile => ({
  kind: 'wrong',
  parts: [...new Set(parts.filter(Boolean))].slice(0, MOST_PARTS),
});

function jsonOf(text: string): unknown {
  try {
    // Some editors put a mark at the start of a file.
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return undefined;
  }
}

/** Every host the file names: where people are sent, and where we call or send to. */
function hostsOf(file: AddonFile): string[] {
  const { loginUrl, redirectUris, targetLinkUri, deepLinkUrl, key } = addonTool(file);
  const webhook = file.open_lms_addon.webhook?.url;
  const addresses = [loginUrl, ...redirectUris, targetLinkUri, deepLinkUrl, key.url, webhook];
  const named = addresses.flatMap((address) => (address ? new URL(address).hostname : []));
  return [...new Set([addonAbout(file).domain, ...named])];
}

/**
 * What the file says, when it is an add-on and each of its addresses is on the list of the server.
 * The list is about hosts and not about names, so another file cannot pass for a listed one.
 */
export function readAddonFile(text: string, listed: readonly string[]): ReadFile {
  const json = jsonOf(text);
  if (json === undefined || hasTooManyValues(json)) {
    return wrong();
  }
  const half = halfCharacterAt(json);
  if (half) {
    return wrong([half.join('.')]);
  }
  const read = AddonFile.safeParse(json);
  if (!read.success) {
    return wrong(read.error.issues.map(({ path }) => path.join('.')));
  }
  const hosts = hostsOf(read.data);
  const missing = hosts.filter((host) => !isListed(host, listed));
  return missing.length > 0
    ? { kind: 'not_listed', hosts: missing }
    : { kind: 'file', file: read.data, hosts };
}
