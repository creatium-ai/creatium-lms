import { type Fetch } from '../lti/tool-fetch.js';
import { isWebsite } from './address.js';

/** What one reading of a website may cost, however large or slow the website is. */
export const LIMITS = {
  /** For everything together. */
  totalMs: 15_000,
  redirects: 4,
  pageBytes: 1024 * 1024,
  sheetBytes: 1024 * 1024,
} as const;

export interface WebsiteFile {
  /** Where it was in the end: other addresses in it are relative to this one. */
  url: URL;
  /** One of the types that were asked for. */
  type: string;
  bytes: Buffer;
  /** False: it was longer than what may be read, so this is only its start. */
  isWhole: boolean;
}

/** A page or a style sheet. */
export interface TextFile {
  url: URL;
  text: string;
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
/** Some websites answer nothing to a reader without a name. */
const NAME = 'Mozilla/5.0 (compatible; LMS brand reader)';

/** The start of a body: past `most` bytes the connection is closed. */
async function startOf(body: ReadableStream<Uint8Array>, most: number) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body) {
    chunks.push(chunk);
    size += chunk.length;
    if (size > most) {
      break;
    }
  }
  return { bytes: Buffer.concat(chunks).subarray(0, most), isWhole: size <= most };
}

/** The body of an answer of one of these types. Some servers send a packed file though none was asked for. */
function bodyOf({ status, headers, body }: Response, types: readonly string[]) {
  const said = headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const type = types.find((one) => one === said);
  const packed = headers.get('content-encoding') ?? 'identity';
  if (status !== 200 || !body || !type || !['identity', 'gzip'].includes(packed)) {
    return undefined;
  }
  const isPacked = packed === 'gzip';
  return { type, body: isPacked ? body.pipeThrough(new DecompressionStream('gzip')) : body };
}

/** Every step of a redirect is asked for anew, so each address is checked like the first. */
async function answerAt(fetch: Fetch, from: URL, accept: string, signal: AbortSignal) {
  const headers = { accept, 'user-agent': NAME };
  let url: URL | null = from;
  for (let step = 0; url && isWebsite(url) && step <= LIMITS.redirects; step += 1) {
    signal.throwIfAborted();
    const answer: Response = await fetch(url, { headers, signal });
    if (!REDIRECTS.has(answer.status)) {
      return { url, answer };
    }
    await answer.body?.cancel();
    url = URL.parse(answer.headers.get('location') ?? '', url);
  }
  return undefined;
}

export type ReadFile = (
  url: URL,
  types: readonly string[],
  most: number,
) => Promise<WebsiteFile | undefined>;

/** Ends when the time for one reading is over, or when nobody waits for it. */
export const deadline = (gone?: AbortSignal): AbortSignal =>
  AbortSignal.any([AbortSignal.timeout(LIMITS.totalMs), ...(gone ? [gone] : [])]);

/**
 * Reads files of a website, until `signal` ends. Why a file could not be read is not
 * told: that would let the admin of one company look around from this server.
 */
export function websiteReader(fetch: Fetch, signal: AbortSignal): ReadFile {
  return async (from, types, most) => {
    try {
      const found = await answerAt(fetch, from, types.join(','), signal);
      if (!found) {
        return undefined;
      }
      const { url, answer } = found;
      const file = bodyOf(answer, types);
      if (!file) {
        await answer.body?.cancel();
        return undefined;
      }
      // The most is counted after unpacking: a small file can hold a very large one.
      return { url, type: file.type, ...(await startOf(file.body, most)) };
    } catch {
      return undefined;
    }
  };
}

export async function readText(
  read: ReadFile,
  from: URL,
  type: 'text/html' | 'text/css',
): Promise<TextFile | undefined> {
  const most = type === 'text/html' ? LIMITS.pageBytes : LIMITS.sheetBytes;
  const file = await read(from, [type], most);
  return file && { url: file.url, text: file.bytes.toString('utf8') };
}
