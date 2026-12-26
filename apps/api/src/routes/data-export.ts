import { pipeline } from 'node:stream/promises';
import { type Response } from 'express';
import { z } from 'zod';
import { PersonParams } from '@open-lms/contracts';
import {
  exportOwnData,
  exportPersonData,
  type Database,
  type PersonDataOutcome,
  type TakeRows,
} from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { attemptCap } from '../invites/attempts.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { personFile } from '../person-data/file.js';
import { atMostAtOnce } from '../scorm/content/at-once.js';

const ZIP_TYPE = 'application/zip';
/** Each is a long read, so one admin cannot take the files of everybody one after the other. */
const FILES = { most: 10, windowMs: 15 * 60_000 };
/** Each holds a database connection while it reads. */
const AT_ONCE = 2;

const File = z.object({ pieces: z.array(z.instanceof(Buffer)), at: z.date() });
type File = z.infer<typeof File>;

/** Lets go of each piece once it is handed over. */
function* handedOver(pieces: Buffer[]): Generator<Buffer> {
  pieces.reverse();
  for (let piece = pieces.pop(); piece; piece = pieces.pop()) {
    yield piece;
  }
}

/**
 * Sent piece by piece, as joining them would hold the file in memory twice. The name says the day,
 * and not whose data it is: it stays in lists of downloads.
 */
async function sendFile({ pieces, at }: File, res: Response): Promise<void> {
  const day = at.toISOString().slice(0, 10);
  const length = pieces.reduce((sum, piece) => sum + piece.length, 0);
  res.attachment(`personal-data-${day}.zip`).type(ZIP_TYPE).set('Content-Length', String(length));
  // It fails only when the caller left. There is nobody to answer then.
  await pipeline(handedOver(pieces), res).catch(() => res.destroy());
}

/** Makes a file for whoever asks, a few in a while, and none when it is refused. */
function filesFor(most?: number) {
  const tries = attemptCap(FILES);
  const atOnce = atMostAtOnce(AT_ONCE);
  // So one company cannot take both places from the others.
  const onePerCompany = atMostAtOnce(1);
  return (
    { organisationId, id }: Principal,
    gone: AbortSignal,
    read: (take: TakeRows) => Promise<PersonDataOutcome>,
  ): Promise<File> => {
    const key = `${organisationId}:${id}`;
    const make = async () => {
      // Count only requests that got a place.
      if (!tries.take(key)) {
        const wait = { retryAfterMs: tries.waitMs(key) };
        throw new ApiError(
          'too_many_requests',
          'Too many files. Try again later.',
          undefined,
          wait,
        );
      }
      const at = new Date();
      const file = personFile(at, most);
      const outcome = await read(async (given, rows) => {
        // Then it is not read to its end, and as nobody got it, not in the log either.
        if (gone.aborted) {
          throw new ApiError('conflict', 'Nobody waits for this file any more');
        }
        await file.take(given, rows);
      });
      if (!outcome.ok) {
        throw refusalOf(outcome.refused);
      }
      return { pieces: await file.finish(), at };
    };
    return onePerCompany(organisationId, () => atOnce('all', make));
  };
}

const zip = {
  method: 'get',
  noHead: true,
  response: File,
  sends: [ZIP_TYPE],
  statuses: [200],
  cacheControl: 'no-store',
  send: (file: File, _req: unknown, res: Response) => sendFile(file, res),
} as const;

/**
 * Everything the LMS keeps about one person, as a file. Every file that is made is in the log.
 * `most`: the packed bytes a file can have.
 */
export function registerDataExportRoutes(api: Api, db: () => Database, most?: number): void {
  const policy = peoplePolicy('people.manage');
  const fileFor = filesFor(most);

  api.route({
    ...zip,
    path: '/people/:id/data-export',
    access: 'people.manage',
    params: PersonParams,
    errors: ['not_found', 'payload_too_large', 'too_many_requests'],
    handler: ({ principal, requestId, params, gone }) => {
      const ask = { actor: actorOf(principal, requestId), policy, personId: params.id };
      return fileFor(principal, gone, (take) => exportPersonData(db(), ask, take));
    },
  });

  /** The caller's own. Whose data it is comes from the token, never from the input. */
  api.route({
    ...zip,
    path: '/me/data-export',
    access: 'signed-in',
    errors: ['payload_too_large', 'too_many_requests'],
    handler: ({ principal, requestId, gone }) =>
      fileFor(principal, gone, (take) => exportOwnData(db(), actorOf(principal, requestId), take)),
  });
}
