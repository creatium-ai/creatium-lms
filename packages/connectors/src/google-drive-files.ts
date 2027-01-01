import { z } from 'zod';
import { type CloudFile, type CloudFileSource } from './cloud-files.js';
import { askBytes, bytesIn } from './cloud-read.js';
import { finishOnce, signInUrl, type OAuthSettings } from './oauth.js';
import { readJson } from './read-json.js';
import { parsed } from './recent.js';
import { titleOf } from './title.js';
import { ConnectorError } from './types.js';

const FILES = 'https://www.googleapis.com/drive/v3/files';
const FILE_ID = /^[\w-]{1,200}$/;

const File = z.object({
  id: z.string().regex(FILE_ID),
  name: z.string(),
  /** A document made in Google's own editors has none: it is no file that can be copied. */
  size: z
    .string()
    .regex(/^\d{1,15}$/)
    .optional(),
  trashed: z.boolean().optional(),
});

/**
 * Google shows its own picker right after the sign-in and adds the picked file to the return
 * address. `drive.file` opens what the person picks for this app and nothing else they have. It has
 * to be the only permission asked for, or Google shows no picker.
 */
const settingsFor = (types: readonly string[]): OAuthSettings => ({
  authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  scopes: ['https://www.googleapis.com/auth/drive.file'],
  extra: { prompt: 'consent', trigger_onepick: 'true', mimetypes: types.join(',') },
});

function addressOf(fileId: string, query: Record<string, string>): URL | undefined {
  if (!FILE_ID.test(fileId)) {
    return undefined;
  }
  const url = new URL(`${FILES}/${fileId}`);
  url.search = new URLSearchParams({ ...query, supportsAllDrives: 'true' }).toString();
  return url;
}

async function find(
  key: string,
  fileId: string,
  signal: AbortSignal,
): Promise<CloudFile | undefined> {
  const url = addressOf(fileId, { fields: 'id,name,size,trashed' });
  if (!url) {
    return undefined;
  }
  const answer = await readJson(url, { key, signal, attempts: 1, mayBeGone: true });
  if (answer === undefined) {
    return undefined;
  }
  const { id, name, size, trashed } = parsed(File, answer);
  return size === undefined || trashed
    ? undefined
    : { id, name: titleOf(name), byteSize: Number(size) };
}

async function open(token: string, fileId: string, signal: AbortSignal) {
  const url = addressOf(fileId, { alt: 'media' });
  if (!url) {
    throw new ConnectorError('unavailable');
  }
  return bytesIn(await askBytes(url, { token, signal }));
}

/** One file of a person's Google Drive, which they pick at Google. */
export function googleDriveFiles(types: readonly string[]): CloudFileSource {
  const settings = settingsFor(types);
  return {
    id: 'google_drive_files',
    provider: 'google_drive',
    name: 'Google Drive',
    signInUrl: (ask) => signInUrl(settings, ask),
    finish: (app, answer, signal) => finishOnce(settings, app, answer, signal),
    find,
    open,
  };
}
