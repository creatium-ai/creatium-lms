import { type Fetch } from '../lti/tool-fetch.js';
import { isWebsite } from './address.js';

/** What one reading of a website may cost, however large or slow the website is. */
export const LIMITS = {
  /** For everything together. */
  totalMs: 15_000,
  redirects: 4,
  pageBytes: 2 * 1024 * 1024,
  sheets: 8,
  sheetBytes: 1024 * 1024,
} as const;

export interface TextFile {
  /** Where it was in the end: other addresses in it are relative to this one. */
  url: URL;
  text: string;
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
/** Some websites answer nothing to a reader without a name. */
const HEADERS = {
  accept: 'text/html,text/css,*/*;q=0.5',
  'user-agent': 'Mozilla/5.0 (compatible; LMS brand reader)',
};

/** The start of a body: past `most` bytes the connection is closed. */
async function startOf(body: ReadableStream<Uint8Array>, most: number): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body) {
    chunks.push(chunk);
    size += chunk.length;
    if (size >= most) {
      break;
    }
  }
  return Buffer.concat(chunks).subarray(0, most).toString('utf8');
}

/** The text of an answer of this type. Some servers send a packed file though none was asked for. */
function bodyOf({ status, headers, body }: Response, type: string) {
  const isType = (headers.get('content-type') ?? '').toLowerCase().startsWith(type);
  const packed = headers.get('content-encoding') ?? 'identity';
  if (status !== 200 || !body || !isType || !['identity', 'gzip'].includes(packed)) {
    return undefined;
  }
  return packed === 'gzip' ? body.pipeThrough(new DecompressionStream('gzip')) : body;
}

/** Every step of a redirect is asked for anew, so each address is checked like the first. */
async function answerAt(fetch: Fetch, from: URL, signal: AbortSignal) {
  let url: URL | null = from;
  for (let step = 0; url && isWebsite(url) && step <= LIMITS.redirects; step += 1) {
    const answer: Response = await fetch(url, { headers: HEADERS, signal });
    if (!REDIRECTS.has(answer.status)) {
      return { url, answer };
    }
    await answer.body?.cancel();
    url = URL.parse(answer.headers.get('location') ?? '', url);
  }
  return undefined;
}

export type ReadText = (
  url: URL,
  type: 'text/html' | 'text/css',
  most: number,
) => Promise<TextFile | undefined>;

/**
 * Reads text files of a website, all within one deadline. Why a file could not be read is not
 * told: that would let the admin of one company look around from this server.
 */
export function websiteReader(fetch: Fetch, totalMs: number = LIMITS.totalMs): ReadText {
  const signal = AbortSignal.timeout(totalMs);
  return async (from, type, most) => {
    try {
      const found = await answerAt(fetch, from, signal);
      if (!found) {
        return undefined;
      }
      const { url, answer } = found;
      const body = bodyOf(answer, type);
      if (!body) {
        await answer.body?.cancel();
        return undefined;
      }
      // The most is counted after unpacking: a small file can hold a very large one.
      return { url, text: await startOf(body, most) };
    } catch {
      return undefined;
    }
  };
}
