import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { COURSE_FILE_TYPE } from '@open-lms/contracts';
import { type AuditActor, type CourseContents, findCourse, readCourseContents } from '@open-lms/db';
import { type Response } from 'express';
import { type Log } from '../http/request-context.js';
import { noSuchCourse } from '../routes/course-shapes.js';
import { contentOff } from '../scorm/off.js';
import { limitStreams } from '../storage/stream-limits.js';
import { entriesOf, type Source } from './entries.js';
import { fileNameOf } from './names.js';
import { exportLimits } from './size.js';
import { zipOf } from './zip-writer.js';

/** Someone who takes nothing for this long is cut off, and can ask again. */
const IDLE_MS = 60_000;
const sendFiles = limitStreams(2);

export interface Asked {
  actor: AuditActor;
  courseId: string;
  /** The LMS makes it for itself, so no record says that someone took it. */
  unrecorded?: boolean;
}

/** Reads what goes in the file, and refuses it while that can still be said in words. */
export async function takeCourse(
  { db, stores, toolKey }: Omit<Source, 'gone'>,
  { actor, courseId, unrecorded }: Asked,
): Promise<CourseContents> {
  const { take, check } = exportLimits(toolKey);
  const contents = await readCourseContents(db, actor, courseId, {
    take,
    unrecorded,
    check: (found) => {
      check(found);
      const inMedia = found.videos.length + found.lessonFiles.length;
      if ((found.uploads.length > 0 && !stores.packages) || (inMedia > 0 && !stores.videos)) {
        throw contentOff('Uploaded');
      }
    },
  });
  if (!contents) {
    throw noSuchCourse();
  }
  return contents;
}

async function send(source: Source, contents: CourseContents, res: Response): Promise<void> {
  const { id, organisationId } = contents.course;
  const bytes = zipOf(entriesOf(source, contents));
  // Nothing is answered before the first bytes are here: a failure can still be told in words.
  const first = await bytes.next().catch(async (err: unknown) => {
    throw (await findCourse(source.db, organisationId, id)) ? err : noSuchCourse();
  });
  res.attachment(fileNameOf(contents.course.title)).type(COURSE_FILE_TYPE);
  res.setTimeout(IDLE_MS, () => res.destroy());
  const all = async function* () {
    yield first.value as Buffer;
    yield* bytes;
  };
  await pipeline(Readable.from(all(), { objectMode: false }), res);
}

/** Sends the file while it is written, and stops reading as soon as whoever asked for it left. */
export async function sendCourse(
  source: Omit<Source, 'gone'>,
  asked: Asked,
  { res, userId, log }: { res: Response; userId: string; log: Log },
): Promise<void> {
  const { courseId } = asked;
  await sendFiles(userId, res, async (gone) => {
    // Only with a place, as it is on record from here on.
    const contents = await takeCourse(source, asked);
    try {
      await send({ ...source, gone }, contents, res);
      log({ level: 'info', msg: 'course file sent', courseId });
    } catch (err) {
      if (!gone.aborted) {
        throw err;
      }
      log({ level: 'info', msg: 'course file not taken to its end', courseId });
    }
  });
}
