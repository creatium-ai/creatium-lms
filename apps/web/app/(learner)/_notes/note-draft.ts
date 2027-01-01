import type { LearnerNote, NotePlace } from '@open-lms/contracts';
import type { ClientFailure } from '../_client/learner-api';

export interface Draft {
  text: string;
  atSeconds: number | null;
}

/**
 * How the words in the field stand. `changed` and `deleted`: it happened somewhere else, and the
 * person chooses what stays. `closed`: the lesson cannot be opened any more, so takes no new note.
 */
export type SaveStatus =
  | 'idle'
  | 'saving'
  | 'saved'
  | 'retrying'
  | 'empty'
  | 'too_long'
  | 'changed'
  | 'deleted'
  | 'full'
  | 'closed'
  | 'signed_out'
  | 'failed';

export const isSame = (one: Draft, other: Draft): boolean =>
  one.text === other.text && one.atSeconds === other.atSeconds;
/** The words of the other place first, then the ones typed here. */
export const bothOf = (theirs: Draft, here: Draft): string => `${theirs.text}\n\n${here.text}`;
export const wordsOf = ({ text, atSeconds }: LearnerNote): Draft => ({ text, atSeconds });
export const EMPTY: Draft = { text: '', atSeconds: null };

/** A page on a plain `http` address of a company's own server has no `crypto.randomUUID`. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  // The two marks that say how an id of this kind was made.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/** Words pasted from elsewhere can have marks nobody sees, which no note may hold. */
export const cleaned = (text: string): string =>
  text.replace(/\r\n|[\r\v\f]/g, '\n').replace(/(?![\n\t])\p{Cc}|\p{Cs}/gu, '');

/** The lesson of a note, for writing it once more. */
export const placeOf = ({ course, lesson }: LearnerNote): NotePlace | null =>
  course && { courseId: course.id, itemId: lesson?.id ?? undefined };

/** Why a first try was refused. A change is refused as `changed` or `deleted` instead. */
export function refusalOf({ status }: ClientFailure, isNew: boolean): SaveStatus {
  if (status === 401) {
    return 'signed_out';
  }
  if (status === 404) {
    return isNew ? 'closed' : 'deleted';
  }
  return status === 409 && isNew ? 'full' : 'failed';
}
