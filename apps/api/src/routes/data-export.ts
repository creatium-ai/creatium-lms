import { once } from 'node:events';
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
import { sendPieces } from '../person-data/send.js';
import { atMostAtOnce } from '../scorm/content/at-once.js';

const ZIP_TYPE = 'application/zip';
/** Each is a long read, so one admin cannot take the files of everybody one after the other. */
const FILES = { most: 10, windowMs: 15 * 60_000 };
/** Each holds a database connection while it reads. */
const AT_ONCE = 2;

const File = z.object({ pieces: z.array(z.instanceof(Buffer)), at: z.date() });
type File = z.infer<typeof File>;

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
} as const;

/** What a test sets lower. */
export interface ExportLimits {
  /** The bytes a file can have. */
  most?: number;
  /** How long a reader may take nothing. */
  quietMs?: number;
}

/** Everything the LMS keeps about one person, as a file. Every file that is made is in the log. */
export function registerDataExportRoutes(
  api: Api,
  db: () => Database,
  { most, quietMs }: ExportLimits = {},
): void {
  const policy = peoplePolicy('people.manage');
  const fileFor = filesFor(most);
  // The name says the day, and not whose data it is: it stays in lists of downloads.
  const send = async ({ pieces, at }: File, _req: unknown, res: Response): Promise<void> => {
    res.attachment(`personal-data-${at.toISOString().slice(0, 10)}.zip`).type(ZIP_TYPE);
    await sendPieces(pieces, res, quietMs);
  };

  api.route({
    ...zip,
    send,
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
    send,
    path: '/me/data-export',
    access: 'signed-in',
    errors: ['payload_too_large', 'too_many_requests'],
    handler: ({ principal, requestId, gone }) =>
      fileFor(principal, gone, (file) => exportOwnData(db(), actorOf(principal, requestId), file)),
  });
}
