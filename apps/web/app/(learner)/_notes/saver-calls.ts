import type { LearnerNote } from '@open-lms/contracts';
import { isTransient, type ClientFailure } from '../_client/learner-api';
import type { changeNote, createNote, readNote } from '../_client/notes';
import type { Draft, SaveStatus } from './note-draft';

export interface SaverView {
  draft: Draft;
  status: SaveStatus;
  /** As it was last kept. Null for a note that never was. */
  note: LearnerNote | null;
  /** What somebody else wrote over it: the person themselves, in another tab. */
  theirs: LearnerNote | null;
  /** A request is on its way without these words. They go after its answer, if the page is there. */
  behind: boolean;
}

export interface SaverCalls {
  create: typeof createNote;
  change: typeof changeNote;
  read: typeof readNote;
}

/** The answer for a note whose course the person does not see any more. */
export const NO_PLACE = {
  ok: false as const,
  failure: { code: 'not_found', status: 404, requestId: null },
};

/** It may work in a moment. Nothing can be saved while a company moves in here, which ends too. */
export const passes = (failure: ClientFailure): boolean =>
  isTransient(failure) || failure.code === 'move_finishing';
