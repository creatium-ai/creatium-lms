'use client';

import {
  LessonPage,
  LessonPicture,
  LessonPictureParams,
  PageDraft,
  PageDraftStatus,
  PageVersion,
  PageVersions,
  SavedPage,
  type PageDoc,
  type PictureBody,
} from '@open-lms/contracts';
import type { ZodType } from 'zod';
import { pageLms } from '../../../../_lms/page-lms';
import { forLms } from '../../../../_lms/page-param';

const PAGES = '/admin-api/lesson-pages';
const PICTURES = '/admin-api/lesson-pictures';
const TIMEOUT_MS = 20_000;
const BUSY = new Set([0, 401, 408, 429]);
const SERVER_ERROR = 500;

export type Answer<T> = { ok: true; data: T } | { ok: false; code: string; passes: boolean };

/** `passes`: it may go through by itself later, such as once the connection is back. */
const refused = (status: number, code: string): Answer<never> => ({
  ok: false,
  code,
  passes: status >= SERVER_ERROR || BUSY.has(status),
});

const codeOf = (body: unknown): string => {
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof code === 'string' ? code : 'unexpected';
};

async function call<T>(
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  shape: ZodType<T>,
  body?: unknown,
  timeoutMs = TIMEOUT_MS,
): Promise<Answer<T>> {
  try {
    const response = await fetch(path, {
      method,
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const answer: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      return refused(response.status, codeOf(answer));
    }
    const parsed = shape.safeParse(answer);
    return parsed.success ? { ok: true, data: parsed.data } : refused(SERVER_ERROR, 'unexpected');
  } catch {
    return refused(0, 'offline');
  }
}

/** The browser's calls for the pages someone writes, through this site's own handlers. */
export const PAGE_CALLS = {
  read: (pageId: string) => call('GET', `${PAGES}/${pageId}`, LessonPage),
  add: (doc: PageDoc) => call('POST', PAGES, SavedPage, { doc }),
  save: ({ id, revision }: SavedPage, doc: PageDoc, keepPrevious?: boolean) =>
    call('PUT', `${PAGES}/${id}`, SavedPage, { revision, doc, keepPrevious }),
};
export type PageCalls = typeof PAGE_CALLS;

const versions = (id: string) => `${PAGES}/${id}/versions`;
export const VERSION_CALLS = {
  list: (id: string) => call('GET', versions(id), PageVersions),
  read: (id: string, version: string) => call('GET', `${versions(id)}/${version}`, PageVersion),
  restore: ({ id, revision }: SavedPage, version: string) =>
    call('POST', `${versions(id)}/${version}/restore`, SavedPage, { revision }),
};

const DRAFT = '/admin-api/page-draft';
export const checkDrafting = () => call('GET', DRAFT, PageDraftStatus);
export const requestDraft = (topic: string) => call('POST', DRAFT, PageDraft, { topic }, 130_000);

export const sendPicture = (picture: PictureBody) => call('POST', PICTURES, LessonPicture, picture);

/** A picture sends no header of ours, so its address names the LMS. */
export const pictureAt = (pictureId: string): string =>
  forLms(`${PICTURES}/${pictureId}`, pageLms());

/** Keep the current LMS on the private thumbnail address too. */
export const thumbnailAt = (pictureId: string): string =>
  forLms(`${PICTURES}/${pictureId}/thumbnail`, pageLms());

/** Rebuild a local picture address with this tab's LMS, even if the saved URL named a different one. */
export function thumbnailSource(url: URL): string | null {
  const prefix = PICTURES + '/';
  if (!url.pathname.startsWith(prefix)) {
    return url.href;
  }
  const [pictureId, suffix, ...rest] = url.pathname.slice(prefix.length).split('/');
  if (rest.length || (suffix !== undefined && suffix !== 'thumbnail')) {
    return null;
  }
  const parsed = LessonPictureParams.safeParse({ pictureId });
  return parsed.success ? thumbnailAt(parsed.data.pictureId) : null;
}
