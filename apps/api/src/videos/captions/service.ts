import {
  CaptionLanguage,
  CAPTIONS_MAX_BYTES,
  captionsEndPath,
  captionsLinePath,
  MAX_CAPTION_LANGUAGES,
  type Captions,
  type CaptionsList,
  type CaptionsParams,
  type CaptionsUpload,
} from '@open-lms/contracts';
import {
  captionsFor,
  captionsSavedAt,
  captionVideoDuration,
  MAX_STORED_CAPTIONS,
  removeCaptions,
  saveCaptions,
  type AuditActor,
  type CaptionsAsked,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../../errors.js';
import { readBytes } from '../../http/read-bytes.js';
import { type RawBody } from '../../http/raw-body.js';
import { captionsFrom, NotCaptions } from './to-vtt.js';

const noSuchVideo = () => new ApiError('not_found', 'There is no such video');
const tooLarge = () =>
  new ApiError('payload_too_large', `A captions file can be at most ${CAPTIONS_MAX_BYTES} bytes`);

const changedMeanwhile = () =>
  new ApiError('conflict', 'The captions in this language were changed since they were seen', [
    { path: 'savedAt', message: 'They were saved or removed at another time' },
  ]);

/** What an author asks for, and what they saw before. */
type Asked = CaptionsParams & Pick<CaptionsAsked, 'seen'>;

/** In the order of their names, as the page lists them. */
export async function captionsOf(
  db: Database,
  organisationId: string,
  videoId: string,
): Promise<CaptionsList> {
  return (await savedCaptionsOf(db, organisationId, videoId)).list;
}

async function savedCaptionsOf(db: Database, organisationId: string, videoId: string) {
  const duration = await captionVideoDuration(db, { organisationId, videoId });
  if (duration === undefined) {
    throw noSuchVideo();
  }
  const savedAt = await captionsSavedAt(db, videoId);
  const languages = CaptionLanguage.options.filter((code) => savedAt[code]);
  const times = languages.map((code) => [code, savedAt[code]?.toISOString()] as const);
  return { list: { languages, savedAt: Object.fromEntries(times) }, duration };
}

/** Times that run backwards get a path of their own, so that a page can say so in its words. */
function notCaptions({ line, isBackwards }: NotCaptions): ApiError {
  const message = isBackwards
    ? 'A caption has to end after it starts'
    : 'This is not a WebVTT or SubRip file in UTF-8';
  const paths = line === undefined ? ['body'] : [captionsLinePath(line)];
  if (line !== undefined && isBackwards) {
    paths.push(captionsEndPath(line));
  }
  const details = paths.map((path) => ({ path, message }));
  return new ApiError('validation_failed', message, details);
}

function checked(bytes: Uint8Array): ReturnType<typeof captionsFrom> {
  try {
    const file = captionsFrom(bytes);
    if (Buffer.byteLength(file.vtt) > MAX_STORED_CAPTIONS) {
      throw tooLarge();
    }
    return file;
  } catch (err) {
    if (!(err instanceof NotCaptions)) {
      throw err;
    }
    throw notCaptions(err);
  }
}

/** Adds captions, or replaces those in the same language. */
export async function putCaptions(
  db: Database,
  actor: AuditActor,
  asked: Asked,
  raw: RawBody,
): Promise<CaptionsUpload> {
  const { vtt, firstLineStartingAtOrAfter } = checked(
    await readBytes(raw, CAPTIONS_MAX_BYTES, tooLarge),
  );
  const saved = await saveCaptions(db, actor, { ...asked, vtt }, MAX_CAPTION_LANGUAGES);
  if (saved === 'too_many') {
    const most = `A video can have captions in ${MAX_CAPTION_LANGUAGES} languages`;
    throw new ApiError('conflict', most);
  }
  if (saved === 'moved') {
    throw changedMeanwhile();
  }
  if (saved === 'not_found') {
    throw noSuchVideo();
  }
  const { list, duration } = await savedCaptionsOf(db, actor.organisationId, asked.videoId);
  // The file's probed length was rounded to the nearest second. Leave its final half second alone.
  const warningLine = firstLineStartingAtOrAfter(duration * 1000 + 500);
  return warningLine === undefined ? list : { ...list, warningLine };
}

export async function dropCaptions(
  db: Database,
  actor: AuditActor,
  asked: Asked,
): Promise<CaptionsList> {
  const removed = await removeCaptions(db, actor, asked);
  if (removed === 'moved') {
    throw changedMeanwhile();
  }
  if (!removed) {
    throw new ApiError('not_found', 'This video has no captions in that language');
  }
  return captionsOf(db, actor.organisationId, asked.videoId);
}

/** For the player of whoever may watch the video now. */
export async function myCaptions(
  db: Database,
  who: { organisationId: string; userId: string; courseId?: string },
  { videoId, language }: CaptionsParams,
): Promise<Captions> {
  const vtt = await captionsFor(db, { ...who, videoId, language });
  // One answer for every reason, so it tells nobody which videos there are.
  if (vtt === undefined) {
    throw new ApiError('not_found', 'There are no captions to show');
  }
  return { language, vtt };
}
