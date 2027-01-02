import { pipeline } from 'node:stream/promises';
import { COURSE_FILE_TYPE } from '@open-lms/contracts';
import {
  type AuditActor,
  type Database,
  findCourseBackup,
  recordBackupDownload,
  type StoredCourseBackup,
} from '@open-lms/db';
import { type Response } from 'express';
import { fileNameOf } from '../course-file/names.js';
import { ApiError } from '../errors.js';
import { type RawBody } from '../http/raw-body.js';
import { contentOff } from '../scorm/off.js';
import { type MediaStore } from '../storage/media-store.js';
import { type StoredObject } from '../storage/object-store.js';
import { limitStreams } from '../storage/stream-limits.js';
import { fromStorage, storageUnavailable } from '../videos/storage-errors.js';

/** Someone who takes nothing for this long is cut off, and can ask again. */
const IDLE_MS = 60_000;
const sendFiles = limitStreams(2);

export const noSuchFile = (): ApiError =>
  new ApiError('not_found', 'This file is not here any more. A newer one may have replaced it.');

export interface FileAsked {
  db: Database;
  media?: MediaStore;
  actor: AuditActor;
  id: string;
}

/** The record of a file, and its bytes once they are asked for. */
async function found({ db, media, actor, id }: FileAsked) {
  const backup = await findCourseBackup(db, actor.organisationId, id);
  if (!backup) {
    throw noSuchFile();
  }
  if (!media) {
    throw contentOff('Uploaded');
  }
  const open = async (signal?: AbortSignal): Promise<StoredObject> => {
    const object = await fromStorage(() => media.get(backup.storageKey, undefined, signal));
    if (!object) {
      // A newer one can have replaced it since it was looked up.
      throw (await findCourseBackup(db, actor.organisationId, id))
        ? storageUnavailable()
        : noSuchFile();
    }
    return object;
  };
  return { backup, open };
}

const dayOf = ({ createdAt }: StoredCourseBackup): string => createdAt.toISOString().slice(0, 10);

/** Sends one automatic file, named by its course and its day, and records who took it. */
export async function sendBackup(asked: FileAsked, userId: string, res: Response): Promise<void> {
  await sendFiles(userId, res, async (gone) => {
    const { backup, open } = await found(asked);
    const { body, length } = await open(gone);
    try {
      await recordBackupDownload(asked.db, asked.actor, backup);
      res.attachment(fileNameOf(`${backup.title} ${dayOf(backup)}`)).type(COURSE_FILE_TYPE);
      res.setHeader('content-length', length);
      res.setTimeout(IDLE_MS, () => res.destroy());
      await pipeline(body, res);
    } catch (err) {
      body.destroy();
      if (!gone.aborted) {
        throw err;
      }
    }
  });
}

/** Lets the import read the file from storage as it reads one that somebody sends. */
export async function withBackup<T>(
  asked: FileAsked,
  use: (raw: RawBody) => Promise<T>,
): Promise<T> {
  const { open } = await found(asked);
  const { body, length } = await open();
  try {
    return await use({
      length,
      open: (via) => {
        if (!via) {
          return body;
        }
        body.once('error', (err) => via.destroy(err));
        return body.pipe(via);
      },
    });
  } finally {
    body.destroy();
  }
}
