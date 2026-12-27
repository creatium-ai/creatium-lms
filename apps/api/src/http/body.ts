import express, { type Request, type RequestHandler, type Response } from 'express';
import { NO_HALF_CHARACTER } from '@open-lms/contracts';
import { ApiError } from '../errors.js';
import { halfCharacterAt, hasTooManyValues } from './json-values.js';

const JSON_TYPES = ['application/json'];
const SCIM_TYPES = [...JSON_TYPES, 'application/scim+json'];
const parseJson = express.json({ limit: '1mb', type: JSON_TYPES });
interface Format {
  parse: RequestHandler;
  types: string[];
  /** Half a character in it is refused, before its shape is looked at. */
  refusesHalf?: true;
}
type FormatName = 'json' | 'small' | 'scim' | 'content';
const FORMATS: Record<FormatName, Format> = {
  json: { parse: parseJson, types: JSON_TYPES, refusesHalf: true },
  small: {
    parse: express.json({ limit: '16kb', type: JSON_TYPES }),
    types: JSON_TYPES,
    refusesHalf: true,
  },
  /** Refuses half a character itself, in the form SCIM has for an error. */
  scim: { parse: express.json({ limit: '1mb', type: SCIM_TYPES }), types: SCIM_TYPES },
  /**
   * What the content of a course saves for a learner, who cannot mend it. It is kept as it was
   * sent, in columns that take half a character.
   */
  content: { parse: parseJson, types: JSON_TYPES },
};
const parseBytes = express.raw({ limit: '1mb', type: () => true });

// The parser's own messages can quote the body, so each failure gets a fixed reason instead.
function bodyFault(err: unknown): ApiError {
  const { type } = (err ?? {}) as { type?: unknown };
  if (type === 'entity.parse.failed') {
    return new ApiError('bad_json', 'The request body is not valid JSON');
  }
  if (type === 'entity.too.large') {
    return new ApiError('payload_too_large', 'The request body is too large');
  }
  const cause = new Error(
    `the body could not be read: ${typeof type === 'string' ? type : 'unknown'}`,
  );
  return new ApiError('validation_failed', 'The request could not be read', undefined, { cause });
}

// The server itself waits an hour, for uploads. No body read here is large enough to need that.
const BODY_WITHIN = 5 * 60 * 1000;

async function parseWith(
  parse: RequestHandler,
  req: Request,
  res: Response,
  within: number,
): Promise<void> {
  const tooSlow = setTimeout(() => req.destroy(), within);
  await new Promise<void>((resolve, reject) => {
    parse(req, res, (err?: unknown) => {
      if (err === undefined) {
        resolve();
      } else {
        reject(bodyFault(err));
      }
    });
  }).finally(() => clearTimeout(tooSlow));
}

/** A small body as it was sent, whatever it holds. Read after the access check, like the rest. */
export async function readBytes(req: Request, res: Response): Promise<Buffer> {
  await parseWith(parseBytes, req, res, BODY_WITHIN);
  return Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
}

function refuseHalfCharacter(body: unknown): void {
  const at = halfCharacterAt(body);
  if (at) {
    throw new ApiError('validation_failed', 'Some of the input is not valid', [
      { path: ['body', ...at].join('.'), message: NO_HALF_CHARACTER },
    ]);
  }
}

// Run per route, after the access check: nobody without access makes the server read a body.
export async function readBody(
  req: Request,
  res: Response,
  format: FormatName = 'json',
  within = BODY_WITHIN,
): Promise<unknown> {
  const { parse, types, refusesHalf } = FORMATS[format];
  await parseWith(parse, req, res, within);
  const sent = req.get('transfer-encoding') !== undefined || Number(req.get('content-length')) > 0;
  if (sent && req.is(types) === false) {
    throw new ApiError('validation_failed', 'Send the request body as JSON', [
      { path: 'body', message: 'Expected Content-Type: application/json' },
    ]);
  }
  if (hasTooManyValues(req.body)) {
    throw new ApiError('payload_too_large', 'The request body has too many values');
  }
  if (refusesHalf) {
    refuseHalfCharacter(req.body);
  }
  return (req.body as unknown) ?? {};
}

export function checkMediaType(req: Request, expected: string | undefined): void {
  if (expected !== undefined && !req.is(expected)) {
    throw new ApiError('validation_failed', 'The request body is not of the right kind', [
      { path: 'body', message: `Expected Content-Type: ${expected}` },
    ]);
  }
}
