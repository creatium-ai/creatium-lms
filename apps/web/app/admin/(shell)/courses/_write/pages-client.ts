'use client';

import {
  LessonPage,
  LessonPicture,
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
): Promise<Answer<T>> {
  try {
    const response = await fetch(path, {
      method,
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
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
  save: ({ id, revision }: SavedPage, doc: PageDoc) =>
    call('PUT', `${PAGES}/${id}`, SavedPage, { revision, doc }),
};
export type PageCalls = typeof PAGE_CALLS;

export const sendPicture = (picture: PictureBody) => call('POST', PICTURES, LessonPicture, picture);

/** A picture sends no header of ours, so its address names the LMS. */
export const pictureAt = (pictureId: string): string =>
  forLms(`${PICTURES}/${pictureId}`, pageLms());
