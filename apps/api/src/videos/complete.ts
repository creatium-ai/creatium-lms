import {
  type CompletedVideoUpload,
  type CompleteVideoUploadQuery,
  type VideoUploadParams,
} from '@open-lms/contracts';
import {
  attachVideo,
  claimCompletion,
  endVideoUpload,
  findAttachedCourse,
  findAttachedItem,
  findVideoUpload,
  isVideoKnown,
  partBytes,
  partCountOf,
  reopenUpload,
  targetOf,
  type AttachRefusal,
  type CourseRow,
  type Database,
  type ProbedVideo,
  type VideoRow,
} from '@open-lms/db';
import { ApiError, reasonOf } from '../errors.js';
import { describeCourse } from '../routes/course-answers.js';
import { modulesNow } from '../routes/package-place.js';
import { type MediaStore } from '../storage/media-store.js';
import { probeVideo, Refused, type ByteSource } from './probe/index.js';
import { fromStorage } from './storage-errors.js';
import { noPlace, noSuchUpload, openVideo, type OpenVideo, type UploadContext } from './upload.js';

/** The place will never take this upload, so there is nothing to complete it for again. */
class PlaceGone extends Error {
  constructor(
    readonly answer: ApiError,
    readonly reason: 'no_place' | 'item_changed' = 'no_place',
  ) {
    super(answer.message);
  }
}

const gone = (message: string) => new PlaceGone(new ApiError('not_found', message));
const itemChanged = () => {
  const why =
    'This item was given other content or captions after the upload began, so nothing was replaced';
  return new PlaceGone(new ApiError('item_changed', why), 'item_changed');
};
const publishedMeanwhile = () =>
  new ApiError('conflict', 'This course was published meanwhile, so the video was not put in', [
    { path: 'wasPublished', message: 'The course is published now' },
  ]);
const courseGone = () => gone('The course of this upload is no longer there');

// A course stays divided, and what people started keeps its kind. A module or course that is full
// can have room again.
const NEVER: readonly AttachRefusal[] = ['has_modules', 'kind_in_use'];

function notAttached(status: AttachRefusal, video: OpenVideo): Error {
  if (status === 'not_completing') {
    return noSuchUpload();
  }
  if (status === 'not_found') {
    return courseGone();
  }
  if (status === 'published_meanwhile') {
    return publishedMeanwhile();
  }
  if (status === 'no_place') {
    const what = video.moduleId === null ? 'item' : 'module';
    return gone(`The ${what} this video was for is no longer in the course`);
  }
  if (status === 'item_changed') {
    return itemChanged();
  }
  const refused = noPlace(status, targetOf(video));
  return NEVER.includes(status) ? new PlaceGone(refused) : refused;
}

interface Done {
  course: CourseRow;
  /** The item that plays it. Null for an upload to the course itself. */
  itemId: string | null;
}

async function toAnswer(db: Database, { course, itemId }: Done): Promise<CompletedVideoUpload> {
  const described = await describeCourse(db, course);
  if (itemId === null) {
    return described;
  }
  const modules = await modulesNow(db, course.organisationId, course.id);
  return { ...described, uploaded: { itemId, course: modules } };
}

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
async function alreadyDone({ db, actor }: UploadContext, uploadId: string): Promise<Done> {
  const { organisationId } = actor;
  if (await findVideoUpload(db, organisationId, uploadId)) {
    throw new ApiError('conflict', 'This upload is already being completed');
  }
  const inItem = await findAttachedItem(db, organisationId, uploadId);
  if (inItem) {
    return inItem;
  }
  const course = await findAttachedCourse(db, organisationId, uploadId);
  if (!course) {
    throw noSuchUpload();
  }
  return { course, itemId: null };
}

/** Ends or reopens an upload that was not completed, unless a change of its course ended it meanwhile. */
async function letGo({ db, actor }: UploadContext, uploadId: string, err: unknown) {
  if (!(err instanceof Refused || err instanceof PlaceGone)) {
    await reopenUpload(db, uploadId);
    return err;
  }
  const wasOpen = await endVideoUpload(db, actor, uploadId, { refused: err.reason });
  if (!wasOpen) {
    return noSuchUpload();
  }
  return err instanceof PlaceGone ? err.answer : new ApiError('video_unreadable', err.message);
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
 * Checks the whole stored file and makes it the video of its course or item. A file that is not a video we
 * play ends the upload, and so does a place that can never take it; any other failure leaves it open, to be
 * completed again.
 */
export async function completeUpload(
  context: UploadContext,
  { uploadId }: VideoUploadParams,
  seen: CompleteVideoUploadQuery,
): Promise<CompletedVideoUpload> {
  const { db, store, actor } = context;
  const claimed = await claimCompletion(db, actor.organisationId, uploadId);
  if (!claimed) {
    return toAnswer(db, await alreadyDone(context, uploadId));
  }
  try {
    if (claimed.courseId === null) {
      throw courseGone();
    }
    const video = openVideo(claimed);
    const probed = await checkedFile(store, video);
    const result = await attachVideo(db, actor, uploadId, probed, seen);
    if (result.status !== 'attached') {
      throw notAttached(result.status, video);
    }
    return await toAnswer(db, result);
  } catch (err) {
    const answer = await letGo(context, uploadId, err);
    await removeIfForgotten(context, claimed);
    throw answer;
  }
}
