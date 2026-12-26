import { CAPTIONS_MEDIA_TYPE, CaptionsList, type CaptionLanguage } from '@open-lms/contracts';
import { UploadRefusal } from '../../../../_api/upload-refusal';
import type { CaptionsProblem } from './captions-copy';

export type CaptionsAnswer =
  { ok: true; languages: CaptionLanguage[] } | { ok: false; problem: CaptionsProblem };

const no = (problem: CaptionsProblem): CaptionsAnswer => ({ ok: false, problem });

const listOf = (videoId: string): string =>
  `/admin-api/videos/${encodeURIComponent(videoId)}/captions`;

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
  const list = CaptionsList.safeParse(json);
  return list.success ? { ok: true, languages: list.data.languages } : no({ code: 'unexpected' });
}

/** Adds the captions of one language, or puts them in place of those the video has. */
export const sendCaptions = (videoId: string, language: CaptionLanguage, file: File) =>
  call(`${listOf(videoId)}/${language}`, {
    method: 'PUT',
    body: file,
    headers: { 'content-type': CAPTIONS_MEDIA_TYPE },
  });

export const removeCaptions = (videoId: string, language: CaptionLanguage) =>
  call(`${listOf(videoId)}/${language}`, { method: 'DELETE' });

/** The languages the video has now. */
export const readCaptions = (videoId: string) => call(listOf(videoId));
