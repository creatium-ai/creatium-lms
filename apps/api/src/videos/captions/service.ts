import {
  CaptionLanguage,
  CAPTIONS_MAX_BYTES,
  captionsLinePath,
  MAX_CAPTION_LANGUAGES,
  type Captions,
  type CaptionsList,
  type CaptionsParams,
} from '@open-lms/contracts';
import {
  captionsFor,
  listCaptions,
  MAX_STORED_CAPTIONS,
  removeCaptions,
  saveCaptions,
  type AuditActor,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../../errors.js';
import { readBytes } from '../../http/read-bytes.js';
import { type RawBody } from '../../http/raw-body.js';
import { NotCaptions, toVtt } from './to-vtt.js';

const noSuchVideo = () => new ApiError('not_found', 'There is no such video');
const tooLarge = () =>
  new ApiError('payload_too_large', `A captions file can be at most ${CAPTIONS_MAX_BYTES} bytes`);

/** In the order of their names, as the page lists them. */
export async function captionsOf(
  db: Database,
  organisationId: string,
  videoId: string,
): Promise<CaptionsList> {
  const languages = await listCaptions(db, { organisationId, videoId });
  if (!languages) {
    throw noSuchVideo();
  }
  return { languages: CaptionLanguage.options.filter((code) => languages.includes(code)) };
}

function checked(bytes: Uint8Array): string {
  try {
    const vtt = toVtt(bytes);
    if (Buffer.byteLength(vtt) > MAX_STORED_CAPTIONS) {
      throw tooLarge();
    }
    return vtt;
  } catch (err) {
    if (!(err instanceof NotCaptions)) {
      throw err;
    }
    const path = err.line === undefined ? 'body' : captionsLinePath(err.line);
    const message = 'This is not a WebVTT or SubRip file in UTF-8';
    throw new ApiError('validation_failed', message, [{ path, message }]);
  }
}

/** Adds captions, or replaces those in the same language. */
export async function putCaptions(
  db: Database,
  actor: AuditActor,
  { videoId, language }: CaptionsParams,
  raw: RawBody,
): Promise<CaptionsList> {
  const vtt = checked(await readBytes(raw, CAPTIONS_MAX_BYTES, tooLarge));
  const saved = await saveCaptions(db, actor, { videoId, language, vtt }, MAX_CAPTION_LANGUAGES);
  if (saved === 'too_many') {
    const most = `A video can have captions in ${MAX_CAPTION_LANGUAGES} languages`;
    throw new ApiError('conflict', most);
  }
  if (saved === 'not_found') {
    throw noSuchVideo();
  }
  return captionsOf(db, actor.organisationId, videoId);
}

export async function dropCaptions(
  db: Database,
  actor: AuditActor,
  { videoId, language }: CaptionsParams,
): Promise<CaptionsList> {
  if (!(await removeCaptions(db, actor, { videoId, language }))) {
    throw new ApiError('not_found', 'This video has no captions in that language');
  }
  return captionsOf(db, actor.organisationId, videoId);
}

/** For the player of whoever may watch the video now. */
export async function myCaptions(
  db: Database,
  who: { organisationId: string; userId: string },
  { videoId, language }: CaptionsParams,
): Promise<Captions> {
  const vtt = await captionsFor(db, { ...who, videoId, language });
  // One answer for every reason, so it tells nobody which videos there are.
  if (vtt === undefined) {
    throw new ApiError('not_found', 'There are no captions to show');
  }
  return { language, vtt };
}
