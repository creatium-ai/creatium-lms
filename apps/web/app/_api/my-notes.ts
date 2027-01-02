import 'server-only';
import {
  ChangeNoteBody,
  DeleteNoteQuery,
  LearnerNote,
  LearnerNotes,
  NewNoteBody,
  NoteParams,
  NotesQuery,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const PATH = '/me/notes';

const refused = <T>(code: 'not_found' | 'validation_failed', status: number): ApiResult<T> => ({
  ok: false,
  failure: { code, status, requestId: null },
});
const noSuchNote = <T>(): ApiResult<T> => refused<T>('not_found', 404);
const unreadable = <T>(): ApiResult<T> => refused<T>('validation_failed', 400);

/** Null for anything but an id, which never gets into the address of a call. */
function pathOf(noteId: string): string | null {
  const params = NoteParams.safeParse({ noteId });
  return params.success ? `${PATH}/${params.data.noteId}` : null;
}

/** The signed-in person's own notes: all of them, or those of the lesson that is named. */
export async function readMyNotes(
  input: unknown = {},
  context?: ApiCallContext,
): Promise<ApiResult<LearnerNotes>> {
  const query = NotesQuery.safeParse(input);
  return query.success
    ? callApi({ method: 'GET', path: PATH, query: query.data, shape: LearnerNotes }, context)
    : unreadable();
}

export async function readMyNote(
  noteId: string,
  context?: ApiCallContext,
): Promise<ApiResult<LearnerNote>> {
  const path = pathOf(noteId);
  return path === null
    ? noSuchNote()
    : callApi({ method: 'GET', path, shape: LearnerNote }, context);
}

/** Keeps a new note. What arrives is read as untrusted input, here and below. */
export async function writeMyNote(
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<LearnerNote>> {
  const body = NewNoteBody.safeParse(input);
  return body.success
    ? callApi({ method: 'POST', path: PATH, body: body.data, shape: LearnerNote }, context)
    : unreadable();
}

export async function changeMyNote(
  noteId: string,
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<LearnerNote>> {
  const path = pathOf(noteId);
  const body = ChangeNoteBody.safeParse(input);
  if (path === null) {
    return noSuchNote();
  }
  return body.success
    ? callApi({ method: 'PUT', path, body: body.data, shape: LearnerNote }, context)
    : unreadable();
}

export async function deleteMyNote(
  noteId: string,
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<null>> {
  const path = pathOf(noteId);
  const query = DeleteNoteQuery.safeParse(input);
  if (path === null) {
    return noSuchNote();
  }
  return query.success
    ? callApi(
        {
          method: 'DELETE',
          path,
          query: { version: String(query.data.version) },
          shape: z.null(),
        },
        context,
      )
    : unreadable();
}
