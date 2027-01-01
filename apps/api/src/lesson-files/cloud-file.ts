import { ConnectorError, type CloudFile, type CloudFileSource } from '@open-lms/connectors';
import { MAX_FILE_NAME } from '@open-lms/contracts';
import { type RawBody } from '../http/raw-body.js';
import { type CloudAccess } from '../modules/connectors/cloud-sign-in.js';
import { cloudBody } from './cloud-body.js';

/** The web server waits five minutes for an answer, so this ends before that. */
const COPY_MS = 4 * 60_000;

/** As an uploaded file may be called: a name there can hold a slash, which has no use here. */
const nameHere = (name: string): string =>
  name.replace(/[/\\]/g, '-').slice(0, MAX_FILE_NAME).trim();

export interface ArrivingFile {
  name: string;
  /** Null for a document that is made a PDF now: how long it is, only its end says. */
  byteSize: number | null;
  /** Nothing of it is read until this is called. */
  open: () => Promise<RawBody>;
}

const openerOf = (source: CloudFileSource, { byteSize }: CloudFile) =>
  (byteSize === null && source.openAsPdf) || source.open;

/**
 * Hands over one file from where a person picked it, and ends its way here once `take` is done.
 * Undefined when it is not there, or when its owner lets nobody copy it.
 */
export async function withCloudFile<T>(
  { source, token }: CloudAccess,
  fileId: string,
  gone: AbortSignal,
  take: (file: ArrivingFile) => Promise<T>,
): Promise<T | undefined> {
  const done = new AbortController();
  const signal = AbortSignal.any([gone, done.signal, AbortSignal.timeout(COPY_MS)]);
  const file = await source.find(token, fileId, signal);
  if (!file) {
    return undefined;
  }
  const { id, name, byteSize } = file;
  const open = async () => cloudBody(await openerOf(source, file)(token, id, signal), byteSize);
  try {
    return await take({ name: nameHere(name), byteSize, open });
  } catch (err) {
    // It was just found, so the person gave their permission: it is this file that is closed.
    if (err instanceof ConnectorError && err.reason === 'missing_access') {
      return undefined;
    }
    throw err;
  } finally {
    // Refused before it was read, it would otherwise go on arriving.
    done.abort();
  }
}
