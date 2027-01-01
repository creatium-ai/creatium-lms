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
const OWN = 'application/vnd.google-apps.';
/** What is written in Google's own editors. It has no bytes, so Google makes a PDF of it. */
const DOCUMENTS = ['document', 'spreadsheet', 'presentation'].map((kind) => OWN + kind);
const PDF = 'application/pdf';
const MAX_NAME = 250;

const File = z.object({
  id: z.string().regex(FILE_ID),
  name: z.string(),
  mimeType: z.string().optional(),
  /** Also there for what has no bytes, so it does not say that something is a file. */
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
  extra: {
    prompt: 'consent',
    trigger_onepick: 'true',
    mimetypes: [...types, ...DOCUMENTS].join(','),
  },
});

function addressOf(fileId: string, query: Record<string, string>, after = ''): URL | undefined {
  if (!FILE_ID.test(fileId)) {
    return undefined;
  }
  const url = new URL(`${FILES}/${fileId}${after}`);
  url.search = new URLSearchParams(query).toString();
  return url;
}

/** A file of a drive that several people share is found too. */
const SHARED = { supportsAllDrives: 'true' };

/** Undefined for a folder, a form and whatever else is no file and cannot be made one. */
function fileOf({ id, name, mimeType = '', size, trashed }: z.output<typeof File>) {
  if (trashed) {
    return undefined;
  }
  if (DOCUMENTS.includes(mimeType)) {
    return { id, name: `${titleOf(name).slice(0, MAX_NAME)}.pdf`, byteSize: null };
  }
  const hasBytes = size !== undefined && !mimeType.startsWith(OWN);
  return hasBytes ? { id, name: titleOf(name), byteSize: Number(size) } : undefined;
}

async function find(
  key: string,
  fileId: string,
  signal: AbortSignal,
): Promise<CloudFile | undefined> {
  const url = addressOf(fileId, { fields: 'id,name,mimeType,size,trashed', ...SHARED });
  if (!url) {
    return undefined;
  }
  const answer = await readJson(url, { key, signal, attempts: 1, mayBeGone: true });
  return answer === undefined ? undefined : fileOf(parsed(File, answer));
}

async function bytesAt(url: URL | undefined, token: string, signal: AbortSignal) {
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
    open: (token, fileId, signal) =>
      bytesAt(addressOf(fileId, { alt: 'media', ...SHARED }), token, signal),
    openAsPdf: (token, fileId, signal) =>
      bytesAt(addressOf(fileId, { mimeType: PDF }, '/export'), token, signal),
  };
}
