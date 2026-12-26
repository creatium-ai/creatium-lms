import {
  CAPTIONS_MEDIA_TYPE,
  CaptionsList,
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
  { ok: true; list: CaptionsList } | { ok: false; problem: CaptionsProblem };

const no = (problem: CaptionsProblem): CaptionsAnswer => ({ ok: false, problem });

async function call(
  { videoId, language, savedAt }: Asked,
  init: RequestInit,
): Promise<CaptionsAnswer> {
  let response: Response;
  try {
    const path = `/admin-api/videos/${encodeURIComponent(videoId)}/captions/${language}`;
    const query = new URLSearchParams({ savedAt });
    response = await fetch(`${path}?${query}`, { cache: 'no-store', ...init });
  } catch {
    return no({ code: 'unreachable' });
  }
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const refusal = UploadRefusal.safeParse(json);
    return no(refusal.success ? refusal.data.error : { code: 'unexpected' });
  }
  const list = CaptionsList.safeParse(json);
  return list.success ? { ok: true, list: list.data } : no({ code: 'unexpected' });
}

/** Adds the captions of one language, or puts them in place of those the video has. */
export const sendCaptions = (asked: Asked, file: File) =>
  call(asked, {
    method: 'PUT',
    body: file,
    headers: { 'content-type': CAPTIONS_MEDIA_TYPE },
  });

export const removeCaptions = (asked: Asked) => call(asked, { method: 'DELETE' });
