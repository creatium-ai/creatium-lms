import {
  LearnerNote,
  LearnerNotes,
  type ChangeNoteBody,
  type NewNoteBody,
  type NotePlace,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callLearnerApi, type ClientResult } from './learner-api';

const PATH = '/me/notes';

/** What a write can do besides: `keepalive` lets it arrive while the page is being left. */
export interface WriteOptions {
  keepalive: boolean;
}

/** The person's notes on one lesson. */
export const readNotes = (place: NotePlace): Promise<ClientResult<LearnerNotes>> =>
  callLearnerApi({
    method: 'GET',
    path: `${PATH}?${new URLSearchParams(place).toString()}`,
    shape: LearnerNotes,
  });

export const readNote = (id: string): Promise<ClientResult<LearnerNote>> =>
  callLearnerApi({ method: 'GET', path: `${PATH}/${id}`, shape: LearnerNote });

export const createNote = (
  body: NewNoteBody,
  { keepalive }: WriteOptions,
): Promise<ClientResult<LearnerNote>> =>
  callLearnerApi({ method: 'POST', path: PATH, body, shape: LearnerNote, keepalive });

export const changeNote = (
  id: string,
  body: ChangeNoteBody,
  { keepalive }: WriteOptions,
): Promise<ClientResult<LearnerNote>> =>
  callLearnerApi({ method: 'POST', path: `${PATH}/${id}`, body, shape: LearnerNote, keepalive });

export const deleteNote = ({
  id,
  version,
}: Pick<LearnerNote, 'id' | 'version'>): Promise<ClientResult<null>> =>
  callLearnerApi({ method: 'DELETE', path: `${PATH}/${id}?version=${version}`, shape: z.null() });
