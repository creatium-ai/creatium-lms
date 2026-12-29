import {
  type CompleteVideoUploadQuery,
  type Course,
  type VideoUploadParams,
} from '@open-lms/contracts';
import {
  attachVideo,
  claimCompletion,
  endVideoUpload,
  findAttachedCourse,
  findVideoUpload,
  isVideoKnown,
  partBytes,
  partCountOf,
  reopenUpload,
  type AttachRefusal,
  type CourseRow,
  type ProbedVideo,
  type VideoRow,
} from '@open-lms/db';
import { ApiError, reasonOf } from '../errors.js';
import { describeCourse } from '../routes/course-answers.js';
import { type MediaStore } from '../storage/media-store.js';
import { probeVideo, Refused, type ByteSource } from './probe/index.js';
import { fromStorage } from './storage-errors.js';
import { noSuchUpload, openVideo, type OpenVideo, type UploadContext } from './upload.js';

const NOT_ATTACHED: Record<AttachRefusal, () => ApiError> = {
  not_found: () => new ApiError('not_found', 'The course of this upload is no longer there'),
  kind_in_use: () =>
    new ApiError('conflict', 'People have started this course, so its kind cannot change'),
  has_modules: () =>
    new ApiError('conflict', 'This course is made of modules, so its content is changed there'),
  not_completing: noSuchUpload,
  published_meanwhile: () =>
    new ApiError('conflict', 'This course was published meanwhile, so the video was not put in', [
      { path: 'wasPublished', message: 'The course is published now' },
    ]),
};

/** Reads ranges of a stored object into memory; the probe bounds how much. */
export function storedFile(store: Pick<MediaStore, 'get'>, key: string, size: number): ByteSource {
  return {
    size,
    async read(start, length) {
      if (length === 0) {
        return Buffer.alloc(0);
      }
      return fromStorage(async () => {
        const found = await store.get(key, { start, end: start + length - 1 });
        const chunks: Buffer[] = [];
        for await (const chunk of found?.body ?? []) {
          chunks.push(chunk as Buffer);
        }
        return Buffer.concat(chunks);
      });
    },
  };
}

/** Joins the parts, unless an earlier try got that far before it failed. */
async function joinParts(store: MediaStore, video: OpenVideo): Promise<void> {
  const { storageKey, storageUploadId } = video;
  const parts = await store.parts(storageKey, storageUploadId);
  if (parts === undefined) {
    return;
  }
  const sizes = new Map(parts.map((part) => [part.partNumber, part.byteSize]));
  const numbers = Array.from({ length: partCountOf(video) }, (_, index) => index + 1);
  const missing = numbers.filter((number) => sizes.get(number) !== partBytes(video, number));
  if (missing.length > 0) {
    const some = missing.slice(0, 20).join(', ');
    throw new ApiError('conflict', `${missing.length} parts are still missing, such as ${some}`);
  }
  const wanted = parts.filter((part) => part.partNumber <= numbers.length);
  await store.complete(storageKey, storageUploadId, wanted);
}

async function checkedFile(store: MediaStore, video: OpenVideo): Promise<ProbedVideo> {
  await fromStorage(() => joinParts(store, video));
  const size = await fromStorage(() => store.sizeOf(video.storageKey));
  if (size === undefined) {
    throw noSuchUpload();
  }
  if (size !== video.byteSize) {
    throw new Refused('unreadable', 'The stored file is not the size that was announced');
  }
  return probeVideo(storedFile(store, video.storageKey, size));
}

/** The answer to a second "complete", sent when the first one's answer was lost. */
async function alreadyDone({ db, actor }: UploadContext, uploadId: string): Promise<CourseRow> {
  const { organisationId } = actor;
  if (await findVideoUpload(db, organisationId, uploadId)) {
    throw new ApiError('conflict', 'This upload is already being completed');
  }
  const course = await findAttachedCourse(db, organisationId, uploadId);
  if (!course) {
    throw noSuchUpload();
  }
  return course;
}

/** Ends or reopens an upload that was not completed, unless a change of its course ended it meanwhile. */
async function letGo({ db, actor }: UploadContext, uploadId: string, err: unknown) {
  if (!(err instanceof Refused)) {
    await reopenUpload(db, uploadId);
    return err;
  }
  const wasOpen = await endVideoUpload(db, actor, uploadId, { refused: err.reason });
  return wasOpen ? new ApiError('video_unreadable', err.message) : noSuchUpload();
}

/** When this took so long that the sweep was there first, it left what storage wrote after it. */
async function removeIfForgotten({ db, store, log }: UploadContext, video: VideoRow) {
  const { id: videoId, storageKey, storageUploadId } = video;
  try {
    if (await isVideoKnown(db, videoId)) {
      return;
    }
    if (storageUploadId) {
      await store.abort(storageKey, storageUploadId);
    }
    await store.deletePrefix(storageKey);
  } catch (err) {
    log({ level: 'error', msg: 'video file left behind', videoId, error: reasonOf(err) });
  }
}

/**
 * Checks the whole stored file and makes it the course's video. A file that is not a video we
 * play ends the upload; any other failure leaves it open, to be completed again.
 */
export async function completeUpload(
  context: UploadContext,
  { uploadId }: VideoUploadParams,
  seen: CompleteVideoUploadQuery,
): Promise<Course> {
  const { db, store, actor } = context;
  const claimed = await claimCompletion(db, actor.organisationId, uploadId);
  if (!claimed) {
    return describeCourse(db, await alreadyDone(context, uploadId));
  }
  try {
    const probed = await checkedFile(store, openVideo(claimed));
    const result = await attachVideo(db, actor, uploadId, probed, seen);
    if (result.status !== 'attached') {
      throw NOT_ATTACHED[result.status]();
    }
    return await describeCourse(db, result.course);
  } catch (err) {
    const answer = await letGo(context, uploadId, err);
    await removeIfForgotten(context, claimed);
    throw answer;
  }
}
