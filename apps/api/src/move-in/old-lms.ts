import { type IncomingMessage } from 'node:http';
import {
  ConnectMoveResponse,
  ErrorBody,
  MoveFiles,
  MoveRows,
  MoveSize,
  type ErrorCode,
  type MoveFileQuery,
  type MoveFilesBody,
} from '@open-lms/contracts';
import { type z } from 'zod';
import { AddressNotAllowed, type AddressRules } from '../lti/tool-address.js';
import { send } from './send.js';

/** What an answer may be at most. Ours are far smaller, so anything beyond is not one of ours. */
export interface AnswerLimits {
  /** A page of rows holds pictures as text. */
  jsonBytes: number;
  /** Lists, objects and what is in them: a page has at most 500 rows. */
  jsonValues: number;
  silentMs: number;
  /** For a whole answer, but not for a file: a large one may take hours. */
  answerMs: number;
}

const LIMITS: AnswerLimits = {
  jsonBytes: 64 * 1024 * 1024,
  jsonValues: 200_000,
  silentMs: 60_000,
  answerMs: 10 * 60_000,
};
/** For the few words of a refusal. */
const REFUSAL_BYTES = 64 * 1024;

/**
 * Why the old LMS could not be asked. `gone`: it knows no such code or key, or the move has
 * ended. `later`: it may well work in a while, so the copy waits and goes on. `not_an_lms`: what
 * answered is no LMS that a company can move away from. `file_missing`: it lost a file itself.
 */
export type Trouble =
  'gone' | 'later' | 'not_an_lms' | 'not_allowed' | 'not_paused' | 'file_missing';

/** Its message never holds anything the other side said: that ends up in our log. */
export class OldLmsTrouble extends Error {
  constructor(
    readonly trouble: Trouble,
    options?: ErrorOptions,
  ) {
    super(`the old LMS could not be asked: ${trouble}`, options);
    this.name = 'OldLmsTrouble';
  }
}

/** Where an LMS is, from what somebody typed or pasted. Only its origin counts. */
export function originOf(typed: string, { allowThisMachine }: AddressRules): string {
  const url = URL.parse(typed.trim());
  const safe = url?.protocol === 'https:' || (allowThisMachine && url?.protocol === 'http:');
  if (!url || !safe || url.username || url.password) {
    throw new OldLmsTrouble('not_allowed');
  }
  return url.origin;
}

const SAID: Partial<Record<ErrorCode, Trouble>> = {
  not_found: 'gone',
  company_closed: 'gone',
  conflict: 'not_paused',
  too_many_requests: 'later',
  storage_unavailable: 'later',
  file_missing: 'file_missing',
};

async function textOf(answer: IncomingMessage, most: number): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of answer as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > most) {
      throw new OldLmsTrouble('not_an_lms');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Counted before the text is read: a short text can become very many values. */
function hasMoreValues(text: string, most: number): boolean {
  let count = 0;
  let quoted = false;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at];
    if (char === '"') {
      quoted = !quoted;
    } else if (quoted) {
      at += char === '\\' ? 1 : 0;
    } else if (char === '{' || char === '[' || char === ',') {
      count += 1;
    }
  }
  return count > most;
}

function read<T>(schema: z.ZodType<T>, text: string, mostValues = LIMITS.jsonValues): T {
  if (hasMoreValues(text, mostValues)) {
    throw new OldLmsTrouble('not_an_lms');
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new OldLmsTrouble('not_an_lms');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new OldLmsTrouble('not_an_lms');
  }
  return parsed.data;
}

/** A server that is just starting, or a proxy in front of it, answers 5xx without our words. */
async function troubleOf(answer: IncomingMessage): Promise<OldLmsTrouble> {
  const status = answer.statusCode ?? 0;
  if (status >= 500 || status === 429) {
    answer.destroy();
    return new OldLmsTrouble('later');
  }
  const { error } = read(ErrorBody, await textOf(answer, REFUSAL_BYTES));
  return new OldLmsTrouble(SAID[error.code] ?? 'not_an_lms');
}

