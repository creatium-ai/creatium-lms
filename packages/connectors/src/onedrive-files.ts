import { z } from 'zod';
import {
  type CloudEntry,
  type CloudFile,
  type CloudFileSource,
  type CloudPage,
  type CloudPlace,
} from './cloud-files.js';
import { askBytes, bytesIn } from './cloud-read.js';
import { finishOnce, signInUrl, type OAuthSettings } from './oauth.js';
import { readJson } from './read-json.js';
import { linkAt, parsed } from './recent.js';
import { titleOf } from './title.js';
import { ConnectorError } from './types.js';

const DRIVE = 'https://graph.microsoft.com/v1.0/me/drive';
const PAGE_SIZE = 100;
/** Never one that starts with a dot, which could name another address. */
const ITEM_ID = /^[\w!-][\w!.-]{0,199}$/;
const NEXT = '$skiptoken';
const MAX_NEXT = 2000;
/** Where Microsoft keeps the bytes of its drives. */
const STORES = ['sharepoint.com', '1drv.com', 'onedrive.live.com', 'microsoftpersonalcontent.com'];

/**
 * Microsoft has no permission for a single picked file that a person can give by themselves. This
 * is its smallest one, and no lasting token is asked for. Only the picked file is ever opened.
 */
const settings: OAuthSettings = {
  authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
  tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
  scopes: ['Files.Read'],
  // Without this, someone with two accounts would never be asked which one.
  extra: { prompt: 'select_account' },
};

const Item = z.object({
  id: z.string(),
  name: z.string().optional(),
  size: z.number().int().nonnegative().optional(),
  file: z.object({ mimeType: z.string().optional() }).optional(),
  folder: z.unknown().optional(),
});
type Item = z.output<typeof Item>;
const Page = z.object({ value: z.array(Item), '@odata.nextLink': z.string().optional() });
const FIELDS = { $select: 'id,name,size,file,folder' };

/** Only what stands for the next page is kept. Its address is always made here. */
function nextIn(link: string | undefined): string | undefined {
  const url = link && URL.canParse(link) ? new URL(link) : undefined;
  return url?.searchParams.get(NEXT) ?? undefined;
}

function addressOf(path: string, query: Record<string, string> = {}): URL {
  const url = new URL(`${DRIVE}/${path}`);
  url.search = new URLSearchParams(query).toString();
  return url;
}

function folderAddress({ folderId, next }: CloudPlace): URL {
  if ((folderId && !ITEM_ID.test(folderId)) || (next && next.length > MAX_NEXT)) {
    throw new ConnectorError('unavailable');
  }
  const path = folderId ? `items/${folderId}/children` : 'root/children';
  const query = { ...FIELDS, $top: String(PAGE_SIZE), $orderby: 'name' };
  return addressOf(path, next ? { ...query, [NEXT]: next } : query);
}

/** A folder, or a file that can be a lesson. Anything else is not worth showing. */
function entryOf(item: Item, types: readonly string[]): CloudEntry[] {
  const { id, name, size = 0, file, folder } = item;
  if (!ITEM_ID.test(id)) {
    return [];
  }
  if (folder) {
    return [{ id, name: titleOf(name), kind: 'folder', byteSize: null }];
  }
  const isOne = types.includes(file?.mimeType ?? '');
  return isOne ? [{ id, name: titleOf(name), kind: 'file', byteSize: size }] : [];
}

async function find(
  key: string,
  fileId: string,
  signal: AbortSignal,
): Promise<CloudFile | undefined> {
  if (!ITEM_ID.test(fileId)) {
    return undefined;
  }
  const url = addressOf(`items/${fileId}`, FIELDS);
  // Someone is waiting for this, so it is asked once.
  const answer = await readJson(url, { key, signal, attempts: 1, mayBeGone: true });
  if (answer === undefined) {
    return undefined;
  }
  const { id, name, size, file } = parsed(Item, answer);
  return file && size !== undefined ? { id, name: titleOf(name), byteSize: size } : undefined;
}

/** Microsoft sends on to the store that has the bytes. The token stays behind. */
async function open(token: string, fileId: string, signal: AbortSignal) {
  if (!ITEM_ID.test(fileId)) {
    throw new ConnectorError('unavailable');
  }
  const url = addressOf(`items/${fileId}/content`);
  const answer = await askBytes(url, { token, signal, redirect: 'manual' });
  const location = answer.headers.get('location');
  if (location === null) {
    return bytesIn(answer);
  }
  await answer.body?.cancel();
  const store = linkAt(STORES, location);
  if (!store) {
    throw new ConnectorError('unavailable');
  }
  return bytesIn(await askBytes(new URL(store), { signal }));
}

/** One file of a person's own OneDrive, which they pick from a list the LMS shows. */
export const oneDriveFiles = (types: readonly string[]): CloudFileSource => ({
  id: 'onedrive_files',
  provider: 'onedrive',
  name: 'OneDrive',
  signInUrl: (ask) => signInUrl(settings, ask),
  finish: (app, answer, signal) => finishOnce(settings, app, answer, signal),
  list: async (key, place, signal): Promise<CloudPage> => {
    const answer = await readJson(folderAddress(place), { key, signal, attempts: 1 });
    const page = parsed(Page, answer);
    const entries = page.value.flatMap((item) => entryOf(item, types));
    return { entries, next: nextIn(page['@odata.nextLink']) };
  },
  find,
  open,
});
