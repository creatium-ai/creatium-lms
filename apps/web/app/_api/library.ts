import 'server-only';
import {
  LIBRARY_KINDS,
  LibraryContent,
  LibraryItem as ApiLibraryItem,
  LibraryList,
  type AddLibraryItemBody,
  type UpdateLibraryItemBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

const LIBRARY = '/library-items';
const one = (id: string): string => `${LIBRARY}/${encodeURIComponent(id)}`;
const isKnown = (kind: string): boolean => LIBRARY_KINDS.some((known) => known === kind);

// An API newer than this build can have more types. One such item must not cost people the list.
const Other = z
  .object({ kind: z.string().refine((kind) => !isKnown(kind)) })
  .transform((): { kind: 'other' } => ({ kind: 'other' }));

const Scorm = z.object({
  kind: z.literal('scorm'),
  untracked: z.literal(true).optional(),
  format: z.literal('h5p').optional(),
});
const Cmi5 = z.object({ kind: z.literal('cmi5') });
export const LibraryItem = ApiLibraryItem.extend({
  content: z.union([LibraryContent, Scorm, Cmi5, Other]),
});
export type LibraryItem = z.infer<typeof LibraryItem>;

export const LibraryPage = LibraryList.extend({ items: z.array(LibraryItem) });
export type LibraryPage = z.infer<typeof LibraryPage>;

/** One page of the library, newest first. `query` is the API's own query string. */
export const fetchLibrary = (
  query: string,
  session?: ApiSession,
): Promise<ApiResult<LibraryPage>> =>
  callAdminApi({ path: `${LIBRARY}?${query}`, shape: LibraryPage }, session);

export const fetchLibraryItem = (
  id: string,
  session?: ApiSession,
): Promise<ApiResult<LibraryItem>> => callAdminApi({ path: one(id), shape: LibraryItem }, session);

export const addLibraryItem = (
  body: AddLibraryItemBody,
  session?: ApiSession,
): Promise<ApiResult<LibraryItem>> =>
  callAdminApi({ method: 'POST', path: LIBRARY, body, shape: LibraryItem }, session);

/** Changes the library alone: courses that have the item keep the copy they took. */
export const changeLibraryItem = (
  id: string,
  body: UpdateLibraryItemBody,
  session?: ApiSession,
): Promise<ApiResult<LibraryItem>> =>
  callAdminApi({ method: 'PATCH', path: one(id), body, shape: LibraryItem }, session);

/** Puts an item away, or offers it again. */
export const setLibraryItemArchived = (
  id: string,
  archived: boolean,
  session?: ApiSession,
): Promise<ApiResult<LibraryItem>> =>
  callAdminApi(
    {
      method: 'POST',
      path: `${one(id)}/${archived ? 'archive' : 'restore'}`,
      shape: LibraryItem,
    },
    session,
  );