/** A connection that fails or breaks off is worth another try. */
async function asking<T>(ask: () => Promise<T>): Promise<T> {
  try {
    return await ask();
  } catch (cause) {
    if (cause instanceof OldLmsTrouble) {
      throw cause;
    }
    throw new OldLmsTrouble(cause instanceof AddressNotAllowed ? 'not_allowed' : 'later', {
      cause,
    });
  }
}

export interface OldFile {
  body: IncomingMessage;
  /** How many bytes are still to come, if the old LMS or a proxy in front of it says so. */
  length?: number;
}

export interface OldLms {
  connect(code: string): Promise<ConnectMoveResponse>;
  /** `mark`: see `placeOfMark`. */
  size(key: string, mark?: string): Promise<MoveSize>;
  pause(key: string): Promise<void>;
  rows(key: string, table: string, after: string[] | null): Promise<MoveRows>;
  files(key: string, after: MoveFilesBody['after']): Promise<MoveFiles>;
  /** The file, or what is left of it after so many bytes. */
  file(key: string, file: MoveFileQuery, from?: number): Promise<OldFile>;
  finish(key: string): Promise<void>;
  cancel(key: string): Promise<void>;
}

interface Asking {
  origin: string;
  rules: AddressRules;
  signal?: AbortSignal;
  limits: AnswerLimits;
}

/** Hands back only an answer that says yes. */
const poster =
  ({ origin, rules, signal, limits: { answerMs, silentMs } }: Asking) =>
  async (path: string, body: object, headers?: Record<string, string>) => {
    const timed = path === 'file' ? [] : [AbortSignal.timeout(answerMs)];
    const until = AbortSignal.any([...(signal ? [signal] : []), ...timed]);
    const url = new URL(`/move/${path}`, origin);
    const answer = await send(url, body, { rules, signal: until, silentMs, headers });
    if (answer.statusCode === 200 || answer.statusCode === 204 || answer.statusCode === 206) {
      return answer;
    }
    throw await troubleOf(answer);
  };

/** A web page that says 200 to everything has not paused or finished anything. */
function requireDone(answer: IncomingMessage): void {
  if (answer.statusCode !== 204) {
    answer.destroy();
    throw new OldLmsTrouble('not_an_lms');
  }
  answer.resume();
}

/** The LMS a company moves away from, at an origin that `originOf` gave. */
export function oldLms(
  origin: string,
  rules: AddressRules,
  signal?: AbortSignal,
  changes: Partial<AnswerLimits> = {},
): OldLms {
  const limits = { ...LIMITS, ...changes };
  const { jsonBytes, jsonValues } = limits;
  const post = poster({ origin, rules, signal, limits });
  const json = <T>(schema: z.ZodType<T>, path: string, body: object): Promise<T> =>
    asking(async () => read(schema, await textOf(await post(path, body), jsonBytes), jsonValues));
  const done = (path: string, key: string): Promise<void> =>
    asking(async () => {
      requireDone(await post(path, { key }));
    });
  return {
    connect: (code) => json(ConnectMoveResponse, 'connect', { code }),
    size: (key, mark) => json(MoveSize, 'size', { key, mark }),
    pause: (key) => done('pause', key),
    rows: (key, table, after) => json(MoveRows, 'rows', { key, table, after }),
    files: (key, after) => json(MoveFiles, 'files', { key, after }),
    file: (key, file, from = 0) =>
      asking(async () => {
        const range = from > 0 ? { range: `bytes=${from}-` } : undefined;
        const body = await post('file', { key, file }, range);
        // The whole file again, when only the rest was asked for, would be put in the wrong place.
        if (body.statusCode !== (from > 0 ? 206 : 200)) {
          body.destroy();
          throw new OldLmsTrouble('not_an_lms');
        }
        const length = body.headers['content-length'];
        return { body, ...(length !== undefined && { length: Number(length) }) };
      }),
    finish: (key) => done('finish', key),
    cancel: (key) => done('cancel', key),
  };
}
