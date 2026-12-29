import {
  CAPTIONS_MEDIA_TYPE,
  CaptionsUpload,
  type CaptionLanguage,
  type SeenTime,
} from '@open-lms/contracts';
import { UploadRefusal } from '../../../../_api/upload-refusal';
import type { CaptionsProblem } from './captions-copy';

/** The captions of one language, and what the author saw there. */
interface Asked {
  videoId: string;
  language: CaptionLanguage;
  savedAt: SeenTime;
}

export type CaptionsAnswer =
  { ok: true; list: CaptionsUpload } | { ok: false; problem: CaptionsProblem };

const no = (problem: CaptionsProblem): CaptionsAnswer => ({ ok: false, problem });

const listOf = (videoId: string): string =>
  `/admin-api/videos/${encodeURIComponent(videoId)}/captions`;

const oneOf = ({ videoId, language, savedAt }: Asked): string =>
  `${listOf(videoId)}/${language}?${new URLSearchParams({ savedAt })}`;

async function call(path: string, init?: RequestInit): Promise<CaptionsAnswer> {
  let response: Response;
  try {
    response = await fetch(path, { cache: 'no-store', ...init });
  } catch {
    return no({ code: 'unreachable' });
  }
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const refusal = UploadRefusal.safeParse(json);
    return no(refusal.success ? refusal.data.error : { code: 'unexpected' });
  }
  const list = CaptionsUpload.safeParse(json);
  return list.success ? { ok: true, list: list.data } : no({ code: 'unexpected' });
}

/** Adds the captions of one language, or puts them in place of those the video has. */
export const sendCaptions = (asked: Asked, file: File) =>
  call(oneOf(asked), {
    method: 'PUT',
    body: file,
    headers: { 'content-type': CAPTIONS_MEDIA_TYPE },
  });

export const removeCaptions = (asked: Asked) => call(oneOf(asked), { method: 'DELETE' });

/** The captions the video has now. */
export const readCaptions = (videoId: string) => call(listOf(videoId));
