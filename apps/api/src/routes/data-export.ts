import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';
import { type Response } from 'express';
import { z } from 'zod';
import { PersonParams } from '@open-lms/contracts';
import {
  exportOwnData,
  exportPersonData,
  type Database,
  type PersonDataFile,
  type PersonDataOutcome,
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
/** Whoever reads slower than this lets go of the place, as others wait for it. */
const SENT_WITHIN_MS = 10 * 60_000;

const File = z.object({ pieces: z.array(z.instanceof(Buffer)), at: z.date() });
type File = z.infer<typeof File>;

/**
 * Sent piece by piece, as joining them would hold the file in memory twice. The name says the day,
 * and not whose data it is: it stays in lists of downloads.
 */
async function sendFile({ pieces, at }: File, res: Response): Promise<void> {
  const day = at.toISOString().slice(0, 10);
  const length = pieces.reduce((sum, piece) => sum + piece.length, 0);
  res.attachment(`personal-data-${day}.zip`).type(ZIP_TYPE).set('Content-Length', String(length));
  const signal = AbortSignal.timeout(SENT_WITHIN_MS);
  // It fails only when the caller left or was too slow. Nothing else can be answered then.
  await pipeline(pieces, res, { signal }).catch(() => res.destroy());
}

/**
 * Gives the file as soon as it is made, and keeps the place until it is sent or the caller left:
 * until then it is in memory. `gone` fires in both cases.
 */
function placeUntilSent(
  hold: (work: () => Promise<void>) => Promise<void>,
  gone: AbortSignal,
  make: () => Promise<File>,
): Promise<File> {
  return new Promise((resolve, reject) => {
    const work = async () => {
      resolve(await make());
      if (!gone.aborted) {
        await once(gone, 'abort');
      }
    };
    hold(work).catch(reject);
  });
}

const tooManyFiles = (retryAfterMs: number) =>
  new ApiError('too_many_requests', 'Too many files. Try again later.', undefined, {
    retryAfterMs,
  });

/** Makes a file for whoever asks, a few in a while, and none when it is refused. */
function filesFor(most?: number) {
  const tries = attemptCap(FILES);
  const atOnce = atMostAtOnce(AT_ONCE);
  // So one company cannot take both places from the others.
  const onePerCompany = atMostAtOnce(1);
  return (
    { organisationId, id }: Principal,
    gone: AbortSignal,
    read: (file: PersonDataFile<Buffer[]>) => Promise<PersonDataOutcome<Buffer[]>>,
  ): Promise<File> => {
    const key = `${organisationId}:${id}`;
    const make = async () => {
      // Count only requests that got a place.
      if (!tries.take(key)) {
        throw tooManyFiles(tries.waitMs(key));
      }
      const at = new Date();
      const file = personFile(at, most);
      const outcome = await read({
        take: async (given, rows) => {
          // Then it is not read to its end, and as nobody got it, not in the log either.
          if (gone.aborted) {
            throw new ApiError('conflict', 'Nobody waits for this file any more');
          }
          await file.take(given, rows);
        },
        finish: file.finish,
      });
      if (!outcome.ok) {
        throw refusalOf(outcome.refused);
      }
      return { pieces: outcome.file, at };
    };
    const hold = (work: () => Promise<void>) =>
      onePerCompany(organisationId, () => atOnce('all', work));
    return placeUntilSent(hold, gone, make);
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
 * `most`: the bytes a file can have.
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
      return fileFor(principal, gone, (file) => exportPersonData(db(), ask, file));
    },
  });

  /** The caller's own. Whose data it is comes from the token, never from the input. */
  api.route({
    ...zip,
    path: '/me/data-export',
    access: 'signed-in',
    errors: ['payload_too_large', 'too_many_requests'],
    handler: ({ principal, requestId, gone }) =>
      fileFor(principal, gone, (file) => exportOwnData(db(), actorOf(principal, requestId), file)),
  });
}
