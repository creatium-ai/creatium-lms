import {
  addonAbout,
  addonAddresses,
  AddonFile,
  partsWithoutHttps,
  type AddonRead,
} from '@open-lms/contracts';
import { type z } from 'zod';
import { halfCharacterAt, hasTooManyValues } from '../http/json-values.js';
import { hostsIn, isListed } from './hosts.js';
import { addonIcon } from './icon.js';

export type WrongFile = Extract<AddonRead, { kind: 'wrong' | 'not_https' | 'not_listed' }>;
export type ReadFile =
  { kind: 'file'; file: AddonFile; hosts: string[]; icon?: string } | WrongFile;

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

const HOOK = ['open_lms_addon', 'webhook', 'url'];
const valueAt = (json: unknown, path: readonly PropertyKey[]): unknown =>
  path.reduce<unknown>(
    (value, key) => (value as Record<PropertyKey, unknown> | null | undefined)?.[key],
    json,
  );

/** Why it is not an add-on. A webhook never goes in the clear, so its format says no to http. */
function whyWrong(json: unknown, { issues }: z.ZodError): WrongFile {
  const parts = issues.map(({ path }) => path.join('.'));
  const hook = valueAt(json, HOOK);
  const isPlainHook = typeof hook === 'string' && /^\s*http:/i.test(hook);
  return isPlainHook && parts.every((part) => part === HOOK.join('.'))
    ? { kind: 'not_https', parts: [HOOK.join('.')] }
    : wrong(parts);
}

/** Every host the file names: where people are sent, and where we call or send to. */
function hostsOf(file: AddonFile): string[] {
  const addresses = [...addonAddresses(file), file.open_lms_addon.webhook?.url];
  return [...new Set([addonAbout(file).domain, ...hostsIn(addresses)])];
}

/** Reads its icon last: an add-on that is not allowed costs no work on pictures. */
async function withIcon(file: AddonFile, hosts: string[]): Promise<ReadFile> {
  const given = file.open_lms_addon.icon;
  if (given === undefined) {
    return { kind: 'file', file, hosts };
  }
  const icon = await addonIcon(given);
  return icon ? { kind: 'file', file, hosts, icon } : wrong(['open_lms_addon.icon']);
}

/** What the server takes: add-ons of these hosts, and over http only where a test needs it. */
export interface Takes {
  listed: readonly string[];
  allowHttp: boolean;
}

/** What is wrong with the addresses of a file that can be read. What its maker has to mend is first. */
function wrongAddresses(file: AddonFile, hosts: string[], takes: Takes): WrongFile | undefined {
  const parts = takes.allowHttp ? [] : partsWithoutHttps(file);
  if (parts.length > 0) {
    return { kind: 'not_https', parts };
  }
  const missing = hosts.filter((host) => !isListed(host, takes.listed));
  return missing.length > 0 ? { kind: 'not_listed', hosts: missing } : undefined;
}

/**
 * What the file says, when it is an add-on and each of its addresses is on the list of the server.
 * The list is about hosts and not about names, so another file cannot pass for a listed one.
 */
export async function readAddonFile(text: string, takes: Takes): Promise<ReadFile> {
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
    return whyWrong(json, read.error);
  }
  const hosts = hostsOf(read.data);
  return wrongAddresses(read.data, hosts, takes) ?? withIcon(read.data, hosts);
}
