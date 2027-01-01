import {
  ChangeNoteBody,
  DeleteNoteQuery,
  LearnerNote,
  LearnerNotes,
  NewNoteBody,
  NoteParams,
  NotesQuery,
} from '@open-lms/contracts';
import {
  changeLearnerNote,
  createLearnerNote,
  deleteLearnerNote,
  findLearnerNote,
  listLearnerNotes,
  MAX_LEARNER_NOTES,
  type Database,
  type LearnerNoteRow,
  type NoteRefusal,
} from '@open-lms/db';
import { z } from 'zod';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';

const PATH = '/me/notes';
const ONE = `${PATH}/:noteId`;

const REFUSED: Record<NoteRefusal, () => ApiError> = {
  not_found: () => new ApiError('not_found', 'There is no such note or lesson'),
  changed: () => new ApiError('conflict', 'The note was changed somewhere else'),
  full: () => new ApiError('conflict', `A person can have ${String(MAX_LEARNER_NOTES)} notes`),
};

const learnerOf = ({ organisationId, id: userId }: Principal) => ({ organisationId, userId });

const toNote = ({ createdAt, updatedAt, ...note }: LearnerNoteRow): LearnerNote => ({
  ...note,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});

function orRefuse(refused: NoteRefusal | null): void {
  if (refused) {
    throw REFUSED[refused]();
  }
}

async function noteOf(db: Database, principal: Principal, noteId: string): Promise<LearnerNote> {
  const found = await findLearnerNote(db, learnerOf(principal), noteId);
  if (!found) {
    throw REFUSED.not_found();
  }
  return toNote(found);
}

function registerReads(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: PATH,
    access: 'signed-in',
    query: NotesQuery,
    response: LearnerNotes,
    cacheControl: 'no-store',
    handler: async ({ principal, query: { courseId, itemId } }) => {
      const place = courseId === undefined ? undefined : { courseId, itemId };
      return { items: (await listLearnerNotes(db(), learnerOf(principal), place)).map(toNote) };
    },
  });
  api.route({
    method: 'get',
    path: ONE,
    access: 'signed-in',
    params: NoteParams,
    response: LearnerNote,
    cacheControl: 'no-store',
    handler: ({ principal, params }) => noteOf(db(), principal, params.noteId),
  });
}

function registerChanges(api: Api, db: () => Database): void {
  api.route({
    method: 'put',
    path: ONE,
    access: 'signed-in',
    params: NoteParams,
    body: ChangeNoteBody,
    response: LearnerNote,
    errors: ['conflict'],
    handler: async ({ principal, params: { noteId: id }, body }) => {
      orRefuse(await changeLearnerNote(db(), learnerOf(principal), { id, ...body }));
      return noteOf(db(), principal, id);
    },
  });
  api.route({
    method: 'delete',
    path: ONE,
    access: 'signed-in',
    params: NoteParams,
    query: DeleteNoteQuery,
    response: z.undefined(),
    status: 204,
    errors: ['conflict'],
    handler: async ({ principal, params: { noteId: id }, query: { version } }) => {
      orRefuse(await deleteLearnerNote(db(), learnerOf(principal), { id, version }));
      return undefined;
    },
  });
}

/**
 * A learner's own notes. They are private: no route of an admin, no tool of an assistant and no
 * record in the audit log has any of this, and nothing here writes a line about it to the log.
 */
export function registerMyNotes(api: Api, db: () => Database): void {
  registerReads(api, db);
  api.route({
    method: 'post',
    path: PATH,
    access: 'signed-in',
    body: NewNoteBody,
    response: LearnerNote,
    errors: ['conflict'],
    handler: async ({ principal, body }) => {
      orRefuse(await createLearnerNote(db(), learnerOf(principal), body));
      return noteOf(db(), principal, body.id);
    },
  });
  registerChanges(api, db);
}
