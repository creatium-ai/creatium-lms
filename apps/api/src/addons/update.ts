import { isDeepStrictEqual } from 'node:util';
import {
  addedTo,
  addonAbout,
  addonAsks,
  addonTool,
  shownHosts,
  storedAddress,
  type AddonAccess,
  type AddonChange,
  type AddonUpdate,
} from '@open-lms/contracts';
import { type AddonNow, countStaying, type Database, type LtiToolRow } from '@open-lms/db';
import { inOrder } from '../webhooks/shown.js';
import { type ReadFile } from './file.js';

export type UsableFile = Extract<ReadFile, { kind: 'file' }>;

/**
 * Its webhooks, next to the address in the file. `own` is the one that stays, with its secret.
 * `old` are those at the add-on's hosts that the new address takes the place of.
 */
export function webhooksOf({ file }: UsableFile, { addon, webhooks }: AddonNow) {
  const named = file.open_lms_addon.webhook?.url;
  const url = named && storedAddress(named);
  const own = webhooks.find((webhook) => webhook.url === url);
  const isIts = (webhook: { url: string }) => addon.hosts.includes(new URL(webhook.url).hostname);
  return { url, own, old: own ? [] : webhooks.filter(isIts) };
}

/** What it may know now. An admin may have changed that since it was installed. */
export function accessNow(read: UsableFile, now: AddonNow): AddonAccess {
  const { own, old } = webhooksOf(read, now);
  const { allowedFields: fields, roster } = now.tool;
  const events = (own ? [own] : old).flatMap((webhook) => webhook.events);
  return { fields, roster, events: inOrder(events) };
}

type Opens = Pick<LtiToolRow, 'loginUrl' | 'redirectUris' | 'targetLinkUri'> & {
  deepLinkUrl?: string | null;
};
const opensAt = ({ loginUrl, redirectUris, targetLinkUri, deepLinkUrl }: Opens): string[] =>
  shownHosts([loginUrl, ...redirectUris, targetLinkUri, deepLinkUrl]);

const added = (before: readonly string[], now: readonly string[]): string[] =>
  now.filter((host) => !before.includes(host));

/** The hosts that get something from now on and did not before. */
function newHosts(
  read: UsableFile,
  now: AddonNow,
): Pick<AddonUpdate, 'opensAt' | 'keyAt' | 'toldAt'> {
  const next = addonTool(read.file);
  const { url, old } = webhooksOf(read, now);
  const opens = added(opensAt(now.tool), opensAt(next));
  const [keyAt] = added(shownHosts([now.tool.jwksUrl]), shownHosts([next.key.url]));
  const [toldAt] = added(shownHosts(old.map((webhook) => webhook.url)), shownHosts([url]));
  return {
    ...(opens.length > 0 && { opensAt: opens }),
    ...(keyAt && { keyAt }),
    ...(old.length > 0 && toldAt && { toldAt }),
  };
}

function changesOf(read: UsableFile, now: AddonNow): AddonChange[] {
  const { addon, tool } = now;
  const next = addonTool(read.file);
  const about = addonAbout(read.file);
  const { url, old } = webhooksOf(read, now);
  const same = (pairs: readonly [unknown, unknown][]): boolean =>
    pairs.every(([before, after]) => isDeepStrictEqual(before ?? null, after ?? null));
  const isChanged: Record<AddonChange, boolean> = {
    maker: addon.maker !== about.maker,
    addresses: !same([
      [tool.loginUrl, next.loginUrl],
      [tool.redirectUris, next.redirectUris],
      [tool.targetLinkUri, next.targetLinkUri],
      [tool.deepLinkUrl, next.deepLinkUrl],
    ]),
    key: tool.jwksUrl !== next.key.url,
    values: !same([[tool.custom, next.custom]]),
    look: !same([
      [addon.description, about.description],
      [addon.icon, read.icon],
    ]),
    webhook_address: old.length > 0 && url !== undefined,
    webhook_gone: old.length > 0 && url === undefined,
  };
  return (Object.keys(isChanged) as AddonChange[]).filter((change) => isChanged[change]);
}

/** What the file would change. Nothing when it says what the one before said. */
function addonUpdate(read: UsableFile, now: AddonNow): AddonUpdate | undefined {
  const asks = addonAsks(read.file);
  const changes = changesOf(read, now);
  if (changes.length === 0 && isDeepStrictEqual(asks, now.addon.asked)) {
    return undefined;
  }
  return {
    name: now.tool.name,
    has: accessNow(read, now),
    wants: addedTo(now.addon.asked, asks),
    changes,
    ...newHosts(read, now),
    seen: now.seen,
  };
}

/** The same, with how many of its lessons do not move to its new address. */
export async function updateShown(
  db: Database,
  read: UsableFile,
  now: AddonNow,
): Promise<AddonUpdate | undefined> {
  const update = addonUpdate(read, now);
  if (!update || addonTool(read.file).targetLinkUri === now.tool.targetLinkUri) {
    return update;
  }
  const staying = await countStaying(db, now.tool);
  return staying > 0 ? { ...update, staying } : update;
}
